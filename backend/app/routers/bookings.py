from __future__ import annotations

import hashlib
import hmac
import ipaddress
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
import stripe
from sqlalchemy import and_, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from app.auth import get_current_user, get_current_user_unrestricted
from app.config import settings
from app.database import get_db
from app.models.booking import Booking, BookingSeries
from app.models.event_type import EventType
from app.models.user import User, handle_is
from app.schemas.booking import (
    BookingCreate, BookingPublicResponse, BookingResponse, HostBookingCreate, HostReschedule, HostSeriesCreate, SeriesResponse,
)
from app.services.availability import (
    booking_window_error,
    find_conflicts,
    freshen_host_calendars,
    is_bookable,
)
from app.services.email import send_booking_confirmation, send_cancellation_notice
from app.services.ics_generator import ical_uid_for
from app.services.booking_series import drop_week, live_starts, lock_series, week_starts
from app.services import billing
from app.services.email_aliases import count_invites
from app.services import booking_payments as payments
from app.services import push
from app.services.booking_lock import lock_host_bookings


def require_visitor_fields(event_type: EventType, payload) -> None:
    """Enforce the event type's required visitor fields, which the form only hints at."""
    required = {
        "visitor_phone": ("phone number", event_type.require_phone),
        "visitor_company": ("company", event_type.require_company),
        "visitor_url": ("website", event_type.require_url),
    }
    for field, (label, needed) in required.items():
        if needed and not (getattr(payload, field, None) or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"A {label} is required for this booking",
            )


# Per hour. The visitor's email is caller-supplied, so a fresh address per
# request gets past its limit; these hold regardless of the address given.
MAX_BOOKINGS_PER_SOURCE = 10
MAX_BOOKINGS_PER_HOST = 30
# Bookings in one answer: more than most hosts ever have, and small enough for the 4.5 MB a Vercel response may be.
MAX_BOOKINGS_LISTED = 2000


def source_ip_hash(request: Request | None) -> str | None:
    """A keyed hash of the ASGI peer address (never a caller-supplied
    forwarding header), so the limit doesn't store raw addresses. Loopback
    (local dev, tests) has no source limit rather than one shared by all."""
    host = request.client.host if request is not None and request.client else None
    try:
        if not host or ipaddress.ip_address(host).is_loopback:
            return None
    except ValueError:
        pass
    key = (settings.CRON_SECRET or settings.CLERK_SECRET_KEY or "timeiq").encode()
    return hmac.new(key, host.encode(), hashlib.sha256).hexdigest()


async def limit_booking_sources(db: AsyncSession, host: User, ip_hash: str | None) -> None:
    """Cap public bookings per network source (across hosts) and per host.
    Run under the host lock; the source lock covers other hosts' requests."""
    since = datetime.now(timezone.utc) - timedelta(hours=1)
    for_host = await db.scalar(select(func.count(Booking.id)).where(
        Booking.host_user_id == host.id, Booking.created_at > since,
    ))
    if (for_host or 0) >= MAX_BOOKINGS_PER_HOST:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="This calendar is taking a lot of bookings right now. Try again in an hour.",
        )
    if ip_hash is None:
        return
    await db.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"timeiq-booking-source:{ip_hash}"},
    )
    from_source = await db.scalar(select(func.count(Booking.id)).where(
        Booking.source_ip_hash == ip_hash, Booking.created_at > since,
    ))
    if (from_source or 0) >= MAX_BOOKINGS_PER_SOURCE:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many bookings from your network in the past hour. Try again in an hour.",
        )


async def limit_booking_emails(db: AsyncSession, host: User, payload: BookingCreate) -> None:
    """Run under the host lock so concurrent requests share the same quota."""
    recent = await db.scalar(
        select(func.count(Booking.id)).where(
            Booking.host_user_id == host.id,
            func.lower(Booking.visitor_email) == str(payload.visitor_email).lower(),
            Booking.created_at > datetime.now(timezone.utc) - timedelta(hours=1),
        )
    )
    if (recent or 0) >= 5:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many bookings for this email in the past hour. Try again in an hour.",
        )


