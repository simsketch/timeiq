"""Guests' answers to a booking's calendar invite. TimeIQ is the invite's organizer, so
Accept / Decline / Maybe in the guest's calendar emails an iTIP REPLY to SERVICE_EMAIL."""
from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from email.utils import parseaddr

from icalendar import Calendar
from sqlalchemy import String, cast, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import async_session
from app.models.booking import Booking, BookingSeries
from app.services import push
from app.services.ics_generator import SERVICE_EMAIL

logger = logging.getLogger(__name__)

ANSWERS = ("accepted", "declined", "tentative")


def is_reply_recipient(recipients: list[str]) -> bool:
    return any(parseaddr(raw)[1].strip().lower() == SERVICE_EMAIL for raw in recipients or [])


def parse_replies(data: bytes) -> list[dict]:
    """The answers in a METHOD:REPLY calendar; empty for anything else."""
    cal = Calendar.from_ical(data)
    if str(cal.get("method", "")).upper() != "REPLY":
        return []
    out = []
    for event in cal.walk("VEVENT"):
        attendees = event.get("attendee") or []
        stamp = event.get("dtstamp")
        week = event.get("recurrence-id")
        if week and _utc(week.dt) is None:
            continue  # one week, but no telling which; don't apply it to all of them
        for person in attendees if isinstance(attendees, list) else [attendees]:
            answer = str(person.params.get("PARTSTAT", "")).lower()
            if answer in ANSWERS:
                out.append({
                    "uid": str(event.get("uid", "")),
                    "email": str(person).lower().removeprefix("mailto:").strip(),
                    "answer": answer,
                    "sequence": int(event["sequence"]) if "sequence" in event else None,
                    "at": (_utc(stamp.dt) if stamp else None) or datetime.now(timezone.utc),
                    "week": _utc(week.dt) if week else None,
                })
    return out


def _utc(value: date) -> datetime | None:
    if not hasattr(value, "hour"):  # a bare date
        return None
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)


async def apply_reply(db: AsyncSession, reply: dict) -> Booking | None:
    """Save one answer. Returns the booking to tell the host about when someone newly declines
    an upcoming meeting. The UID is unguessable, and only an invited address can answer."""
    uid = reply["uid"]
    bookings = (await db.execute(
        select(Booking).outerjoin(BookingSeries, Booking.series_id == BookingSeries.id)
        # Legacy rows have no stored UID: theirs is their own id (see ical_uid_for).
        .where(or_(Booking.ical_uid == uid, BookingSeries.ical_uid == uid,
                   Booking.ical_uid.is_(None) & (cast(Booking.id, String) + "@timeiq.app" == uid)),
               Booking.status == "confirmed")
        .options(selectinload(Booking.host), selectinload(Booking.event_type))
        .order_by(Booking.starts_at).with_for_update(of=Booking)
    )).scalars().all()
    declined = None
    for booking in bookings:
        if reply["email"] not in {e.lower() for e in (booking.visitor_email, *(booking.guest_emails or []))}:
            continue
        if booking.series_id:
            if reply["week"] and booking.starts_at != reply["week"]:
                continue
        elif reply["sequence"] is not None and reply["sequence"] < (booking.ical_sequence or 0):
            continue  # an answer to the time before this booking moved
        saved = (booking.guest_responses or {}).get(reply["email"])
        if saved and datetime.fromisoformat(saved["at"]) >= reply["at"]:
            continue  # redelivered, or overtaken by a newer answer
        booking.guest_responses = {**(booking.guest_responses or {}),
                                   reply["email"]: {"answer": reply["answer"], "at": reply["at"].isoformat()}}
        if (reply["answer"] == "declined" and (saved or {}).get("answer") != "declined"
                and booking.starts_at > datetime.now(timezone.utc)):
            declined = declined or booking
    return declined


async def process_reply(email_id: str) -> None:
    """Handle mail to SERVICE_EMAIL. Only calendar replies count; the rest is ignored."""
    from app.services import email as mail
    from app.services.email_import import ImportRejected, _is_ics, fetch_email

    try:
        detail, attachments = await fetch_email(email_id)
    except ImportRejected:
        return
    if (detail.get("authentication") or {}).get("dmarc") == "fail":
        return
    replies: list[dict] = []
    for attachment in filter(_is_ics, attachments):
        try:
            replies += parse_replies(attachment.data)
        except ValueError as exc:
            logger.info("Skipping unreadable calendar reply: %s", exc)
    # Google attaches the same reply twice.
    for reply in {(r["uid"], r["email"], r["week"]): r for r in replies}.values():
        async with async_session() as db:
            booking = await apply_reply(db, reply)
            await db.commit()
            if booking:
                await mail.send_declined_notice(booking, booking.event_type, booking.host, reply["email"], reply["at"])
                await push.booking_event("declined", booking, booking.event_type, booking.host, who=reply["email"])
