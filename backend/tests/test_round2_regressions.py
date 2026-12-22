"""Regressions from the second backend bug hunt, against a real PostgreSQL database.

Only runs when DATABASE_URL points at a local throwaway timeiq_qa* database.
Email is captured, not sent; nothing else leaves the machine."""
from __future__ import annotations

import csv
import io
import re
import time as clock
import uuid
import zipfile
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest

from app.config import settings

if not re.search(r"@localhost:5432/timeiq_qa\w*$", settings.async_database_url):
    pytest.skip("needs a local timeiq_qa* database", allow_module_level=True)

import httpx  # noqa: E402
from sqlalchemy import delete, select  # noqa: E402

from app.auth import get_current_user_clerk_id  # noqa: E402
from app.database import async_session, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import CachedEvent, CalendarSource, EventType, User  # noqa: E402
from app.models.client import Client  # noqa: E402
from app.models.invoice import Invoice, InvoiceLine  # noqa: E402
from app.models.time_entry import TimeEntry  # noqa: E402
from app.services import email as email_service  # noqa: E402
from tests.test_group_meetings import MON_9, create, env  # noqa: E402,F401


@pytest.fixture
async def me(monkeypatch):
    """One signed-in account with invoicing on."""
    mail: list[dict] = []
    monkeypatch.setattr(email_service.resend.Emails, "send", lambda p, **kw: mail.append(p) or {"id": "m"})
    key = uuid.uuid4().hex[:8]
    async with async_session() as db:
        user = User(clerk_id=f"r2_{key}", username=f"r2_{key}", email=f"r2_{key}@example.com", name="Robin",
                    timezone="America/New_York", subscription_status="active", invoicing_enabled=True)
        db.add(user)
        await db.commit()
    app.dependency_overrides[get_current_user_clerk_id] = lambda: user.clerk_id
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        yield {"client": client, "user": user, "mail": mail}
    app.dependency_overrides.clear()
    async with async_session() as db:
        await db.execute(delete(User).where(User.id == user.id))
        await db.commit()
    await engine.dispose()


async def _client(user: User, rate: str = "100.00") -> Client:
    async with async_session() as db:
        client = Client(user_id=user.id, name="Acme", hourly_rate=Decimal(rate), currency="USD",
                        billing_email="ap@acme.test", contact_name="Ann", address="1 Main St", match_keywords="acme")
        db.add(client)
        await db.commit()
    return client


async def _invoice(user: User, client: Client, status: str, due: date) -> Invoice:
    async with async_session() as db:
        invoice = Invoice(
            user_id=user.id, client_id=client.id, number="INV-0101", status=status, issue_date=due - timedelta(days=30),
            due_date=due, period_start=due - timedelta(days=60), period_end=due - timedelta(days=31), currency="USD",
            hourly_rate=client.hourly_rate, subtotal=Decimal("150.00"), client_name=client.name,
            client_billing_email="ap@acme.test", public_token=uuid.uuid4().hex,
            sent_at=None if status == "draft" else datetime.now(timezone.utc),
        )
        invoice.lines = [
            InvoiceLine(line_date=invoice.period_start, description="Design", kind="time", hours=Decimal("1.00"),
                        rate=Decimal("100.00"), amount=Decimal("100.00")),
            InvoiceLine(line_date=invoice.period_start, description="Hosting", kind="expense", amount=Decimal("50.00")),
        ]
        db.add(invoice)
        await db.commit()
    return invoice


# --- Group meetings: the organizer books a time -------------------------------------------------

@pytest.mark.parametrize("starts_at", ["0001-01-01T00:00:00+14:00", "9999-12-31T23:59:59-12:00"])
async def test_booking_a_group_meeting_in_an_absurd_year_is_a_422(env, starts_at):
    m = await create(env, send_invites=False)
    r = await env["client"].post(f"/api/group-meetings/{m['id']}/book", json={"starts_at": starts_at})
    assert r.status_code == 422, r.text


