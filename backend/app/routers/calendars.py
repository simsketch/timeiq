from __future__ import annotations

import uuid

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from icalendar import Calendar
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth import get_current_user
from app.database import get_db
from app.models.cached_event import CachedEvent
from app.models.calendar_source import DEVICE_SOURCE_TYPE, LOCAL_SOURCE_TYPES, CalendarSource
from app.models.user import User
from app.schemas.calendar import (
    CachedEventResponse,
    CalendarSourceCreate,
    CalendarSourceResponse,
    CalendarSourceUpdate,
    DeviceCalendarsUpload,
    TravelTimeUpdate,
)
from app.services.availability import not_device_duplicate, not_own_invite
from app.services.calendar_health import CalendarSyncError, classify, record_failure, record_success
from app.services.calendar_sync import date_fields, fetch_ics, host_zone, store_device_events, sync_calendar_source
from app.tasks import sync_source

router = APIRouter(prefix="/api/calendars", tags=["calendars"])


@router.get("", response_model=list[CalendarSourceResponse])
async def list_calendar_sources(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all calendar sources for the authenticated user."""
    result = await db.execute(
        select(CalendarSource)
        .where(CalendarSource.user_id == user.id)
        .order_by(CalendarSource.created_at.desc())
    )
    return result.scalars().all()


async def _check_ics_link(ics_url: str) -> Calendar:
    """Refuse a link that doesn't return a readable calendar, saying why.
    Returns the downloaded calendar so the first sync needn't fetch it again."""
    try:
        return await fetch_ics(ics_url)
    except CalendarSyncError as err:
        message = err.message
    except Exception as exc:
        message = classify(exc).message
    # Nothing was saved, so there is nothing TimeIQ will retry by itself.
    message = message.replace("It will retry.", "Try again in a moment.").replace("TimeIQ will retry.", "Try again in a moment.")
    raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=message)


async def _sync_in_request(db: AsyncSession, source: CalendarSource, cal: Calendar | None = None) -> None:
    """First sync of a just-saved source, inside the request's transaction."""
    now = datetime.now(timezone.utc)
    try:
        await sync_calendar_source(db, source, ics_calendar=cal)
        record_success(source, now)
    except Exception as exc:
        record_failure(source, classify(exc), now)
    await db.flush()
    await db.refresh(source)


async def _create_ics_calendar(
    payload: CalendarSourceCreate,
    user: User,
    db: AsyncSession,
) -> CalendarSource:
    """Shared logic for creating an ICS calendar source."""
    cal = await _check_ics_link(payload.ics_url)
    source = CalendarSource(
        user_id=user.id,
        type="ics_url",
        name=payload.name,
        ics_url=payload.ics_url.strip(),
        is_active=True,
    )
    db.add(source)
    await db.flush()
    await db.refresh(source)
    await _sync_in_request(db, source, cal)
    return source


async def _get_own_source(db: AsyncSession, user: User, source_id: uuid.UUID) -> CalendarSource:
    source = (
        await db.execute(
            select(CalendarSource).where(CalendarSource.id == source_id, CalendarSource.user_id == user.id)
        )
    ).scalar_one_or_none()
    if source is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Calendar source not found")
    return source


