"""Push notifications to the host's phones through Expo's push service.

Best effort: a push never breaks the request that triggered it. Tokens Expo
reports as no longer registered (app deleted, notifications revoked) are
dropped so they aren't tried again.

Silent pushes wake the iPhone app in the background to update its widgets and
send the calendars it shares (mobile/lib/background.ts). iOS may delay or drop
them, so nothing may depend on one arriving. They carry no account data."""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import and_, delete, func, or_, select, update

from app.database import async_session
from app.models.booking import Booking
from app.models.cached_event import CachedEvent
from app.models.calendar_source import DEVICE_SOURCE_TYPE, CalendarSource
from app.models.push_device import PushDevice

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def is_expo_token(token: str) -> bool:
    return (token.startswith("ExponentPushToken[") or token.startswith("ExpoPushToken[")) and token.endswith("]")


# Apple: "don't try to send more than two or three per hour"; past that iOS holds them back. Each one keeps a
# phone "busy" for 20 minutes more. Asking for calendars waits until that has run out; a booking may go up to
# two ahead, so the one a guest makes minutes after opening the page still gets through.
SILENT_GAP = timedelta(minutes=20)
BOOKING_AHEAD = 2 * SILENT_GAP
# A phone sharing its calendars is asked for them again once they are this old...
UPLOAD_AFTER = timedelta(hours=2)
# ...until it has stayed quiet this long: signed out, Background App Refresh off, or put away.
GIVE_UP_AFTER = timedelta(days=7)


async def notify(user_id: uuid.UUID, title: str, body: str, data: dict | None = None, *, refresh: bool = False) -> None:
    """Show a notification on the host's phones. `refresh` also wakes the app to update itself, in the same request."""
    try:
        async with async_session() as db:
            tokens = list((await db.execute(select(PushDevice.token).where(PushDevice.user_id == user_id))).scalars())
            messages = [{"to": t, "title": title, "body": body, "sound": "default", "data": data or {}} for t in tokens]
            if refresh:
                messages += await _claim_silent(db, PushDevice.user_id == user_id, BOOKING_AHEAD)
            await _send(db, messages)
    except Exception:
        logger.exception("Push to user %s failed", user_id)


async def refresh_visited_host(user_id: uuid.UUID, stale_after: timedelta) -> None:
    """A guest is looking at this host's times: ask the phones for calendars older than `stale_after`."""
    now = datetime.now(timezone.utc)
    await _refresh(and_(PushDevice.user_id == user_id, _shares_calendars_from(now - GIVE_UP_AFTER, now - stale_after)))


async def refresh_outdated_phones() -> int:
    """Cron: wake phones that a booking has changed for since they last updated, and phones whose
    shared calendars are old. Covers changes that send no notification and those the limit held back."""
    now = datetime.now(timezone.utc)
    since = func.greatest(PushDevice.last_seen_at, PushDevice.silent_sent_at)  # greatest() skips nulls
    booked = select(Booking.id).where(
        Booking.host_user_id == PushDevice.user_id,
        or_(
            Booking.created_at > since,
            Booking.cancelled_at > since,
            and_(Booking.status == "expired", Booking.payment_expires_at > since),
        ),
    ).exists()
    group_meeting = select(CachedEvent.id).where(
        CachedEvent.user_id == PushDevice.user_id, CachedEvent.group_meeting_id.is_not(None), CachedEvent.created_at > since
    ).exists()
    return await _refresh(or_(booked, group_meeting), BOOKING_AHEAD) + await _refresh(and_(
        _shares_calendars_from(now - GIVE_UP_AFTER, now - UPLOAD_AFTER),
        or_(PushDevice.silent_sent_at.is_(None), PushDevice.silent_sent_at < now - UPLOAD_AFTER),
    ))


