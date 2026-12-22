"""Find a time with several people.

The organizer's free slots in a date window are the candidates. Each
participant either shares their TimeIQ free/busy (computed live from their
calendars and working hours) or ticks the candidates that work for them. No
participant ever sees anyone's events, only how many people can make a slot.
"""
from __future__ import annotations

import asyncio
import secrets
from datetime import datetime, time, timedelta, timezone

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.cached_event import CachedEvent
from app.models.calendar_source import CalendarSource
from app.models.group_meeting import GroupMeeting, GroupMeetingParticipant
from app.models.user import User
from app.services.availability import BOOKING_HORIZON_DAYS, host_zone
from app.services.free_time import free_windows

SLOT_STEP_MINUTES = 30
# Most candidates a meeting offers; longer windows are thinned, not cut short.
MAX_SLOTS = 160
MAX_PARTICIPANTS = 20
MAX_WINDOW_DAYS = 21
# Seconds to spend re-syncing stale calendars before booking or holding a time.
FRESHEN_BUDGET_SECONDS = 8
SOURCE_TYPE = "meetings"
SOURCE_NAME = "TimeIQ group meetings"

Window = tuple[datetime, datetime]


class GroupMeetingError(Exception):
    """A request the meeting can't take; the message is shown to the user."""


def new_token() -> str:
    return secrets.token_urlsafe(24)


async def _windows(db: AsyncSession, user: User, meeting: GroupMeeting, now: datetime, *, default_hours: bool) -> list[Window]:
    """The user's open stretches inside the meeting's window, in UTC.

    The window's dates are the organizer's. They are cut as instants, so
    someone in another zone keeps the hours that fall on a different date of
    their own calendar."""
    org_tz = host_zone(meeting.organizer)
    first = datetime.combine(meeting.window_start, time.min, tzinfo=org_tz)
    last = datetime.combine(meeting.window_end + timedelta(days=1), time.min, tzinfo=org_tz)
    tz = host_zone(user)
    last_day = (last - timedelta(microseconds=1)).astimezone(tz).date()
    days = min((last_day - now.astimezone(tz).date()).days + 1, BOOKING_HORIZON_DAYS)
    if days <= 0:
        return []
    length = timedelta(minutes=meeting.duration_minutes)
    out: list[Window] = []
    for day in await free_windows(
        db, user, days=days, min_minutes=meeting.duration_minutes, now=now, default_hours=default_hours
    ):
        for w in day["windows"]:
            start, end = max(datetime.fromisoformat(w["start"]), first), min(datetime.fromisoformat(w["end"]), last)
            if end - start >= length:
                out.append((start, end))
    return out


def _slots_in(windows: list[Window], minutes: int, tz) -> list[datetime]:
    """Starts on the half-hour grid of ``tz`` (the organizer's clock, which is
    15 minutes off UTC's in zones like Kathmandu) where a meeting of ``minutes`` fits."""
    length = timedelta(minutes=minutes)
    step = timedelta(minutes=SLOT_STEP_MINUTES)
    starts: list[datetime] = []
    for w_start, w_end in windows:
        t = w_start.astimezone(timezone.utc)
        extra = (t.astimezone(tz).minute % SLOT_STEP_MINUTES) * 60 + t.second
        if extra:
            t += timedelta(seconds=SLOT_STEP_MINUTES * 60 - extra)
        t = t.replace(microsecond=0)
        while t + length <= w_end:
            starts.append(t)
            t += step
    return sorted(set(starts))


