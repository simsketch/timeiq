from __future__ import annotations

import asyncio
import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models.availability_rule import AvailabilityRule
from app.models.booking import Booking
from app.models.event_type import EventType
from app.models.user import User, handle_is
from app.schemas.availability import (
    AvailabilityRuleBulkUpdate,
    AvailabilityRuleResponse,
    AvailableSlot,
)
from app.services import billing, push
from app.services.booking_lock import lock_host_bookings
from app.services.availability import BOOKING_HORIZON_DAYS, get_available_slots, host_zone
from app.services.free_time import free_windows
from app.tasks import STALE_AFTER, freshen_user_calendars
from app.services.booking_payments import expire_holds, require_payments

router = APIRouter(tags=["availability"])


@router.get(
    "/api/availability-rules",
    response_model=list[AvailabilityRuleResponse],
)
async def list_availability_rules(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all availability rules for the authenticated user."""
    result = await db.execute(
        select(AvailabilityRule)
        .where(AvailabilityRule.user_id == user.id)
        .order_by(AvailabilityRule.day_of_week)
    )
    return result.scalars().all()


@router.put(
    "/api/availability-rules",
    response_model=list[AvailabilityRuleResponse],
)
async def bulk_update_availability_rules(
    payload: AvailabilityRuleBulkUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Replace all availability rules for the authenticated user.
    Deletes existing rules and creates new ones from the payload.
    """
    # Validate: no duplicate days
    days = [r.day_of_week for r in payload.rules]
    if len(days) != len(set(days)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Duplicate day_of_week values are not allowed",
        )

    # Validate: start_time < end_time for each rule
    for rule in payload.rules:
        if rule.start_time >= rule.end_time:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"start_time must be before end_time for day {rule.day_of_week}",
            )

    # One save at a time per user: two overlapping replaces would both insert
    # the same days and one would fail on the unique constraint.
    await lock_host_bookings(db, user.id)

    # Delete existing rules
    await db.execute(
        delete(AvailabilityRule).where(AvailabilityRule.user_id == user.id)
    )

    # Create new rules
    new_rules = []
    for rule_data in payload.rules:
        rule = AvailabilityRule(
            user_id=user.id,
            day_of_week=rule_data.day_of_week,
            start_time=rule_data.start_time,
            end_time=rule_data.end_time,
            is_active=rule_data.is_active,
        )
        db.add(rule)
        new_rules.append(rule)

    await db.flush()
    for rule in new_rules:
        await db.refresh(rule)

    return new_rules


def _parse_date(date_str: str) -> date:
    try:
        return date.fromisoformat(date_str)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid date format. Use YYYY-MM-DD.",
        )


# Declared before the /{username}/{event_slug}/slots route below, which would
# otherwise match /bookings/{id}/slots with username "bookings".
@router.get(
    "/api/public/bookings/{booking_id}/slots",
    response_model=list[AvailableSlot],
)
async def get_reschedule_slots(
    booking_id: uuid.UUID,
    date_str: str = Query(..., alias="date", description="Date in YYYY-MM-DD format"),
    token: str = Query(..., description="Cancellation token"),
    db: AsyncSession = Depends(get_db),
):
    """
    Public endpoint: slots a guest can move their booking to. Same shape as the
    event type's slots, but the booking's own time and its place in the daily
    cap don't count against it, matching what the reschedule endpoint accepts.
    """
    booking = (
        await db.execute(
            select(Booking).where(Booking.id == booking_id, Booking.cancel_token == token)
        )
    ).scalar_one_or_none()
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found or invalid token",
        )
    if booking.status != "confirmed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only confirmed bookings can be rescheduled",
        )
    event_type = await db.get(EventType, booking.event_type_id)
    host = await db.get(User, booking.host_user_id)
    if event_type is None or host is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event type not found",
        )

    target_date = _parse_date(date_str)
    await expire_holds(db, host.id)
    slots = await get_available_slots(
        db, host, event_type, target_date, exclude_booking_id=booking.id,
        length=booking.ends_at - booking.starts_at,
    )
    return [AvailableSlot(start=s) for s in slots]


