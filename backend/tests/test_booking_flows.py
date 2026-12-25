"""Booking flows against a real PostgreSQL database: concurrency, DST, buffers,
the booking horizon, event type deletion and reschedule slots.

These only run when DATABASE_URL points at a local throwaway database named
timeiq_qa*, and are skipped otherwise, so they can never touch a shared or
production database. "Now" is frozen at 2026-10-25 12:00 UTC so the fixed
dates below stay in the future. Email and calendar sync are stubbed."""
from __future__ import annotations

import asyncio
import re
import uuid
from datetime import datetime, timedelta, timezone

import pytest

from app.config import settings

if not re.search(r"@localhost:5432/timeiq_qa\w*$", settings.async_database_url):
    pytest.skip("needs a local timeiq_qa* database", allow_module_level=True)

import httpx  # noqa: E402
from icalendar import Calendar  # noqa: E402
from sqlalchemy import delete, select  # noqa: E402

from app.auth import get_current_user_clerk_id  # noqa: E402
from app.database import async_session, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Booking, CachedEvent, CalendarSource, EventType, User  # noqa: E402
from app.routers import bookings as bookings_router  # noqa: E402
from app.routers import event_types as event_types_router  # noqa: E402
from app.services import availability as availability_service  # noqa: E402
from app.services import email as email_service  # noqa: E402

NOW = datetime(2026, 10, 25, 12, tzinfo=timezone.utc)
MONDAY_9AM = "2026-11-02T09:00:00-05:00"


class FrozenDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        return NOW if tz is None else NOW.astimezone(tz)


@pytest.fixture
async def env(monkeypatch):
    for module in (availability_service, bookings_router, event_types_router):
        monkeypatch.setattr(module, "datetime", FrozenDatetime)

    async def no_sync(user_id, budget_seconds):
        return 0

    monkeypatch.setattr("app.tasks.freshen_user_calendars", no_sync)
    mail: list[dict] = []
    monkeypatch.setattr(email_service.resend.Emails, "send", lambda p, **kw: mail.append(p))

    key = uuid.uuid4().hex[:10]
    async with async_session() as db:
        host = User(clerk_id=f"t_{key}", username=f"t_{key}", email="host@example.com",
                    name="Host", timezone="America/New_York", subscription_status="active")
        db.add(host)
        await db.commit()
    app.dependency_overrides[get_current_user_clerk_id] = lambda: host.clerk_id
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        yield {"client": client, "host": host, "mail": mail}
    app.dependency_overrides.clear()
    async with async_session() as db:
        await db.execute(delete(User).where(User.clerk_id == f"t_{key}"))
        await db.commit()
    await engine.dispose()


async def make_event(env, **fields):
    r = await env["client"].post("/api/event-types", json={"name": "Call", "duration": 30, **fields})
    assert r.status_code == 201, r.text
    return r.json()


async def set_hours(env, start="09:00", end="17:00"):
    rules = [{"day_of_week": d, "start_time": start, "end_time": end} for d in range(7)]
    r = await env["client"].put("/api/availability-rules", json={"rules": rules})
    assert r.status_code == 200, r.text


def book_url(env, event, suffix="book"):
    return f"/api/public/{env['host'].username}/{event['slug']}/{suffix}"


def payload(start=MONDAY_9AM, **kw):
    return {"visitor_name": "Guest", "visitor_email": "guest@example.com", "starts_at": start,
            "timezone": "America/Chicago", **kw}


async def book(env, event, start=MONDAY_9AM):
    r = await env["client"].post(book_url(env, event), json=payload(start))
    assert r.status_code == 201, r.text
    async with async_session() as db:
        return await db.get(Booking, uuid.UUID(r.json()["id"]))


async def slots(env, event, day):
    r = await env["client"].get(book_url(env, event, f"slots?date={day}"))
    assert r.status_code == 200, r.text
    return [s["start"] for s in r.json()]


async def add_busy(env, start, end):
    async with async_session() as db:
        source = CalendarSource(user_id=env["host"].id, type="ics_url", name="busy",
                                ics_url="https://example.test/a.ics", last_synced_at=NOW)
        db.add(source)
        await db.flush()
        db.add(CachedEvent(user_id=env["host"].id, calendar_source_id=source.id, title="Busy",
                           starts_at=start, ends_at=end, is_all_day=False))
        await db.commit()


# QA-002
async def test_concurrent_bookings_of_one_slot_confirm_once(env):
    event = await make_event(env)
    await set_hours(env)
    rs = await asyncio.gather(*[
        env["client"].post(book_url(env, event), json=payload(visitor_email=f"g{i}@example.com"))
        for i in range(6)
    ])
    assert sorted(r.status_code for r in rs) == [201] + [409] * 5


async def test_concurrent_reschedules_use_the_booking_once(env):
    event = await make_event(env)
    await set_hours(env)
    b = await book(env, event)
    url = f"/api/public/bookings/{b.id}/reschedule?token={b.cancel_token}"
    rs = await asyncio.gather(*[
        env["client"].post(url, json=payload(f"2026-11-02T{10 + i}:00:00-05:00")) for i in range(4)
    ])
    assert [r.status_code for r in rs].count(201) == 1
    async with async_session() as db:
        confirmed = (await db.execute(select(Booking).where(
            Booking.host_user_id == env["host"].id, Booking.status == "confirmed"))).scalars().all()
    assert len(confirmed) == 1