def _requested_window(payload: BookingCreate, event_type: EventType) -> tuple[datetime, datetime]:
    """The requested start and end in UTC, after the checks that need no database.
    The end is start + duration in elapsed time, matching the offered slots."""
    starts_at = payload.starts_at
    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=timezone.utc)
    starts_at = starts_at.astimezone(timezone.utc)

    error = booking_window_error(event_type, starts_at, datetime.now(timezone.utc))
    if error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=error,
        )
    require_visitor_fields(event_type, payload)
    return starts_at, starts_at + timedelta(minutes=event_type.duration_minutes)


def _booking_from_payload(payload: BookingCreate, event_type: EventType, host: User, starts_at: datetime, ends_at: datetime, **extra) -> Booking:
    return Booking(
        event_type_id=event_type.id,
        host_user_id=host.id,
        visitor_name=payload.visitor_name,
        visitor_email=payload.visitor_email,
        visitor_notes=payload.visitor_notes,
        visitor_phone=payload.visitor_phone,
        visitor_company=payload.visitor_company,
        visitor_url=payload.visitor_url,
        starts_at=starts_at,
        ends_at=ends_at,
        timezone=payload.timezone,
        status="confirmed",
        cancel_token=secrets.token_urlsafe(32),
        **extra,
    )


_cancel = payments.mark_cancelled


router = APIRouter(tags=["bookings"])



# A host can book or move a meeting to a start up to this far in the past (they're running a bit late).
HOST_GRACE = timedelta(minutes=10)

@router.get("/api/bookings", response_model=list[BookingResponse])
async def list_bookings(
    status_filter: str | None = Query(
        default=None, alias="status", description="Filter by status"
    ),
    limit: int | None = Query(default=None, ge=1, description="Only this many, those with the latest start times"),
    offset: int = Query(default=0, ge=0, description="Skip this many of the latest start times first"),
    user: User = Depends(get_current_user_unrestricted),
    db: AsyncSession = Depends(get_db),
):
    """The host's bookings, earliest first. A list too long for one answer keeps the latest start times,
    so what is left out is the oldest history; `limit` and `offset` page back to it."""
    query = (
        select(Booking)
        .where(Booking.host_user_id == user.id)
        .order_by(Booking.starts_at.desc(), Booking.id.desc())
        .limit(min(limit or MAX_BOOKINGS_LISTED, MAX_BOOKINGS_LISTED))
        .offset(offset)
    )
    if status_filter:
        query = query.where(Booking.status == status_filter)

    result = await db.execute(query)
    return result.scalars().all()[::-1]


