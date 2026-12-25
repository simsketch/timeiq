"""Guests' answers to a booking's or group meeting's calendar invite. TimeIQ is the invite's
organizer, so Accept / Decline / Maybe in the guest's calendar emails an iTIP REPLY to SERVICE_EMAIL."""
from __future__ import annotations

import logging
import re
from datetime import date, datetime, timezone, tzinfo
from email import message_from_bytes
from email.utils import parseaddr
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import String, cast, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import async_session
from app.models.booking import Booking, BookingSeries
from app.models.group_meeting import GroupMeeting
from app.services import push
from app.services.calendar_sync import parse_ics
from app.services.ics_generator import SERVICE_EMAIL

logger = logging.getLogger(__name__)

ANSWERS = ("accepted", "declined", "tentative")
# A real reply is one small event; anyone can mail this address.
MAX_REPLY_BYTES = 256 * 1024
MAX_REPLIES = 60
# Calendar services that mail a guest's own answer from an address of theirs.
SENDS_FOR_GUESTS = ("calendar-notification@google.com", "noreply@email.apple.com")

# Outlook's winmail.dat: the answer is the message class (MS-OXTNEF 2.2.3.4), and our UID sits in
# PidLidGlobalObjectId, after the date of the week it is about if it is one (MS-OXCICAL 2.1.3.1.1.20.26).
TNEF_CLASS = re.compile(rb"IPM\.(?:Microsoft Schedule\.MtgResp|Schedule\.Meeting\.Resp\.)(P|N|A|Pos|Neg|Tent)\0")
TNEF_ANSWERS = {b"P": "accepted", b"N": "declined", b"A": "tentative", b"T": "tentative"}
TNEF_UID = re.compile(bytes.fromhex("040000008200E00074C5B7101A82E008") + rb"(..)(.)(.).{16}(.{4})vCal-Uid\x01\0\0\0", re.S)


def is_reply_recipient(recipients: list[str]) -> bool:
    return any(parseaddr(raw)[1].strip().lower() == SERVICE_EMAIL for raw in recipients or [])


def parse_replies(data: bytes) -> list[dict]:
    """The answers in a METHOD:REPLY calendar, or a METHOD:COUNTER one (Propose New Time is sent as
    Maybe or Decline); empty for anything else."""
    if len(data) > MAX_REPLY_BYTES:
        raise ValueError("too large for a calendar reply")
    if b"METHOD:COUNTER" in data and b"RECURRENCE-ID" not in data:
        # Outlook's proposals name the week they're about only here.
        data = data.replace(b"X-MS-OLK-ORIGINALSTART", b"RECURRENCE-ID")
    cal = parse_ics(data)
    method = str(cal.get("method", "")).upper()
    if method not in ("REPLY", "COUNTER"):
        return []
    out = []
    for event in cal.walk("VEVENT"):
        attendees = event.get("attendee") or []
        stamp = event.get("dtstamp")
        week = event.get("recurrence-id")
        sequence = str(event.get("sequence", ""))
        for person in attendees if isinstance(attendees, list) else [attendees]:
            answer = str(person.params.get("PARTSTAT", "")).lower()
            address = str(person).strip().lower()
            if not address.startswith("mailto:"):
                address = str(person.params.get("EMAIL") or address).lower()  # a CalDAV principal's path
            if answer in ANSWERS:
                out.append({
                    "uid": str(event.get("uid", "")),
                    "email": address.removeprefix("mailto:").strip(),
                    "answer": answer,
                    "sequence": int(sequence) if sequence.isdigit() else None,
                    "at": (_utc(stamp.dt) if stamp else None) or datetime.now(timezone.utc),
                    "week": week.dt if week else None,
                    "counter": method == "COUNTER",
                })
    return out[:MAX_REPLIES]


def parse_winmail(data: bytes, sender: str) -> list[dict]:
    """The answer in a winmail.dat, which doesn't name the attendee: it is the sender's."""
    answer, ids = TNEF_CLASS.search(data), list(TNEF_UID.finditer(data))
    if not answer or not ids:
        return []
    week = None
    for m in ids:
        year = int.from_bytes(m[1], "big")
        if year:
            week = date(year, m[2][0], m[3][0])
    start = ids[0].end()
    uid = data[start:start + int.from_bytes(ids[0][4], "little") - 12].decode("utf-8", "replace")
    return [{"uid": uid, "email": sender, "answer": TNEF_ANSWERS[answer[1][:1]], "sequence": None,
             "at": datetime.now(timezone.utc), "week": week, "counter": False}]


def _utc(value: date) -> datetime | None:
    if not hasattr(value, "hour"):  # a bare date
        return None
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)


def _on_day(start: datetime, week: date, zone: tzinfo) -> bool:
    """Whether a RECURRENCE-ID names the week starting at `start`. Weeks never share a day, and the
    day is right even when the time has no zone or one we can't look up."""
    if hasattr(week, "hour"):
        week = (week.astimezone(zone) if week.tzinfo else week).date()
    return start.astimezone(zone).date() == week


def _mailbox(address: str) -> str:
    local, _, domain = address.partition("@")
    return f"{local.split('+')[0]}@{domain}"


def _invited_as(reply: dict, invited: set[str]) -> str | None:
    """The invited address this answer is for. Everyone invited knows the UID and each other's
    addresses, so with more than one guest an answer must come from the person it is for."""
    who = reply["email"] if reply["email"] in invited else None
    if who is None:  # Outlook names sam@ when sam+work@ was invited
        same = [e for e in invited if _mailbox(e) == _mailbox(reply["email"])]
        who = same[0] if len(same) == 1 else None
    if who and len(invited) > 1 and _mailbox(reply["sender"]) != _mailbox(who):
        logger.info("Ignoring an invite answer sent from another address than the guest's")
        return None
    return who