@router.patch("/{source_id}", response_model=CalendarSourceResponse)
async def update_calendar_source(
    source_id: uuid.UUID,
    payload: CalendarSourceUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Rename or recolor a calendar, or replace its ICS link. A new link is checked, then synced."""
    source = await _get_own_source(db, user, source_id)
    if payload.color is not None:
        source.color = payload.color.lower()
    if payload.name is not None:
        source.name = payload.name.strip() or source.name
    if payload.ics_url is not None and payload.ics_url.strip() != (source.ics_url or ""):
        if source.type != "ics_url":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only ICS calendars have a link to replace")
        cal = await _check_ics_link(payload.ics_url)
        source.ics_url = payload.ics_url.strip()
        source.is_active = True
        await _sync_in_request(db, source, cal)
    await db.flush()
    await db.refresh(source)
    return source


@router.post(
    "",
    response_model=CalendarSourceResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_calendar(
    payload: CalendarSourceCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Add a calendar source (accepts POST to /api/calendars)."""
    return await _create_ics_calendar(payload, user, db)


@router.post(
    "/ics",
    response_model=CalendarSourceResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_ics_calendar(
    payload: CalendarSourceCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Add an ICS URL calendar source and immediately sync it (legacy endpoint)."""
    return await _create_ics_calendar(payload, user, db)


@router.put("/device/{device_id}", response_model=CalendarSourceResponse)
async def upload_device_calendars(
    device_id: uuid.UUID,
    payload: DeviceCalendarsUpload,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Replace the events a phone shares with everything it shows now, all or nothing.
    Sending the same upload again changes nothing."""
    if payload.clerk_user_id != user.clerk_id:
        # The phone switched accounts between reading its calendars and sending them.
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="These calendars were read for another account.")
    if payload.connect:
        await db.execute(
            insert(CalendarSource)
            .values(user_id=user.id, type=DEVICE_SOURCE_TYPE, name=payload.name, device_id=device_id)
            .on_conflict_do_nothing(constraint="uq_calendar_sources_user_device")
        )
    # The row lock queues uploads from one phone, and a removal, behind each other.
    source = (
        await db.execute(
            select(CalendarSource)
            .where(CalendarSource.user_id == user.id, CalendarSource.device_id == device_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if source is None:
        # 410, since a missing account also answers 404: the app forgets its choice only on this.
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This phone's calendars were disconnected.")
    await store_device_events(db, source, payload.events)
    record_success(source, source.last_synced_at)
    await db.flush()
    return source


@router.delete("/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_calendar_source(
    source_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove a calendar source and its cached events."""
    result = await db.execute(
        select(CalendarSource).where(
            CalendarSource.id == source_id,
            CalendarSource.user_id == user.id,
        )
    )
    source = result.scalar_one_or_none()
    if source is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Calendar source not found",
        )

    await db.delete(source)
    await db.flush()


@router.get("/cached-events", response_model=list[CachedEventResponse])
async def list_cached_events(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    days: int = Query(default=30, ge=1, le=90),
    start: datetime | None = Query(default=None, description="Range start (ISO); with end, overrides days"),
    end: datetime | None = Query(default=None, description="Range end (ISO)"),
):
    """Cached calendar events for the next N days (default 30), or for start..end."""
    now = datetime.now(timezone.utc)
    if start is not None and end is not None:
        window_start = start if start.tzinfo else start.replace(tzinfo=timezone.utc)
        window_end = end if end.tzinfo else end.replace(tzinfo=timezone.utc)
        if window_end <= window_start or window_end - window_start > timedelta(days=62):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Range must be under 62 days")
    else:
        window_start = now
        window_end = datetime(now.year, now.month, now.day, tzinfo=timezone.utc) + timedelta(days=days)

    result = await db.execute(
        select(CachedEvent)
        .where(
            CachedEvent.user_id == user.id,
            CachedEvent.ends_at > window_start,
            CachedEvent.starts_at < window_end,
            not_own_invite(user.id),  # it's listed as the booking
            not_device_duplicate(user.id),
        )
        .options(selectinload(CachedEvent.calendar_source))
        .order_by(CachedEvent.starts_at.asc())
    )
    events = result.scalars().all()
    tz = host_zone(user.timezone)

    return [
        CachedEventResponse(
            id=e.id,
            calendar_source_id=e.calendar_source_id,
            title=e.title,
            starts_at=e.starts_at,
            ends_at=e.ends_at,
            is_all_day=e.is_all_day,
            **date_fields(e.starts_at, e.ends_at, e.is_all_day, tz),
            source_name=e.calendar_source.name if e.calendar_source else None,
            source_color=e.calendar_source.color if e.calendar_source else None,
            meeting_url=e.meeting_url,
            travel_minutes=e.travel_minutes,
        )
        for e in events
    ]


@router.patch("/cached-events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def set_travel_time(
    event_id: uuid.UUID,
    payload: TravelTimeUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Block travel time before and after an event and its repeats (they share an invite UID)."""
    event = (
        await db.execute(
            select(CachedEvent).where(
                CachedEvent.id == event_id, CachedEvent.user_id == user.id, CachedEvent.is_all_day.is_(False)
            )
        )
    ).scalar_one_or_none()
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This event has changed. Reload the page and try again.")
    same = CachedEvent.ical_uid == event.ical_uid if event.ical_uid else CachedEvent.id == event.id
    result = await db.execute(
        update(CachedEvent)
        .where(CachedEvent.user_id == user.id, same, not_own_invite(user.id))
        .values(travel_minutes=payload.travel_minutes)
        .execution_options(synchronize_session=False)
    )
    if not result.rowcount:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This is a TimeIQ booking. Set the buffer time on its event type instead.",
        )


@router.post("/sync-all")
async def sync_all_calendars(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Trigger a manual sync of all active calendar sources for the user."""
    result = await db.execute(
        select(CalendarSource.id).where(
            CalendarSource.user_id == user.id,
            CalendarSource.is_active.is_(True),
            # Local calendars have no feed; counting them inflated "synced".
            CalendarSource.type.notin_(LOCAL_SOURCE_TYPES),
        )
    )
    outcomes = [await sync_source(sid, force=True) for sid in result.scalars().all()]
    return {"synced": outcomes.count("synced"), "failed": outcomes.count("failed")}


@router.post("/{source_id}/sync", response_model=CalendarSourceResponse)
async def sync_calendar(
    source_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Trigger a manual sync of a calendar source."""
    result = await db.execute(
        select(CalendarSource).where(
            CalendarSource.id == source_id,
            CalendarSource.user_id == user.id,
        )
    )
    source = result.scalar_one_or_none()
    if source is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Calendar source not found",
        )

    if not source.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Calendar source is not active",
        )
    if source.type == DEVICE_SOURCE_TYPE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="These events come from your iPhone or iPad. Open TimeIQ on it to update them.",
        )

    outcome = await sync_source(source.id, force=True)
    await db.refresh(source)
    if outcome == "failed":
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=source.last_sync_error or "Failed to sync calendar",
        )
    return source
