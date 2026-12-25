"""Calendars an iPhone uploads: the upload itself, where its events count, and who may see them."""
from __future__ import annotations

import asyncio
import re
import uuid
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import delete, func, select, update

from app.config import settings
from app.database import async_session
from app.models import AvailabilityRule, Booking, CachedEvent, CalendarSource, EventType, User
from app.services.availability import find_conflicts, get_available_slots
from app.services.free_time import free_windows
from tests.test_qa_db_races import env  # noqa: F401

pytestmark = pytest.mark.skipif(
    not re.search(r"@localhost:5432/timeiq_qa\w*$", settings.async_database_url), reason="needs a local timeiq_qa database"
)

NY = ZoneInfo("America/New_York")
DAY = datetime.now(NY).date() + timedelta(days=7)


def at(hour: int, day: date = DAY, minute: int = 0) -> datetime:
    return datetime.combine(day, time(hour, minute), tzinfo=NY)


def event(start: datetime, minutes: int = 60, **kw) -> dict:
    return {"uid": f"{uuid.uuid4()}@icloud.com", "title": "Dentist", "starts_at": start.isoformat(),
            "ends_at": (start + timedelta(minutes=minutes)).isoformat(), **kw}


def all_day(first: date, last: date) -> dict:
    return {"uid": "trip", "title": "Trip", "is_all_day": True,
            "starts_at": f"{first}T00:00:00Z", "ends_at": f"{last + timedelta(days=1)}T00:00:00Z"}


async def send(env, events, device=None, *, connect=False, user=None, **kw):  # noqa: F811
    user = user or env.users[0]
    body = {"clerk_user_id": user.clerk_id, "name": "iPhone 17", "connect": connect, "events": events, **kw}
    return await env.client.put(f"/api/calendars/device/{device or DEVICE}", json=body)


DEVICE = uuid.uuid4()


async def rows(source_id) -> list[CachedEvent]:
    async with async_session() as db:
        found = await db.execute(select(CachedEvent).where(CachedEvent.calendar_source_id == source_id).order_by(CachedEvent.starts_at))
        return list(found.scalars())


async def host_with_type(env) -> tuple[User, EventType]:  # noqa: F811
    async with async_session() as db:
        user = await db.get(User, env.users[0].id)
        user.timezone = "America/New_York"
        db.add(AvailabilityRule(user_id=user.id, day_of_week=DAY.weekday(), start_time=time(9), end_time=time(17), is_active=True))
        et = EventType(user_id=user.id, name="Call", slug="call", duration_minutes=60, is_active=True)
        db.add(et)
        await db.commit()
        return user, et


async def slots(user, et) -> list[int]:
    async with async_session() as db:
        found = await get_available_slots(db, user, et, DAY)
    return [datetime.fromisoformat(s).astimezone(NY).hour for s in found if datetime.fromisoformat(s).astimezone(NY).minute == 0]


async def test_upload_blocks_slots_free_time_and_conflicts(env):  # noqa: F811
    user, et = await host_with_type(env)
    assert 10 in await slots(user, et)
    r = await send(env, [event(at(10), title="Dentist")], connect=True)
    assert r.status_code == 200, r.text
    assert r.json()["type"] == "device" and r.json()["last_synced_at"] and r.json()["sync_status"] == "ok"
    assert 10 not in await slots(user, et) and 11 in await slots(user, et)
    async with async_session() as db:
        assert await find_conflicts(db, user, at(10), at(11)) == ["Dentist"]
        day = (await free_windows(db, user, days=1, start_date=DAY))[0]
    assert all(datetime.fromisoformat(w["end"]) <= at(10) or datetime.fromisoformat(w["start"]) >= at(11) for w in day["windows"])


async def test_upload_replaces_everything_and_repeats_are_harmless(env):  # noqa: F811
    kept, dropped = event(at(10)), event(at(12))
    source = (await send(env, [kept, dropped], connect=True)).json()["id"]
    first = await rows(source)
    async with async_session() as db:
        await db.execute(update(CachedEvent).where(CachedEvent.id == first[0].id).values(travel_minutes=30))
        await db.commit()
    for _ in range(2):
        r = await send(env, [kept])
        assert r.status_code == 200 and r.json()["id"] == source
    after = await rows(source)
    assert [(e.id, e.travel_minutes) for e in after] == [(first[0].id, 30)]


