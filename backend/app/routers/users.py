from __future__ import annotations

import logging
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import csv
import io
import zipfile

from urllib.parse import quote

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, computed_field, field_validator

from app.schemas.booking import validate_iana_timezone
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Optional

from app.auth import get_current_user_clerk_id, require_invoicing, require_session_auth
from app.auth import get_current_user_unrestricted as get_current_user
from app.config import settings
from app.database import get_db
from app.models.user import User, handle_is
from app.models.availability_rule import starter_hours
from app.models.event_type import EventType, starter_event_types
from app.models.booking import Booking
from app.services.email import send_welcome
from app.services.branding import validate_booking_logo
from app.services.calendar_sync import revoke_google, set_timezone
from app.services import email_aliases, push_tips
from sqlalchemy import func, and_, text

logger = logging.getLogger(__name__)

router = APIRouter(tags=["users"])


class UserResponse(BaseModel):
    id: uuid.UUID
    username: str
    username_aliases: list[str] = []
    email: str
    name: Optional[str]
    timezone: str
    image_url: Optional[str]
    weekly_hours_target: int = 40
    weekly_summary_enabled: bool = True
    booking_scene: Optional[str] = None
    booking_logo: Optional[str] = None
    booking_white_label: bool = False
    invoicing_enabled: bool = False
    push_tips_opt_in: bool = False
    push_tips_asked_at: Optional[datetime] = None
    # The app shows the one-time tips question while this is true.
    push_tips_offer: bool = False

    @computed_field
    @property
    def is_admin(self) -> bool:
        return self.email.lower() == "simsketch@gmail.com"

    model_config = {"from_attributes": True}


# Scenes the booking page can show (mirrors frontend/src/components/booking/scenes),
# or "none" (no scene) or "random" (a different scene on each visit).
BOOKING_SCENES = {
    "soft-watches", "time-machine", "sanctum", "orrery", "solstice", "maya",
    "world-clocks", "atomic", "lava-lamp", "digital-rain",
    "none", "random",
}