# QA-014
async def test_fall_back_day_offers_both_one_oclock_hours(env):
    event = await make_event(env)
    await set_hours(env, "00:00", "04:00")
    offered = await slots(env, event, "2026-11-01")
    assert "2026-11-01T01:00:00-04:00" in offered and "2026-11-01T01:00:00-05:00" in offered
    assert len(offered) == 10  # five elapsed hours of 30-minute slots
    b = await book(env, event, "2026-11-01T01:30:00-04:00")
    assert b.ends_at - b.starts_at == timedelta(minutes=30)


async def test_fall_back_busy_event_uses_elapsed_end(env):
    event = await make_event(env)
    await set_hours(env, "00:00", "04:00")
    # 01:45-02:00 EST; the 01:30 EDT slot really ends at 01:00 EST.
    await add_busy(env, datetime(2026, 11, 1, 6, 45, tzinfo=timezone.utc), datetime(2026, 11, 1, 7, tzinfo=timezone.utc))
    offered = await slots(env, event, "2026-11-01")
    assert "2026-11-01T01:30:00-04:00" in offered
    assert "2026-11-01T01:30:00-05:00" not in offered


# QA-013
async def test_existing_bookings_keep_their_own_buffer(env):
    buffered = await make_event(env, buffer_time=30)
    plain = await make_event(env, name="Plain", buffer_time=0)
    await set_hours(env)
    await book(env, buffered)
    assert "2026-11-02T09:30:00-05:00" not in await slots(env, plain, "2026-11-02")
    r = await env["client"].post(book_url(env, plain), json=payload("2026-11-02T09:30:00-05:00"))
    assert r.status_code == 409
    assert "2026-11-02T10:00:00-05:00" in await slots(env, plain, "2026-11-02")


async def test_buffer_applies_around_calendar_events_and_across_rule_edges(env):
    event = await make_event(env, buffer_time=15)
    await set_hours(env)
    # 08:30-09:00 New York, before the rule starts
    await add_busy(env, datetime(2026, 11, 2, 13, 30, tzinfo=timezone.utc), datetime(2026, 11, 2, 14, tzinfo=timezone.utc))
    offered = await slots(env, event, "2026-11-02")
    assert "2026-11-02T09:00:00-05:00" not in offered
    assert "2026-11-02T09:30:00-05:00" in offered


# QA-012
async def test_no_slots_or_bookings_beyond_the_horizon(env):
    event = await make_event(env)
    await set_hours(env)
    assert availability_service.BOOKING_HORIZON_DAYS == 90
    assert await slots(env, event, "2027-01-20")  # day 87
    assert await slots(env, event, "2027-01-25") == []  # day 92
    r = await env["client"].post(book_url(env, event), json=payload("2027-01-25T09:00:00-05:00"))
    assert r.status_code == 400 and "90 days" in r.json()["detail"]


# QA-024
async def test_invalid_visitor_timezone_is_422(env):
    event = await make_event(env)
    await set_hours(env)
    r = await env["client"].post(book_url(env, event), json=payload(timezone="Mars/Olympus"))
    assert r.status_code == 422


# QA-025 / QA-026 / QA-031
async def test_event_type_intake_and_null_handling(env):
    event = await make_event(env, collect_company=True, require_phone=True)
    assert event["collect_phone"] and event["require_phone"] and event["collect_company"]
    r = await env["client"].patch(f"/api/event-types/{event['id']}", json={"collect_phone": False})
    assert r.json()["collect_phone"] is False and r.json()["require_phone"] is False
    for field in ("name", "duration", "is_active"):
        r = await env["client"].patch(f"/api/event-types/{event['id']}", json={field: None})
        assert r.status_code == 422, (field, r.text)


# QA-008
async def test_event_type_with_upcoming_bookings_cannot_be_deleted(env):
    event = await make_event(env)
    await set_hours(env)
    b = await book(env, event)
    r = await env["client"].delete(f"/api/event-types/{event['id']}")
    assert r.status_code == 409 and "upcoming bookings" in r.json()["detail"]
    ids = [x["id"] for x in (await env["client"].get("/api/bookings")).json()]
    assert str(b.id) in ids


async def test_event_type_with_past_bookings_is_archived(env):
    event = await make_event(env)
    async with async_session() as db:
        db.add(Booking(event_type_id=uuid.UUID(event["id"]), host_user_id=env["host"].id,
                       visitor_name="Past", visitor_email="p@example.com", timezone="UTC",
                       starts_at=NOW - timedelta(days=3), ends_at=NOW - timedelta(days=3, minutes=-30),
                       status="confirmed", cancel_token=uuid.uuid4().hex))
        await db.commit()
    deleted = await env["client"].delete(f"/api/event-types/{event['id']}")
    assert deleted.status_code == 204
    assert (await env["client"].get("/api/event-types")).json() == []
    assert len((await env["client"].get("/api/bookings")).json()) == 1
    assert (await env["client"].patch(f"/api/event-types/{event['id']}", json={"name": "x"})).status_code == 404
    again = await make_event(env)
    assert again["slug"] == event["slug"]  # archiving frees the slug


