"""Regressions found by earlier audits: outages of the services TimeIQ calls, all-day dates,
copies of its own invites, account deletion, and limits on lists and host-sent email."""
from __future__ import annotations

import asyncio
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from unittest.mock import AsyncMock
from zoneinfo import ZoneInfo

import anthropic
import httpx
import pytest
from sqlalchemy import func, select

from app import auth
from app.config import settings
from app.database import async_session
from app.models import Booking, CalendarSource, User
from app.models.lead import Lead
from app.models.user_email_alias import EmailAddressNotice, UserEmailAlias
from app.services import calendar_sync, email_import, microsoft_calendar
from tests.test_device_calendars import add_source, at, event, host_with_type, rows, send, shown, slots
from tests.test_qa_db_races import env  # noqa: F401

pytestmark = pytest.mark.skipif(
    not re.search(r"@localhost:5432/timeiq_qa\w*$", settings.async_database_url), reason="needs a local timeiq_qa database"
)


def answer(monkeypatch, handler):
    """Every outbound request the app makes goes to `handler`."""
    real = httpx.AsyncClient.__init__

    def init(self, *args, **kwargs):
        if not isinstance(kwargs.get("transport"), httpx.ASGITransport):
            kwargs["transport"] = httpx.MockTransport(handler)
        real(self, *args, **kwargs)

    monkeypatch.setattr(httpx.AsyncClient, "__init__", init)


def unreachable(request):
    raise httpx.ConnectTimeout("timed out", request=request)


# --- Outages ---------------------------------------------------------------------


@pytest.mark.parametrize("failure", ["down", "refused", "hangs"])
async def test_a_pasted_schedule_says_so_when_the_ai_is_down(env, monkeypatch, failure):  # noqa: F811
    request = httpx.Request("POST", "https://ai.test")

    async def extract(*args):
        if failure == "hangs":
            await asyncio.sleep(5)
        if failure == "refused":
            raise anthropic.APIStatusError("bad key", response=httpx.Response(401, request=request), body=None)
        raise anthropic.APIConnectionError(request=request)

    monkeypatch.setattr(email_import, "extract_events", extract)
    monkeypatch.setattr(email_import, "TEXT_IMPORT_SECONDS", 0.05, raising=False)
    r = await env.client.post("/api/email-imports/text", json={"text": "Practice Mon 5pm"})
    assert r.status_code == 503 and "Try again" in r.json()["detail"], r.text


async def test_account_sync_survives_a_clerk_timeout(env, monkeypatch):  # noqa: F811
    answer(monkeypatch, unreachable)
    r = await env.client.post("/api/me/sync")
    assert r.status_code == 502 and r.json()["detail"], r.text


