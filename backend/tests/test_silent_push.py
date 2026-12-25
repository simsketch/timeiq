"""Silent pushes: which iPhones are woken, how often, and that nothing waits on them."""
from __future__ import annotations

import asyncio
import re
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import select, update

from app.config import settings
from app.database import async_session
from app.models import Booking, CachedEvent, CalendarSource, EventType
from app.models.group_meeting import GroupMeeting
from app.models.push_device import PushDevice
from app.services import push
from tests.test_qa_db_races import env  # noqa: F401

pytestmark = pytest.mark.skipif(
    not re.search(r"@localhost:5432/timeiq_qa\w*$", settings.async_database_url), reason="needs a local timeiq_qa database"
)


@pytest.fixture
def expo(monkeypatch):
    """Expo's push service: every message sent, in batches. Set `fail` to have it break."""
    state = SimpleNamespace(batches=[], fail=None)

    class Client:
        def __init__(self, **kw): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *exc): return False

        async def post(self, url, json=None, headers=None):
            if state.fail:
                raise state.fail
            state.batches.append(json)
            return httpx.Response(200, json={"data": [{"status": "ok"} for _ in json]})

    monkeypatch.setattr(push, "httpx", SimpleNamespace(AsyncClient=Client))
    return state


def silent(expo, token) -> list[dict]:
    return [m for batch in expo.batches for m in batch if m["to"] == token and m.get("contentAvailable")]


async def phone(user, platform="ios", **kw) -> str:
    token = f"ExponentPushToken[{uuid.uuid4().hex}]"
    async with async_session() as db:
        db.add(PushDevice(token=token, user_id=user.id, platform=platform, **kw))
        await db.commit()
    return token


async def shared_calendar(user, age: timedelta):
    async with async_session() as db:
        db.add(CalendarSource(user_id=user.id, type="device", name="iPhone", device_id=uuid.uuid4(),
                              last_synced_at=datetime.now(timezone.utc) - age))
        await db.commit()


async def add_booking(user, **kw):
    start = datetime.now(timezone.utc) + timedelta(days=3)
    async with async_session() as db:
        et = (await db.execute(select(EventType).where(EventType.user_id == user.id))).scalar_one_or_none()
        if et is None:
            et = EventType(user_id=user.id, name="Call", slug="call", duration_minutes=30)
            db.add(et)
            await db.flush()
        db.add(Booking(event_type_id=et.id, host_user_id=user.id, visitor_name="Guest", visitor_email="g@example.com",
                       starts_at=start, ends_at=start + timedelta(minutes=30), timezone="UTC", **kw))
        await db.commit()


async def age(token, **columns):
    async with async_session() as db:
        await db.execute(update(PushDevice).where(PushDevice.token == token).values(**columns))
        await db.commit()


async def test_a_booking_wakes_the_phone_in_the_same_request_as_its_alert(env, expo):  # noqa: F811
    user = env.users[0]
    iphone, android = await phone(user), await phone(user, "android")
    await push.notify(user.id, "New booking", "Guest", {"booking_id": "1"}, refresh=True)
    assert len(expo.batches) == 1
    assert {m["to"] for m in expo.batches[0] if m.get("title")} == {iphone, android}
    # Nothing that shows, sounds or badges, and nothing about the account.
    assert silent(expo, iphone) == [{"to": iphone, "contentAvailable": True, "priority": "normal", "data": {"kind": "refresh"}}]
    assert not silent(expo, android)

    # Every booking still notifies; the phone is woken for three at most.
    for _ in range(4):
        await push.notify(user.id, "New booking", "Guest", refresh=True)
    assert [len([m for m in b if m.get("title")]) for b in expo.batches] == [2] * 5
    assert len(silent(expo, iphone)) == 3


async def test_a_change_the_limit_held_back_is_caught_up_by_the_cron(env, expo):  # noqa: F811
    user, now = env.users[0], datetime.now(timezone.utc)
    token = await phone(user, last_seen_at=now - timedelta(days=1), silent_sent_at=now - timedelta(minutes=5),
                        silent_busy_until=now + push.BOOKING_AHEAD + timedelta(minutes=5))
    await add_booking(user)
    await push.refresh_outdated_phones()
    assert not silent(expo, token)
    await age(token, silent_busy_until=now + push.BOOKING_AHEAD)
    await push.refresh_outdated_phones()
    await push.refresh_outdated_phones()
    assert len(silent(expo, token)) == 1