class UserUpdate(BaseModel):
    # Lengths match the users table so oversized values are a 422, not a 500.
    name: Optional[str] = Field(default=None, max_length=255)
    username: Optional[str] = Field(default=None, min_length=1, max_length=100)
    username_aliases: Optional[list[str]] = Field(default=None, max_length=5)
    timezone: Optional[str] = Field(default=None, max_length=100)
    weekly_hours_target: Optional[int] = None
    weekly_summary_enabled: Optional[bool] = None
    booking_scene: Optional[str] = Field(default=None, max_length=32)
    booking_logo: Optional[str] = Field(default=None, max_length=180_000)
    booking_white_label: Optional[bool] = None
    # Answering the tips question, or the switch in settings; either counts as asked.
    push_tips_opt_in: Optional[bool] = None

    _valid_booking_logo = field_validator("booking_logo")(validate_booking_logo)

    @field_validator("booking_scene")
    @classmethod
    def _known_scene(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and value not in BOOKING_SCENES:
            raise ValueError(f"Unknown scene. Choose one of: {', '.join(sorted(BOOKING_SCENES))}")
        return value

    @field_validator("timezone")
    @classmethod
    def _valid_timezone(cls, value: Optional[str]) -> Optional[str]:
        return validate_iana_timezone(value) if value is not None else value


class CurrencyMoney(BaseModel):
    currency: str
    unbilled_amount: float = 0
    outstanding_amount: float = 0
    outstanding_count: int = 0
    paid_this_month: float = 0


class MoneyStats(BaseModel):
    # The top-level amounts are for ``currency``, the user's primary currency
    # (the one most of their clients bill in). Amounts in other currencies are
    # never added into them; every currency with activity is in ``by_currency``,
    # primary first.
    currency: str
    hours_this_week: float
    weekly_hours_target: int
    unbilled_amount: float
    outstanding_amount: float
    outstanding_count: int
    paid_this_month: float
    by_currency: list[CurrencyMoney] = []


class DashboardStats(BaseModel):
    upcoming_bookings: int
    total_event_types: int


class FeedSettings(BaseModel):
    url: str
    webcal_url: str
    obfuscate: bool


class FeedSettingsUpdate(BaseModel):
    obfuscate: bool


def _ensure_feed_token(user: User) -> str:
    if not user.feed_token:
        user.feed_token = secrets.token_urlsafe(32)
    return user.feed_token


def _build_feed_urls(request: Request, token: str) -> tuple[str, str]:
    base = str(request.base_url).rstrip("/")
    https_url = f"{base}/api/public/feed/{token}.ics"
    webcal_url = https_url.replace("https://", "webcal://").replace(
        "http://", "webcal://"
    )
    return https_url, webcal_url


def _derive_username(email: str) -> str:
    """Derive a username from an email address."""
    prefix = email.split("@")[0]
    username = re.sub(r"[^a-zA-Z0-9_-]", "", prefix).lower()
    return username or "user"


DEFAULT_ZONE = "America/New_York"  # User.timezone's column default
NEW_ACCOUNT = timedelta(hours=24)


@router.post("/api/me/sync", response_model=UserResponse)
async def sync_current_user(
    clerk_id: str = Depends(get_current_user_clerk_id),
    db: AsyncSession = Depends(get_db),
    tz: Optional[str] = None,
):
    """
    Ensure the current Clerk user exists in the database.
    Fetches user info from the Clerk API and creates/updates the local record.
    This is a fallback for when the Clerk webhook hasn't fired yet.
    """
    # Fetch user details from Clerk API
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(
                f"https://api.clerk.com/v1/users/{quote(clerk_id, safe='')}",
                headers={"Authorization": f"Bearer {settings.CLERK_SECRET_KEY}"},
            )
        resp.raise_for_status()
        data = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.error("Clerk didn't return user %r: %r", clerk_id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="TimeIQ couldn't load your sign-in details just now. Try again in a minute.",
        ) from None

    # Extract user fields
    email_addresses = data.get("email_addresses", [])
    primary_email_id = data.get("primary_email_address_id")
    email = ""
    for ea in email_addresses:
        if ea.get("id") == primary_email_id:
            email = ea.get("email_address", "")
            break
    if not email and email_addresses:
        email = email_addresses[0].get("email_address", "")

    first_name = data.get("first_name") or ""
    last_name = data.get("last_name") or ""
    name = f"{first_name} {last_name}".strip() or None

    image_url = data.get("image_url")

    try:
        zone = validate_iana_timezone(tz) if tz else None
    except ValueError:
        zone = None  # a bad device zone must not block sign-in
    # Check if user already exists
    result = await db.execute(select(User).where(User.clerk_id == clerk_id))
    user = result.scalar_one_or_none()

    if user is not None:
        # Only sync image from Clerk — name is user-configurable
        if image_url is not None:
            user.image_url = image_url
        # The webhook may have created the account first, without a device zone.
        if zone and user.timezone == DEFAULT_ZONE and datetime.now(timezone.utc) - user.created_at < NEW_ACCOUNT:
            await set_timezone(db, user, zone)
        user.updated_at = datetime.now(timezone.utc)
        await db.flush()
        await db.refresh(user)
        logger.info("Re-synced user %r (clerk_id=%r)", user.username, clerk_id)
        return user

    clerk_username = data.get("username")
    username = clerk_username.lower() if clerk_username else _derive_username(email)

    # Ensure unique username
    base = username
    suffix = 0
    while True:
        candidate = f"{base}{suffix}" if suffix > 0 else base
        existing = await db.execute(select(User).where(handle_is(candidate)))
        if existing.scalar_one_or_none() is None:
            username = candidate
            break
        suffix += 1

    user = User(
        clerk_id=clerk_id,
        email=email,
        name=name,
        username=username,
        image_url=image_url,
        **({"timezone": zone} if zone else {}),
    )
    try:
        async with db.begin_nested():
            db.add(user)
            await db.flush()
            db.add_all([*starter_event_types(user.id), *starter_hours(user.id)])
            await db.flush()
    except IntegrityError:
        # A parallel sync or the Clerk webhook created this account a moment ago: use theirs.
        existing = (await db.execute(select(User).where(User.clerk_id == clerk_id))).scalar_one_or_none()
        if existing is None:
            raise
        logger.info("User %r was created concurrently (clerk_id=%r)", existing.username, clerk_id)
        return existing
    await db.refresh(user)
    logger.info("Synced user %r (clerk_id=%r)", username, clerk_id)
    send_welcome(user)
    return user


@router.get("/api/me", response_model=UserResponse)
async def get_me(
    user: User = Depends(get_current_user),
):
    return _me(user)


def _me(user: User) -> User:
    # A plain (unmapped) attribute; UserResponse reads it like a column.
    user.push_tips_offer = push_tips.offer(user, datetime.now(timezone.utc))
    return user


@router.patch("/api/me", response_model=UserResponse)
async def update_me(
    payload: UserUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if payload.name is not None:
        user.name = payload.name.strip() or None
    if payload.weekly_summary_enabled is not None:
        user.weekly_summary_enabled = payload.weekly_summary_enabled
    if payload.push_tips_opt_in is not None:
        user.push_tips_opt_in = payload.push_tips_opt_in
        user.push_tips_asked_at = user.push_tips_asked_at or datetime.now(timezone.utc)
    if payload.weekly_hours_target is not None:
        if not 0 <= payload.weekly_hours_target <= 168:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Weekly target must be between 0 and 168 hours")
        user.weekly_hours_target = payload.weekly_hours_target

    if payload.username is not None or payload.username_aliases is not None:
        # One claim at a time: two accounts holding the same link would break it for both.
        await db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended('timeiq-handles', 0))"))
    if payload.username is not None:
        # Validate username format
        if not re.match(r'^[a-zA-Z0-9_-]+$', payload.username):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Username can only contain letters, numbers, hyphens, and underscores",
            )
        # Check uniqueness
        result = await db.execute(
            select(User).where(
                handle_is(payload.username),
                User.id != user.id,
            )
        )
        if result.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Username is already taken",
            )
        user.username = payload.username.lower()

    if payload.username_aliases is not None:
        aliases = list(dict.fromkeys(a.strip().lower() for a in payload.username_aliases if a.strip()))
        for alias in aliases:
            if not re.match(r'^[a-z0-9_-]{1,100}$', alias):
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"“{alias}” can only contain letters, numbers, hyphens, and underscores")
            taken = await db.execute(select(User.id).where(handle_is(alias), User.id != user.id))
            if taken.first() is not None:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"“{alias}” is already taken")
        user.username_aliases = [a for a in aliases if a != user.username]
    elif payload.username is not None and user.username in (user.username_aliases or []):
        # Promoting an alias to the username: drop it from the alias list.
        user.username_aliases = [a for a in user.username_aliases if a != user.username]

    if payload.timezone is not None:
        await set_timezone(db, user, payload.timezone)

    if payload.booking_scene is not None:
        user.booking_scene = payload.booking_scene
    if "booking_logo" in payload.model_fields_set:
        user.booking_logo = payload.booking_logo
        if payload.booking_logo is not None and payload.booking_white_label is None:
            user.booking_white_label = True
    if payload.booking_white_label is not None:
        user.booking_white_label = payload.booking_white_label

    user.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(user)
    return _me(user)