async def test_signing_in_while_clerk_is_unreachable_is_not_a_crash(env, monkeypatch):  # noqa: F811
    """A server that just started has no signing keys yet."""
    import jwt

    from app.main import app

    app.dependency_overrides.clear()
    monkeypatch.setattr(auth, "_jwks_cache", {"keys": None, "fetched_at": 0})
    answer(monkeypatch, unreachable)
    token = jwt.encode({"sub": "user_x"}, "k" * 32, headers={"kid": "k1"})
    r = await env.client.get("/api/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 503 and r.json()["detail"], r.text


# --- Phone copies ------------------------------------------------------------------


async def test_a_week_cancelled_on_google_frees_the_phones_copy_at_once(env):  # noqa: F811
    user, et = await host_with_type(env)
    weeks = [at(10), at(10) + timedelta(days=7)]
    work_and_home = event(at(15), uid="shared@corp.com")
    await add_source(user, "google", [("weekly@corp.com", w) for w in weeks] + [("shared@corp.com", at(15)), ("once@corp.com", at(12))],
                     last_synced_at=datetime.now(timezone.utc))
    phone = (await send(env, [*(event(w, uid="weekly@corp.com") for w in weeks), work_and_home, work_and_home,
                              event(at(12), uid="once@corp.com")], connect=True)).json()["id"]
    assert not {10, 12, 15} & set(await slots(user, et))
    async with async_session() as db:
        google = (await db.execute(select(CalendarSource).where(CalendarSource.user_id == user.id, CalendarSource.type == "google"))).scalar_one()
        left = dict(title="Weekly", ical_uid="weekly@corp.com", external_id="w2", starts_at=weeks[1], ends_at=weeks[1] + timedelta(hours=1),
                    is_all_day=False, meeting_url=None)
        await calendar_sync._replace_cached_events(db, google, [left])
        await db.commit()
    free = await slots(user, et)
    assert 10 in free and 12 in free
    # The phone also has this one from another account, where nobody cancelled it.
    assert 15 not in free
    assert [e.starts_at for e in await rows(phone)] == [at(15), weeks[1]]


def google_row(uid: str, start: datetime) -> dict:
    return dict(title="Direct", ical_uid=uid, external_id=uid, starts_at=start, ends_at=start + timedelta(hours=1), is_all_day=False, meeting_url=None)


async def resync(user, type_: str, left: list[tuple[str, datetime]]) -> None:
    async with async_session() as db:
        source = (await db.execute(select(CalendarSource).where(CalendarSource.user_id == user.id, CalendarSource.type == type_))).scalar_one()
        await calendar_sync._replace_cached_events(db, source, [google_row(*e) for e in left])
        await db.commit()


async def test_an_event_deleted_from_one_account_stays_busy_on_the_phones_other_account(env):  # noqa: F811
    """The usual setup: personal Google connected directly, only the work calendar shared from the phone. Deleting
    the personal copy of a meeting both accounts were invited to says nothing about the work one."""
    user, et = await host_with_type(env)
    personal = [("gym@me.com", at(9)), ("lunch@me.com", at(12)), ("school@me.com", at(16))]
    await add_source(user, "google", [("review@corp.com", at(10)), *personal], last_synced_at=datetime.now(timezone.utc))
    await send(env, [event(at(10), uid="review@corp.com"), event(at(14), uid="standup@corp.com")], connect=True)
    await resync(user, "google", personal)
    assert 10 not in await slots(user, et)


async def test_replacing_a_calendars_link_keeps_the_phones_events(env):  # noqa: F811
    """The source now reads another calendar. The old one's events are still on, and still on the phone."""
    user, et = await host_with_type(env)
    await add_source(user, "ics_url", [("review@corp.com", at(10))], last_synced_at=datetime.now(timezone.utc))
    await send(env, [event(at(10), uid="review@corp.com")], connect=True)
    await resync(user, "ics_url", [("match@club.com", at(15))])
    assert not {10, 15} & set(await slots(user, et))


# --- TimeIQ's own invites ------------------------------------------------------------


async def test_a_synced_copy_of_an_own_invite_is_not_listed_beside_the_booking(env):  # noqa: F811
    user, et = await host_with_type(env)
    async with async_session() as db:
        db.add(Booking(event_type_id=et.id, host_user_id=user.id, visitor_name="Gail", visitor_email="g@example.com", starts_at=at(10),
                       ends_at=at(11), timezone="America/New_York", status="confirmed", ical_uid="mine@timeiq.app"))
        (await db.get(User, user.id)).feed_token = token = uuid.uuid4().hex
        await db.commit()
    await add_source(user, "google", [("mine@timeiq.app", at(10)), ("lunch@corp.com", at(12))])
    assert await shown(env) == [("Google", 12)]
    feed = (await env.client.get(f"/api/public/feed/{token}.ics")).text
    assert feed.count("BEGIN:VEVENT") == 2 and feed.count("SUMMARY:Direct") == 1


# --- All-day dates -------------------------------------------------------------------


def google_day(first, last):
    return {"id": "g", "iCalUID": "g", "summary": "G", "start": {"date": str(first)}, "end": {"date": str(last)}}


def outlook_day(first, last):
    return {"id": "o", "iCalUId": "o", "subject": "O", "showAs": "busy", "isAllDay": True,
            "start": {"dateTime": f"{first}T00:00:00.0000000", "timeZone": "UTC"}, "end": {"dateTime": f"{last}T00:00:00.0000000", "timeZone": "UTC"}}


@pytest.mark.parametrize("zone", ["Pacific/Kiritimati", "Pacific/Pago_Pago", "Etc/GMT+12", "America/New_York", "Asia/Tokyo", "UTC"])
async def test_all_day_events_give_their_dates_in_every_zone(env, zone):  # noqa: F811
    first = datetime.now(ZoneInfo(zone)).date() + timedelta(days=3)
    last = first + timedelta(days=2)
    user = env.users[0]
    async with async_session() as db:
        (await db.get(User, user.id)).timezone = zone
        google, outlook = (CalendarSource(user_id=user.id, type=t, name=t) for t in ("google", "microsoft"))
        db.add_all([google, outlook])
        await db.flush()
        tz = ZoneInfo(zone)
        await calendar_sync._replace_cached_events(db, google, calendar_sync._google_rows([google_day(first, last)], tz))
        await calendar_sync._replace_cached_events(db, outlook, microsoft_calendar._microsoft_rows([outlook_day(first, last)], tz))
        await db.commit()
    listed = (await env.client.get("/api/calendars/cached-events")).json()
    assert [(e["start_date"], e["end_date"]) for e in listed] == [(str(first), str(last))] * 2
    # Both block the host's own days, and still carry the times shipped apps read.
    assert {(datetime.fromisoformat(e["starts_at"]), e["is_all_day"]) for e in listed} == {(datetime.combine(first, datetime.min.time(), tz), True)}


async def test_all_day_events_keep_their_dates_when_the_account_changes_zone(env, monkeypatch):  # noqa: F811
    day = date.today() + timedelta(days=4)

    async def extract(*args):
        return email_import.Extraction(events=[email_import.ExtractedEvent(title="Tournament", date=str(day), all_day=True)])

    monkeypatch.setattr(email_import, "extract_events", extract)
    imported = (await env.client.post("/api/email-imports/text", json={"text": "x"})).json()["events"][0]
    assert (imported["start_date"], imported["end_date"]) == (str(day), str(day + timedelta(days=1)))
    for zone in ("Pacific/Kiritimati", "Pacific/Pago_Pago"):
        assert (await env.client.patch("/api/me", json={"timezone": zone})).status_code == 200
        (e,) = (await env.client.get("/api/calendars/cached-events")).json()
        assert e["start_date"] == str(day)
        assert datetime.fromisoformat(e["starts_at"]) == datetime.combine(day, datetime.min.time(), ZoneInfo(zone))


async def test_changing_the_zone_while_a_calendar_syncs_is_not_a_crash(env):  # noqa: F811
    """A sync replaces the rows the zone change is about to move."""
    user = env.users[0]
    day = date.today() + timedelta(days=4)
    async with async_session() as db:
        google = CalendarSource(user_id=user.id, type="google", name="G")
        db.add(google)
        await db.flush()
        rows = calendar_sync._google_rows([google_day(day, day + timedelta(days=1))], ZoneInfo("UTC"))
        await calendar_sync._replace_cached_events(db, google, rows)
        await db.commit()
        await calendar_sync._replace_cached_events(db, google, rows)
        change = asyncio.create_task(env.client.patch("/api/me", json={"timezone": "Asia/Tokyo"}))
        await asyncio.sleep(0.5)  # it is waiting for the sync
        await db.commit()
    r = await change
    assert r.status_code == 200, r.text


async def test_timed_events_have_no_dates(env):  # noqa: F811
    await add_source(env.users[0], "google", [("a", at(10))])
    (e,) = (await env.client.get("/api/calendars/cached-events")).json()
    assert e["start_date"] is None and e["end_date"] is None


# --- Deleting an account -----------------------------------------------------------------


@pytest.mark.parametrize("google_answers", [True, False])
async def test_deleting_an_account_forgets_leads_and_ends_googles_access(env, monkeypatch, google_answers):  # noqa: F811
    from app.main import app
    from app.auth import get_current_user_clerk_id, require_session_auth

    monkeypatch.setattr("app.services.billing.cancel_before_account_deletion", AsyncMock())
    user, other = env.users[:2]
    app.dependency_overrides[get_current_user_clerk_id] = lambda: user.clerk_id
    app.dependency_overrides[require_session_auth] = lambda: None
    key = uuid.uuid4().hex[:8]
    async with async_session() as db:
        (await db.get(User, user.id)).email = f"Me-{key}@example.com"
        db.add(UserEmailAlias(user_id=user.id, email=f"alias-{key}@example.com", verified_at=datetime.now(timezone.utc), verification_sent_at=datetime.now(timezone.utc)))
        db.add_all([Lead(email=f"{who}-{key}@example.com", source="meeting-cost", data={}) for who in ("me", "alias", "stranger")])
        db.add_all([
            CalendarSource(user_id=user.id, type="google", name="G", google_calendar_id="mine@gmail.com", google_refresh_token="mine"),
            CalendarSource(user_id=user.id, type="google", name="S", google_calendar_id="shared@gmail.com", google_refresh_token="shared"),
            CalendarSource(user_id=other.id, type="google", name="S", google_calendar_id="shared@gmail.com", google_refresh_token="theirs"),
        ])
        await db.commit()
    revoked = []

    def handler(request):
        if request.url.host == "oauth2.googleapis.com":
            assert request.url.path == "/revoke"
            revoked.append(request.content.decode())
            if not google_answers:
                raise httpx.ConnectTimeout("timed out", request=request)
        return httpx.Response(200, json={})

    answer(monkeypatch, handler)
    r = await env.client.delete("/api/me")
    assert r.status_code == 204, r.text
    # Google ends access for the whole Google account, so one another TimeIQ account still uses stays.
    assert revoked == ["token=mine"]
    async with async_session() as db:
        assert await db.get(User, user.id) is None
        left = (await db.scalars(select(Lead).where(Lead.email.like(f"%-{key}@example.com")))).all()
        assert [lead.email for lead in left] == [f"stranger-{key}@example.com"]
        await db.delete(left[0])
        await db.commit()


async def test_deleting_an_account_while_clerk_is_down_keeps_it(env, monkeypatch):  # noqa: F811
    from app.main import app
    from app.auth import require_session_auth

    monkeypatch.setattr("app.services.billing.cancel_before_account_deletion", AsyncMock())
    app.dependency_overrides[require_session_auth] = lambda: None
    answer(monkeypatch, unreachable)
    r = await env.client.delete("/api/me")
    assert r.status_code == 502 and r.json()["detail"], r.text
    async with async_session() as db:
        assert await db.get(User, env.users[0].id) is not None


# --- Limits ------------------------------------------------------------------------------


async def test_the_bookings_list_is_bounded_and_can_be_paged(env, monkeypatch):  # noqa: F811
    from app.routers import bookings

    user, et = await host_with_type(env)
    async with async_session() as db:
        db.add_all([Booking(event_type_id=et.id, host_user_id=user.id, visitor_name=str(n), visitor_email="g@example.com", starts_at=at(10) + timedelta(days=n),
                            ends_at=at(11) + timedelta(days=n), timezone="UTC", status="confirmed") for n in range(5)])
        await db.commit()

    async def names(**params):
        r = await env.client.get("/api/bookings", params=params)
        assert r.status_code == 200, r.text
        return [b["visitor_name"] for b in r.json()]

    assert await names() == ["0", "1", "2", "3", "4"]
    assert await names(limit=2) == ["3", "4"]
    assert await names(limit=2, offset=2) == ["1", "2"]
    assert await names(limit=2, offset=4, status="confirmed") == ["0"]
    # Without a limit, as shipped apps ask, the newest are kept: every upcoming booking is among them.
    monkeypatch.setattr(bookings, "MAX_BOOKINGS_LISTED", 3)
    assert await names() == ["2", "3", "4"]
    assert (await env.client.get("/api/bookings", params={"limit": 0})).status_code == 422


async def test_a_host_can_email_only_so_many_people_a_day(env, monkeypatch):  # noqa: F811
    from app.services import email_aliases

    user, et = await host_with_type(env)
    monkeypatch.setattr(email_aliases, "MAX_INVITES_PER_DAY", 5)

    def body(n, **kw):
        return {"event_type_id": str(et.id), "visitor_name": "G", "visitor_email": f"g{n}@example.com", "timezone": "UTC", "allow_conflict": True,
                "starts_at": at(10).isoformat(), "guest_emails": [f"h{n}@example.com"], **kw}

    assert (await env.client.post("/api/bookings", json=body(1))).status_code == 201
    r = await env.client.post("/api/bookings/series", json=body(2, weeks=10))  # one invite each, however many weeks
    assert r.status_code == 201, r.text
    for path, extra in (("/api/bookings", {}), ("/api/bookings/series", {"weeks": 2})):
        r = await env.client.post(path, json=body(3, **extra))
        assert r.status_code == 429 and "tomorrow" in r.json()["detail"], r.text
    # Group invites draw on the same allowance.
    group = {"title": "Sync", "duration_minutes": 60, "participants": [{"email": f"p{n}@example.com"} for n in range(2)]}
    assert (await env.client.post("/api/group-meetings", json=group)).status_code == 429
    assert (await env.client.post("/api/bookings", json=body(4, guest_emails=[]))).status_code == 201
    async with async_session() as db:
        assert await db.scalar(select(func.count()).where(Booking.host_user_id == user.id)) == 12
        assert await db.scalar(select(func.count()).where(EmailAddressNotice.key.startswith(f"invite:{user.id}:"))) == 5
