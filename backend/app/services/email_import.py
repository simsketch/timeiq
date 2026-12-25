"""Email a schedule in: read events out of an emailed schedule and add them.

Each account has a private address, schedule-<token>@<INBOUND_DOMAIN>. Resend
receives the mail and posts an ``email.received`` webhook; we fetch the body
and attachments, read events out of them (.ics files directly, anything else
with Claude), store them under a "From email" calendar so they block booking
times, and reply to the sender with what was added and an undo link.
"""
from __future__ import annotations

import asyncio
import base64
import logging
import re
import secrets
import uuid
from datetime import date, datetime, time, timedelta, timezone
from email.utils import parseaddr
from typing import Any, Optional
from zoneinfo import ZoneInfo

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import async_session
from app.models.cached_event import CachedEvent
from app.models.calendar_source import CalendarSource
from app.models.email_import import EmailImport
from app.models.user import User
from app.services.calendar_sync import MAX_FEED_BYTES, _expand_ics, host_zone, parse_ics

logger = logging.getLogger(__name__)

ADDRESS_PREFIX = "schedule-"
AGENT_LOCAL_PART = "agent"
SOURCE_TYPE = "email"
SOURCE_NAME = "From email"
MODEL = "claude-haiku-5-5"
MAX_IMPORTS_PER_DAY = 20
MAX_EMAIL_BYTES = 15 * 1024 * 1024
MAX_EVENTS = 300
# How far ahead .ics files are expanded (a season, or a school year).
ICS_DAYS_AHEAD = 400
IMAGE_TYPES = {"image/png", "image/jpeg", "image/gif", "image/webp"}
RESEND_API = "https://api.resend.com"
TOO_BIG = "That email is over 15 MB. Send the schedule on its own, or a smaller file."
# Deliveries of one email that may try it. A failure a redelivery can fix
# (network, Resend 5xx, timeouts) answers the webhook with a 503 so Resend
# sends it again, until the last attempt, which replies to the sender.
MAX_ATTEMPTS = 5
# A "processing" claim this old was abandoned (the function died mid-import);
# a redelivery may take it over.
STALE_CLAIM = timedelta(minutes=10)
SKIPPED_INACTIVE = "subscription_inactive"


# ---------------------------------------------------------------------------
# Addresses
# ---------------------------------------------------------------------------

def new_token() -> str:
    return secrets.token_hex(10)  # 20 lowercase hex chars; local parts are case-insensitive


def ensure_inbound_token(user: User) -> str:
    if not user.inbound_token:
        user.inbound_token = new_token()
    return user.inbound_token


def address_for(user: User) -> str:
    return f"{ADDRESS_PREFIX}{ensure_inbound_token(user)}@{settings.INBOUND_DOMAIN}"


def agent_address() -> str:
    return f"{AGENT_LOCAL_PART}@{settings.INBOUND_DOMAIN}"


def has_agent_recipient(recipients: list[str]) -> bool:
    return any(parseaddr(raw)[1].strip().lower() == agent_address().lower() for raw in recipients or [])


def token_from_recipients(recipients: list[str]) -> str | None:
    pattern = re.compile(
        rf"^{re.escape(ADDRESS_PREFIX)}([0-9a-f]{{16,32}})@{re.escape(settings.INBOUND_DOMAIN)}$", re.I
    )
    for raw in recipients or []:
        match = pattern.match(parseaddr(raw)[1].strip())
        if match:
            return match.group(1).lower()
    return None


# ---------------------------------------------------------------------------
# Reading the email
# ---------------------------------------------------------------------------

class Attachment(BaseModel):
    filename: str = ""
    content_type: str = ""
    data: bytes = b""


async def _download_capped(client: httpx.AsyncClient, url: str, budget: int) -> bytes:
    """Stream ``url``, giving up as soon as it passes ``budget`` bytes."""
    async with client.stream("GET", url) as resp:
        resp.raise_for_status()
        declared = resp.headers.get("content-length", "")
        if declared.isdigit() and int(declared) > budget:
            raise ImportRejected(TOO_BIG)
        chunks: list[bytes] = []
        received = 0
        async for chunk in resp.aiter_bytes():
            received += len(chunk)
            if received > budget:
                raise ImportRejected(TOO_BIG)
            chunks.append(chunk)
    return b"".join(chunks)


