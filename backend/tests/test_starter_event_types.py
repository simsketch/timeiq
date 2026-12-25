import os
import re
import uuid

import pytest
from sqlalchemy import delete, select

from app.auth import get_current_user_clerk_id
from app.database import async_session
from app.main import app
from app.models.event_type import EventType
from app.models.user import User
from tests.test_admin import clerk
from tests.test_qa_db_races import env  # noqa: F401

pytestmark = pytest.mark.skipif(
    not re.search(r"@(localhost|127\.0\.0\.1)(:\d+)?/", os.environ.get("DATABASE_URL", "")),
    reason="needs a local Postgres in DATABASE_URL",
)


@pytest.mark.asyncio
async def test_new_account_gets_30_minute_and_1_hour_meetings_once(env, monkeypatch):
    clerk_id = f"starter_{uuid.uuid4().hex[:10]}"
    clerk(monkeypatch, email=f"{clerk_id}@example.com")
    app.dependency_overrides[get_current_user_clerk_id] = lambda: clerk_id
    try:
        for _ in range(2):  # a second sync (existing account) adds nothing
            r = await env.client.post("/api/me/sync")
            assert r.status_code == 200, r.text
        async with async_session() as db:
            user = (await db.execute(select(User).where(User.clerk_id == clerk_id))).scalar_one()
            types = (await db.execute(select(EventType).where(EventType.user_id == user.id))).scalars().all()
            assert sorted((t.duration_minutes, t.slug, t.is_active) for t in types) == [
                (30, "30-minute-meeting", True), (60, "1-hour-meeting", True),
            ]
            await db.execute(delete(User).where(User.id == user.id))
            await db.commit()
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_sync_takes_the_device_zone_for_a_new_account_only(env, monkeypatch):
    clerk_id = f"tz_{uuid.uuid4().hex[:10]}"
    clerk(monkeypatch, email=f"{clerk_id}@example.com")
    app.dependency_overrides[get_current_user_clerk_id] = lambda: clerk_id
    try:
        assert (await env.client.post("/api/me/sync?tz=Not/AZone")).status_code == 200  # ignored, not a 422
        assert (await env.client.post("/api/me/sync?tz=Asia/Karachi")).json()["timezone"] == "Asia/Karachi"
        # Once the account has its own zone, a device in another zone (travel) doesn't change it.
        assert (await env.client.post("/api/me/sync?tz=Europe/Paris")).json()["timezone"] == "Asia/Karachi"
        async with async_session() as db:
            await db.execute(delete(User).where(User.clerk_id == clerk_id))
            await db.commit()
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_parallel_first_syncs_both_succeed_with_one_account(env, monkeypatch):
    """A new user's first page load fires several requests that each sync; none may 500."""
    import asyncio

    clerk_id = f"race_{uuid.uuid4().hex[:10]}"
    clerk(monkeypatch, email=f"{clerk_id}@example.com")
    app.dependency_overrides[get_current_user_clerk_id] = lambda: clerk_id
    try:
        rs = await asyncio.gather(*(env.client.post("/api/me/sync") for _ in range(4)))
        assert [r.status_code for r in rs] == [200] * 4, [r.text for r in rs]
        assert len({r.json()["id"] for r in rs}) == 1
        async with async_session() as db:
            users = (await db.execute(select(User).where(User.clerk_id == clerk_id))).scalars().all()
            assert len(users) == 1
            await db.execute(delete(User).where(User.clerk_id == clerk_id))
            await db.commit()
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
@pytest.mark.parametrize("via", ["app", "clerk webhook"])
async def test_a_new_accounts_booking_page_offers_times_before_any_setup(env, monkeypatch, via):
    from datetime import date, timedelta

    from app.routers.webhooks import _handle_user_created

    clerk_id = f"hours_{uuid.uuid4().hex[:10]}"
    email = f"{clerk_id}@example.com"
    clerk(monkeypatch, email=email)
    app.dependency_overrides[get_current_user_clerk_id] = lambda: clerk_id
    try:
        if via == "clerk webhook":
            await _handle_user_created({"id": clerk_id, "email_addresses": [{"id": "e", "email_address": email}], "primary_email_address_id": "e"})
        username = (await env.client.post("/api/me/sync")).json()["username"]
        monday = date.today() + timedelta(days=7 - date.today().weekday())
        counts = [
            len((await env.client.get(f"/api/public/{username}/30-minute-meeting/slots?date={monday + timedelta(days=d)}")).json())
            for d in (0, 4, 5, 6)
        ]
        assert counts == [16, 16, 0, 0]  # 9 to 5 on Monday and Friday, nothing at the weekend
        async with async_session() as db:
            await db.execute(delete(User).where(User.clerk_id == clerk_id))
            await db.commit()
    finally:
        app.dependency_overrides.clear()
