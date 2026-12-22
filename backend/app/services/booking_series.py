"""Weekly series: which weeks exist, and keeping the one repeating invite in step."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.booking import Booking, BookingSeries

MAX_WEEKS = 52


def week_starts(first: datetime, zone: str, weeks: int, interval: int = 1) -> list[datetime]:
    """UTC starts of each week, stepping on the wall clock in `zone` so a 2 PM
    meeting stays at 2 PM after daylight saving changes."""
    local = first.astimezone(ZoneInfo(zone))
    return [(local + timedelta(weeks=interval * i)).astimezone(timezone.utc) for i in range(weeks)]


def all_starts(series: BookingSeries) -> list[datetime]:
    return week_starts(series.first_starts_at, series.timezone, series.count, series.interval_weeks)


def key(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).isoformat()


def live_starts(series: BookingSeries) -> list[datetime]:
    """Weeks still on the invite."""
    gone = set(series.exdates or [])
    return [s for s in all_starts(series) if key(s) not in gone]


async def lock_series(db: AsyncSession, booking: Booking) -> None:
    """Reload the booking's series under a row lock. Call before drop_week, so
    two weeks changed at the same moment each keep their EXDATE."""
    if booking.series_id:
        await db.execute(
            select(BookingSeries).where(BookingSeries.id == booking.series_id)
            .with_for_update().execution_options(populate_existing=True)
        )


def drop_week(booking: Booking) -> None:
    """Take a cancelled or moved week off the series invite (EXDATE, newer SEQUENCE)."""
    series = booking.series
    if series is None:
        return
    if key(booking.starts_at) not in (series.exdates or []):
        series.exdates = [*(series.exdates or []), key(booking.starts_at)]
    series.ical_sequence = (series.ical_sequence or 0) + 1