@router.get("/api/dashboard/money", response_model=MoneyStats)
async def get_money_stats(
    user: User = Depends(require_invoicing),
    db: AsyncSession = Depends(get_db),
):
    """Hours this week, unbilled value, outstanding invoices, paid this month."""
    from datetime import timedelta
    from decimal import Decimal

    from app.models.client import Client
    from app.models.invoice import Invoice
    from app.models.time_entry import TimeEntry
    from app.routers.clients import ENTRY_AMOUNT

    today = datetime.now(timezone.utc).date()
    week_start = today - timedelta(days=(today.weekday() + 1) % 7)  # Sunday
    month_start = today.replace(day=1)

    hours = (await db.execute(
        select(func.coalesce(func.sum(TimeEntry.hours), 0)).where(
            TimeEntry.user_id == user.id, TimeEntry.entry_date >= week_start, TimeEntry.entry_date <= week_start + timedelta(days=6)
        )
    )).scalar_one()

    zero = Decimal("0")
    unbilled: dict[str, Decimal] = {
        cur: Decimal(total)
        for cur, total in (await db.execute(
            select(Client.currency, func.sum(ENTRY_AMOUNT))
            .join(TimeEntry, TimeEntry.client_id == Client.id)
            .where(TimeEntry.user_id == user.id, TimeEntry.invoice_id.is_(None))
            .group_by(Client.currency)
        )).all()
    }

    outstanding: dict[str, tuple[int, Decimal]] = {
        cur: (int(n), Decimal(total))
        for cur, n, total in (await db.execute(
            select(Invoice.currency, func.count(Invoice.id), func.coalesce(func.sum(Invoice.subtotal), 0))
            .where(Invoice.user_id == user.id, Invoice.status == "sent")
            .group_by(Invoice.currency)
        )).all()
    }
    paid: dict[str, Decimal] = {
        cur: Decimal(total)
        for cur, total in (await db.execute(
            select(Invoice.currency, func.coalesce(func.sum(Invoice.subtotal), 0))
            .where(
                Invoice.user_id == user.id, Invoice.status == "paid",
                Invoice.paid_at >= datetime.combine(month_start, datetime.min.time(), tzinfo=timezone.utc),
            )
            .group_by(Invoice.currency)
        )).all()
    }

    # Primary currency: the one most of the user's clients bill in, ties going
    # to the oldest client's.
    client_currencies = (await db.execute(
        select(Client.currency).where(Client.user_id == user.id).order_by(Client.created_at)
    )).scalars().all()
    if client_currencies:
        counts: dict[str, int] = {}
        for cur in client_currencies:
            counts[cur] = counts.get(cur, 0) + 1
        primary = max(counts, key=lambda cur: (counts[cur], -client_currencies.index(cur)))
    else:
        primary = next(iter(unbilled.keys() | outstanding.keys() | paid.keys()), "USD")

    def money(cur: str) -> CurrencyMoney:
        n, owed = outstanding.get(cur, (0, zero))
        return CurrencyMoney(
            currency=cur,
            unbilled_amount=float(unbilled.get(cur, zero)),
            outstanding_amount=float(owed),
            outstanding_count=n,
            paid_this_month=float(paid.get(cur, zero)),
        )

    active = sorted(c for c in unbilled.keys() | outstanding.keys() | paid.keys() if c != primary)
    by_currency = [money(primary)] + [money(cur) for cur in active]
    main = by_currency[0]

    return MoneyStats(
        currency=primary,
        hours_this_week=float(hours),
        weekly_hours_target=user.weekly_hours_target,
        unbilled_amount=main.unbilled_amount,
        outstanding_amount=main.outstanding_amount,
        outstanding_count=main.outstanding_count,
        paid_this_month=main.paid_this_month,
        by_currency=by_currency,
    )