async def test_event_type_without_bookings_is_deleted(env):
    event = await make_event(env)
    deleted = await env["client"].delete(f"/api/event-types/{event['id']}")
    assert deleted.status_code == 204
    async with async_session() as db:
        assert await db.get(EventType, uuid.UUID(event["id"])) is None


async def test_deleting_a_host_still_removes_their_bookings(env):
    event = await make_event(env)
    await set_hours(env)
    await book(env, event)
    async with async_session() as db:
        await db.delete(await db.get(User, env["host"].id))
        await db.commit()
        left = (await db.execute(select(Booking).where(Booking.host_user_id == env["host"].id))).all()
    assert left == []


# QA-027
async def test_reschedule_slots_ignore_the_bookings_own_place(env):
    event = await make_event(env, max_bookings_per_day=1)
    await set_hours(env)
    b = await book(env, event)
    assert await slots(env, event, "2026-11-02") == []
    url = f"/api/public/bookings/{b.id}/slots?date=2026-11-02"
    r = await env["client"].get(f"{url}&token={b.cancel_token}")
    assert r.status_code == 200
    offered = [s["start"] for s in r.json()]
    assert MONDAY_9AM in offered and "2026-11-02T10:00:00-05:00" in offered
    assert (await env["client"].get(f"{url}&token=wrong")).status_code == 404
    assert (await env["client"].post(f"/api/public/bookings/{b.id}/cancel?token={b.cancel_token}")).status_code == 200
    assert (await env["client"].get(f"{url}&token={b.cancel_token}")).status_code == 400


# QA-009
async def test_reschedule_updates_and_cancel_removes_the_same_invite(env):
    event = await make_event(env)
    await set_hours(env)
    b = await book(env, event)

    def invite(mail):
        cal = Calendar.from_ical(mail["attachments"][0]["content"])
        ev = cal.walk("VEVENT")[0]
        return str(cal["method"]), str(ev["uid"]), int(ev["sequence"])

    assert invite(env["mail"][0]) == ("REQUEST", f"{b.id}@timeiq.app", 0)
    r = await env["client"].post(f"/api/public/bookings/{b.id}/reschedule?token={b.cancel_token}",
                                 json=payload("2026-11-02T11:00:00-05:00"))
    assert r.status_code == 201
    assert invite(env["mail"][2]) == ("REQUEST", f"{b.id}@timeiq.app", 1)
    async with async_session() as db:
        new = await db.get(Booking, uuid.UUID(r.json()["id"]))
    assert (await env["client"].post(f"/api/public/bookings/{new.id}/cancel?token={new.cancel_token}")).status_code == 200
    assert [invite(m) for m in env["mail"][4:]] == [("CANCEL", f"{b.id}@timeiq.app", 2)] * 2


# Host-made bookings from the dashboard

def host_payload(event, start=MONDAY_9AM, **kw):
    return {"event_type_id": event["id"], "visitor_name": "Aghil", "visitor_email": "aghil@example.com",
            "starts_at": start, "timezone": "America/New_York", **kw}


async def test_host_books_outside_availability_and_guest_gets_invite(env):
    event = await make_event(env, location="https://zoom.us/j/1")
    await set_hours(env, "09:00", "17:00")
    # 10pm is outside the host's hours; the host can still book it by hand.
    r = await env["client"].post("/api/bookings", json=host_payload(event, "2026-11-02T22:00:00-05:00"))
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["status"] == "confirmed" and body["price_cents"] is None
    assert body["ends_at"].startswith("2026-11-03T03:30")
    guest = [m for m in env["mail"] if m["to"] == ["aghil@example.com"]]
    assert len(guest) == 1 and guest[0]["attachments"]
    assert "zoom.us/j/1" in guest[0]["html"]


async def test_host_booking_warns_on_overlap_unless_allowed(env):
    event = await make_event(env)
    first = await env["client"].post("/api/bookings", json=host_payload(event))
    assert first.status_code == 201, first.text
    clash = await env["client"].post("/api/bookings", json=host_payload(event, "2026-11-02T09:15:00-05:00", visitor_name="Bea"))
    assert clash.status_code == 409
    assert "Booking with Aghil" in clash.json()["detail"]
    forced = await env["client"].post("/api/bookings", json=host_payload(event, "2026-11-02T09:15:00-05:00", allow_conflict=True))
    assert forced.status_code == 201, forced.text


async def test_host_booking_rejects_past_and_foreign_event_types(env):
    event = await make_event(env)
    past = await env["client"].post("/api/bookings", json=host_payload(event, "2026-10-20T09:00:00-04:00"))
    assert past.status_code == 400
    missing = await env["client"].post("/api/bookings", json=host_payload({"id": str(uuid.uuid4())}))
    assert missing.status_code == 404


async def test_host_booking_invites_extra_guests(env):
    event = await make_event(env)
    r = await env["client"].post("/api/bookings", json=host_payload(
        event, guest_emails=["bea@example.com", "AGHIL@example.com", "bea@example.com"]))
    assert r.status_code == 201, r.text
    assert r.json()["guest_emails"] == ["bea@example.com"]
    guest = next(m for m in env["mail"] if m["to"] == ["aghil@example.com"])
    assert guest["cc"] == ["bea@example.com"]
    ics = guest["attachments"][0]["content"]
    assert "mailto:bea@example.com" in ics