async def fetch_email(email_id: str) -> tuple[dict, list[Attachment]]:
    """The received email's details and attachment bytes, from Resend.

    The 15 MB limit counts the attachment bytes actually received, across all
    attachments; the listing's ``size`` is only an early check, since it may
    be missing or wrong.
    """
    headers = {"Authorization": f"Bearer {settings.RESEND_INBOUND_API_KEY}"}
    async with httpx.AsyncClient(timeout=20) as client:
        detail = (await client.get(f"{RESEND_API}/emails/receiving/{email_id}", headers=headers)).raise_for_status().json()
        listing = (
            await client.get(f"{RESEND_API}/emails/receiving/{email_id}/attachments", headers=headers)
        ).raise_for_status().json()
        attachments: list[Attachment] = []
        listed = 0
        total = 0
        for item in listing.get("data", []):
            listed += int(item.get("size") or 0)
            if listed > MAX_EMAIL_BYTES:
                raise ImportRejected(TOO_BIG)
            budget = MAX_EMAIL_BYTES - total
            if item.get("content"):
                encoded = item["content"]
                if len(encoded) * 3 // 4 > budget + 3:
                    raise ImportRejected(TOO_BIG)
                data = base64.b64decode(encoded)
            elif item.get("download_url"):
                data = await _download_capped(client, item["download_url"], budget)
            else:
                continue
            total += len(data)
            if total > MAX_EMAIL_BYTES:
                raise ImportRejected(TOO_BIG)
            attachments.append(
                Attachment(
                    filename=item.get("filename") or "",
                    content_type=(item.get("content_type") or "").split(";")[0].strip().lower(),
                    data=data,
                )
            )
    return detail, attachments


def _is_ics(a: Attachment) -> bool:
    return a.content_type in ("text/calendar", "application/ics") or a.filename.lower().endswith(".ics")


def _is_pdf(a: Attachment) -> bool:
    return a.content_type == "application/pdf" or a.filename.lower().endswith(".pdf")