@router.post("/api/bookings", response_model=BookingResponse, status_code=status.HTTP_201_CREATED)
async def create_booking_as_host(
    payload: HostBookingCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Book a meeting by hand. The host can pick any future time, outside their
    availability or booking window; overlaps are refused unless allow_conflict.
    No payment is taken. The guest gets the usual confirmation and invite."""
    event_type = (await db.execute(
        select(EventType).where(EventType.id == payload.event_type_id, EventType.user_id == user.id)
    )).scalar_one_or_none()
    if event_type is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event type not found")

    starts_at = payload.starts_at
    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=timezone.utc)
    starts_at = starts_at.astimezone(timezone.utc)
    if starts_at < datetime.now(timezone.utc) - HOST_GRACE:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Pick a time that hasn't passed yet")
    ends_at = starts_at + timedelta(minutes=payload.duration_minutes or event_type.duration_minutes)

    # Sync calendars first: it can take seconds and must not hold the lock.
    await freshen_host_calendars(user)
    await lock_host_bookings(db, user.id)
    if not await billing.has_access(db, user):  # again under the lock: parallel requests all passed the first check
        raise HTTPException(status_code=status.HTTP_402_PAYMENT_REQUIRED, detail="subscription_required")
    if not payload.allow_conflict:
        conflicts = await find_conflicts(db, user, starts_at, ends_at)
        if conflicts:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This time overlaps: " + ", ".join(conflicts[:3]) + (f" and {len(conflicts) - 3} more" if len(conflicts) > 3 else ""),
            )

    guests = list(dict.fromkeys(str(e) for e in payload.guest_emails if str(e).lower() != str(payload.visitor_email).lower()))
    await count_invites(db, user, 1 + len(guests))
    booking_id = uuid.uuid4()
    booking = Booking(
        id=booking_id,
        event_type_id=event_type.id,
        host_user_id=user.id,
        title=(payload.title or "").strip() or None,
        visitor_name=payload.visitor_name,
        visitor_email=payload.visitor_email,
        visitor_notes=payload.visitor_notes,
        guest_emails=guests,
        starts_at=starts_at,
        ends_at=ends_at,
        timezone=payload.timezone,
        status="confirmed",
        cancel_token=secrets.token_urlsafe(32),
        ical_uid=f"{booking_id}@timeiq.app",
        ical_sequence=0,
    )
    db.add(booking)
    await db.flush()
    await db.refresh(booking)
    await db.commit()
    await send_booking_confirmation(booking, event_type, user, by_host=True)
    await billing.note_meeting_booked(db, user)
    return booking


@router.post("/api/bookings/series", response_model=SeriesResponse, status_code=status.HTTP_201_CREATED)
async def create_series_as_host(
    payload: HostSeriesCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Book a weekly meeting: one repeating invite for everyone, one booking per week.
    Weeks that clash with the host's calendar are left off (and listed) unless
    allow_conflict; if every week clashes, nothing is booked."""
    event_type = (await db.execute(
        select(EventType).where(EventType.id == payload.event_type_id, EventType.user_id == user.id)
    )).scalar_one_or_none()
    if event_type is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event type not found")
    first = payload.starts_at if payload.starts_at.tzinfo else payload.starts_at.replace(tzinfo=timezone.utc)
    if first < datetime.now(timezone.utc) - HOST_GRACE:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Pick a time that hasn't passed yet")
    length = timedelta(minutes=payload.duration_minutes or event_type.duration_minutes)
    starts = week_starts(first, payload.timezone, payload.weeks, payload.interval_weeks)

    await freshen_host_calendars(user)
    await lock_host_bookings(db, user.id)
    if not await billing.has_access(db, user):  # again under the lock: parallel requests all passed the first check
        raise HTTPException(status_code=status.HTTP_402_PAYMENT_REQUIRED, detail="subscription_required")
    skipped = []
    if not payload.allow_conflict:
        for start in starts:
            if conflicts := await find_conflicts(db, user, start, start + length):
                skipped.append({"starts_at": start, "conflicts": conflicts[:3]})
    if len(skipped) == len(starts):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Every week overlaps your calendar, starting with: " + ", ".join(skipped[0]["conflicts"]))

    series_id = uuid.uuid4()
    series = BookingSeries(
        id=series_id, host_user_id=user.id, ical_uid=f"{series_id}@timeiq.app", timezone=payload.timezone,
        first_starts_at=starts[0], duration_minutes=int(length.total_seconds() // 60),
        interval_weeks=payload.interval_weeks, count=payload.weeks,
        exdates=[s["starts_at"].isoformat() for s in skipped],
    )
    db.add(series)
    guests = list(dict.fromkeys(str(e) for e in payload.guest_emails if str(e).lower() != str(payload.visitor_email).lower()))
    await count_invites(db, user, 1 + len(guests))
    bookings = [Booking(
        event_type_id=event_type.id, host_user_id=user.id, series=series, title=(payload.title or "").strip() or None,
        visitor_name=payload.visitor_name, visitor_email=payload.visitor_email, visitor_notes=payload.visitor_notes,
        guest_emails=guests, starts_at=start, ends_at=start + length, timezone=payload.timezone,
        status="confirmed", cancel_token=secrets.token_urlsafe(32), ical_uid=series.ical_uid, ical_sequence=0,
    ) for start in live_starts(series)]
    db.add_all(bookings)
    await db.commit()
    # One email each way: the first week's confirmation carries the series invite.
    await send_booking_confirmation(bookings[0], event_type, user, by_host=True)
    await billing.note_meeting_booked(db, user)
    return {"series_id": series_id, "bookings": bookings, "skipped": skipped}


@router.post("/api/bookings/{booking_id}/cancel-series", response_model=list[BookingResponse])
async def cancel_series_as_host(
    booking_id: uuid.UUID,
    user: User = Depends(get_current_user_unrestricted),
    db: AsyncSession = Depends(get_db),
):
    """End the weekly meeting a booking belongs to: every upcoming week is cancelled.
    Weeks already held stay on guests' calendars; with none held the invite is withdrawn."""
    await lock_host_bookings(db, user.id)
    booking = (await db.execute(
        select(Booking).where(Booking.id == booking_id, Booking.host_user_id == user.id)
    )).scalar_one_or_none()
    if booking is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
    series = booking.series
    if series is None or series.ended_at:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This booking isn't part of a weekly meeting that's still on")
    now = datetime.now(timezone.utc)
    upcoming = (await db.execute(
        select(Booking).where(Booking.series_id == series.id, Booking.status == "confirmed", Booking.starts_at > now)
        .order_by(Booking.starts_at).with_for_update()
    )).scalars().all()
    if not upcoming:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="There are no upcoming weeks to cancel")
    held = [s for s in live_starts(series) if s <= now]
    starts = week_starts(series.first_starts_at, series.timezone, series.count, series.interval_weeks)
    if held:
        series.count = starts.index(held[-1]) + 1  # the invite ends after the last week that happened
    else:
        series.exdates = [s.isoformat() for s in starts]  # nothing left: the invite becomes a CANCEL
    series.ended_at = now
    series.ical_sequence = (series.ical_sequence or 0) + 1
    for week in upcoming:
        week.status, week.cancelled_at = "cancelled", now
        week.ical_sequence = (week.ical_sequence or 0) + 1
    await db.commit()
    event_type = (await db.execute(select(EventType).where(EventType.id == upcoming[0].event_type_id))).scalar_one_or_none()
    if event_type:
        await send_cancellation_notice(upcoming[0], event_type, user)
    return upcoming


@router.post("/api/bookings/{booking_id}/reschedule", response_model=BookingResponse, status_code=status.HTTP_201_CREATED)
async def reschedule_booking_as_host(
    booking_id: uuid.UUID,
    payload: HostReschedule,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Move a booking to a new start, e.g. by dragging it on the calendar. Like a
    host booking, any future time is allowed and overlaps need allow_conflict.
    The new booking keeps the invite's UID with a higher SEQUENCE, so guests'
    calendars move the event."""
    starts_at = payload.starts_at
    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=timezone.utc)
    starts_at = starts_at.astimezone(timezone.utc)
    if starts_at < datetime.now(timezone.utc) - HOST_GRACE:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Pick a time that hasn't passed yet")

    await freshen_host_calendars(user)
    await lock_host_bookings(db, user.id)
    old = (await db.execute(
        select(Booking)
        .where(Booking.id == booking_id, Booking.host_user_id == user.id)
        .with_for_update()
    )).scalar_one_or_none()
    if old is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
    if old.status != "confirmed":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only confirmed bookings can be moved")
    if old.starts_at <= datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This booking has already started and can't be moved")
    event_type = (await db.execute(select(EventType).where(EventType.id == old.event_type_id))).scalar_one_or_none()
    if event_type is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event type not found")

    ends_at = starts_at + (old.ends_at - old.starts_at)
    if not payload.allow_conflict:
        conflicts = await find_conflicts(db, user, starts_at, ends_at, exclude_booking_id=old.id)
        if conflicts:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This time overlaps: " + ", ".join(conflicts[:3]) + (f" and {len(conflicts) - 3} more" if len(conflicts) > 3 else ""),
            )

    old.status = "rescheduled" if old.price_cents is not None else "cancelled"
    old.cancelled_at = datetime.now(timezone.utc)
    await lock_series(db, old)
    drop_week(old)

    from app.services.booking_agent import confirmation_id

    new_id = uuid.uuid4()
    new = Booking(
        id=new_id,
        event_type_id=old.event_type_id,
        host_user_id=user.id,
        title=old.title,
        visitor_name=old.visitor_name,
        visitor_email=old.visitor_email,
        visitor_notes=old.visitor_notes,
        visitor_phone=old.visitor_phone,
        visitor_company=old.visitor_company,
        visitor_url=old.visitor_url,
        guest_emails=list(old.guest_emails or []),
        starts_at=starts_at,
        ends_at=ends_at,
        timezone=old.timezone,
        status="confirmed",
        cancel_token=secrets.token_urlsafe(32),
        rescheduled_from_id=old.id,
        # A moved series week leaves the series and becomes its own meeting with its own invite.
        ical_uid=f"{new_id}@timeiq.app" if old.series_id else ical_uid_for(old),
        ical_sequence=0 if old.series_id else (old.ical_sequence or 0) + 1,
        price_cents=old.price_cents,
        currency=old.currency,
        stripe_connect_account_id=old.stripe_connect_account_id,
        stripe_payment_intent_id=old.stripe_payment_intent_id,
        stripe_refund_id=old.stripe_refund_id,
        refund_status=old.refund_status,
        email_thread_ids=[*(old.email_thread_ids or []), confirmation_id(old, "host"), confirmation_id(old, "guest")][-100:],
    )
    db.add(new)
    await db.flush()
    await db.refresh(new)
    await db.commit()
    if old.series_id:
        await send_cancellation_notice(old, event_type, user)  # the series invite, minus this week
    await send_booking_confirmation(new, event_type, user, by_host=True)
    return new


@router.patch("/api/bookings/{booking_id}", response_model=BookingResponse)
async def cancel_booking_as_host(
    booking_id: uuid.UUID,
    user: User = Depends(get_current_user_unrestricted),
    db: AsyncSession = Depends(get_db),
):
    """Cancel a booking as the host."""
    result = await db.execute(
        select(Booking)
        .where(
            Booking.id == booking_id,
            Booking.host_user_id == user.id,
        )
        .with_for_update()
    )
    booking = result.scalar_one_or_none()
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found",
        )

    if booking.status not in ("confirmed", "pending_payment"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Booking is already cancelled",
        )

    was_confirmed = booking.status == "confirmed"
    await payments.cancel_payment(booking, as_host=True)
    await lock_series(db, booking)
    _cancel(booking)
    await db.flush()
    await db.refresh(booking)

    # Load event type for email
    et_result = await db.execute(
        select(EventType).where(EventType.id == booking.event_type_id)
    )
    event_type = et_result.scalar_one_or_none()
    await db.commit()
    if event_type and was_confirmed:
        await send_cancellation_notice(booking, event_type, user)

    return booking


@router.post(
    "/api/public/{username}/{event_slug}/book",
    response_model=BookingPublicResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_public_booking(
    username: str,
    event_slug: str,
    payload: BookingCreate,
    db: AsyncSession = Depends(get_db),
    request: Request = None,  # FastAPI injects it; None when called in-process
):
    """
    Public endpoint: Create a booking for a host's event type.
    No authentication required.
    """
    # Look up the host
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

    starts_at, ends_at = _requested_window(payload, event_type)
    payments.require_payments(host, event_type)
    if event_type.price_cents is not None:
        try:
            await payments.refresh_account(host)
        except stripe.StripeError:
            raise HTTPException(status_code=502, detail="Stripe could not check the host's account. Try booking again shortly.")
        payments.require_payments(host, event_type)

    # Sync calendars first: it can take seconds and must not hold the lock.
    await freshen_host_calendars(host)
    await payments.expire_holds(db, host.id)
    await payments.limit_booking_emails(db, payload.visitor_email)
    await lock_host_bookings(db, host.id)
    starts_at, ends_at = _requested_window(payload, event_type)
    await limit_booking_emails(db, host, payload)
    left = await billing.free_meetings_left(db, host)
    if left is not None:  # an open checkout uses a free meeting once it's paid
        left -= await db.scalar(select(func.count(Booking.id)).where(
            Booking.host_user_id == host.id, Booking.status == "pending_payment",
        )) or 0
    if left is not None and left <= 0:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This calendar isn't taking new bookings right now.",
        )
    ip_hash = source_ip_hash(request)
    await limit_booking_sources(db, host, ip_hash)
    if not await is_bookable(db, host, event_type, starts_at, freshen=False):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This time slot is no longer available",
        )

    booking_id = uuid.uuid4()
    booking = _booking_from_payload(
        payload, event_type, host, starts_at, ends_at,
        id=booking_id,
        ical_uid=f"{booking_id}@timeiq.app",
        ical_sequence=0,
        source_ip_hash=ip_hash,
    )
    db.add(booking)
    if event_type.price_cents is not None:
        try:
            await payments.create_checkout(booking, event_type, host)
        except stripe.StripeError:
            raise HTTPException(status_code=502, detail="Stripe could not start checkout. Try booking again shortly.")
    await db.flush()
    await db.refresh(booking)
    # Commit (releasing the host lock) before mail goes out, so a guest is never
    # told about a booking that then fails to save.
    await db.commit()

    # Send confirmation emails synchronously (serverless has no background tasks)
    if booking.status == "confirmed":
        await send_booking_confirmation(booking, event_type, host)
        await push.booking_event("booked", booking, event_type, host)
        await billing.note_meeting_booked(db, host)

    return booking


@router.get("/api/public/bookings/{booking_id}")
async def get_booking_for_reschedule(
    booking_id: uuid.UUID,
    token: str = Query(..., description="Cancellation token"),
    db: AsyncSession = Depends(get_db),
):
    """Public endpoint: Get booking details for rescheduling."""
    result = await db.execute(
        select(Booking).where(
            Booking.id == booking_id,
            Booking.cancel_token == token,
        )
    )
    booking = result.scalar_one_or_none()
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found",
        )

    # Load event type and host to build the reschedule URL info
    et_result = await db.execute(
        select(EventType).where(EventType.id == booking.event_type_id)
    )
    event_type = et_result.scalar_one_or_none()
    host_result = await db.execute(
        select(User).where(User.id == booking.host_user_id)
    )
    host = host_result.scalar_one_or_none()

    return {
        "id": str(booking.id),
        "visitor_name": booking.visitor_name,
        "visitor_email": booking.visitor_email,
        "visitor_notes": booking.visitor_notes,
        "visitor_phone": booking.visitor_phone,
        "visitor_company": booking.visitor_company,
        "visitor_url": booking.visitor_url,
        "starts_at": booking.starts_at.isoformat(),
        "ends_at": booking.ends_at.isoformat(),
        "status": booking.status,
        "event_slug": event_type.slug if event_type else None,
        "username": host.username if host else None,
        "host_name": host.name if host else None,
        "event_type_name": event_type.name if event_type else None,
        "duration_minutes": int((booking.ends_at - booking.starts_at).total_seconds() // 60),
        "price_cents": booking.price_cents,
        "currency": booking.currency,
        "refund_status": booking.refund_status,
        "refund_eligible": payments.refund_due(booking, as_host=False),
        "refund_policy": payments.REFUND_POLICY if booking.price_cents is not None else None,
    }


@router.post(
    "/api/public/bookings/{booking_id}/reschedule",
    response_model=BookingPublicResponse,
    status_code=status.HTTP_201_CREATED,
)
async def reschedule_booking(
    booking_id: uuid.UUID,
    payload: BookingCreate,
    token: str = Query(..., description="Cancellation token"),
    db: AsyncSession = Depends(get_db),
    request: Request = None,  # FastAPI injects it
):
    """Public endpoint: Reschedule a booking with its cancel_token."""
    return await move_booking(booking_id, payload, token, db, request)


async def move_booking(
    booking_id: uuid.UUID, payload: BookingCreate, token: str, db: AsyncSession,
    request: Request | None = None, *, by_host: bool = False,
) -> Booking:
    """
    Reschedule a booking — cancels the old one and creates a new one. The email
    agent calls this too, with by_host when the host wrote the email.
    Uses the same cancel_token for auth. The new booking keeps the original
    invite's UID with a higher SEQUENCE, so calendars move the existing event.
    """
    # Find the original booking
    result = await db.execute(
        select(Booking).where(
            Booking.id == booking_id,
            Booking.cancel_token == token,
        )
    )
    old_booking = result.scalar_one_or_none()
    if old_booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found or invalid token",
        )

    if old_booking.status != "confirmed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only confirmed bookings can be rescheduled",
        )

    # Load event type and host
    et_result = await db.execute(
        select(EventType).where(EventType.id == old_booking.event_type_id)
    )
    event_type = et_result.scalar_one_or_none()
    if event_type is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event type not found",
        )

    host_result = await db.execute(
        select(User).where(User.id == old_booking.host_user_id)
    )
    host = host_result.scalar_one_or_none()
    if host is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Host not found",
        )

    starts_at, ends_at = _requested_window(payload, event_type)

    await freshen_host_calendars(host)
    await payments.expire_holds(db, host.id)
    await payments.limit_booking_emails(db, payload.visitor_email)
    await lock_host_bookings(db, host.id)
    starts_at, ends_at = _requested_window(payload, event_type)
    await limit_booking_emails(db, host, payload)
    ip_hash = source_ip_hash(request)
    await limit_booking_sources(db, host, ip_hash)

    # Re-read the original under a row lock: a concurrent reschedule or cancel
    # that committed while we waited has already used it up.
    locked = await db.execute(
        select(Booking)
        .where(Booking.id == old_booking.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    old_booking = locked.scalar_one()
    if old_booking.status != "confirmed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only confirmed bookings can be rescheduled",
        )
    # A meeting that has started is used: moving it forward would also move
    # its payment back inside the guest refund window.
    if old_booking.starts_at <= datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This booking has already started and can't be rescheduled",
        )
    if not by_host and not payments.guest_can_move(old_booking):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=payments.TOO_LATE_TO_MOVE)

    # The meeting keeps its length, which a host booking or a series may have
    # set apart from the event type's, and all of it has to be free.
    length = old_booking.ends_at - old_booking.starts_at
    ends_at = starts_at + length
    if not await is_bookable(
        db, host, event_type, starts_at, exclude_booking_id=old_booking.id, freshen=False, length=length
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This time slot is no longer available",
        )

    # Cancel the old booking. Its guest gets no CANCEL: the new booking's
    # REQUEST carries the same UID and replaces the event.
    old_booking.status = "rescheduled" if old_booking.price_cents is not None else "cancelled"
    old_booking.cancelled_at = datetime.now(timezone.utc)
    await lock_series(db, old_booking)
    drop_week(old_booking)

    from app.services.booking_agent import confirmation_id

    new_id = uuid.uuid4()
    new_booking = _booking_from_payload(
        payload, event_type, host, starts_at, ends_at,
        rescheduled_from_id=old_booking.id,
        title=old_booking.title,
        source_ip_hash=ip_hash,
        ical_uid=f"{new_id}@timeiq.app" if old_booking.series_id else ical_uid_for(old_booking),
        ical_sequence=0 if old_booking.series_id else (old_booking.ical_sequence or 0) + 1,
        id=new_id,
        price_cents=old_booking.price_cents,
        currency=old_booking.currency,
        stripe_connect_account_id=old_booking.stripe_connect_account_id,
        stripe_payment_intent_id=old_booking.stripe_payment_intent_id,
        stripe_refund_id=old_booking.stripe_refund_id,
        refund_status=old_booking.refund_status,
        guest_emails=list(old_booking.guest_emails or []),
        email_thread_ids=[*(old_booking.email_thread_ids or []), confirmation_id(old_booking, "host"), confirmation_id(old_booking, "guest")][-100:],
    )
    db.add(new_booking)
    await db.flush()
    await db.refresh(new_booking)
    await db.commit()

    if old_booking.series_id:
        await send_cancellation_notice(old_booking, event_type, host)  # the series invite, minus this week
    # Send confirmation for the new booking
    await send_booking_confirmation(new_booking, event_type, host)
    await push.booking_event("rescheduled", new_booking, event_type, host)

    return new_booking


@router.post(
    "/api/public/bookings/{booking_id}/cancel",
    response_model=BookingPublicResponse,
)
async def cancel_booking_by_visitor(
    booking_id: uuid.UUID,
    token: str = Query(..., description="Cancellation token"),
    db: AsyncSession = Depends(get_db),
):
    """
    Public endpoint: Cancel a booking using the cancellation token.
    No authentication required.
    """
    result = await db.execute(
        select(Booking)
        .where(
            Booking.id == booking_id,
            Booking.cancel_token == token,
        )
    )
    booking = result.scalar_one_or_none()
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found or invalid cancellation token",
        )

    if booking.status not in ("confirmed", "pending_payment"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Booking is already cancelled",
        )

    # Match reschedule's lock order: email first, then the booking row.
    await payments.limit_booking_emails(db, booking.visitor_email, cancellation=True)
    booking = (await db.execute(
        select(Booking).where(Booking.id == booking_id, Booking.cancel_token == token)
        .with_for_update().execution_options(populate_existing=True)
    )).scalar_one()
    if booking.status not in ("confirmed", "pending_payment"):
        raise HTTPException(status_code=400, detail="Booking is already cancelled")

    was_confirmed = booking.status == "confirmed"
    await payments.cancel_payment(booking, as_host=False)
    await lock_series(db, booking)
    _cancel(booking)
    await db.flush()
    await db.refresh(booking)

    # Load event type and host for email
    et_result = await db.execute(
        select(EventType).where(EventType.id == booking.event_type_id)
    )
    event_type = et_result.scalar_one_or_none()
    host_result = await db.execute(
        select(User).where(User.id == booking.host_user_id)
    )
    host = host_result.scalar_one_or_none()
    await db.commit()

    if event_type and host and was_confirmed:
        await send_cancellation_notice(booking, event_type, host)
        await push.booking_event("cancelled", booking, event_type, host)

    return booking
