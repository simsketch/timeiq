from __future__ import annotations

import logging

import hashlib
import hmac
import secrets
import time
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Cookie, Depends, HTTPException, Query, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.config import settings
from app.database import get_db
from app.models.calendar_source import CalendarSource
from app.models.user import User
from app.services.calendar_health import classify, record_failure, record_success
from app.services.calendar_sync import sync_google_source

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/google", tags=["google-auth"])

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
# Least privilege: read events only. "email" names the primary calendar, whose id is the account address.
CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly"
SCOPES = f"openid email {CALENDAR_SCOPE}"

# OAuth CSRF protection. The state names the user and a nonce, signed so it
# can't be forged, and the same nonce is set as a cookie in the browser that
# started the flow. The callback needs both, so a link an attacker generated
# for their own account fails in anyone else's browser.
STATE_COOKIE = "timeiq_google_oauth"
STATE_TTL_SECONDS = 600


def _sign(payload: str) -> str:
    key = settings.GOOGLE_CLIENT_SECRET.encode()
    return hmac.new(key, payload.encode(), hashlib.sha256).hexdigest()


def make_state(user_id: uuid.UUID, nonce: str, now: float | None = None) -> str:
    expires = int((now or time.time()) + STATE_TTL_SECONDS)
    payload = f"{user_id}.{nonce}.{expires}"
    return f"{payload}.{_sign(payload)}"


def read_state(state: str, cookie_nonce: str | None, now: float | None = None) -> uuid.UUID:
    """The user id from a state that is signed, unexpired and bound to this browser."""
    try:
        user_id, nonce, expires, sig = state.split(".")
        parsed = uuid.UUID(user_id)
        expires_at = int(expires)
    except ValueError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid state parameter")
    if not hmac.compare_digest(sig.encode(), _sign(f"{user_id}.{nonce}.{expires}").encode()):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid state parameter")
    if expires_at < (now or time.time()):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Sign-in link expired; try again")
    if not cookie_nonce or not hmac.compare_digest(nonce.encode(), cookie_nonce.encode()):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "This Google sign-in was started in a different browser",
        )
    return parsed


@router.get("/status")
async def google_status():
    """Whether Google Calendar sign-in is set up on this server."""
    return {"enabled": bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)}


@router.get("/auth-url")
async def get_google_auth_url(
    response: Response,
    user: User = Depends(get_current_user),
):
    """Generate a Google OAuth2 authorization URL.

    Call this with credentials included (fetch `credentials: "include"`), so the
    browser keeps the nonce cookie the callback checks."""
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Google Calendar integration is not configured",
        )

    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": SCOPES,
        "access_type": "offline",
        "prompt": "consent",
        "state": "",
    }
    nonce = secrets.token_urlsafe(24)
    params["state"] = make_state(user.id, nonce)
    # timeiq.app and api.timeiq.app are same-site, so Lax suffices and the cookie
    # rides along on Google's top-level redirect back to the callback.
    response.set_cookie(
        STATE_COOKIE,
        nonce,
        max_age=STATE_TTL_SECONDS,
        httponly=True,
        secure=settings.GOOGLE_REDIRECT_URI.startswith("https"),
        samesite="lax",
        path="/api/google",
    )
    auth_url = f"{GOOGLE_AUTH_URL}?{urlencode(params)}"
    return {"url": auth_url}


@router.get("/callback")
async def google_callback(
    state: str = Query(...),
    code: str | None = Query(default=None),
    error: str | None = Query(default=None),
    nonce_cookie: str | None = Cookie(default=None, alias=STATE_COOKIE),
    db: AsyncSession = Depends(get_db),
):
    """
    Handle the Google OAuth2 callback.
    Exchange the authorization code for tokens and create a calendar source.
    """
    if not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Google Calendar integration is not configured",
        )

    if state.startswith("m."):
        from app.routers.calendar_handoff import park_code
        return await park_code(db, "google", state, code, ("denied" if error == "access_denied" else "failed") if error else None, nonce_cookie)

    # This is a page the browser lands on, so every failure goes back to the
    # calendars page with a reason; a raw JSON error would strand the visitor.
    try:
        user_id = read_state(state, nonce_cookie)
        if not code:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Google returned no sign-in code ({error or 'no error'})")
        user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
        if user is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
        await connect_google(db, user, code)
        outcome = "connected"
    except CalendarAccessNotGranted:
        outcome = "no_calendar"
    except HTTPException as exc:
        await db.rollback()
        logger.warning("Google connect did not finish: %s", exc.detail)
        outcome = "failed"

    # Redirect back to frontend
    redirect = RedirectResponse(url=f"{settings.FRONTEND_URL}/calendars?google={outcome}")
    redirect.delete_cookie(STATE_COOKIE, path="/api/google")
    return redirect


class CalendarAccessNotGranted(HTTPException):
    """Google's consent screen lets people untick calendar access; the connection is useless without it."""
    def __init__(self):
        super().__init__(
            status.HTTP_400_BAD_REQUEST,
            "Google didn't give TimeIQ access to your calendar. Connect again and tick the box to let TimeIQ see your calendar events.",
        )


async def connect_google(db: AsyncSession, user: User, code: str) -> CalendarSource:
    """Exchange a sign-in code for tokens and add (or refresh) the user's Google calendar."""
    # Exchange authorization code for tokens
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "client_id": settings.GOOGLE_CLIENT_ID,
                    "client_secret": settings.GOOGLE_CLIENT_SECRET,
                    "code": code,
                    "grant_type": "authorization_code",
                    "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                },
            )
        token_data = resp.json() if resp.status_code == 200 else None
    except (httpx.TransportError, ValueError):
        # Google unreachable or an unreadable answer: a failed connect, like a refused code.
        token_data = None
    if not isinstance(token_data, dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Failed to exchange authorization code for tokens",
        )

    if CALENDAR_SCOPE not in (token_data.get("scope") or "").split():
        raise CalendarAccessNotGranted()
    access_token = token_data.get("access_token")
    refresh_token = token_data.get("refresh_token")
    expires_in = token_data.get("expires_in", 3600)
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)

    # The primary calendar's id is the account's email address.
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            info_resp = await client.get(
                "https://openidconnect.googleapis.com/v1/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
        email = info_resp.json().get("email") if info_resp.status_code == 200 else None
    except (httpx.TransportError, ValueError, AttributeError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Google didn't answer; try connecting again") from None

    calendar_name = "Google Calendar"
    calendar_id = "primary"
    if email:
        calendar_name = calendar_id = email

    # Reconnecting the same Google calendar refreshes its access instead of
    # adding a duplicate; that is also how a revoked connection gets fixed.
    source = (
        await db.execute(
            select(CalendarSource).where(
                CalendarSource.user_id == user.id,
                CalendarSource.type == "google",
                CalendarSource.google_calendar_id == calendar_id,
            )
        )
    ).scalars().first()
    if source is None:
        source = CalendarSource(user_id=user.id, type="google", google_calendar_id=calendar_id)
        db.add(source)
    source.name = calendar_name
    source.google_access_token = access_token
    source.google_refresh_token = refresh_token or source.google_refresh_token
    source.google_token_expires_at = expires_at
    source.is_active = True
    source.sync_status = "ok"
    source.sync_failures = 0
    source.failing_since = None
    source.last_sync_error = None
    source.broken_notified_at = None
    await db.flush()
    # First sync now, so events show up right after connecting (same as Outlook and ICS).
    now = datetime.now(timezone.utc)
    try:
        await sync_google_source(db, source)
        record_success(source, now)
    except Exception as exc:
        record_failure(source, classify(exc), now)
    await db.flush()
    return source
