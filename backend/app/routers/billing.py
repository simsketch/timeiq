from __future__ import annotations

import logging
from datetime import datetime
from typing import Optional

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user_unrestricted, require_session_auth
from app.database import get_db
from app.models.user import User
from app.routers.bookings import source_ip_hash
from app.services import billing

logger = logging.getLogger(__name__)

router = APIRouter(tags=["billing"])


class PricingInfo(BaseModel):
    enabled: bool
    founder_price_cents: Optional[int]
    standard_price_cents: int
    currency: str
    founder_seats: int
    founder_seats_left: int
    free_meetings: int = 0


class BillingStatus(BaseModel):
    enabled: bool
    # Can use the app: a plan, or free meetings left.
    entitled: bool
    subscribed: bool = False
    free_meetings: int = 0
    # None with a plan or with billing off.
    free_meetings_left: Optional[int] = None
    status: str
    plan: Optional[str]
    current_period_end: Optional[datetime]
    # Set when the plan ends instead of renewing.
    cancel_at: Optional[datetime] = None
    has_customer: bool


class UrlResponse(BaseModel):
    url: str


class ConfirmRequest(BaseModel):
    session_id: str


@router.get("/api/billing/pricing", response_model=PricingInfo)
async def pricing(db: AsyncSession = Depends(get_db)):
    return await billing.pricing_info(db)


@router.get("/api/billing/status", response_model=BillingStatus)
async def billing_status(
    user: User = Depends(get_current_user_unrestricted),
    db: AsyncSession = Depends(get_db),
):
    # Someone who paid before signing up gets their purchase on first visit.
    try:
        await billing.claim_guest_by_email(db, user)
    except stripe.StripeError as exc:
        logger.warning("Guest claim by email failed for %s: %s", user.id, exc)
    return await billing.status_payload(db, user)


@router.post("/api/billing/checkout", response_model=UrlResponse)
async def checkout(
    user: User = Depends(get_current_user_unrestricted),
    db: AsyncSession = Depends(get_db),
):
    if not billing.enabled():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Billing is not configured")
    if billing.is_entitled(user):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Already subscribed")
    try:
        url = await billing.create_checkout_session(user, db)
    except billing.AlreadySubscribed:
        await db.commit()  # keep the subscription we just picked up
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Already subscribed")
    except stripe.StripeError as exc:
        logger.error("Stripe checkout failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not start checkout")
    return {"url": url}


@router.post("/api/billing/confirm", response_model=BillingStatus)
async def confirm(
    data: ConfirmRequest,
    user: User = Depends(get_current_user_unrestricted),
    db: AsyncSession = Depends(get_db),
):
    if not billing.enabled():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Billing is not configured")
    try:
        await billing.confirm_checkout(user, data.session_id, db)
    except billing.DuplicatePurchase as exc:
        await db.commit()  # keep what we learned about the purchase
        # The website turns these codes into its own text.
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="duplicate_subscription_cancelled" if exc.cancelled else "duplicate_subscription",
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except stripe.StripeError as exc:
        logger.error("Stripe confirm failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not confirm checkout")
    await db.flush()
    return await billing.status_payload(db, user)


class GuestSessionInfo(BaseModel):
    paid: bool
    email: Optional[str]
    plan: str
    amount_cents: Optional[int]
    currency: str
    claimed: bool
    trialing: bool = False


@router.post("/api/billing/guest-checkout", response_model=UrlResponse)
async def guest_checkout(request: Request, db: AsyncSession = Depends(get_db)):
    """Start checkout without an account; the account is created after paying."""
    if not billing.enabled():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Billing is not configured")
    try:
        url = await billing.create_guest_checkout_session(db, source_ip_hash(request))
    except stripe.StripeError as exc:
        logger.error("Stripe guest checkout failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not start checkout")
    return {"url": url}


@router.get("/api/billing/guest-session/{session_id}", response_model=GuestSessionInfo)
async def guest_session(session_id: str, db: AsyncSession = Depends(get_db)):
    if not billing.enabled():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Billing is not configured")
    if not session_id.startswith("cs_") or len(session_id) > 255:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Checkout not found")
    try:
        return await billing.guest_session_info(db, session_id)
    except billing.ClaimError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Checkout not found")
    except stripe.InvalidRequestError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Checkout not found")
    except stripe.StripeError as exc:
        logger.error("Stripe guest session lookup failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not look up checkout")


@router.post("/api/billing/portal", response_model=UrlResponse)
async def portal(
    user: User = Depends(get_current_user_unrestricted),
    _session: None = Depends(require_session_auth),  # after user: it reads how they signed in
):
    if not billing.enabled():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Billing is not configured")
    if not user.stripe_customer_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No billing account yet")
    try:
        url = billing.create_portal_session(user)
    except stripe.StripeError as exc:
        logger.error("Stripe portal failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not open billing portal")
    return {"url": url}


@router.post("/api/webhooks/stripe")
async def stripe_webhook(request: Request):
    payload = await request.body()
    try:
        await billing.handle_webhook(payload, request.headers.get("stripe-signature"))
    except (ValueError, stripe.SignatureVerificationError) as exc:
        logger.warning("Rejected Stripe webhook: %s", exc)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid webhook")
    return {"received": True}