async def test_booking_title_names_the_invite_emails_and_moves_with_it(env):
    event = await make_event(env)
    r = await env["client"].post("/api/bookings", json=host_payload(event, title="Teamadoo"))
    assert r.status_code == 201, r.text
    assert r.json()["title"] == "Teamadoo"
    guest = next(m for m in env["mail"] if m["to"] == ["aghil@example.com"])
    assert "Teamadoo" in guest["subject"]
    assert "SUMMARY:Teamadoo" in guest["attachments"][0]["content"]
    moved = await env["client"].post(f"/api/bookings/{r.json()['id']}/reschedule", json={"starts_at": "2026-11-02T10:00:00-05:00"})
    assert moved.status_code == 201, moved.text
    assert moved.json()["title"] == "Teamadoo"


async def test_host_drags_booking_to_new_time(env):
    event = await make_event(env)
    first = (await env["client"].post("/api/bookings", json=host_payload(event, guest_emails=["bea@example.com"]))).json()
    other = await env["client"].post("/api/bookings", json=host_payload(event, "2026-11-02T13:00:00-05:00", visitor_name="Cy", visitor_email="cy@example.com"))
    assert other.status_code == 201
    # Overlapping only itself is fine: moving 9:00 to 9:15 isn't a clash.
    moved = await env["client"].post(f"/api/bookings/{first['id']}/reschedule", json={"starts_at": "2026-11-02T09:15:00-05:00"})
    assert moved.status_code == 201, moved.text
    new = moved.json()
    assert new["starts_at"].startswith("2026-11-02T14:15") and new["guest_emails"] == ["bea@example.com"]
    assert new["rescheduled_from_id"] == first["id"]
    # Onto another booking needs allow_conflict.
    clash = await env["client"].post(f"/api/bookings/{new['id']}/reschedule", json={"starts_at": "2026-11-02T13:00:00-05:00"})
    assert clash.status_code == 409 and "Booking with Cy" in clash.json()["detail"]
    forced = await env["client"].post(f"/api/bookings/{new['id']}/reschedule", json={"starts_at": "2026-11-02T13:00:00-05:00", "allow_conflict": True})
    assert forced.status_code == 201
    # The old booking is used up, and past times are refused.
    again = await env["client"].post(f"/api/bookings/{first['id']}/reschedule", json={"starts_at": "2026-11-02T15:00:00-05:00"})
    assert again.status_code == 400
    past = await env["client"].post(f"/api/bookings/{forced.json()['id']}/reschedule", json={"starts_at": "2026-10-20T09:00:00-04:00"})
    assert past.status_code == 400


async def test_host_booking_takes_a_custom_length(env):
    event = await make_event(env)
    r = await env["client"].post("/api/bookings", json=host_payload(event, duration_minutes=90))
    assert r.status_code == 201, r.text
    assert r.json()["ends_at"].startswith("2026-11-02T15:30")
    bad = await env["client"].post("/api/bookings", json=host_payload(event, "2026-11-02T13:00:00-05:00", duration_minutes=2))
    assert bad.status_code == 422


# Push notifications to the host's phone

class FakeExpo:
    def __init__(self, sent, tickets):
        self.sent, self.tickets = sent, tickets

    def __call__(self, timeout=None):
        return self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def post(self, url, json=None, headers=None):
        self.sent.append(json)
        return httpx.Response(200, json={"data": self.tickets(json)})


async def test_guest_booking_pushes_to_host_phone_and_drops_dead_tokens(env, monkeypatch):
    from types import SimpleNamespace
    from app.models.push_device import PushDevice
    from app.services import push

    sent: list = []
    live, dead = "ExponentPushToken[live]", "ExponentPushToken[dead]"
    tickets = lambda msgs: [
        {"status": "error", "details": {"error": "DeviceNotRegistered"}} if m["to"] == dead else {"status": "ok"} for m in msgs
    ]
    monkeypatch.setattr(push, "httpx", SimpleNamespace(AsyncClient=FakeExpo(sent, tickets)))
    for token in (live, dead):
        r = await env["client"].post("/api/me/push-devices", json={"token": token, "platform": "ios"})
        assert r.status_code == 204, r.text
    assert (await env["client"].post("/api/me/push-devices", json={"token": "not-a-token-at-all", "platform": "ios"})).status_code == 400

    event = await make_event(env)
    await set_hours(env)
    booking = await book(env, event)
    assert len(sent) == 1
    assert {m["to"] for m in sent[0]} == {live, dead}
    assert sent[0][0]["title"] == "New booking"
    assert {m["to"] for m in sent[0] if m.get("contentAvailable") and "title" not in m} == {live, dead}  # wakes the app too
    assert sent[0][0]["body"] == "Guest · Call · Mon Nov 2, 9:00 AM"
    assert sent[0][0]["data"]["booking_id"] == str(booking.id)
    async with async_session() as db:
        tokens = set((await db.execute(select(PushDevice.token).where(PushDevice.user_id == env["host"].id))).scalars())
    assert tokens == {live}

    assert (await env["client"].post(f"/api/public/bookings/{booking.id}/cancel?token={booking.cancel_token}")).status_code == 200
    assert sent[-1][0]["title"] == "Booking cancelled"

    # The phone can stop its pushes after its session has ended.
    signed_in = dict(app.dependency_overrides)
    app.dependency_overrides.clear()
    assert (await env["client"].post("/api/me/push-devices/remove", json={"token": live})).status_code == 204
    app.dependency_overrides.update(signed_in)
    async with async_session() as db:
        assert not (await db.execute(select(PushDevice).where(PushDevice.user_id == env["host"].id))).first()