def _save(row: Booking | GroupMeeting, reply: dict, invited: set[str]) -> str | None:
    """Save one answer on a booking or group meeting. Returns who, if they newly declined an upcoming one."""
    who = _invited_as(reply, invited)
    if who is None:
        return None
    if not getattr(row, "series_id", None) and reply["sequence"] is not None and reply["sequence"] < (row.ical_sequence or 0):
        return None  # an answer to the time before this booking moved
    saved = (row.guest_responses or {}).get(who)
    if saved and datetime.fromisoformat(saved["at"]) >= reply["at"]:
        return None  # redelivered, or overtaken by a newer answer
    row.guest_responses = {**(row.guest_responses or {}), who: {"answer": reply["answer"], "at": reply["at"].isoformat()}}
    if (reply["answer"] == "declined" and (saved or {}).get("answer") != "declined"
            and row.starts_at > datetime.now(timezone.utc)):
        return who
    return None


async def apply_reply(db: AsyncSession, reply: dict) -> tuple[Booking | GroupMeeting, str] | None:
    """Save one answer. Returns the meeting to tell the host about, and who, when someone newly
    declines an upcoming one. The UID is unguessable, and only an invited address can answer."""
    uid = reply["uid"]
    if uid.startswith("group-"):
        meeting = (await db.execute(
            select(GroupMeeting)
            .where("group-" + cast(GroupMeeting.id, String) + "@timeiq.app" == uid, GroupMeeting.status == "booked")
            .with_for_update(of=GroupMeeting)
        )).scalars().first()
        who = _save(meeting, reply, {p.email.lower() for p in meeting.participants}) if meeting else None
        return (meeting, who) if who else None
    bookings = (await db.execute(
        select(Booking, BookingSeries.timezone).outerjoin(BookingSeries, Booking.series_id == BookingSeries.id)
        # Legacy rows have no stored UID: theirs is their own id (see ical_uid_for).
        .where(or_(Booking.ical_uid == uid, BookingSeries.ical_uid == uid,
                   Booking.ical_uid.is_(None) & (cast(Booking.id, String) + "@timeiq.app" == uid)),
               Booking.status == "confirmed")
        .options(selectinload(Booking.host), selectinload(Booking.event_type))
        .order_by(Booking.starts_at).with_for_update(of=Booking)
    )).all()
    declined = None
    for booking, zone in bookings:
        if zone and (reply["counter"] if reply["week"] is None else not _on_day(booking.starts_at, reply["week"], ZoneInfo(zone))):
            continue  # another week, or a new time proposed for one week without saying which
        who = _save(booking, reply, {e.lower() for e in (booking.visitor_email, *(booking.guest_emails or []))})
        if who:
            declined = declined or (booking, who)
    return declined


def _is_winmail(a) -> bool:
    return a.content_type in ("application/ms-tnef", "application/vnd.ms-tnef") or a.filename.lower() == "winmail.dat"


async def process_reply(email_id: str) -> None:
    """Handle mail to SERVICE_EMAIL. Only calendar replies count; the rest is ignored."""
    from app.services import email as mail
    from app.services import email_import as inbound
    from app.services.meeting_agent import sender_address

    def answers(parts):
        return [a for a in parts if inbound._is_ics(a) or _is_winmail(a)]

    try:
        detail, attachments = await inbound.fetch_email(email_id)
        dmarc = (detail.get("authentication") or {}).get("dmarc")
        if dmarc == "fail":
            return
        parts = answers(attachments)
        raw = (detail.get("raw") or {}).get("download_url")
        if not parts and raw:
            # Outlook and Apple send the answer only as an unnamed alternative to the text, which
            # Resend doesn't promise to list as an attachment.
            async with httpx.AsyncClient(timeout=20) as client:
                message = message_from_bytes(await inbound._download_capped(client, raw, inbound.MAX_EMAIL_BYTES))
            parts = answers(
                inbound.Attachment(filename=p.get_filename() or "", content_type=p.get_content_type(),
                                   data=p.get_payload(decode=True) or b"")
                for p in message.walk() if not p.is_multipart()
            )
    except inbound.ImportRejected:
        return
    sender = sender_address(detail)
    replies: list[dict] = []
    for part in parts:
        try:
            replies += parse_winmail(part.data, sender) if _is_winmail(part) else parse_replies(part.data)
        except Exception as exc:  # strangers' files: any shape of broken
            logger.info("Skipping unreadable calendar reply: %s", exc)
    # Google attaches the same reply twice.
    for reply in {(r["uid"], r["email"], r["week"]): r for r in replies}.values():
        # The service's word for whose answer it is counts once DMARC proves it is the service.
        reply["sender"] = reply["email"] if sender in SENDS_FOR_GUESTS and dmarc == "pass" else sender
        async with async_session() as db:
            declined = await apply_reply(db, reply)
            await db.commit()
        if not declined:
            continue
        meeting, who = declined
        if isinstance(meeting, GroupMeeting):
            await mail.send_group_declined(meeting, who, reply["at"])
            await push.group_declined(meeting, who)
        else:
            await mail.send_declined_notice(meeting, meeting.event_type, meeting.host, who, reply["at"])
            await push.booking_event("declined", meeting, meeting.event_type, meeting.host, who=who)