@router.get("/api/dashboard/stats", response_model=DashboardStats)
async def get_dashboard_stats(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Count upcoming confirmed bookings
    now = datetime.now(timezone.utc)
    upcoming_result = await db.execute(
        select(func.count(Booking.id)).where(
            and_(
                Booking.host_user_id == user.id,
                Booking.status == "confirmed",
                Booking.starts_at > now,
            )
        )
    )
    upcoming_count = upcoming_result.scalar() or 0

    # Count active event types
    et_result = await db.execute(
        select(func.count(EventType.id)).where(
            and_(
                EventType.user_id == user.id,
                EventType.is_active.is_(True),
            )
        )
    )
    et_count = et_result.scalar() or 0

    return DashboardStats(
        upcoming_bookings=upcoming_count,
        total_event_types=et_count,
    )


@router.get("/api/me/feed", response_model=FeedSettings)
async def get_feed_settings(
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get the user's ICS subscription URL and privacy setting.

    Lazily provisions a feed token the first time it's requested.
    """
    token = _ensure_feed_token(user)
    await db.flush()
    await db.refresh(user)
    https_url, webcal_url = _build_feed_urls(request, token)
    return FeedSettings(
        url=https_url,
        webcal_url=webcal_url,
        obfuscate=user.feed_obfuscate,
    )


@router.patch("/api/me/feed", response_model=FeedSettings)
async def update_feed_settings(
    payload: FeedSettingsUpdate,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Toggle feed privacy (obfuscate event names)."""
    user.feed_obfuscate = payload.obfuscate
    token = _ensure_feed_token(user)
    user.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(user)
    https_url, webcal_url = _build_feed_urls(request, token)
    return FeedSettings(
        url=https_url,
        webcal_url=webcal_url,
        obfuscate=user.feed_obfuscate,
    )


@router.post("/api/me/feed/regenerate", response_model=FeedSettings)
async def regenerate_feed_token(
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Rotate the feed token — old subscription links stop working."""
    user.feed_token = secrets.token_urlsafe(32)
    user.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(user)
    https_url, webcal_url = _build_feed_urls(request, user.feed_token)
    return FeedSettings(
        url=https_url,
        webcal_url=webcal_url,
        obfuscate=user.feed_obfuscate,
    )


# ---------------------------------------------------------------------------
# Data export and account deletion (promised in the privacy policy)
# ---------------------------------------------------------------------------


def _cell(value):
    """Spreadsheets run a cell starting with one of these as a formula, and guests write some
    of the cells. A leading ' makes it text; plain numbers stay numbers."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r") and not re.fullmatch(r"[+-][\d ().-]*", value):
        return "'" + value
    return value


def _csv(rows: list[dict]) -> str:
    buf = io.StringIO()
    if rows:
        rows = [{k: _cell(v) for k, v in row.items()} for row in rows]
        w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    return buf.getvalue()


@router.get("/api/me/export")
async def export_my_data(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Everything the user created, as a zip of CSVs plus a profile.json."""
    import json

    from app.models.client import Client
    from app.models.invoice import Invoice, InvoiceLine
    from app.models.time_entry import TimeEntry

    clients = (await db.execute(select(Client).where(Client.user_id == user.id).order_by(Client.name))).scalars().all()
    client_name = {c.id: c.name for c in clients}
    entries = (await db.execute(select(TimeEntry).where(TimeEntry.user_id == user.id).order_by(TimeEntry.entry_date))).scalars().all()
    invoices = (await db.execute(select(Invoice).where(Invoice.user_id == user.id).order_by(Invoice.created_at))).scalars().all()
    inv_number = {i.id: i.number for i in invoices}
    lines = (await db.execute(select(InvoiceLine).where(InvoiceLine.invoice_id.in_([i.id for i in invoices])).order_by(InvoiceLine.line_date))).scalars().all() if invoices else []
    bookings = (await db.execute(select(Booking).where(Booking.host_user_id == user.id).order_by(Booking.starts_at))).scalars().all()
    event_types = (await db.execute(select(EventType).where(EventType.user_id == user.id))).scalars().all()
    et_name = {e.id: e.name for e in event_types}

    files = {
        "profile.json": json.dumps({"username": user.username, "email": user.email, "name": user.name, "timezone": user.timezone, "booking_logo": user.booking_logo, "booking_white_label": user.booking_white_label, "signup_attribution": user.signup_attribution, "exported_at": datetime.now(timezone.utc).isoformat()}, indent=2),
        "clients.csv": _csv([{"name": c.name, "contact_name": c.contact_name or "", "billing_email": c.billing_email or "", "address": c.address or "", "hourly_rate": str(c.hourly_rate), "currency": c.currency, "payment_terms_days": c.payment_terms_days} for c in clients]),
        "time_entries.csv": _csv([{"date": e.entry_date.isoformat(), "client": client_name.get(e.client_id, ""), "hours": str(e.hours), "description": e.description, "invoice": inv_number.get(e.invoice_id, "") if e.invoice_id else ""} for e in entries]),
        "invoices.csv": _csv([{"number": i.number, "client": i.client_name, "status": i.status, "issue_date": i.issue_date.isoformat(), "due_date": i.due_date.isoformat(), "period_start": i.period_start.isoformat(), "period_end": i.period_end.isoformat(), "currency": i.currency, "subtotal": str(i.subtotal), "sent_at": i.sent_at.isoformat() if i.sent_at else "", "paid_at": i.paid_at.isoformat() if i.paid_at else ""} for i in invoices]),
        "invoice_lines.csv": _csv([{"invoice": inv_number.get(l.invoice_id, ""), "date": l.line_date.isoformat(), "description": l.description, "hours": "" if l.hours is None else str(l.hours), "rate": "" if l.rate is None else str(l.rate), "amount": str(l.amount)} for l in lines]),
        "bookings.csv": _csv([{"event_type": et_name.get(b.event_type_id, ""), "visitor_name": b.visitor_name, "visitor_email": b.visitor_email, "starts_at": b.starts_at.isoformat(), "ends_at": b.ends_at.isoformat(), "timezone": b.timezone, "status": b.status, "company": b.visitor_company or "", "notes": b.visitor_notes or ""} for b in bookings]),
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in files.items():
            z.writestr(name, content)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    return Response(
        content=buf.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="timeiq-export-{stamp}.zip"'},
    )


@router.delete("/api/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_my_account(
    user: User = Depends(get_current_user),
    _session: None = Depends(require_session_auth),  # after user: it reads how they signed in
    db: AsyncSession = Depends(get_db),
):
    """Cancel billing, remove the Clerk user, and delete every row we hold.

    Order matters: upcoming bookings first (refunded and cancelled while we
    still have their payment records), then Stripe (so no renewal fires), then Clerk (so the
    session dies), then our rows (cascade). If Clerk deletion fails we stop
    before touching our data so the account stays consistent.
    """
    from app.services import billing, booking_payments

    # Guests of upcoming bookings get refunds and cancellations first; a Stripe
    # failure here raises 502 and keeps the account for a retry.
    await booking_payments.cancel_upcoming_bookings(db, user)

    # A failed cancellation stops the deletion (see cancel_before_account_deletion).
    try:
        await billing.cancel_before_account_deletion(db, user)
    except Exception as exc:
        logger.error("Stripe cancel during account deletion failed for %s: %s", user.id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="We couldn't cancel your subscription, so your account was not deleted. Please try again in a few minutes.",
        )

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.delete(
                f"https://api.clerk.com/v1/users/{user.clerk_id}",
                headers={"Authorization": f"Bearer {settings.CLERK_SECRET_KEY}"},
            )
        failure = None if resp.status_code in (200, 204, 404) else f"{resp.status_code} {resp.text[:200]}"
    except httpx.HTTPError as exc:
        failure = repr(exc)
    if failure:
        logger.error("Clerk delete failed for %s: %s", user.id, failure)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not remove sign-in account")

    await email_aliases.forget_addresses(db, user)
    await revoke_google(db, user)
    await db.delete(user)
    await db.flush()
    logger.info("Deleted account %s", user.id)