# --- Weekly series -------------------------------------------------------------------------------

SERIES_START = "2026-10-26T14:00:00-04:00"  # Monday 2 PM; daylight saving ends on Nov 1


def _invite(mail):
    return Calendar.from_ical(mail["attachments"][0]["content"])


def _weeks(cal):
    import recurring_ical_events
    return sorted(e["DTSTART"].dt.astimezone(timezone.utc) for e in recurring_ical_events.of(cal).between(NOW, NOW + timedelta(days=400)))


async def _series(env, weeks=4, **kw):
    event = await make_event(env)
    r = await env["client"].post("/api/bookings/series", json={
        **host_payload(event, SERIES_START, guest_emails=["emad@example.com"], duration_minutes=45), "weeks": weeks, **kw})
    assert r.status_code == 201, r.text
    return r.json()


async def test_series_is_one_repeating_invite_that_keeps_wall_clock_time_and_skips_clashes(env):
    await add_busy(env, datetime(2026, 11, 9, 19, tzinfo=timezone.utc), datetime(2026, 11, 9, 20, tzinfo=timezone.utc))
    body = await _series(env)
    starts = [datetime.fromisoformat(b["starts_at"]) for b in body["bookings"]]
    # 2 PM New York each week: 18:00 UTC before the change, 19:00 after.
    assert starts == [datetime(2026, 10, 26, 18, tzinfo=timezone.utc), datetime(2026, 11, 2, 19, tzinfo=timezone.utc),
                      datetime(2026, 11, 16, 19, tzinfo=timezone.utc)]
    assert [s["starts_at"] for s in body["skipped"]] == ["2026-11-09T19:00:00Z"] and body["skipped"][0]["conflicts"] == ["Busy"]
    assert all(b["series_id"] == body["series_id"] for b in body["bookings"])
    guest = [m for m in env["mail"] if m["to"] == ["aghil@example.com"]]
    assert len(guest) == 1 and guest[0]["cc"] == ["emad@example.com"]  # one email for the whole series
    assert "4 meetings" in guest[0]["html"] and "Not on Nov 9" in guest[0]["html"]
    cal = _invite(guest[0])
    assert "TZID=America/New_York" in guest[0]["attachments"][0]["content"] and cal.walk("VTIMEZONE")
    assert _weeks(cal) == starts  # the invite's own expansion matches the booked weeks
    async with async_session() as db:
        from app.services.billing import meetings_used
        assert await meetings_used(db, env["host"].id) == 1  # a series counts once


async def test_cancelling_one_week_updates_the_series_instead_of_cancelling_it(env):
    body = await _series(env)
    env["mail"].clear()
    week = body["bookings"][1]
    r = await env["client"].patch(f"/api/bookings/{week['id']}")
    assert r.status_code == 200, r.text
    guest = [m for m in env["mail"] if m["to"] == ["aghil@example.com"]]
    assert len(guest) == 1 and "method=REQUEST" in guest[0]["attachments"][0]["content_type"]
    assert "rest of the weekly meeting stays on" in guest[0]["html"]
    cal = _invite(guest[0])
    assert str(cal.walk("VEVENT")[0]["UID"]) == f"{body['series_id']}@timeiq.app"
    assert datetime.fromisoformat(week["starts_at"]) not in _weeks(cal) and len(_weeks(cal)) == 3


async def test_moving_one_week_takes_it_out_of_the_series(env):
    body = await _series(env)
    env["mail"].clear()
    week = body["bookings"][2]
    r = await env["client"].post(f"/api/bookings/{week['id']}/reschedule", json={"starts_at": "2026-11-10T10:00:00-05:00"})
    assert r.status_code == 201, r.text
    assert r.json()["series_id"] is None
    guest = [m for m in env["mail"] if m["to"] == ["aghil@example.com"]]
    series_update, moved = (_invite(m) for m in guest)
    assert datetime.fromisoformat(week["starts_at"]) not in _weeks(series_update)
    assert str(moved.walk("VEVENT")[0]["UID"]) != f"{body['series_id']}@timeiq.app" and "RRULE" not in moved.walk("VEVENT")[0]


async def test_cancelling_the_series_withdraws_the_invite(env):
    body = await _series(env, weeks=3)
    env["mail"].clear()
    r = await env["client"].post(f"/api/bookings/{body['bookings'][0]['id']}/cancel-series")
    assert r.status_code == 200, r.text
    assert {b["status"] for b in r.json()} == {"cancelled"} and len(r.json()) == 3
    guest = [m for m in env["mail"] if m["to"] == ["aghil@example.com"]]
    assert len(guest) == 1 and "method=CANCEL" in guest[0]["attachments"][0]["content_type"]
    assert "The weekly meeting was cancelled." in guest[0]["html"]
    again = await env["client"].post(f"/api/bookings/{body['bookings'][0]['id']}/cancel-series")
    assert again.status_code == 400


