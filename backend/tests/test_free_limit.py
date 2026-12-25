"""At the free limit: hosts keep the meetings they have, and can't win free ones back."""
from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timedelta, timezone

import stripe

from app.database import async_session
from app.models.booking import Booking
from app.models.event_type import EventType
from app.models.user import User
from app.services import billing
from tests.test_qa_db_races import env, pytestmark  # noqa: F401


async def get(user):
    async with async_session() as db:
        return await db.get(User, user.id)


async def meetings(user, n, past=False, price=None):
    async with async_session() as db:
        et = EventType(user_id=user.id, name="Call", slug=f"c{uuid.uuid4().hex[:6]}", duration_minutes=30)
        db.add(et)
        await db.flush()
        out = []
        for i in range(n):
            at = datetime.now(timezone.utc) + timedelta(days=(-5 if past else 5) - i)
            b = Booking(event_type_id=et.id, host_user_id=user.id, visitor_name="G", visitor_email="g@example.com",
                        starts_at=at, ends_at=at + timedelta(minutes=30), timezone="UTC", status="confirmed",
                        cancel_token=uuid.uuid4().hex, price_cents=price,
                        stripe_payment_intent_id=f"pi_{uuid.uuid4().hex}" if price else None,
                        stripe_connect_account_id="acct_x" if price else None)
            db.add(b)
            out.append(b)
        await db.commit()
        return et, out


async def test_cancelling_a_meeting_already_held_does_not_refill_the_allowance(env):
    u = env.users[1]
    env.as_user(u)
    _, held = await meetings(u, 2, past=True)
    before = (await env.client.get("/api/billing/status")).json()["free_meetings_left"]
    for b in held:
        r = await env.client.patch(f"/api/bookings/{b.id}")
    after = (await env.client.get("/api/billing/status")).json()["free_meetings_left"]
    assert (before, after) == (1, 1)


async def test_parallel_host_bookings_stop_at_the_limit(env, monkeypatch):
    async def none(*a, **k):
        return 0
    monkeypatch.setattr("app.routers.bookings.freshen_host_calendars", none)
    u = env.users[1]
    env.as_user(u)
    et, _ = await meetings(u, 2)
    at = datetime.now(timezone.utc) + timedelta(days=20)
    rs = await asyncio.gather(*[env.client.post("/api/bookings", json={
        "event_type_id": str(et.id), "visitor_name": "G", "visitor_email": f"p{i}@example.com", "timezone": "UTC",
        "starts_at": (at + timedelta(hours=i)).isoformat()}) for i in range(5)])
    async with async_session() as db:
        used = await billing.meetings_used(db, u.id)
    assert used <= billing.FREE_MEETINGS, f"{used} meetings booked on a {billing.FREE_MEETINGS}-meeting allowance: {[r.status_code for r in rs]}"


async def test_host_can_still_see_and_cancel_booked_meetings_after_the_free_ones(env, monkeypatch):
    monkeypatch.setattr(stripe.Refund, "create", lambda **k: {"id": "re_1", "status": "succeeded"})
    u = env.users[1]
    env.as_user(u)
    _, bs = await meetings(u, 3, price=5000)
    codes = [(await env.client.get("/api/bookings")).status_code, (await env.client.patch(f"/api/bookings/{bs[0].id}")).status_code]
    assert codes == [200, 200], codes


async def test_in_app_assistant_tools_do_not_push_web_purchase(env, monkeypatch):
    from app import mcp_server
    from app.services import assistant
    u = env.users[1]
    await meetings(u, 3)
    from app.main import app
    app.dependency_overrides.clear()  # real token auth
    with assistant.request_token(await get(u)) as token:
        reset = mcp_server._token.set(token)
        try:
            ok, text = await assistant._run_tool(mcp_server, "get_free_times", {})
        finally:
            mcp_server._token.reset(reset)
    assert "timeiq.app/pricing" not in text


async def test_an_unpaid_hold_cancelled_after_its_start_uses_nothing(env):
    u = env.users[1]
    _, (hold,) = await meetings(u, 1, past=True, price=5000)
    async with async_session() as db:
        b = await db.get(Booking, hold.id)
        b.status, b.cancelled_at, b.stripe_payment_intent_id = "cancelled", datetime.now(timezone.utc), None
        await db.commit()
        assert await billing.meetings_used(db, u.id) == 0
        b.stripe_payment_intent_id = "pi_paid"  # paid and held
        await db.commit()
        assert await billing.meetings_used(db, u.id) == 1