async def test_parallel_uploads_from_one_phone_make_one_calendar(env):  # noqa: F811
    e = event(at(10))
    rs = await asyncio.gather(*[send(env, [e], connect=True) for _ in range(4)])
    assert [r.status_code for r in rs] == [200] * 4, [r.text for r in rs]
    assert len({r.json()["id"] for r in rs}) == 1
    assert len(await rows(rs[0].json()["id"])) == 1


async def test_a_bad_event_leaves_the_last_good_upload(env):  # noqa: F811
    source = (await send(env, [event(at(10))], connect=True)).json()["id"]
    backwards = {**event(at(12)), "ends_at": at(11).isoformat()}
    floating = {**event(at(12)), "starts_at": "2026-12-25T10:00:00"}
    for bad in (backwards, floating, event(at(12), title="x" * 501)):
        assert (await send(env, [event(at(9)), bad])).status_code == 422
    assert (await send(env, [event(at(9))] * 5001)).status_code == 422
    assert [e.starts_at for e in await rows(source)] == [at(10)]


async def test_all_day_events_cover_the_hosts_days(env):  # noqa: F811
    await host_with_type(env)
    source = (await send(env, [all_day(DAY, DAY + timedelta(days=1))], connect=True)).json()["id"]
    (e,) = await rows(source)
    assert e.is_all_day and e.starts_at == at(0) and e.ends_at == at(0, DAY + timedelta(days=2))


async def test_window_feed_echo_and_links(env):  # noqa: F811
    now = datetime.now(timezone.utc)
    source = (await send(env, [
        event(now - timedelta(days=30)), event(now + timedelta(days=120)),
        event(at(9), uid=f"cached-{uuid.uuid4()}@timeiq.app"), event(at(9), uid=f"booking-{uuid.uuid4()}@timeiq.app"),
        event(at(10), meeting_url="https://us02web.zoom.us/j/1"), event(at(11), meeting_url="https://evil.test/x", title="nul\x00"),
    ], connect=True)).json()["id"]
    assert [(e.starts_at, e.meeting_url, e.title) for e in await rows(source)] == [
        (at(10), "https://us02web.zoom.us/j/1", "Dentist"), (at(11), None, "nul")]


async def test_removed_calendar_stays_removed_until_shared_again(env):  # noqa: F811
    source = (await send(env, [event(at(10))], connect=True)).json()["id"]
    assert (await env.client.delete(f"/api/calendars/{source}")).status_code == 204
    assert await rows(source) == []
    assert (await send(env, [event(at(10))])).status_code == 410
    assert (await env.client.get("/api/calendars")).json() == []
    assert (await send(env, [event(at(10))], connect=True)).status_code == 200


async def test_one_accounts_events_never_reach_another(env):  # noqa: F811
    alice, bob = env.users[:2]
    await send(env, [event(at(10))], connect=True)
    env.as_user(bob)
    # Read for Alice, sent after the phone switched to Bob.
    assert (await send(env, [event(at(10))], connect=True, user=alice)).status_code == 409
    # Even the same phone id is Bob's own calendar, and refreshing needs his own choice.
    assert (await send(env, [event(at(10))], user=bob)).status_code == 410
    assert (await env.client.get("/api/calendars")).json() == []


async def test_deleting_the_account_deletes_the_events(env):  # noqa: F811
    source = (await send(env, [event(at(10))], connect=True)).json()["id"]
    async with async_session() as db:
        await db.execute(delete(User).where(User.id == env.users[0].id))
        await db.commit()
        assert await db.scalar(select(func.count()).where(CalendarSource.id == uuid.UUID(source))) == 0
    assert await rows(source) == []


async def shown(env) -> list[tuple[str, datetime]]:  # noqa: F811
    r = await env.client.get("/api/calendars/cached-events", params={"start": at(0).isoformat(), "end": at(23).isoformat()})
    return [(e["source_name"], datetime.fromisoformat(e["starts_at"]).astimezone(NY).hour) for e in r.json()]