async def test_group_meeting_start_without_an_offset_is_utc_like_host_bookings(env, monkeypatch):
    monkeypatch.setenv("TZ", "America/Los_Angeles")  # a server that isn't on UTC
    clock.tzset()
    try:
        m = await create(env, send_invites=False)
        r = await env["client"].post(f"/api/group-meetings/{m['id']}/book", json={"starts_at": MON_9.rstrip("Z")})
        assert r.status_code == 200, r.text
        assert r.json()["starts_at"].replace("+00:00", "Z") == MON_9
    finally:
        monkeypatch.delenv("TZ")
        clock.tzset()


@pytest.mark.parametrize("zone", ["Asia/Kathmandu", "Asia/Kolkata", "Australia/Adelaide"])  # UTC+5:45, +5:30, +10:30
async def test_group_times_sit_on_the_organizers_half_hours(env, zone):
    zone = ZoneInfo(zone)  # only the 45-minute zone was off; the half-hour zones are pinned here
    async with async_session() as db:
        (await db.get(User, env["org"].id)).timezone = zone.key
        await db.commit()
    for window_end, least in (("2026-11-03", 20), ("2026-11-20", 100)):  # the long window is thinned to hourly
        m = await create(env, send_invites=False, window_end=window_end)
        local = [datetime.fromisoformat(s["start"].replace("Z", "+00:00")).astimezone(zone) for s in m["slots"]]
        assert len(local) > least
        assert {t.minute for t in local} <= {0, 30}, sorted({t.strftime("%H:%M") for t in local})


# --- Working hours ----------------------------------------------------------------------------

@pytest.mark.parametrize("start,end", [("09:00+02:00", "17:00"), ("09:00+02:00", "17:00+02:00"), ("23:00+05:00", "22:00-05:00")])
async def test_working_hours_with_a_utc_offset_are_a_422(me, start, end):
    r = await me["client"].put("/api/availability-rules", json={"rules": [{"day_of_week": 0, "start_time": start, "end_time": end}]})
    assert r.status_code == 422, r.text
    ok = await me["client"].put("/api/availability-rules", json={"rules": [{"day_of_week": 0, "start_time": "09:00", "end_time": "17:00"}]})
    assert ok.status_code == 200 and ok.json()[0]["start_time"] == "09:00:00"


# --- Clerk webhook and sync -------------------------------------------------------------------

async def test_sync_leaves_an_established_accounts_time_zone_alone(me, monkeypatch):
    """The apps send the device's zone on every session; an account past its first day keeps its
    own, even when that is the column default (New York)."""
    from sqlalchemy import update

    from tests.test_admin import clerk

    user = me["user"]
    clerk(monkeypatch, email=user.email)
    async with async_session() as db:
        await db.execute(update(User).where(User.id == user.id).values(created_at=datetime.now(timezone.utc) - timedelta(days=2)))
        await db.commit()
    r = await me["client"].post("/api/me/sync?tz=Europe/Paris")
    assert r.status_code == 200 and r.json()["timezone"] == "America/New_York", r.text


async def test_clerk_update_keeps_the_handle_set_in_timeiq(me):
    from app.routers import webhooks

    user, key = me["user"], uuid.uuid4().hex[:8]
    r = await me["client"].patch("/api/me", json={"username": f"robin-{key}"})
    assert r.status_code == 200, r.text
    # Any later Clerk change (a new photo) still carries the old Clerk username.
    await webhooks._handle_user_updated({"id": user.clerk_id, "username": f"clerk{key}", "image_url": "https://img.test/a.png"})
    async with async_session() as db:
        fresh = await db.get(User, user.id)
    assert fresh.username == f"robin-{key}" and fresh.image_url == "https://img.test/a.png"


# --- Invoices and time ------------------------------------------------------------------------