def _thin(slots: list[datetime], tz, limit: int = MAX_SLOTS) -> list[datetime]:
    """At most ``limit`` of ``slots``, spread over every day they cover.

    Keeps the times on a coarser local grid (hourly, then every 90 minutes,
    and so on) until they fit, plus each day's first time when none of its
    times are on the grid, so no day drops out. A fixed grid keeps offering
    the same times as calendars change, so answers already given still count."""
    if len(slots) <= limit:
        return slots
    by_day: dict = {}
    for s in slots:
        by_day.setdefault(s.astimezone(tz).date(), []).append(s)
    for k in range(2, 24 * 60 // SLOT_STEP_MINUTES + 1):
        span = SLOT_STEP_MINUTES * k
        kept: list[datetime] = []
        for day in by_day.values():
            on_grid = [s for s in day if (s.astimezone(tz).hour * 60 + s.astimezone(tz).minute) % span == 0]
            kept += on_grid or day[:1]
        if len(kept) <= limit:
            return sorted(kept)
    return sorted(day[0] for day in by_day.values())[:limit]


def _fits(start: datetime, minutes: int, windows: list[Window]) -> bool:
    end = start + timedelta(minutes=minutes)
    return any(w_start <= start and end <= w_end for w_start, w_end in windows)


def _allowed(start: datetime, meeting: GroupMeeting, tz) -> bool:
    """The meeting's optional time-of-day and weekday limits, in the organizer's zone."""
    local = start.astimezone(tz)
    if meeting.weekdays and local.weekday() not in meeting.weekdays:
        return False
    begin = local.hour * 60 + local.minute
    if meeting.earliest_minute is not None and begin < meeting.earliest_minute:
        return False
    if meeting.latest_minute is not None and begin + meeting.duration_minutes > meeting.latest_minute:
        return False
    return True


async def _open_slots(db: AsyncSession, meeting: GroupMeeting, now: datetime) -> list[datetime]:
    """Every start the organizer is free for, within the meeting's limits."""
    windows = await _windows(db, meeting.organizer, meeting, now, default_hours=True)
    tz = host_zone(meeting.organizer)
    return [s for s in _slots_in(windows, meeting.duration_minutes, tz) if _allowed(s, meeting, tz)]


async def candidate_slots(db: AsyncSession, meeting: GroupMeeting, now: datetime | None = None) -> list[datetime]:
    """The times on offer: the organizer's open starts, thinned to MAX_SLOTS
    across the whole window."""
    now = now or datetime.now(timezone.utc)
    return _thin(await _open_slots(db, meeting, now), host_zone(meeting.organizer))


def spread(slots: list[datetime], tz, limit: int = 6, per_day: int = 2) -> list[datetime]:
    """A few options to offer in words: at most per_day a day, spaced at least
    three hours apart, starting early on one day and later on the next so the
    list offers a real choice."""
    days: dict = {}
    for s in sorted(slots):
        days.setdefault(s.astimezone(tz).date(), []).append(s)
    picked: list[datetime] = []
    for n, day in enumerate(sorted(days)):
        options = days[day]
        first = options[[0, len(options) // 2, len(options) - 1][n % 3]]
        mine = [first]
        for s in options:
            if len(mine) >= per_day:
                break
            if all(abs((s - m).total_seconds()) >= 3 * 3600 for m in mine):
                mine.append(s)
        picked += sorted(mine)
        if len(picked) >= limit:
            break
    return sorted(picked)[:limit]


def suggest(slots: list[datetime], yes: dict[str, int], tz, limit: int = 3) -> list[datetime]:
    """A short list to lead with (three times, not a wall of slots): the times
    most people can make, spread across days, topped up with other open times."""
    if not slots:
        return []
    best = max(yes.get(iso(s), 0) for s in slots)
    top = [s for s in slots if yes.get(iso(s), 0) == best]
    picked = spread(top, tz, limit=limit, per_day=1)
    # Short windows have fewer days than suggestions: allow more per day.
    for pool, per_day in ((slots, 1), (top, 3), (slots, 3)):
        if len(picked) >= limit:
            break
        picked += [s for s in spread(pool, tz, limit=limit * 2, per_day=per_day) if s not in picked]
    return sorted(picked[:limit])


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


async def participant_answers(
    db: AsyncSession, meeting: GroupMeeting, slots: list[datetime], now: datetime | None = None
) -> dict[str, dict[str, bool | None]]:
    """participant id -> slot ISO -> True (can make it), False (can't) or None (hasn't answered)."""
    now = now or datetime.now(timezone.utc)
    out: dict[str, dict[str, bool | None]] = {}
    for p in meeting.participants:
        answers: dict[str, bool | None] = {}
        if p.uses_calendar and p.user_id:
            user = await db.get(User, p.user_id)
            windows = await _windows(db, user, meeting, now, default_hours=True) if user else []
            for s in slots:
                answers[iso(s)] = _fits(s, meeting.duration_minutes, windows)
        elif p.responded_at:
            picked = set(p.available_starts or [])
            for s in slots:
                answers[iso(s)] = iso(s) in picked
        else:
            for s in slots:
                answers[iso(s)] = None
        out[str(p.id)] = answers
    return out


def rank(slots: list[datetime], answers: dict[str, dict[str, bool | None]]) -> list[dict]:
    """Slots with yes/no/pending counts, best first: most yeses, then fewest
    no's, then earliest."""
    rows = []
    for s in slots:
        key = iso(s)
        votes = [a.get(key) for a in answers.values()]
        rows.append({
            "start": key,
            "yes": sum(v is True for v in votes),
            "no": sum(v is False for v in votes),
            "pending": sum(v is None for v in votes),
        })
    return sorted(rows, key=lambda r: (-r["yes"], r["no"], r["start"]))


def all_answered(meeting: GroupMeeting) -> bool:
    return bool(meeting.participants) and all(p.responded_at for p in meeting.participants)


# ---------------------------------------------------------------------------
# Booking
# ---------------------------------------------------------------------------

async def _meetings_source(db: AsyncSession, user_id) -> CalendarSource:
    source = (
        await db.execute(
            select(CalendarSource).where(CalendarSource.user_id == user_id, CalendarSource.type == SOURCE_TYPE)
        )
    ).scalars().first()
    if source is None:
        source = CalendarSource(user_id=user_id, type=SOURCE_TYPE, name=SOURCE_NAME, is_active=True)
        db.add(source)
        await db.flush()
    return source


async def _freshen(user_ids: list) -> None:
    """Re-sync these users' stale external calendars, all at once and within
    FRESHEN_BUDGET_SECONDS; past that the cached events stand. Syncing makes
    network calls, so callers run this before taking any lock."""
    from app.tasks import freshen_user_calendars

    await asyncio.gather(
        *(freshen_user_calendars(uid, budget_seconds=FRESHEN_BUDGET_SECONDS) for uid in user_ids),
        return_exceptions=True,
    )


async def _lock_meeting(db: AsyncSession, meeting: GroupMeeting) -> None:
    """Take the meeting's row lock until the transaction ends, and reload it
    and its participants, so the decision that follows sees whatever a request
    that got there first committed."""
    await db.flush()
    await db.execute(
        select(GroupMeeting)
        .where(GroupMeeting.id == meeting.id)
        .with_for_update(of=GroupMeeting)
        .execution_options(populate_existing=True)
    )
    await db.execute(
        select(GroupMeetingParticipant)
        .where(GroupMeetingParticipant.meeting_id == meeting.id)
        .execution_options(populate_existing=True)
    )


async def _lock_calendars(db: AsyncSession, user_ids: list) -> None:
    """Take each user's booking lock (the one ordinary bookings use), in a
    stable order so two group bookings sharing people can't deadlock."""
    from app.routers.bookings import lock_host_bookings

    for uid in sorted({str(u) for u in user_ids}):
        await lock_host_bookings(db, uid)


def _calendar_sharers(meeting: GroupMeeting) -> list:
    """The organizer and every participant sharing a TimeIQ calendar."""
    ids = [meeting.organizer_id]
    for p in meeting.participants:
        if p.uses_calendar and p.user_id and p.user_id not in ids:
            ids.append(p.user_id)
    return ids


def calendar_user_ids(meeting: GroupMeeting) -> list:
    """Every TimeIQ account whose calendar gets the booked meeting."""
    ids = [meeting.organizer_id]
    for p in meeting.participants:
        if p.user_id and p.user_id not in ids:
            ids.append(p.user_id)
    return ids


async def book(db: AsyncSession, meeting: GroupMeeting, start: datetime, now: datetime | None = None) -> None:
    """Book ``start``. The final check runs under the meeting's row lock and
    every involved user's booking lock, after re-syncing stale calendars, so
    a double submit, another meeting or an ordinary booking that got the time
    first is refused here instead of double-booking anyone."""
    now = now or datetime.now(timezone.utc)
    if meeting.status != "open":
        raise GroupMeetingError("This meeting is already booked or cancelled.")
    start = start.astimezone(timezone.utc)
    if start <= now:
        raise GroupMeetingError("That time has already passed.")
    await _freshen(_calendar_sharers(meeting))
    await _lock_meeting(db, meeting)
    if meeting.status != "open":
        raise GroupMeetingError("This meeting is already booked or cancelled.")
    await _lock_calendars(db, calendar_user_ids(meeting))
    if start not in await _open_slots(db, meeting, now):
        raise GroupMeetingError("That time is no longer free on your calendar. Pick another.")
    # Everyone sharing a calendar is about to get this event too, so check
    # them under the same locks: another meeting may have taken their time.
    for p in meeting.participants:
        if p.uses_calendar and p.user_id and p.user_id != meeting.organizer_id:
            user = await db.get(User, p.user_id)
            if user and not _fits(start, meeting.duration_minutes, await _windows(db, user, meeting, now, default_hours=True)):
                raise GroupMeetingError(
                    f"That time is no longer free for {p.name or p.email}. Pick another."
                )
    meeting.status = "booked"
    meeting.starts_at = start
    meeting.ends_at = start + timedelta(minutes=meeting.duration_minutes)
    for user_id in calendar_user_ids(meeting):
        source = await _meetings_source(db, user_id)
        db.add(CachedEvent(
            calendar_source_id=source.id,
            user_id=user_id,
            group_meeting_id=meeting.id,
            title=meeting.title,
            starts_at=meeting.starts_at,
            ends_at=meeting.ends_at,
            is_all_day=False,
            external_id=f"group-{meeting.id}",
        ))
    await db.flush()


async def hold(db: AsyncSession, meeting: GroupMeeting, now: datetime | None = None) -> None:
    """Block an accepted time on the organizer's calendar until the other
    side's invite arrives (they send it, so TimeIQ sends none).

    Raises GroupMeetingError if the time is no longer free: like book, it
    re-syncs stale calendars, then re-checks under the organizer's booking
    lock, so a booking or another hold made meanwhile can't overlap it."""
    now = now or datetime.now(timezone.utc)
    if meeting.starts_at <= now:
        raise GroupMeetingError("That time has already passed.")
    await _freshen([meeting.organizer_id])
    await _lock_calendars(db, [meeting.organizer_id])
    organizer = await db.get(User, meeting.organizer_id)
    tz = host_zone(organizer)
    days = (meeting.starts_at.astimezone(tz).date() - now.astimezone(tz).date()).days + 1
    windows = [
        (datetime.fromisoformat(w["start"]), datetime.fromisoformat(w["end"]))
        for d in await free_windows(
            db, organizer, days=max(days, 1), min_minutes=meeting.duration_minutes, now=now, default_hours=True
        )
        for w in d["windows"]
    ]
    if not _fits(meeting.starts_at, meeting.duration_minutes, windows):
        raise GroupMeetingError("That time is no longer free on your calendar.")
    source = await _meetings_source(db, meeting.organizer_id)
    db.add(CachedEvent(
        calendar_source_id=source.id,
        user_id=meeting.organizer_id,
        group_meeting_id=meeting.id,
        title=f"Hold: {meeting.title}",
        starts_at=meeting.starts_at,
        ends_at=meeting.ends_at,
        is_all_day=False,
        external_id=f"group-{meeting.id}",
    ))
    await db.flush()


async def cancel(db: AsyncSession, meeting: GroupMeeting) -> bool:
    """Cancel the meeting. Returns True if it had been booked (invites must be withdrawn).

    Takes the row lock book() takes first, so a booking in flight finishes
    and its calendar events are seen (and removed) here."""
    await _lock_meeting(db, meeting)
    if meeting.status == "cancelled":
        raise GroupMeetingError("This meeting is already cancelled.")
    was_booked = meeting.status == "booked"
    await db.execute(delete(CachedEvent).where(CachedEvent.group_meeting_id == meeting.id))
    meeting.status = "cancelled"
    meeting.ical_sequence = (meeting.ical_sequence or 0) + 1
    await db.flush()
    return was_booked


async def notify_if_all_answered(db: AsyncSession, meeting: GroupMeeting, now: datetime | None = None) -> None:
    """Tell the organizer once, when the last person answers.

    Call after committing the answer. Two last answers can commit at once,
    each with participants loaded before the other's commit, so this reloads
    them under the meeting's row lock and claims the notice before sending:
    the later commit sees every answer, and only one request can claim it."""
    from app.services import email as mail

    now = now or datetime.now(timezone.utc)
    await _lock_meeting(db, meeting)
    if meeting.status != "open" or meeting.all_answered_notified_at or not all_answered(meeting):
        await db.commit()  # releases the row lock
        return
    candidates = await candidate_slots(db, meeting, now)
    ranked = rank(candidates, await participant_answers(db, meeting, candidates, now))
    meeting.all_answered_notified_at = now
    await db.commit()
    mail.send_group_all_answered(meeting, ranked[0] if ranked else None)