async def test_cron_wakes_only_phones_with_something_new(env, expo):  # noqa: F811
    now = datetime.now(timezone.utc)
    booked, cancelled, idle = env.users
    long_ago = now - timedelta(days=2)
    tokens = [await phone(u, last_seen_at=now - timedelta(hours=5)) for u in env.users]
    await add_booking(booked, created_at=now - timedelta(hours=1))
    await add_booking(cancelled, created_at=long_ago, status="cancelled", cancelled_at=now - timedelta(hours=1))
    await add_booking(idle, created_at=long_ago)
    opened_since = await phone(booked, last_seen_at=now)
    await push.refresh_outdated_phones()
    assert [len(silent(expo, t)) for t in tokens] == [1, 1, 0]
    assert not silent(expo, opened_since)


async def test_cron_counts_group_meetings_and_unpaid_holds_that_ran_out(env, expo):  # noqa: F811
    now = datetime.now(timezone.utc)
    guest, host, _ = env.users
    tokens = [await phone(u, last_seen_at=now - timedelta(hours=5)) for u in env.users]
    async with async_session() as db:
        meeting = GroupMeeting(organizer_id=host.id, title="Board", duration_minutes=30, window_start=now.date(), window_end=now.date())
        source = CalendarSource(user_id=guest.id, type="meetings", name="Group meetings")
        db.add_all([meeting, source])
        await db.flush()
        db.add(CachedEvent(calendar_source_id=source.id, user_id=guest.id, group_meeting_id=meeting.id, title="Board",
                           starts_at=now, ends_at=now + timedelta(minutes=30)))
        await db.commit()
    await add_booking(host, created_at=now - timedelta(days=1), status="expired", payment_expires_at=now - timedelta(hours=1))
    await push.refresh_outdated_phones()
    assert [len(silent(expo, t)) for t in tokens] == [1, 1, 0]


async def test_cron_asks_for_old_shared_calendars_at_a_slow_pace_and_gives_up(env, expo):  # noqa: F811
    now = datetime.now(timezone.utc)
    old, recent, abandoned = env.users
    tokens = [await phone(u) for u in env.users]
    await shared_calendar(old, push.UPLOAD_AFTER + timedelta(minutes=1))
    await shared_calendar(recent, timedelta(minutes=30))
    await shared_calendar(abandoned, push.GIVE_UP_AFTER + timedelta(hours=1))
    await push.refresh_outdated_phones()
    assert [len(silent(expo, t)) for t in tokens] == [1, 0, 0]
    # No answer from the phone: it is asked again after UPLOAD_AFTER, not every SILENT_GAP.
    await age(tokens[0], silent_sent_at=now - push.SILENT_GAP * 2, silent_busy_until=now - push.SILENT_GAP)
    await push.refresh_outdated_phones()
    assert len(silent(expo, tokens[0])) == 1
    await age(tokens[0], silent_sent_at=now - push.UPLOAD_AFTER - timedelta(minutes=1))
    await push.refresh_outdated_phones()
    assert len(silent(expo, tokens[0])) == 2


async def test_a_guest_opening_the_page_asks_once_for_old_calendars(env, expo):  # noqa: F811
    host, fresh, _ = env.users
    token, fresh_token = await phone(host), await phone(fresh)
    await shared_calendar(host, timedelta(minutes=11))
    await shared_calendar(fresh, timedelta(minutes=9))
    visits = [env.client.post(f"/api/public/{host.username}/calendars/refresh") for _ in range(5)]
    visits.append(env.client.post(f"/api/public/{fresh.username}/calendars/refresh"))
    answers = await asyncio.gather(*visits)
    assert [r.json() for r in answers] == [{"refreshed": False}] * 6
    assert len(silent(expo, token)) == 1 and not silent(expo, fresh_token)
    # The booking that guest then makes still wakes the phone.
    await push.notify(host.id, "New booking", "Guest", refresh=True)
    assert len(silent(expo, token)) == 2


async def test_a_push_that_fails_breaks_nothing(env, expo):  # noqa: F811
    host = env.users[0]
    await phone(host)
    await shared_calendar(host, timedelta(hours=1))
    expo.fail = httpx.ConnectTimeout("Expo is down")
    r = await env.client.post(f"/api/public/{host.username}/calendars/refresh")
    assert r.status_code == 200 and r.json() == {"refreshed": False}
    await push.notify(host.id, "New booking", "Guest", refresh=True)


async def test_cron_needs_its_secret(env, expo, monkeypatch):  # noqa: F811
    monkeypatch.setattr(settings, "CRON_SECRET", "cron-test")
    assert (await env.client.get("/api/cron/refresh-phones", headers={"Authorization": "Bearer wrong"})).status_code == 401
    r = await env.client.get("/api/cron/refresh-phones", headers={"Authorization": "Bearer cron-test"})
    assert r.status_code == 200 and r.json()["status"] == "ok"
