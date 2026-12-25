"""Owner-only, read-only application analytics."""
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, Query
from typing import Literal
from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user_unrestricted, require_session_auth
from app.config import settings
from app.database import get_db
from app.models import AssistantTurn, AvailabilityRule, Booking, CalendarSource, EmailImport, EventType, GroupMeeting, User
from app.models.calendar_source import CONNECTED_SOURCE_TYPES
from app.services.billing import FREE_MEETINGS

STARTER_SLUGS = ("30-minute-meeting", "1-hour-meeting")  # every account starts with these

ADMIN_EMAIL = "simsketch@gmail.com"
ATTRIBUTION_SINCE = datetime(2026, 11, 9, tzinfo=timezone.utc)  # sign-ups before this have no stored source
FUNNEL_WEEKS = 12
router = APIRouter(prefix="/api/admin", tags=["admin"])


async def require_admin(request: Request, user: User = Depends(get_current_user_unrestricted)):
    require_session_auth(request)
    # Recheck Clerk: a stored email may be stale, and an unverified email is not ownership.
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(
                f"https://api.clerk.com/v1/users/{user.clerk_id}",
                headers={"Authorization": f"Bearer {settings.CLERK_SECRET_KEY}"},
            )
    except httpx.HTTPError:
        raise HTTPException(503, "Could not verify admin access. Please try again.") from None
    if response.status_code != 200:
        raise HTTPException(503, "Could not verify admin access. Please try again.")
    profile = response.json()
    allowed = any(
        email.get("email_address", "").lower() == ADMIN_EMAIL
        and email.get("verification", {}).get("status") == "verified"
        and email.get("id") == profile.get("primary_email_address_id")
        for email in profile.get("email_addresses", [])
    )
    if not allowed:
        raise HTTPException(403, "Admin access is restricted to the owner.")
    return user


@router.get("/analytics", dependencies=[Depends(require_admin)])
async def analytics(response: Response, db: AsyncSession = Depends(get_db)):
    response.headers["Cache-Control"] = "private, no-store"
    now = datetime.now(timezone.utc)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)

    async def count(model, *conditions):
        return await db.scalar(select(func.count()).select_from(model).where(*conditions)) or 0

    users = (await db.execute(select(
        func.count().label("total"),
        func.count().filter(User.created_at >= now - timedelta(days=1)).label("last_24h"),
        func.count().filter(User.created_at >= now - timedelta(days=7)).label("last_7d"),
        func.count().filter(User.created_at >= now - timedelta(days=30)).label("last_30d"),
        func.count().filter(User.subscription_status == "active").label("active_subscriptions"),
        func.count().filter(User.subscription_status == "trialing").label("trials"),
        func.count().filter(User.subscription_status == "complimentary").label("complimentary"),
    ))).mappings().one()
    signup_day = func.date(func.timezone("UTC", User.created_at)).label("signup_day")
    daily = dict((await db.execute(select(signup_day, func.count()).where(
        User.created_at >= today - timedelta(days=29)
    ).group_by(signup_day))).all())
    calendars = (CalendarSource.is_active.is_(True), CalendarSource.type.not_in(("email", "meetings")))
    custom_types = (EventType.slug.not_in(STARTER_SLUGS),)

    def per_user(model, column, *conditions):
        return select(func.count()).select_from(model).where(column == User.id, *conditions).scalar_subquery()

    recent = (await db.execute(select(
        User.name, User.email, User.username, User.created_at, User.subscription_status, User.signup_attribution,
        per_user(EventType, EventType.user_id, *custom_types).label("created_types"),
        per_user(AvailabilityRule, AvailabilityRule.user_id).label("availability_days"),
        per_user(CalendarSource, CalendarSource.user_id, *calendars).label("calendars"),
        per_user(Booking, Booking.host_user_id).label("bookings"),
        per_user(AssistantTurn, AssistantTurn.user_id).label("chats"),
        select(func.max(AssistantTurn.created_at)).where(AssistantTurn.user_id == User.id).scalar_subquery().label("last_chat"),
    ).order_by(User.created_at.desc()).limit(50))).mappings().all()

    async def users_with(column, *conditions):
        return await db.scalar(select(func.count(func.distinct(column))).where(*conditions)) or 0
    return {
        "generated_at": now,
        "users": dict(users),
        "signups": [{"date": (today - timedelta(days=i)).date(), "count": daily.get((today - timedelta(days=i)).date(), 0)} for i in reversed(range(30))],
        "activity": {
            "connected_calendars": await count(CalendarSource, *calendars),
            "users_with_calendars": await db.scalar(select(func.count(func.distinct(CalendarSource.user_id))).where(*calendars)) or 0,
            "calendars_needing_attention": await count(CalendarSource, *calendars, CalendarSource.sync_status != "ok"),
            "active_booking_types": await count(EventType, EventType.is_active.is_(True)),
            "users_created_types": await users_with(EventType.user_id, *custom_types),
            "users_set_availability": await users_with(AvailabilityRule.user_id),
            "users_with_bookings": await users_with(Booking.host_user_id),
            "users_used_chat": await users_with(AssistantTurn.user_id),
            "chat_turns_30d": await count(AssistantTurn, AssistantTurn.created_at >= now - timedelta(days=30)),
            "bookings": await count(Booking),
            "bookings_30d": await count(Booking, Booking.created_at >= now - timedelta(days=30)),
            "upcoming_bookings": await count(Booking, Booking.status == "confirmed", Booking.starts_at > now),
            "cc_agent_meetings": await count(GroupMeeting, GroupMeeting.source == "email"),
            "cc_agent_booked": await count(GroupMeeting, GroupMeeting.source == "email", GroupMeeting.status == "booked"),
            "email_imports_30d": await count(EmailImport, EmailImport.created_at >= now - timedelta(days=30)),
            "email_failures_30d": await count(EmailImport, EmailImport.created_at >= now - timedelta(days=30), EmailImport.status == "failed"),
        },
        "recent_users": [dict(row) for row in recent],
        "acquisition": [dict(row) for row in (await db.execute(select(
            User.signup_attribution["utm_source"].astext.label("source"),
            User.signup_attribution["utm_campaign"].astext.label("campaign"),
            User.signup_attribution["utm_content"].astext.label("ad"),
            func.count().label("users"),
        ).group_by(
            "source", "campaign", "ad",
        ).order_by(func.count().desc()).limit(100))).mappings()],
    }