async def test_guest_cancelling_or_moving_one_week_keeps_the_series(env):
    await set_hours(env)
    body = await _series(env)
    first, last = body["bookings"][0], body["bookings"][-1]
    env["mail"].clear()
    r = await env["client"].post(f"/api/public/bookings/{first['id']}/cancel?token={first['cancel_token']}")
    assert r.status_code == 200, r.text
    r = await env["client"].post(f"/api/public/bookings/{last['id']}/reschedule?token={last['cancel_token']}",
                                 json=host_payload({"id": first["event_type_id"]}, "2026-11-17T10:00:00-05:00"))
    assert r.status_code == 201, r.text
    guest = [m for m in env["mail"] if m["to"] == ["aghil@example.com"]]
    series_uid = f"{body['series_id']}@timeiq.app"
    for mail in guest:
        event = _invite(mail).walk("VEVENT")[0]
        assert not (str(event["UID"]) == series_uid and "method=CANCEL" in mail["attachments"][0]["content_type"])
    async with async_session() as db:
        moved = await db.get(Booking, uuid.UUID(r.json()["id"]))
        assert moved.series_id is None and moved.ical_uid != series_uid
    remaining = _weeks(_invite([m for m in guest if str(_invite(m).walk("VEVENT")[0]["UID"]) == series_uid][-1]))
    assert remaining == [datetime.fromisoformat(b["starts_at"]) for b in body["bookings"][1:3]]


async def test_ending_a_series_after_some_weeks_keeps_the_ones_that_happened(env, monkeypatch):
    body = await _series(env)
    later = datetime(2026, 11, 5, 12, tzinfo=timezone.utc)  # after the first two weeks

    class Later(datetime):
        @classmethod
        def now(cls, tz=None):
            return later if tz is None else later.astimezone(tz)

    monkeypatch.setattr(bookings_router, "datetime", Later)
    env["mail"].clear()
    r = await env["client"].post(f"/api/bookings/{body['bookings'][0]['id']}/cancel-series")
    assert r.status_code == 200, r.text
    assert len(r.json()) == 2  # the two upcoming weeks
    guest = [m for m in env["mail"] if m["to"] == ["aghil@example.com"]]
    assert len(guest) == 1 and "method=REQUEST" in guest[0]["attachments"][0]["content_type"]
    assert _weeks(_invite(guest[0])) == [datetime.fromisoformat(b["starts_at"]) for b in body["bookings"][:2]]


async def test_synced_copies_of_own_invites_never_clash_and_the_card_names_real_clashes(env):
    from types import SimpleNamespace

    from app.services import assistant
    from app.services.availability import find_conflicts

    event = await make_event(env)
    booked = (await env["client"].post("/api/bookings", json=host_payload(event))).json()
    start = datetime.fromisoformat(booked["starts_at"])
    async with async_session() as db:
        own = (await db.get(Booking, uuid.UUID(booked["id"]))).ical_uid
        source = CalendarSource(user_id=env["host"].id, type="ics_url", name="google", ics_url="https://example.test/g.ics", last_synced_at=NOW)
        db.add(source)
        await db.flush()
        # Google's copy of the invite TimeIQ sent, which lingers after a cancel.
        db.add(CachedEvent(user_id=env["host"].id, calendar_source_id=source.id, title="Aghil 1:1", ical_uid=own,
                           starts_at=start, ends_at=start + timedelta(minutes=30), is_all_day=False))
        await db.commit()
    assert (await env["client"].patch(f"/api/bookings/{booked['id']}")).status_code == 200
    async with async_session() as db:
        assert await find_conflicts(db, env["host"], start, start + timedelta(minutes=30)) == []
    await add_busy(env, start, start + timedelta(hours=1))
    card = await assistant._describe(SimpleNamespace(id=env["host"].id, timezone="America/New_York"), [
        {"tool": "book_meeting", "input": {"email": "n@example.com", "starts_at": MONDAY_9AM, "duration_minutes": 30}}])
    assert card.endswith('It overlaps "Busy" on your calendar. Confirm books it anyway.')