async def test_export_leaves_hours_and_rate_empty_on_expense_lines(me):
    client = await _client(me["user"])
    await _invoice(me["user"], client, "sent", date(2026, 1, 31))
    r = await me["client"].get("/api/me/export")
    assert r.status_code == 200, r.text
    rows = list(csv.DictReader(io.StringIO(zipfile.ZipFile(io.BytesIO(r.content)).read("invoice_lines.csv").decode())))
    by_name = {row["description"]: row for row in rows}
    assert (by_name["Hosting"]["hours"], by_name["Hosting"]["rate"], by_name["Hosting"]["amount"]) == ("", "", "50.00")
    assert (by_name["Design"]["hours"], by_name["Design"]["rate"]) == ("1.00", "100.00")
    assert "None" not in r.content.decode("latin-1") and all("None" not in v for row in rows for v in row.values())


async def test_reminders_only_go_out_for_sent_invoices_past_due(me):
    client = await _client(me["user"])
    today = datetime.now(timezone.utc).date()
    for status, due, expected in (("draft", today - timedelta(days=5), 409), ("paid", today - timedelta(days=5), 409),
                                  ("sent", today + timedelta(days=5), 409), ("sent", today - timedelta(days=5), 200)):
        invoice = await _invoice(me["user"], client, status, due)
        sent = len(me["mail"])
        r = await me["client"].post(f"/api/invoices/{invoice.id}/remind")
        assert r.status_code == expected, (status, due, r.text)
        assert len(me["mail"]) == sent + (1 if expected == 200 else 0)
        if status == "sent" and expected == 409:
            assert "past due" in r.json()["detail"]
        async with async_session() as db:
            await db.execute(delete(Invoice).where(Invoice.id == invoice.id))
            await db.commit()


async def test_unbilled_totals_match_the_invoice_to_the_cent(me):
    client = await _client(me["user"], rate="33.33")
    async with async_session() as db:  # 0.25 h x 33.33 = 8.3325: 8.33 a line, 16.67 if rounded once on 0.5 h
        db.add_all(TimeEntry(user_id=me["user"].id, client_id=client.id, entry_date=date(2026, 12, d), hours=Decimal("0.25"),
                             description=f"Call {d}") for d in (1, 2))
        await db.commit()
    c = me["client"]
    listed = next(x for x in (await c.get("/api/clients")).json() if x["id"] == str(client.id))
    summary = (await c.get("/api/time-entries/summary")).json()[0]
    money = (await c.get("/api/dashboard/money")).json()
    invoice = await c.post("/api/invoices", json={"client_id": str(client.id), "period_start": "2026-12-01", "period_end": "2026-12-31"})
    assert invoice.status_code == 201, invoice.text
    assert Decimal(str(invoice.json()["subtotal"])) == Decimal("16.66")
    assert Decimal(str(listed["unbilled_amount"])) == Decimal("16.66") and Decimal(str(listed["unbilled_hours"])) == Decimal("0.50")
    assert Decimal(str(summary["unbilled_amount"])) == Decimal("16.66")
    assert "16.66" in str(money) and "16.67" not in str(money), money


async def test_a_calendar_event_longer_than_a_day_is_suggested_at_a_length_that_saves(me):
    user = me["user"]
    client = await _client(user)
    async with async_session() as db:
        src = CalendarSource(user_id=user.id, type="ics_url", name="Work", ics_url="https://x.test/a.ics", is_active=True)
        db.add(src)
        await db.flush()
        db.add(CachedEvent(calendar_source_id=src.id, user_id=user.id, title="Acme offsite", is_all_day=False,
                           starts_at=datetime(2026, 12, 1, 14, tzinfo=timezone.utc), ends_at=datetime(2026, 12, 3, 22, tzinfo=timezone.utc)))
        await db.commit()
    r = await me["client"].post("/api/time-entries/suggest", json={"client_id": str(client.id), "start": "2026-12-01", "end": "2026-12-05"})
    assert r.status_code == 200, r.text
    [s] = r.json()
    saved = await me["client"].post("/api/time-entries", json={
        "client_id": str(client.id), "entry_date": s["entry_date"], "hours": s["hours"], "description": s["title"]})
    assert saved.status_code == 201, saved.text


# --- PATCH: null clears what can be empty, and is a 422 for what can't ----------------------------

