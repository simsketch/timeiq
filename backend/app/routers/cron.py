from __future__ import annotations

import hmac
import logging

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.services.booking_reminders import send_due_booking_reminders
from app.database import get_db
from app.services.booking_payments import expire_holds
from app.tasks import create_monthly_invoice_drafts, send_overdue_invoice_digests, sync_all_active_calendars
from app.services import oauth, push, push_tips, weekly_summary

logger = logging.getLogger(__name__)

router = APIRouter(tags=["cron"])


@router.get("/api/cron/booking-reminders")
async def cron_booking_reminders(
    authorization: str = Header(default="", description="Bearer <CRON_SECRET>"),
):
    """Send due booking reminders every 15 minutes, and retry confirmations
    and cancellations that failed to send."""
    from app.services.email import retry_outbound_emails

    _require_cron_secret(authorization)
    return {
        "status": "ok",
        "results": await send_due_booking_reminders(),
        "outbox": await retry_outbound_emails(),
    }


@router.get("/api/cron/expire-booking-payments")
async def cron_expire_booking_payments(authorization: str = Header(...), db: AsyncSession = Depends(get_db)):
    _require_cron_secret(authorization)
    return {"status": "ok", "processed": await expire_holds(db)}


def _require_cron_secret(authorization: str) -> None:
    """Reject the call unless CRON_SECRET is configured and the bearer matches.

    An empty secret disables every cron endpoint, so a missing env var can't
    turn ``Authorization: Bearer `` into a valid credential.
    """
    secret = settings.CRON_SECRET or ""
    if not secret.strip():
        logger.error("CRON_SECRET is not configured; rejecting cron call")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Cron is not configured")
    expected = f"Bearer {secret}".encode()
    if not hmac.compare_digest(authorization.encode(), expected):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid cron secret")


@router.get("/api/cron/sync-calendars")
async def cron_sync_calendars(
    authorization: str = Header(..., description="Bearer <CRON_SECRET>"),
    db: AsyncSession = Depends(get_db),
):
    """
    Sync all active calendar sources, and drop expired app connections.
    Called by Vercel Cron every hour.
    """
    _require_cron_secret(authorization)
    results = await sync_all_active_calendars()
    logger.info(f"Cron sync completed: {results}")
    # After the sync, so a failure here can't stop anyone's calendars.
    await oauth.delete_expired(db)
    await db.commit()
    return {"status": "ok", "results": results}


@router.get("/api/cron/overdue-invoices")
async def cron_overdue_invoices(
    authorization: str = Header(..., description="Bearer <CRON_SECRET>"),
):
    """Email each user a digest of their sent-but-unpaid invoices past due. Weekly."""
    _require_cron_secret(authorization)
    results = await send_overdue_invoice_digests()
    logger.info(f"Overdue digest completed: {results}")
    return {"status": "ok", "results": results}


@router.get("/api/cron/monthly-invoices")
async def cron_monthly_invoices(
    authorization: str = Header(..., description="Bearer <CRON_SECRET>"),
):
    """Draft last month's invoices for clients with auto-invoicing on. Runs on the 1st."""
    _require_cron_secret(authorization)
    results = await create_monthly_invoice_drafts()
    logger.info(f"Monthly drafts completed: {results}")
    return {"status": "ok", "results": results}


@router.get("/api/cron/weekly-summary")
@router.get("/api/cron/weekly-summary-east")
async def cron_weekly_summary(authorization: str = Header(..., description="Bearer <CRON_SECRET>")):
    _require_cron_secret(authorization)
    return {"status": "ok", "results": await weekly_summary.send_weekly_summaries()}


@router.get("/api/cron/push-tips")
async def cron_push_tips(authorization: str = Header(..., description="Bearer <CRON_SECRET>")):
    """Opt-in feature tips for free and trial accounts, and the day-one connect-your-calendar email. Hourly."""
    from app.services.email import send_connect_nudges

    _require_cron_secret(authorization)
    # Each account's nudge window is one hour wide, so a tips failure must not skip this hour's nudges.
    try:
        results = await push_tips.send_push_tips()
    except Exception:
        logger.exception("Push tips failed")
        results = "failed"
    return {"status": "ok", "results": results, "connect_nudges": await send_connect_nudges()}


@router.get("/api/cron/refresh-phones")
async def cron_refresh_phones(authorization: str = Header(..., description="Bearer <CRON_SECRET>")):
    """Silent pushes to iPhones whose widgets or shared calendars are out of date. Every 10 minutes."""
    _require_cron_secret(authorization)
    return {"status": "ok", "woken": await push.refresh_outdated_phones()}