@router.get(
    "/api/public/{username}/{event_slug}/slots",
    response_model=list[AvailableSlot],
)
async def get_public_slots(
    username: str,
    event_slug: str,
    date_str: str = Query(..., alias="date", description="Date in YYYY-MM-DD format"),
    db: AsyncSession = Depends(get_db),
):
    """
    Public endpoint: Get available time slots for a specific user's event type on a given date.
    """
    # Look up the host user
    result = await db.execute(
        select(User).where(handle_is(username))
    )
    host = result.scalar_one_or_none()
    if host is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Look up the event type
    result = await db.execute(
        select(EventType).where(
            and_(
                EventType.user_id == host.id,
                EventType.slug == event_slug,
                EventType.is_active.is_(True),
            )
        )
    )
    event_type = result.scalar_one_or_none()
    if event_type is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event type not found",
        )

    # Parse the date
    try:
        target_date = date.fromisoformat(date_str)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid date format. Use YYYY-MM-DD.",
        )

    require_payments(host, event_type)
    if await billing.free_meetings_left(db, host) == 0:
        return []  # free meetings used and no plan: the link takes no bookings
    await expire_holds(db, host.id)
    slots = await get_available_slots(db, host, event_type, target_date)
    return [AvailableSlot(start=s) for s in slots]


@router.post("/api/public/{username}/calendars/refresh")
async def refresh_public_calendars(username: str, db: AsyncSession = Depends(get_db)):
    """Re-sync the host's stale calendars. The booking page calls this on load
    and refetches slots when it reports a refresh."""
    host = (await db.execute(select(User).where(handle_is(username)))).scalar_one_or_none()
    if host is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    # Calendars on the host's iPhone can only be asked for: what it sends back counts from then on.
    synced, _ = await asyncio.gather(
        freshen_user_calendars(host.id, budget_seconds=20), push.refresh_visited_host(host.id, STALE_AFTER)
    )
    return {"refreshed": synced > 0}


@router.get("/api/debug/slots")
async def debug_slots(
    date_str: str = Query(..., alias="date", description="Date in YYYY-MM-DD format"),
    event_type_id: uuid.UUID = Query(..., alias="event_type_id"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Debug endpoint: shows full slot calculation diagnostics including
    candidates, busy intervals, and rejection reasons.
    """
    result = await db.execute(
        select(EventType).where(
            and_(
                EventType.id == event_type_id,
                EventType.user_id == user.id,
            )
        )
    )
    event_type = result.scalar_one_or_none()
    if event_type is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event type not found",
        )

    try:
        target_date = date.fromisoformat(date_str)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid date format. Use YYYY-MM-DD.",
        )

    return await get_available_slots(db, user, event_type, target_date, debug=True)


@router.get("/api/availability/summary")
async def availability_summary(
    days: int = Query(7, ge=1, le=31),
    min_minutes: int = Query(30, ge=15, le=480),
    start_date: date | None = Query(None),
    end_date: date | None = Query(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Open windows for upcoming days or an inclusive custom date range."""
    now = datetime.now(timezone.utc)
    today = now.astimezone(host_zone(user)).date()
    if start_date is not None or end_date is not None:
        if start_date is None or end_date is None:
            raise HTTPException(status_code=422, detail="Choose both a start date and an end date.")
        days = (end_date - start_date).days + 1
        if not 1 <= days <= 31:
            raise HTTPException(status_code=422, detail="Choose a date range of 1 to 31 days, including both dates.")
        if start_date < today or end_date > today + timedelta(days=BOOKING_HORIZON_DAYS):
            raise HTTPException(status_code=422, detail="Choose dates within the next 90 days.")
    # Pick up events added since the last sync; past the budget, cached events stand.
    await freshen_user_calendars(user.id, budget_seconds=4.0)
    return {
        "timezone": str(host_zone(user)),
        "username": user.username,
        "days": await free_windows(db, user, days=days, min_minutes=min_minutes, now=now, start_date=start_date),
    }