async def test_travel_time_blocks_around_an_event_and_survives_sync(env):
    from app.services.availability import find_conflicts
    from app.services.calendar_sync import _replace_cached_events
    from app.services.free_time import free_windows

    event = await make_event(env)
    await set_hours(env)
    # A game 12:00-13:00 New York on Monday, repeated on Tuesday.
    game = datetime(2026, 11, 2, 17, tzinfo=timezone.utc)
    rows = [dict(title="Game", starts_at=d, ends_at=d + timedelta(hours=1), is_all_day=False,
                 external_id="g", ical_uid="g@school", meeting_url=None) for d in (game, game + timedelta(days=1))]
    async with async_session() as db:
        source = CalendarSource(user_id=env["host"].id, type="ics_url", name="school", ics_url="https://example.test/s.ics", last_synced_at=NOW)
        db.add(source)
        await db.flush()
        await _replace_cached_events(db, source, rows)
        await db.commit()

    async def listed():
        r = await env["client"].get("/api/calendars/cached-events?start=2026-11-02T00:00:00Z&end=2026-11-05T00:00:00Z")
        return r.json()

    before = await listed()
    url = f"/api/calendars/cached-events/{before[0]['id']}"
    assert (await env["client"].patch(url, json={"travel_minutes": 121})).status_code == 422
    assert (await env["client"].patch(url, json={"travel_minutes": 60})).status_code == 204

    async with async_session() as db:  # the next sync, with Monday's game moved by half an hour
        rows[0] = {**rows[0], "starts_at": game + timedelta(minutes=30), "ends_at": game + timedelta(minutes=90)}
        await _replace_cached_events(db, await db.get(CalendarSource, source.id), rows)
        await db.commit()
    after = await listed()
    assert [e["travel_minutes"] for e in after] == [60, 60]
    assert after[1]["id"] == before[1]["id"]

    offered = await slots(env, event, "2026-11-03")
    assert "2026-11-03T10:30:00-05:00" in offered and "2026-11-03T14:00:00-05:00" in offered
    assert not {f"2026-11-03T{t}:00-05:00" for t in ("11:00", "11:30", "13:00", "13:30")} & set(offered)
    tuesday = game + timedelta(days=1)
    async with async_session() as db:
        host = await db.get(User, env["host"].id)
        days = await free_windows(db, host, days=3, now=NOW, start_date=tuesday.date())
        assert [w["end"] for w in days[0]["windows"]][0] == (tuesday - timedelta(hours=1)).isoformat()
        half = timedelta(minutes=30)
        assert await find_conflicts(db, host, tuesday - half, tuesday) == ["Travel time for Game"]
        assert await find_conflicts(db, host, tuesday, tuesday + half) == ["Game"]
        assert await find_conflicts(db, host, tuesday - 3 * half, tuesday - 2 * half) == []