async def test_directly_connected_copy_wins_even_after_a_move(env):  # noqa: F811
    user, et = await host_with_type(env)
    await send(env, [event(at(10), uid="standup@google.com"), event(at(15), uid="only-on-phone")], connect=True)
    async with async_session() as db:
        google = CalendarSource(user_id=user.id, type="google", name="Google", last_synced_at=datetime.now(timezone.utc) - timedelta(days=1))
        db.add(google)
        await db.flush()
        db.add(CachedEvent(calendar_source_id=google.id, user_id=user.id, title="Standup", ical_uid="standup@google.com",
                           starts_at=at(13), ends_at=at(14)))
        await db.commit()
    assert await shown(env) == [("Google", 13), ("iPhone 17", 15)]
    assert {10, 13, 15} & set(await slots(user, et)) == {10}
    # A broken connection no longer knows better than the phone.
    async with async_session() as db:
        await db.execute(update(CalendarSource).where(CalendarSource.id == google.id).values(sync_status="broken"))
        await db.commit()
    assert ("iPhone 17", 10) in await shown(env)


async def test_a_newer_reading_from_the_phone_outranks_a_connection_that_is_failing(env):  # noqa: F811
    """A connection that can't be reached is only called broken after three days. A meeting moved meanwhile is known from the phone alone."""
    user, et = await host_with_type(env)
    now = datetime.now(timezone.utc)
    await add_source(user, "google", [("moved@corp.com", at(10))], last_synced_at=now - timedelta(hours=6), sync_status="failing")
    await send(env, [event(at(14), uid="moved@corp.com")], connect=True)
    assert 14 not in await slots(user, et)
    # One read after the phone's still knows better, failing since or not.
    async with async_session() as db:
        await db.execute(update(CalendarSource).where(CalendarSource.user_id == user.id, CalendarSource.type == "google").values(last_synced_at=now + timedelta(hours=1)))
        await db.commit()
    assert 14 in await slots(user, et)


async def test_a_calendar_link_never_hides_a_meeting_the_phone_shows_at_another_time(env):  # noqa: F811
    """Google and Outlook refresh their published links hours late, so a sync that worked can still bring the old time."""
    user, et = await host_with_type(env)
    await send(env, [event(at(14), uid="moved@corp.com"), event(at(16), uid="same@corp.com")], connect=True)
    await add_source(user, "ics_url", [("moved@corp.com", at(10)), ("same@corp.com", at(16))], last_synced_at=datetime.now(timezone.utc) + timedelta(minutes=5))
    assert not {10, 14, 16} & set(await slots(user, et))
    assert await shown(env) == [("Ics_Url", 10), ("iPhone 17", 14), ("Ics_Url", 16)]


async def test_a_meeting_made_longer_blocks_its_whole_length(env):  # noqa: F811
    user, et = await host_with_type(env)
    now = datetime.now(timezone.utc)
    await add_source(user, "google", [("long@corp.com", at(10))], last_synced_at=now - timedelta(hours=6), sync_status="failing")
    await send(env, [event(at(10), 120, uid="long@corp.com")], connect=True)
    assert not {10, 11} & set(await slots(user, et))


async def test_two_phones_show_a_shared_event_once_from_the_newest(env):  # noqa: F811
    old, new = uuid.uuid4(), uuid.uuid4()
    await send(env, [event(at(10), uid="shared"), event(at(12), uid="old-only")], old, connect=True, name="Old iPhone")
    await send(env, [event(at(11), uid="shared")], new, connect=True, name="New iPhone")
    assert await shown(env) == [("New iPhone", 11), ("Old iPhone", 12)]
    await send(env, [event(at(10), uid="shared")], old)
    assert await shown(env) == [("Old iPhone", 10)]


async def test_own_invite_on_the_phone_blocks_nothing(env):  # noqa: F811
    user, et = await host_with_type(env)
    async with async_session() as db:
        db.add(Booking(event_type_id=et.id, host_user_id=user.id, visitor_name="G", visitor_email="g@example.com", starts_at=at(10),
                       ends_at=at(11), timezone="America/New_York", status="cancelled", ical_uid="mine@timeiq.app"))
        await db.commit()
    await send(env, [event(at(10), uid="mine@timeiq.app")], connect=True)
    assert 10 in await slots(user, et)