async def test_client_patch_nulls(me):
    client = await _client(me["user"])
    c = me["client"]
    cleared = await c.patch(f"/api/clients/{client.id}", json={
        "contact_name": None, "bill_as": None, "billing_email": None, "address": None, "match_keywords": None})
    assert cleared.status_code == 200, cleared.text
    assert [cleared.json()[k] for k in ("contact_name", "bill_as", "billing_email", "address", "match_keywords")] == [None] * 5
    for field in ("name", "hourly_rate", "currency", "payment_terms_days", "auto_invoice_monthly"):
        r = await c.patch(f"/api/clients/{client.id}", json={field: None})
        assert r.status_code == 422, (field, r.text)


async def test_event_type_patch_nulls(me):
    async with async_session() as db:
        event = EventType(user_id=me["user"].id, name="Call", slug="call", duration_minutes=30, description="About",
                          location="Zoom", max_bookings_per_day=3, max_days_ahead=30)
        db.add(event)
        await db.commit()
    c = me["client"]
    cleared = await c.patch(f"/api/event-types/{event.id}", json={
        "description": None, "location": None, "max_bookings_per_day": None, "max_days_ahead": None, "price_cents": None})
    assert cleared.status_code == 200, cleared.text
    assert [cleared.json()[k] for k in ("description", "location", "max_bookings_per_day", "max_days_ahead", "price_cents")] == [None] * 5
    required = ("name", "slug", "duration", "duration_minutes", "color", "is_active", "buffer_time", "buffer_minutes", "currency",
                "min_notice_minutes", "reminder_minutes", "remind_host", "collect_phone", "require_phone", "collect_company",
                "require_company", "collect_url", "require_url")
    for field in required:
        r = await c.patch(f"/api/event-types/{event.id}", json={field: None})
        assert r.status_code == 422, (field, r.text)
    assert (await c.get("/api/event-types")).json()[0]["name"] == "Call"


# --- A Google calendar that stopped syncing ---------------------------------------------------

def test_broken_google_email_says_to_reconnect_google():
    from app.services.calendar_health import CalendarSyncError, record_failure

    s = CalendarSource(name="a@gmail.com", type="google", sync_status="ok", sync_failures=0)
    record_failure(s, CalendarSyncError("Google access expired or was revoked.", permanent=True), datetime(2026, 12, 1, tzinfo=timezone.utc))
    html = email_service.render_calendar_broken(User(email="a@b.c", timezone="America/New_York"), s)
    assert "connect Google again" in html
    assert "iCal" not in html and "as a new calendar" not in html and "Replace link" not in html


async def test_reconnecting_google_repairs_the_broken_calendar_in_place(me, monkeypatch):
    from app.routers import google_auth

    user = me["user"]
    async with async_session() as db:
        broken = CalendarSource(user_id=user.id, type="google", name="a@gmail.com", google_calendar_id="a@gmail.com", is_active=True,
                                google_refresh_token="old", sync_status="broken", sync_failures=9, last_sync_error="revoked",
                                failing_since=datetime(2026, 12, 1, tzinfo=timezone.utc))
        db.add(broken)
        await db.commit()

    def google(request: httpx.Request) -> httpx.Response:
        if request.url.host == "oauth2.googleapis.com":
            return httpx.Response(200, json={"access_token": "new", "refresh_token": "fresh", "expires_in": 3600,
                                             "scope": f"openid email {google_auth.CALENDAR_SCOPE}"})
        return httpx.Response(200, json={"email": "a@gmail.com"})

    async def synced(db, source):
        return None

    real = httpx.AsyncClient
    monkeypatch.setattr(google_auth.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(google), **kw))
    monkeypatch.setattr(google_auth, "sync_google_source", synced)
    async with async_session() as db:
        await google_auth.connect_google(db, await db.get(User, user.id), "code")
        await db.commit()
        [source] = (await db.execute(select(CalendarSource).where(CalendarSource.user_id == user.id))).scalars().all()
    assert source.id == broken.id and source.sync_status == "ok" and source.google_refresh_token == "fresh"
    assert source.failing_since is None and source.last_sync_error is None