def _image_type(a: Attachment) -> str | None:
    if a.content_type in IMAGE_TYPES:
        return a.content_type
    ext = a.filename.lower().rsplit(".", 1)[-1]
    return {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp"}.get(ext)


def rows_from_ics(data: bytes, tz: ZoneInfo, now: datetime) -> list[dict]:
    if len(data) > MAX_FEED_BYTES:
        raise ValueError("calendar file over the feed size limit")
    return _expand_ics(parse_ics(data), tz, now - timedelta(days=1), now + timedelta(days=ICS_DAYS_AHEAD))


# ---------------------------------------------------------------------------
# Reading schedules with Claude
# ---------------------------------------------------------------------------

class ExtractedEvent(BaseModel):
    title: str = Field(description="Short event name, e.g. 'U10 soccer practice' or 'Band concert'")
    date: str = Field(description="Calendar date, YYYY-MM-DD")
    start_time: Optional[str] = Field(None, description="Start, 24-hour HH:MM; null if all day or unknown")
    end_time: Optional[str] = Field(None, description="End, 24-hour HH:MM; null if not stated")
    all_day: bool = Field(description="True when the event has no start time")
    location: Optional[str] = None
    timezone: Optional[str] = Field(None, description="IANA zone if the schedule states one, else null")


class Extraction(BaseModel):
    schedule_name: Optional[str] = Field(None, description="What the schedule is for, e.g. 'Spring soccer'")
    events: list[ExtractedEvent]


SYSTEM_PROMPT = """You read schedules that people forward by email (sports seasons, \
band and school calendars, practice plans, game lists) and list every event in them.

- List each occurrence as its own event. Expand recurring patterns ("every Tuesday \
5-6pm through May 20") into one event per date, using today's date and the year \
context in the email to place dates in the right year.
- Use the schedule's own times. When only a start time is given, leave end_time null.
- Skip anything that is not an event someone attends (deadlines with no time are \
fine as all-day events; skip signatures, ads and unsubscribe text).
- If the email contains no schedule, return an empty events list."""


async def extract_events(subject: str, body: str, attachments: list[Attachment], tz_name: str, today: date) -> Extraction:
    content: list[dict[str, Any]] = []
    for a in attachments:
        if _is_pdf(a):
            content.append({
                "type": "document",
                "source": {"type": "base64", "media_type": "application/pdf", "data": base64.b64encode(a.data).decode()},
            })
        elif media := _image_type(a):
            content.append({
                "type": "image",
                "source": {"type": "base64", "media_type": media, "data": base64.b64encode(a.data).decode()},
            })
    content.append({
        "type": "text",
        "text": (
            f"Today is {today.isoformat()} ({today.strftime('%A')}). The recipient's time zone is {tz_name}.\n"
            f"Email subject: {subject or '(none)'}\n\nEmail body:\n{body or '(empty)'}"
        ),
    })
    from app.services import llm

    response = await llm.client().messages.parse(
        **{"max_tokens": 16000, **llm.extraction_params(MODEL)},
        system=SYSTEM_PROMPT,
        messages=[{"role": "user", "content": content}],
        output_format=Extraction,
    )
    if response.stop_reason in ("refusal", "max_tokens") or response.parsed_output is None:
        logger.warning("Schedule extraction stopped: %s", response.stop_reason)
        return Extraction(events=[])
    return response.parsed_output


def _clock(value: str | None) -> time | None:
    if not value:
        return None
    try:
        h, m = value.strip().split(":")[:2]
        return time(int(h), int(m))
    except (ValueError, TypeError):
        return None


def rows_from_extraction(ex: Extraction, default_tz: ZoneInfo) -> list[dict]:
    rows: list[dict] = []
    for ev in ex.events:
        try:
            day = date.fromisoformat(ev.date)
        except ValueError:
            continue
        start = _clock(ev.start_time)
        tz = default_tz
        if ev.timezone and not (ev.all_day or start is None):
            # An all-day event keeps the owner's own dates (the feed and free
            # time read all-day events in the owner's zone).
            try:
                tz = ZoneInfo(ev.timezone)
            except Exception:
                pass
        title = (ev.title or "Event").strip()
        if ev.location and ev.location.strip() and ev.location.strip().lower() not in title.lower():
            title = f"{title} @ {ev.location.strip()}"
        title = title[:500]
        if ev.all_day or start is None:
            starts_at = datetime.combine(day, time.min, tzinfo=tz)
            ends_at = datetime.combine(day + timedelta(days=1), time.min, tzinfo=tz)
            all_day = True
        else:
            starts_at = datetime.combine(day, start, tzinfo=tz)
            end = _clock(ev.end_time)
            if end is None or end == start:
                # No stated end: an hour of real time (UTC arithmetic, so a DST
                # change in that hour doesn't stretch or shrink it).
                ends_at = starts_at.astimezone(timezone.utc) + timedelta(hours=1)
            else:
                # A stated end earlier than the start (22:00-02:00) is the
                # next morning. Local wall times, then converted, so the
                # elapsed time is right across a DST change.
                ends_at = datetime.combine(day if end > start else day + timedelta(days=1), end, tzinfo=tz)
            all_day = False
        rows.append(dict(
            title=title,
            starts_at=starts_at.astimezone(timezone.utc),
            ends_at=ends_at.astimezone(timezone.utc),
            is_all_day=all_day,
            external_id=None,
        ))
    return rows


# ---------------------------------------------------------------------------
# Processing
# ---------------------------------------------------------------------------

class ImportRejected(Exception):
    """The email can't be imported; the message is sent back to the sender."""


class _Skip(Exception):
    """Fetching already failed; keep the status it set."""


def _is_transient(exc: BaseException) -> bool:
    """A failure a redelivery of the webhook may not hit again."""
    import anthropic

    if isinstance(exc, (httpx.TransportError, TimeoutError, anthropic.APIConnectionError)):
        return True  # includes connect errors and timeouts
    if isinstance(exc, httpx.HTTPStatusError):
        code = exc.response.status_code
    elif isinstance(exc, anthropic.APIStatusError):
        code = exc.status_code
    else:
        return False
    return code >= 500 or code == 429


async def _entitled(db: AsyncSession, user: User) -> bool:
    """The same rule as the dashboard's subscription gate (auth.get_current_user)."""
    from app.services import billing

    return await billing.has_access(db, user)


async def _claim(db: AsyncSession, email_id: str, now: datetime) -> tuple[EmailImport | None, bool]:
    """Take over an existing import for a redelivered webhook.

    Returns (record, claimed). claimed is True when this delivery should run
    the import: a retryable failure, or a "processing" claim gone stale.
    (record, False) means another delivery is still working on it; (None,
    False) means it's finished and the webhook is a duplicate.
    """
    record = (
        await db.execute(select(EmailImport).where(EmailImport.resend_email_id == email_id).with_for_update())
    ).scalar_one_or_none()
    if record is None:
        return None, False
    if record.status == "processing":
        if (record.claimed_at or record.created_at) > now - STALE_CLAIM:
            return record, False
        if record.attempts >= MAX_ATTEMPTS:
            record.status, record.error, record.retryable = "failed", "abandoned", False
            await db.commit()
            return None, False
    elif not (record.status == "failed" and record.retryable and record.attempts < MAX_ATTEMPTS):
        return None, False
    record.status, record.error, record.retryable = "processing", None, False
    record.attempts += 1
    record.claimed_at = now
    await db.commit()
    return record, True


def _send_inactive_notice(user: User) -> None:
    """Tell the owner their address is paused while the subscription is off."""
    from app.services import email as mail
    from app.services import email_templates as t

    if not user.email:
        return
    subject = "Your TimeIQ subscription isn't active"
    body = (
        t.h1(subject)
        + t.p(
            "TimeIQ got an email at your schedule address but didn't read it, because your subscription isn't "
            "active. Nothing was added to your calendar and nobody on the thread got a reply. Restart your "
            "subscription, then forward the email again."
        )
        + t.buttons(t.button("Restart your subscription", f"{mail._site()}/pricing?reason=subscription"))
    )
    mail._init_resend()
    mail._send(
        {"from": mail.FROM_EMAIL, "to": [user.email], "subject": subject, "html": t.layout("account", subject, body)},
        "inactive subscription notice",
    )


async def _email_source(db: AsyncSession, user: User) -> CalendarSource:
    source = (
        await db.execute(
            select(CalendarSource).where(CalendarSource.user_id == user.id, CalendarSource.type == SOURCE_TYPE)
        )
    ).scalars().first()
    if source is None:
        source = CalendarSource(user_id=user.id, type=SOURCE_TYPE, name=SOURCE_NAME, is_active=True)
        db.add(source)
        await db.flush()
    return source


def _dedupe(rows: list[dict]) -> list[dict]:
    seen: set[tuple] = set()
    out = []
    for r in rows:
        key = (r["title"], r["starts_at"], r["ends_at"])
        if key not in seen:
            seen.add(key)
            out.append(r)
    return out


async def process_inbound(payload: dict, now: datetime | None = None) -> EmailImport | None:
    """Handle one ``email.received`` webhook. Returns the import, or None if ignored."""
    now = now or datetime.now(timezone.utc)
    data = payload.get("data") or {}
    email_id = data.get("email_id") or data.get("id")
    # cc'd or bcc'd counts too (cc TimeIQ on a thread); received_for names the
    # exact address Resend accepted the mail for.
    # When one email reaches several Resend-hosted addresses, each copy names
    # its own in received_for; only the copy for a TimeIQ address counts.
    recipients = data.get("received_for") or [*(data.get("to") or []), *(data.get("cc") or []), *(data.get("bcc") or [])]
    token = token_from_recipients(recipients)
    shared = has_agent_recipient(recipients)
    from app.models.booking import Booking
    from app.services.booking_agent import booking_id_from_recipients
    from app.services import email_aliases, meeting_agent, rsvp

    booking_id = booking_id_from_recipients(recipients)
    sender = parseaddr(data.get("from") or "")[1].strip().lower()
    if email_id and rsvp.is_reply_recipient(recipients):
        await rsvp.process_reply(email_id)
        return None
    if not email_id or not (token or booking_id or shared):
        return None
    if sender.endswith("@" + settings.INBOUND_DOMAIN.lower()):
        return None  # never answer our own mail (no reply loops)

    async with async_session() as db:
        user = None
        if booking_id:
            user = (await db.execute(select(User).join(Booking, Booking.host_user_id == User.id).where(Booking.id == booking_id))).scalar_one_or_none()
        elif token and not shared:
            user = (await db.execute(select(User).where(User.inbound_token == token))).scalar_one_or_none()
        if user is None and not shared:
            logger.info("Inbound email for an unknown address token")
            return None
        user_id = user.id if user else None
        record = EmailImport(
            user_id=user_id,
            resend_email_id=email_id,
            inbound_address=agent_address() if shared else (f"booking-{booking_id}@{settings.INBOUND_DOMAIN}" if booking_id else address_for(user)),
            sender=sender or None,
            subject=(data.get("subject") or "")[:500] or None,
            undo_token=secrets.token_urlsafe(32),
            attempts=1,
            claimed_at=now,
            created_at=now,
        )
        db.add(record)
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            record, claimed = await _claim(db, email_id, now)
            if not claimed:
                return record
            user_id = record.user_id
            user = await db.get(User, user_id) if user_id else None
            shared = record.inbound_address == agent_address()

        if user is not None and not await _entitled(db, user):
            # A lapsed subscription: don't read the email or answer anyone on
            # the thread. Tell the owner, at most once a day.
            noticed = (
                await db.execute(
                    select(func.count()).select_from(EmailImport).where(
                        EmailImport.user_id == user_id,
                        EmailImport.status == "skipped",
                        EmailImport.created_at > now - timedelta(days=1),
                    )
                )
            ).scalar_one()
            record.status, record.error = "skipped", SKIPPED_INACTIVE
            await db.commit()
            await db.refresh(record)
            if not noticed:
                _send_inactive_notice(user)
            return record

    rows: list[dict] = []
    schedule_name: str | None = None
    status, error = "imported", None
    detail: dict | None = None
    attachments: list[Attachment] = []
    transient = False
    try:
        detail, attachments = await fetch_email(email_id)
        if not (detail.get("text") or "").strip() and detail.get("html"):
            # Resend's text part can be null; read HTML-only mail as text once
            # here, so the agent and the schedule import both see the body.
            from app.services.email import html_to_text

            detail["text"] = html_to_text(detail["html"])
        if shared:
            sender = meeting_agent.sender_address(detail)
            async with async_session() as db:
                # A thread's organizer wins even when a different account replies.
                user = await meeting_agent.shared_owner(db, detail)
                record = (await db.execute(select(EmailImport).where(EmailImport.resend_email_id == email_id))).scalar_one()
                record.sender = sender or None
                if user is None or meeting_agent._ours(sender) or meeting_agent.is_auto_reply(detail):
                    notify = bool(sender and meeting_agent.sender_verified(detail)
                                  and not meeting_agent._ours(sender) and not meeting_agent.is_auto_reply(detail))
                    if notify:
                        notify = await email_aliases.reserve_notice(db, f"unknown:{sender}", now, timedelta(days=1))
                    record.status, record.user_id = "ignored", None
                    await db.commit()
                    logger.info("Shared agent email %s ignored: no matching account or thread", email_id)
                    if notify:
                        from app.services.email import send_unknown_agent_sender

                        send_unknown_agent_sender(sender)
                    return record
                user_id = user.id
                record.user_id = user_id
                if not await _entitled(db, user):
                    noticed = await db.scalar(select(func.count()).select_from(EmailImport).where(
                        EmailImport.user_id == user_id, EmailImport.status == "skipped",
                        EmailImport.created_at > now - timedelta(days=1),
                    ))
                    record.status, record.error = "skipped", SKIPPED_INACTIVE
                    await db.commit()
                    if not noticed:
                        _send_inactive_notice(user)
                    return record
                await db.commit()
            detail["received_for"] = [agent_address()]
        elif booking_id:
            detail["received_for"] = [f"booking-{booking_id}@{settings.INBOUND_DOMAIN}"]
        else:
            detail["received_for"] = [record.inbound_address] if record.inbound_address else recipients
        # Classification stays in the existing meeting agent.
        try:
            routed = await meeting_agent.handle(user_id, detail, now)
        except Exception as exc:
            logger.exception("Meeting agent failed on %s", email_id)
            if _is_transient(exc):
                # A Claude timeout or provider 5xx: free the Message-ID so the
                # redelivery this sets up (retryable, 503) handles it afresh.
                await meeting_agent.release_message(
                    user_id, detail.get("message_id") or meeting_agent._header(detail, "message-id")
                )
                raise
            routed = "meeting_error"
        if routed is not None:
            async with async_session() as db:
                record = (await db.execute(select(EmailImport).where(EmailImport.resend_email_id == email_id))).scalar_one()
                record.status = routed
                await db.commit()
                await db.refresh(record)
            return record
        if shared:
            # A thread match routes replies from anyone; importing a schedule
            # needs the verified owner (account email or linked address).
            async with async_session() as db:
                allowed = meeting_agent.sender_verified(detail) and sender in await email_aliases.owner_addresses(db, user)
                if not allowed:
                    record = (await db.execute(select(EmailImport).where(EmailImport.resend_email_id == email_id))).scalar_one()
                    record.status = "ignored"
                    await db.commit()
                    await db.refresh(record)
                    return record
    except ImportRejected as exc:
        detail = None
        status, error = "rejected", str(exc)
    except Exception as exc:
        logger.exception("Fetching inbound email %s failed", email_id)
        detail = None
        status, error = "failed", f"{type(exc).__name__}"
        transient = _is_transient(exc)

    if user_id is None:
        async with async_session() as db:
            record = (await db.execute(select(EmailImport).where(EmailImport.resend_email_id == email_id))).scalar_one()
            record.status, record.error = status, error
            record.retryable = transient and record.attempts < MAX_ATTEMPTS
            await db.commit()
            return record

    try:
        if detail is None:
            raise _Skip()
        own_id = detail.get("message_id") or meeting_agent._header(detail, "message-id")
        if not await meeting_agent.claim_message(user_id, own_id, now, schedule_email_id=email_id):
            async with async_session() as db:
                record = (await db.execute(select(EmailImport).where(EmailImport.resend_email_id == email_id))).scalar_one()
                record.status = "ignored"
                await db.commit()
                return record
        async with async_session() as db:
            recent = (
                await db.execute(
                    select(func.count()).select_from(EmailImport).where(
                        EmailImport.user_id == user_id,
                        EmailImport.created_at > now - timedelta(days=1),
                        EmailImport.status.notin_(("rejected", "ignored", "skipped", "meeting", "meeting_reply", "meeting_booked", "meeting_accepted", "meeting_error", "meeting_cancelled", "meeting_rescheduled")),
                    )
                )
            ).scalar_one()
        if recent > MAX_IMPORTS_PER_DAY:
            raise ImportRejected(f"TimeIQ imports up to {MAX_IMPORTS_PER_DAY} schedules a day. Try again tomorrow.")
        async with async_session() as db:
            user = await db.get(User, user_id)
            tz = host_zone(user.timezone)
        for a in attachments:
            if _is_ics(a):
                try:
                    rows += rows_from_ics(a.data, tz, now)
                except Exception as exc:
                    logger.info("Skipping unreadable .ics attachment: %s", exc)
        readable = [a for a in attachments if _is_pdf(a) or _image_type(a)]
        body = (detail.get("text") or "").strip()
        if readable or (body and not rows):
            ex = await extract_events(detail.get("subject") or "", body, readable, str(tz), now.astimezone(tz).date())
            schedule_name = ex.schedule_name
            rows += rows_from_extraction(ex, tz)
        rows = _dedupe(rows)
        if len(rows) > MAX_EVENTS:
            raise ImportRejected(f"That schedule has {len(rows)} events; TimeIQ imports up to {MAX_EVENTS} at a time.")
        if not rows:
            status = "empty"
    except _Skip:
        rows = []
    except ImportRejected as exc:
        status, error, rows = "rejected", str(exc), []
    except Exception as exc:
        logger.exception("Schedule import %s failed", email_id)
        status, error, rows = "failed", f"{type(exc).__name__}", []
        transient = _is_transient(exc)

    async with async_session() as db:
        record = (await db.execute(select(EmailImport).where(EmailImport.resend_email_id == email_id))).scalar_one()
        user = await db.get(User, user_id)
        if rows:
            source = await _email_source(db, user)
            for row in rows:
                db.add(CachedEvent(
                    id=uuid.uuid4(), calendar_source_id=source.id, user_id=user.id, email_import_id=record.id, **row
                ))
            source.last_synced_at = now
        record.status = status
        record.error = error
        record.event_count = len(rows)
        record.retryable = transient and record.attempts < MAX_ATTEMPTS
        await db.commit()
        await db.refresh(record)
    if record.retryable:
        return record  # a redelivery tries again; reply once it has settled

    from app.services.email import send_schedule_import_reply

    recipients = {r for r in (sender, (user.email or "").lower()) if r}
    send_schedule_import_reply(user, record, rows, schedule_name, sorted(recipients))
    return record


async def undo(db: AsyncSession, record: EmailImport, now: datetime | None = None) -> int:
    """Remove exactly the events an import added. Returns how many."""
    if record.status != "imported":
        return 0
    result = await db.execute(delete(CachedEvent).where(CachedEvent.email_import_id == record.id))
    record.status = "undone"
    record.undone_at = now or datetime.now(timezone.utc)
    await db.flush()
    return result.rowcount or 0


# ---------------------------------------------------------------------------
# Pasted text (API and MCP)
# ---------------------------------------------------------------------------

MAX_TEXT_CHARS = 50_000
# Vercel stops the request at 60 s, which the person would see as a crash.
TEXT_IMPORT_SECONDS = 50


async def import_text(db: AsyncSession, user: User, text: str, name: str | None = None,
                      now: datetime | None = None) -> tuple[EmailImport, list[dict]]:
    """Import a schedule from pasted text: same extraction, limits and undo as an
    emailed schedule, without the email. Raises ImportRejected with a reason."""
    now = now or datetime.now(timezone.utc)
    text = (text or "").strip()
    if not text:
        raise ImportRejected("Paste the schedule's text to import it.")
    if len(text) > MAX_TEXT_CHARS:
        raise ImportRejected(f"That's more than {MAX_TEXT_CHARS:,} characters; paste one schedule at a time.")
    recent = (
        await db.execute(
            select(func.count()).select_from(EmailImport).where(
                EmailImport.user_id == user.id,
                EmailImport.created_at > now - timedelta(days=1),
                EmailImport.status.in_(("imported", "empty", "failed", "undone")),
            )
        )
    ).scalar_one()
    if recent >= MAX_IMPORTS_PER_DAY:
        raise ImportRejected(f"TimeIQ imports up to {MAX_IMPORTS_PER_DAY} schedules a day. Try again tomorrow.")

    tz = host_zone(user.timezone)
    import anthropic

    try:
        ex = await asyncio.wait_for(extract_events(name or "", text, [], str(tz), now.astimezone(tz).date()), TEXT_IMPORT_SECONDS)
    except (anthropic.APIError, TimeoutError) as exc:
        logger.error("Pasted schedule not read: %r", exc)
        raise HTTPException(503, "TimeIQ couldn't read your schedule just now, so nothing was added. Try again in a few minutes.") from exc
    rows = _dedupe(rows_from_extraction(ex, tz))
    if len(rows) > MAX_EVENTS:
        raise ImportRejected(f"That schedule has {len(rows)} events; TimeIQ imports up to {MAX_EVENTS} at a time.")

    record = EmailImport(
        id=uuid.uuid4(), user_id=user.id, resend_email_id=f"text:{uuid.uuid4()}",
        subject=(name or ex.schedule_name or "Pasted schedule")[:500],
        status="imported" if rows else "empty", event_count=len(rows),
        undo_token=secrets.token_urlsafe(32), created_at=now,
    )
    db.add(record)
    if rows:
        source = await _email_source(db, user)
        for row in rows:
            db.add(CachedEvent(id=uuid.uuid4(), calendar_source_id=source.id, user_id=user.id, email_import_id=record.id, **row))
        source.last_synced_at = now
    await db.commit()
    await db.refresh(record)
    return record, rows