async def test_guest_reschedule_keeps_a_custom_length_and_checks_all_of_it(env):
    event = await make_event(env)  # 30 minutes
    await set_hours(env)
    made = (await env["client"].post("/api/bookings", json=host_payload(event, duration_minutes=90))).json()
    async with async_session() as db:
        b = await db.get(Booking, uuid.UUID(made["id"]))
    await add_busy(env, datetime(2026, 11, 3, 16, tzinfo=timezone.utc), datetime(2026, 11, 3, 17, tzinfo=timezone.utc))  # Tue 11-12
    info = (await env["client"].get(f"/api/public/bookings/{b.id}?token={b.cancel_token}")).json()
    assert info["duration_minutes"] == 90
    # Times are offered for the meeting's own 90 minutes: from 10:00 it would run
    # into the 11:00 event, and from 16:00 past the end of the day.
    offered = await env["client"].get(f"/api/public/bookings/{b.id}/slots?date=2026-11-03&token={b.cancel_token}")
    assert [s["start"][11:16] for s in offered.json()] == [
        "09:00", "09:30", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30"]
    url = f"/api/public/bookings/{b.id}/reschedule?token={b.cancel_token}"
    r = await env["client"].post(url, json=payload("2026-11-03T10:00:00-05:00"))
    assert r.status_code == 409, r.text
    r = await env["client"].post(url, json=payload("2026-11-03T09:00:00-05:00"))
    assert r.status_code == 201, r.text
    moved = r.json()
    assert datetime.fromisoformat(moved["ends_at"]) - datetime.fromisoformat(moved["starts_at"]) == timedelta(minutes=90)


async def test_a_booking_can_move_after_its_event_type_is_switched_off(env):
    event = await make_event(env)
    await set_hours(env)
    made = (await env["client"].post("/api/bookings", json=host_payload(event))).json()
    async with async_session() as db:
        b = await db.get(Booking, uuid.UUID(made["id"]))
        host = await db.get(User, b.host_user_id)
    assert (await env["client"].patch(f"/api/event-types/{event['id']}", json={"is_active": False})).status_code == 200
    # The guest's page names the host by name, and still offers and accepts times.
    info = (await env["client"].get(f"/api/public/bookings/{b.id}?token={b.cancel_token}")).json()
    assert (info["username"], info["host_name"]) == (host.username, host.name)
    offered = (await env["client"].get(f"/api/public/bookings/{b.id}/slots?date=2026-11-03&token={b.cancel_token}")).json()
    r = await env["client"].post(f"/api/public/bookings/{b.id}/reschedule?token={b.cancel_token}", json=payload(offered[0]["start"]))
    assert r.status_code == 201, r.text


async def test_editing_an_event_type_without_renaming_keeps_its_link(env):
    first, second = await make_event(env), await make_event(env)
    assert (first["slug"], second["slug"]) == ("call", "call-1")
    assert (await env["client"].delete(f"/api/event-types/{first['id']}")).status_code == 204
    # The edit form always sends the name, changed or not.
    r = await env["client"].patch(f"/api/event-types/{second['id']}", json={"name": "Call", "duration": 45})
    assert r.status_code == 200, r.text
    assert r.json()["slug"] == "call-1"
    assert (await env["client"].get(book_url(env, second, "slots?date=2026-11-02"))).status_code == 200
    renamed = await env["client"].patch(f"/api/event-types/{second['id']}", json={"name": "Intro"})
    assert renamed.json()["slug"] == "intro"


async def test_share_availability_ignores_the_synced_copy_of_a_cancelled_invite(env):
    from app.services.free_time import free_windows

    event = await make_event(env)
    await set_hours(env)
    booked = (await env["client"].post("/api/bookings", json=host_payload(event))).json()
    start = datetime.fromisoformat(booked["starts_at"])
    async with async_session() as db:
        own = (await db.get(Booking, uuid.UUID(booked["id"]))).ical_uid
        source = CalendarSource(user_id=env["host"].id, type="ics_url", name="google", ics_url="https://example.test/g.ics", last_synced_at=NOW)
        db.add(source)
        await db.flush()
        db.add(CachedEvent(user_id=env["host"].id, calendar_source_id=source.id, title="Aghil 1:1", ical_uid=own,
                           starts_at=start, ends_at=start + timedelta(minutes=30), is_all_day=False))
        await db.commit()
    assert (await env["client"].patch(f"/api/bookings/{booked['id']}")).status_code == 200
    # The booking page offers the freed time again; shared availability must agree.
    assert MONDAY_9AM in await slots(env, event, "2026-11-02")
    async with async_session() as db:
        days = await free_windows(db, await db.get(User, env["host"].id), days=1, now=NOW, start_date=start.date())
    assert days[0]["windows"][0]["start"] == start.isoformat()


@pytest.mark.parametrize("day", ["9999-12-31", "0001-01-01"])
async def test_slots_for_an_absurd_date_are_empty_not_a_crash(env, day):
    event = await make_event(env)
    await set_hours(env, "00:00", "23:59")
    assert await slots(env, event, day) == []
    b = await book(env, event)
    r = await env["client"].get(f"/api/public/bookings/{b.id}/slots?date={day}&token={b.cancel_token}")
    assert r.status_code == 200 and r.json() == []


@pytest.mark.parametrize("start", ["0001-01-01T00:00:00+14:00", "9999-12-31T23:59:00-12:00"])
async def test_booking_an_absurd_start_is_refused_not_a_crash(env, start):
    event = await make_event(env)
    await set_hours(env)
    r = await env["client"].post(book_url(env, event), json=payload(start))
    assert r.status_code in (400, 422), r.text
    r = await env["client"].post("/api/bookings", json=host_payload(event, start))
    assert r.status_code in (400, 422), r.text


async def test_cancelling_two_weeks_at_once_takes_both_off_the_series(env):
    from app.models.booking import BookingSeries

    body = await _series(env)
    one, two = body["bookings"][1], body["bookings"][2]
    rs = await asyncio.gather(
        env["client"].patch(f"/api/bookings/{one['id']}"),
        env["client"].post(f"/api/public/bookings/{two['id']}/cancel?token={two['cancel_token']}"),
    )
    assert [r.status_code for r in rs] == [200, 200], [r.text for r in rs]
    async with async_session() as db:
        series = await db.get(BookingSeries, uuid.UUID(body["series_id"]))
    gone = {datetime.fromisoformat(d) for d in series.exdates}
    assert gone == {datetime.fromisoformat(b["starts_at"]) for b in (one, two)}


async def test_closing_an_account_while_a_guest_cancels_takes_every_week_off_the_series(env, monkeypatch):
    from app.models.booking import BookingSeries
    from app.services import booking_payments

    monkeypatch.setattr(booking_payments, "datetime", FrozenDatetime)

    body = await _series(env)
    one = body["bookings"][1]

    async def close():
        async with async_session() as db:
            await booking_payments.cancel_upcoming_bookings(db, await db.get(User, env["host"].id))
    guest, _ = await asyncio.gather(
        env["client"].post(f"/api/public/bookings/{one['id']}/cancel?token={one['cancel_token']}"), close())
    assert guest.status_code < 500, guest.text
    async with async_session() as db:
        series = await db.get(BookingSeries, uuid.UUID(body["series_id"]))
    assert {datetime.fromisoformat(d) for d in series.exdates} == {datetime.fromisoformat(b["starts_at"]) for b in body["bookings"]}


async def test_saving_hours_twice_at_once_never_errors(env):
    rules = {"rules": [{"day_of_week": d, "start_time": "09:00", "end_time": "17:00"} for d in range(5)]}
    for _ in range(2):  # the first save, then a save over existing hours
        rs = await asyncio.gather(*[env["client"].put("/api/availability-rules", json=rules) for _ in range(3)])
        assert [r.status_code for r in rs] == [200] * 3, [r.text for r in rs]
    assert len((await env["client"].get("/api/availability-rules")).json()) == 5


async def test_creating_an_event_type_twice_at_once_never_errors(env):
    rs = await asyncio.gather(*[env["client"].post("/api/event-types", json={"name": "Call", "duration": 30}) for _ in range(3)])
    assert [r.status_code for r in rs] == [201] * 3, [r.text for r in rs]
    assert sorted(r.json()["slug"] for r in rs) == ["call", "call-1", "call-2"]