@router.get("/funnel", dependencies=[Depends(require_admin)])
async def funnel(response: Response, db: AsyncSession = Depends(get_db)):
    """Signed up -> calendar -> first booking -> paid, by signup week and source, plus who stalled."""
    response.headers["Cache-Control"] = "private, no-store"
    now = datetime.now(timezone.utc)
    source = User.signup_attribution
    p = select(
        User.id, User.name, User.email, User.username, User.created_at, User.subscription_status,
        source["utm_source"].astext.label("source"),
        source["utm_campaign"].astext.label("campaign"),
        source["utm_content"].astext.label("ad"),
        func.date_trunc("week", func.timezone("UTC", User.created_at)).label("week"),
        # Removing a calendar deletes its row, so this is "has one now", including ones that stopped syncing.
        User.id.in_(select(CalendarSource.user_id).where(CalendarSource.type.in_(CONNECTED_SOURCE_TYPES))).label("calendar"),
        # Cancelled meetings count; a paid booking counts only once its guest has paid.
        User.id.in_(select(Booking.host_user_id).where(
            or_(Booking.price_cents.is_(None), Booking.stripe_payment_intent_id.is_not(None))
        )).label("booking"),
        (User.subscription_status == "active").label("paid"),
    ).where(func.lower(User.email) != ADMIN_EMAIL).subquery().c
    # The first step someone hasn't done; complimentary accounts are never asked to pay.
    stalled_before = case(
        (p.paid, None), (~p.calendar, "calendar"), (~p.booking, "booking"),
        (p.subscription_status == "complimentary", None), else_="paid",
    )

    def count(name, *conditions):
        return func.count().filter(*conditions).label(name) if conditions else func.count().label(name)

    counts = (
        count("signed_up"), count("calendar", p.calendar), count("booking", p.booking), count("paid", p.paid),
        # People can skip a step, so conversion needs those who did both it and the one before.
        count("booking_after_calendar", p.calendar, p.booking), count("paid_after_booking", p.booking, p.paid),
        *(count(f"stalled_{step}", stalled_before == step) for step in ("calendar", "booking", "paid")),
        count("complimentary", p.subscription_status == "complimentary"),
        count("canceled", p.subscription_status == "canceled"),
    )

    totals = dict((await db.execute(select(*counts))).mappings().one())
    monday = (now - timedelta(days=now.weekday())).date()
    weeks = [monday - timedelta(weeks=i) for i in range(FUNNEL_WEEKS)]
    by_week = {row["week"].date(): dict(row) for row in (await db.execute(
        select(p.week, *counts).where(p.week >= datetime.combine(weeks[-1], datetime.min.time())).group_by(p.week)
    )).mappings()}
    sources = (await db.execute(
        select(p.source, p.campaign, p.ad, *counts).where(p.created_at >= ATTRIBUTION_SINCE)
        .group_by(p.source, p.campaign, p.ad).order_by(func.count().desc()).limit(100)
    )).mappings().all()
    # shortcut: newest 200 stalled accounts only, add paging once there are more to follow up
    stalled = (await db.execute(select(
        p.name, p.email, p.username, p.created_at, p.subscription_status, p.source, p.campaign, p.ad,
        stalled_before.label("stalled_before"),
        select(func.count()).select_from(Booking).where(Booking.host_user_id == p.id).scalar_subquery().label("bookings"),
    ).where(stalled_before.is_not(None)).order_by(p.created_at.desc()).limit(200))).mappings().all()
    return {
        "generated_at": now,
        "sources_since": ATTRIBUTION_SINCE.date(),
        "free_meetings": FREE_MEETINGS,
        "totals": totals,
        "weeks": [{**dict.fromkeys(totals, 0), **by_week.get(week, {}), "week": week} for week in weeks],
        "sources": [dict(row) for row in sources],
        "stalled": [dict(row) for row in stalled],
    }