async def test_server_syncs_leave_the_phones_calendar_alone(env):  # noqa: F811
    from app.services.assistant import _has_calendar
    from app.services.email import send_connect_nudges
    from app.tasks import freshen_user_calendars, sync_all_active_calendars

    user = env.users[0]
    source = (await send(env, [event(at(10))], connect=True)).json()["id"]
    now = datetime.now(timezone.utc)
    async with async_session() as db:
        await db.execute(update(CalendarSource).where(CalendarSource.id == uuid.UUID(source)).values(last_synced_at=now - timedelta(days=30)))
        db.add(CachedEvent(calendar_source_id=uuid.UUID(source), user_id=user.id, title="Long past",
                           starts_at=now - timedelta(days=20), ends_at=now - timedelta(days=20)))
        await db.execute(update(User).where(User.id == user.id).values(created_at=now - timedelta(hours=24, minutes=30)))
        await db.commit()
    assert await freshen_user_calendars(user.id, 5) == 0
    await sync_all_active_calendars()
    # Stale events keep blocking; only what is long past goes, as at any sync.
    assert [e.title for e in await rows(source)] == ["Dentist"]
    assert (await env.client.post("/api/calendars/sync-all")).json() == {"synced": 0, "failed": 0}
    r = await env.client.post(f"/api/calendars/{source}/sync")
    assert r.status_code == 409 and "iPhone" in r.json()["detail"]
    (listed,) = (await env.client.get("/api/calendars")).json()
    assert listed["sync_status"] == "ok" and datetime.fromisoformat(listed["last_synced_at"]) == now - timedelta(days=30)
    assert await _has_calendar(user)
    await send_connect_nudges(now)
    assert user.email not in [m["to"][0] for m in env.mail]


async def add_source(user, type_: str, copies: list[tuple[str, datetime]], **kw) -> None:
    async with async_session() as db:
        source = CalendarSource(user_id=user.id, type=type_, name=type_.title(), **kw)
        db.add(source)
        await db.flush()
        db.add_all([CachedEvent(calendar_source_id=source.id, user_id=user.id, title="Direct", ical_uid=uid,
                                starts_at=start, ends_at=start + timedelta(hours=1)) for uid, start in copies])
        await db.commit()


async def test_an_emailed_copy_never_hides_the_phones(env):  # noqa: F811
    """A forwarded invite is read once and never updated, so it can't stand in for the phone's live copy."""
    user, et = await host_with_type(env)
    await add_source(user, "email", [("review@corp.com", at(10))])
    await send(env, [event(at(14), uid="review@corp.com")], connect=True)
    assert 14 not in await slots(user, et)


async def test_a_series_on_the_phone_is_not_hidden_by_one_invited_week(env):  # noqa: F811
    """Invited to one week on the connected account, to every week on the phone's: one UID for both."""
    user, et = await host_with_type(env)
    weeks = [at(10, DAY + timedelta(days=7 * n)) for n in range(4)]
    await add_source(user, "google", [("weekly@corp.com", weeks[2])], last_synced_at=datetime.now(timezone.utc))
    await send(env, [event(w, uid="weekly@corp.com") for w in weeks], connect=True)
    assert 10 not in await slots(user, et)


async def test_one_event_in_two_of_the_phones_calendars_counts_once(env):  # noqa: F811
    """Work and home accounts both invited: iOS lists the meeting under each."""
    twice = event(at(10), uid="shared@corp.com")
    await send(env, [twice, twice, event(at(12), uid=None), event(at(12), uid=None)], connect=True)
    assert await shown(env) == [("iPhone 17", 10), ("iPhone 17", 12), ("iPhone 17", 12)]


async def test_the_phones_copy_of_a_group_meeting_is_timeiqs_own(env):  # noqa: F811
    """TimeIQ holds the time itself. The phone's copy would show it twice, and keep it busy after a cancel."""
    user, et = await host_with_type(env)
    m = (await env.client.post("/api/group-meetings", json={
        "title": "Sync", "duration_minutes": 60, "participants": [{"email": "a@example.com"}],
        "window_start": str(DAY), "window_end": str(DAY)})).json()
    assert (await env.client.post(f"/api/group-meetings/{m['id']}/book", json={"starts_at": at(10).isoformat()})).status_code == 200
    copy = event(at(10), uid=f"group-{m['id']}@timeiq.app")
    await send(env, [copy], connect=True)
    assert await shown(env) == [("TimeIQ group meetings", 10)] and 10 not in await slots(user, et)
    # Someone invited by an address TimeIQ doesn't know as theirs has only the phone's copy.
    env.as_user(env.users[2])
    await send(env, [copy], connect=True, user=env.users[2])
    assert await shown(env) == [("iPhone 17", 10)]
    env.as_user(user)
    assert (await env.client.post(f"/api/group-meetings/{m['id']}/cancel")).status_code == 200
    assert await shown(env) == [] and 10 in await slots(user, et)