def _shares_calendars_from(oldest: datetime, newest: datetime):
    """The phone's owner shares calendars from an iPhone, last sent between these times."""
    return select(CalendarSource.id).where(
        CalendarSource.user_id == PushDevice.user_id,
        CalendarSource.type == DEVICE_SOURCE_TYPE,
        CalendarSource.is_active.is_(True),
        CalendarSource.last_synced_at.between(oldest, newest),
    ).exists()


async def _refresh(where, ahead: timedelta = timedelta(0)) -> int:
    try:
        async with async_session() as db:
            messages = await _claim_silent(db, where, ahead)
            await _send(db, messages)
            return len(messages)
    except Exception:
        logger.exception("Silent push failed")
        return 0


async def _claim_silent(db, where, ahead: timedelta) -> list[dict]:
    """Silent pushes for the matching iPhones that are busy for no longer than `ahead`. Claimed in one
    statement and committed before sending, so requests at once can't exceed the limit together."""
    now = datetime.now(timezone.utc)
    tokens = (await db.execute(
        update(PushDevice)
        .where(PushDevice.platform == "ios", func.coalesce(PushDevice.silent_busy_until, now) <= now + ahead, where)
        .values(silent_sent_at=now, silent_busy_until=func.greatest(PushDevice.silent_busy_until, now) + SILENT_GAP)
        .returning(PushDevice.token)
        .execution_options(synchronize_session=False)
    )).scalars().all()
    await db.commit()
    # "normal" is APNs priority 5, the only one Apple allows for a push that shows nothing.
    return [{"to": t, "contentAvailable": True, "priority": "normal", "data": {"kind": "refresh"}} for t in tokens]


async def _send(db, messages: list[dict]) -> None:
    gone = []
    async with httpx.AsyncClient(timeout=4) as client:
        for start in range(0, len(messages), 100):  # Expo's limit per request
            batch = messages[start:start + 100]
            resp = await client.post(EXPO_PUSH_URL, json=batch, headers={"Accept": "application/json"})
            tickets = resp.json().get("data", []) if resp.status_code == 200 else []
            gone += [
                message["to"] for message, ticket in zip(batch, tickets)
                if ticket.get("status") == "error" and (ticket.get("details") or {}).get("error") == "DeviceNotRegistered"
            ]
    if gone:
        await db.execute(delete(PushDevice).where(PushDevice.token.in_(gone)))
        await db.commit()


def _when(at: datetime, host) -> str:
    try:
        zone = ZoneInfo(host.timezone or "UTC")
    except Exception:
        zone = ZoneInfo("UTC")
    local = at.astimezone(zone)
    return local.strftime("%a %b %-d, %-I:%M %p")


async def booking_event(kind: str, booking, event_type, host, who: str | None = None, proposed: tuple | None = None) -> None:
    """kind is "booked", "rescheduled", "cancelled", or "declined" or "proposed" (by the invited address `who`)."""
    titles = {"booked": "New booking", "rescheduled": "Booking moved", "cancelled": "Booking cancelled", "declined": "Invite declined",
              "proposed": "New time suggested"}
    name = who if who and who != booking.visitor_email.lower() else booking.visitor_name
    body = f"{name} · {getattr(booking, 'title', None) or event_type.name} · {_when(proposed[0] if proposed else booking.starts_at, host)}"
    await notify(host.id, titles[kind], body, {"booking_id": str(booking.id), "kind": kind}, refresh=kind not in ("declined", "proposed"))


async def group_answer(meeting, who: str, proposed: tuple | None = None) -> None:
    """`path` rather than an id of its own: apps already installed open it."""
    name = next((p.name for p in meeting.participants if p.email.lower() == who and p.name), who)
    await notify(meeting.organizer_id, "New time suggested" if proposed else "Invite declined",
                 f"{name} · {meeting.title} · {_when(proposed[0] if proposed else meeting.starts_at, meeting.organizer)}",
                 {"path": f"/meeting/{meeting.id}", "kind": "declined"})