@router.get("/ads", dependencies=[Depends(require_admin)])
async def ads(response: Response, days: Literal["0", "7", "30"] = Query(default="7"), db: AsyncSession = Depends(get_db)):
    from app.services.ad_performance import fetch_report

    response.headers["Cache-Control"] = "private, no-store"
    try:
        report = await fetch_report(int(days))
    except ValueError as exc:
        raise HTTPException(503, str(exc)) from None
    except (httpx.HTTPError, KeyError):
        # Provider errors can include credentials; never forward their raw body or URL.
        raise HTTPException(502, "Could not load Meta results. Please try again; the reporting connection may need renewing.") from None
    signup_day = func.date(func.timezone(report["timezone"], User.created_at))
    from datetime import date
    sources = (await db.execute(select(User.signup_attribution).where(
        User.signup_attribution.is_not(None),
        signup_day >= date.fromisoformat(report["since"]), signup_day <= date.fromisoformat(report["until"]),
    ))).scalars().all()
    for ad in report["ads"]:
        ad["attributed_users"] = sum(1 for source in sources if source and (
            source.get("ad_id") == ad["id"] or (
                not source.get("ad_id") and source.get("utm_source", "").lower() in {"facebook", "instagram", "meta"}
                and source.get("utm_campaign") == "founder100" and source.get("utm_content") == ad["name"]
            )
        ))
    report["totals"]["attributed_users"] = sum(ad["attributed_users"] for ad in report["ads"])
    return report


@router.get("/chats", dependencies=[Depends(require_admin)])
async def chats(response: Response, db: AsyncSession = Depends(get_db)):
    """Every Ask TimeIQ turn, newest first."""
    response.headers["Cache-Control"] = "private, no-store"
    # shortcut: newest 200 turns only, add paging once there are more to read
    rows = (await db.execute(select(
        AssistantTurn.created_at, AssistantTurn.prompt, AssistantTurn.reply, AssistantTurn.transcript,
        AssistantTurn.input_tokens, AssistantTurn.output_tokens, User.name, User.email, User.username,
    ).join(User, User.id == AssistantTurn.user_id).order_by(AssistantTurn.created_at.desc()).limit(200))).mappings()
    return [dict(row) for row in rows]
