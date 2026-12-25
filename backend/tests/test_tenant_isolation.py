"""Every signed-in route that takes an ID refuses another account's, including IDs in
queries and bodies. A new route that takes an ID has to be added to CASES (see the last test)."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.routing import APIRoute
from sqlalchemy import select, text

from app.auth import get_current_user_unrestricted
from app.database import Base, async_session
from app.main import app
from app.models import (
    ApiToken, Booking, BookingSeries, CachedEvent, CalendarSource, Client, EmailImport, EventType, GroupMeeting,
    Invoice, InvoiceLine, TimeEntry, TimesheetRow, User, UserEmailAlias,
)
from app.models.calendar_handoff import CalendarHandoff
from app.models.group_meeting import GroupMeetingParticipant
from app.models.oauth import OAuthClient, OAuthGrant
from tests.test_qa_db_races import env, pytestmark  # noqa: F401

DAY = "2026-11-02"
START = (datetime.now(timezone.utc) + timedelta(days=20)).replace(hour=15, minute=0, second=0, microsecond=0)
BOOK = {"event_type_id": "{event_type}", "visitor_name": "V", "visitor_email": "v@example.com",
        "starts_at": START.isoformat(), "timezone": "UTC", "allow_conflict": True}

# (method, path template, IDs to fill in, query, body). "{name}" in a value is the owner's ID of that thing.
CASES = [
    ("GET", "/api/debug/slots", {}, {"event_type_id": "{event_type}", "date": DAY}, None),
    ("GET", "/api/group-meetings/{meeting_id}", {"meeting_id": "meeting"}, {}, None),
    ("POST", "/api/group-meetings/{meeting_id}/participants", {"meeting_id": "meeting"}, {}, {"email": "new@example.com"}),
    ("POST", "/api/group-meetings/{meeting_id}/remind", {"meeting_id": "meeting"}, {}, None),
    ("POST", "/api/group-meetings/{meeting_id}/book", {"meeting_id": "meeting"}, {}, {"starts_at": START.isoformat()}),
    ("DELETE", "/api/group-meetings/{meeting_id}/participants/{participant_id}",
     {"meeting_id": "meeting", "participant_id": "participant"}, {}, None),
    ("POST", "/api/group-meetings/{meeting_id}/cancel", {"meeting_id": "meeting"}, {}, None),
    ("DELETE", "/api/group-meetings/{meeting_id}", {"meeting_id": "meeting"}, {}, None),
    ("POST", "/api/bookings", {}, {}, BOOK),
    ("POST", "/api/bookings/series", {}, {}, {**BOOK, "weeks": 2}),
    ("POST", "/api/bookings/{booking_id}/reschedule", {"booking_id": "booking"}, {},
     {"starts_at": (START + timedelta(hours=3)).isoformat(), "allow_conflict": True}),
    ("PATCH", "/api/bookings/{booking_id}", {"booking_id": "booking"}, {}, None),
    ("POST", "/api/bookings/{booking_id}/cancel-series", {"booking_id": "series_booking"}, {}, None),
    ("PATCH", "/api/event-types/{event_type_id}", {"event_type_id": "event_type"}, {}, {"name": "Taken"}),
    ("PUT", "/api/event-types/{event_type_id}", {"event_type_id": "event_type"}, {}, {"name": "Taken"}),
    ("DELETE", "/api/event-types/{event_type_id}", {"event_type_id": "event_type"}, {}, None),
    ("PATCH", "/api/calendars/cached-events/{event_id}", {"event_id": "event"}, {}, {"travel_minutes": 60}),
    ("PATCH", "/api/calendars/{source_id}", {"source_id": "source"}, {}, {"name": "Taken"}),
    ("POST", "/api/calendars/{source_id}/sync", {"source_id": "source"}, {}, None),
    ("DELETE", "/api/calendars/{source_id}", {"source_id": "source"}, {}, None),
    ("POST", "/api/email-imports/{import_id}/undo", {"import_id": "import"}, {}, None),
    ("POST", "/api/email-aliases/{alias_id}/resend", {"alias_id": "alias"}, {}, None),
    ("DELETE", "/api/email-aliases/{alias_id}", {"alias_id": "alias"}, {}, None),
    ("GET", "/api/time-entries/tasks", {}, {"client_id": "{client}"}, None),
    ("POST", "/api/time-entries/suggest", {}, {}, {"client_id": "{client}", "start": DAY, "end": DAY}),
    ("POST", "/api/time-entries", {}, {}, {"client_id": "{client}", "entry_date": DAY, "hours": "1", "description": "x"}),
    ("POST", "/api/time-entries/bulk", {}, {},
     {"entries": [{"client_id": "{client}", "entry_date": DAY, "hours": "1", "description": "x"}]}),
    ("PATCH", "/api/time-entries/{entry_id}", {"entry_id": "entry"}, {"force": "true"}, {"hours": "2"}),
    ("DELETE", "/api/time-entries/{entry_id}", {"entry_id": "entry"}, {"force": "true"}, None),
    ("POST", "/api/timesheet-rows", {}, {}, {"client_id": "{client}", "description": "x"}),
    ("PATCH", "/api/timesheet-rows/{row_id}", {"row_id": "row"}, {}, {"description": "Taken"}),
    ("DELETE", "/api/timesheet-rows/{row_id}", {"row_id": "row"}, {}, None),
    ("GET", "/api/invoices/preview", {}, {"client_id": "{client}", "period_start": DAY, "period_end": DAY}, None),
    ("POST", "/api/invoices", {}, {}, {"client_id": "{client}", "period_start": DAY, "period_end": DAY}),
    ("GET", "/api/invoices/{invoice_id}", {"invoice_id": "invoice"}, {}, None),
    ("PATCH", "/api/invoices/{invoice_id}", {"invoice_id": "invoice"}, {}, {"notes": "Taken"}),
    ("POST", "/api/invoices/{invoice_id}/refresh", {"invoice_id": "invoice"}, {}, None),
    ("GET", "/api/invoices/{invoice_id}/pdf", {"invoice_id": "invoice"}, {}, None),
    ("POST", "/api/invoices/{invoice_id}/lines", {"invoice_id": "invoice"}, {}, {"description": "x", "amount": "1"}),
    ("PATCH", "/api/invoices/{invoice_id}/lines/{line_id}", {"invoice_id": "invoice", "line_id": "line"}, {}, {"amount": "2"}),
    ("DELETE", "/api/invoices/{invoice_id}/lines/{line_id}", {"invoice_id": "invoice", "line_id": "line"}, {}, None),
    ("POST", "/api/invoices/{invoice_id}/send", {"invoice_id": "invoice"}, {}, None),
    ("POST", "/api/invoices/{invoice_id}/remind", {"invoice_id": "invoice"}, {}, None),
    ("POST", "/api/invoices/{invoice_id}/copy", {"invoice_id": "invoice"}, {}, None),
    ("POST", "/api/invoices/{invoice_id}/mark-paid", {"invoice_id": "invoice"}, {}, None),
    ("POST", "/api/invoices/{invoice_id}/void", {"invoice_id": "invoice"}, {}, None),
    ("DELETE", "/api/invoices/{invoice_id}", {"invoice_id": "invoice"}, {}, None),
    ("PATCH", "/api/clients/{client_id}", {"client_id": "client"}, {}, {"name": "Taken"}),
    ("DELETE", "/api/clients/{client_id}", {"client_id": "client"}, {}, None),
    ("DELETE", "/api/me/tokens/{token_id}", {"token_id": "token"}, {}, None),
    ("DELETE", "/api/me/connections/{connection_id}", {"connection_id": "grant"}, {}, None),
]
# Checked elsewhere in this file, or the ID isn't a TimeIQ row.
OTHER = {
    ("GET", "/api/time-entries"),  # filters by client_id: see test_filters_and_moves
    ("POST", "/api/calendar-connect/finish"),  # see test_handoff_belongs_to_its_account
    ("POST", "/api/calendar-connect/{provider}/start"),  # provider is "google" or "microsoft"
    ("POST", "/api/meet/{token}/use-calendar"),  # the token is the credential
    ("POST", "/api/email-aliases/confirm"),  # test_alias_* in test_agent_address
    ("POST", "/api/billing/confirm"),  # a Stripe Checkout Session id: test_billing
    ("POST", "/api/me/push-devices"),  # the phone's own push token
    ("PUT", "/api/calendars/device/{device_id}"),  # the phone's own id: test_one_accounts_events_never_reach_another
    ("POST", "/api/me/attribution"),  # Meta's ad_id
}


async def _make(user_id) -> dict[str, uuid.UUID]:
    """One of everything an account can own. Returns name -> ID."""
    key = uuid.uuid4().hex
    async with async_session() as db:
        async def add(row):
            db.add(row)
            await db.flush()
            return row

        et = await add(EventType(user_id=user_id, slug=f"s{key}", name="T", duration_minutes=30, color="#000000"))
        series = await add(BookingSeries(host_user_id=user_id, ical_uid=f"{key}@t", timezone="UTC", first_starts_at=START,
                                         duration_minutes=30, count=1))

        def booking(**kw):
            return Booking(event_type_id=et.id, host_user_id=user_id, visitor_name="Guest", visitor_email="g@example.com",
                           timezone="UTC", status="confirmed", cancel_token=uuid.uuid4().hex, **kw)
        single = await add(booking(starts_at=START, ends_at=START + timedelta(minutes=30)))
        weekly = await add(booking(starts_at=START, ends_at=START + timedelta(minutes=30), series_id=series.id))
        source = await add(CalendarSource(user_id=user_id, type="email", name="Cal", is_active=True))
        event = await add(CachedEvent(calendar_source_id=source.id, user_id=user_id, title="Private", starts_at=START,
                                      ends_at=START + timedelta(hours=1)))
        meeting = GroupMeeting(organizer_id=user_id, title="M", duration_minutes=30, window_start=START.date(),
                               window_end=START.date(), status="open")
        meeting.participants = [GroupMeetingParticipant(email=f"p{i}@example.com", token=uuid.uuid4().hex) for i in range(2)]
        await add(meeting)
        client = await add(Client(user_id=user_id, name="C", hourly_rate=100, currency="USD", billing_email="c@example.com"))
        invoice = await add(Invoice(
            user_id=user_id, client_id=client.id, number=f"I-{key[:8]}", status="draft", issue_date=date(2026, 11, 3),
            due_date=date(2026, 12, 3), period_start=date(2026, 11, 1), period_end=date(2026, 11, 30), currency="USD",
            hourly_rate=100, subtotal=5, client_name="C", client_billing_email="c@example.com", public_token=key))
        line = await add(InvoiceLine(invoice_id=invoice.id, kind="expense", line_date=date(2026, 11, 2), description="x", amount=5))
        entry = await add(TimeEntry(user_id=user_id, client_id=client.id, entry_date=date(2026, 10, 2), hours=1, description="Secret"))
        row = await add(TimesheetRow(user_id=user_id, client_id=client.id, description="Row"))
        imported = await add(EmailImport(user_id=user_id, resend_email_id=key, status="imported", undo_token=key, event_count=0))
        alias = await add(UserEmailAlias(user_id=user_id, email=f"{key}@example.com", verification_sent_at=START))
        token = await add(ApiToken(user_id=user_id, name="t", token_hash=(key * 2)[:64], prefix="tiq_x"))
        app_client = await add(OAuthClient(id=key, name="App", redirect_uris=["https://x.test/cb"], registration_ip_hash=key))
        grant = await add(OAuthGrant(client_id=app_client.id, user_id=user_id, resource="r", scope="mcp",
                                     expires_at=START))
        await db.commit()
        return {"event_type": et.id, "booking": single.id, "series_booking": weekly.id, "source": source.id, "event": event.id,
                "meeting": meeting.id, "participant": meeting.participants[0].id, "client": client.id, "invoice": invoice.id,
                "line": line.id, "entry": entry.id, "row": row.id, "import": imported.id, "alias": alias.id, "token": token.id,
                "grant": grant.id}


async def _rows_of(user_id) -> dict:
    """Every row that belongs to the account, directly or through its meeting or invoice."""
    out = {}
    async with async_session() as db:
        for table in Base.metadata.sorted_tables:
            owner = next((c for c in ("user_id", "host_user_id", "organizer_id") if c in table.c), None)
            if owner:
                rows = (await db.execute(select(table).where(table.c[owner] == user_id))).mappings().all()
            elif table.name == "group_meeting_participants":
                rows = (await db.execute(text("SELECT p.* FROM timeiq.group_meeting_participants p JOIN timeiq.group_meetings m "
                                              "ON m.id = p.meeting_id WHERE m.organizer_id = :u"), {"u": user_id})).mappings().all()
            elif table.name == "invoice_lines":
                rows = (await db.execute(text("SELECT l.* FROM timeiq.invoice_lines l JOIN timeiq.invoices i "
                                              "ON i.id = l.invoice_id WHERE i.user_id = :u"), {"u": user_id})).mappings().all()
            else:
                continue
            out[table.name] = sorted(str(dict(r)) for r in rows)
    return out


def _fill(value, ids):
    if isinstance(value, dict):
        return {k: _fill(v, ids) for k, v in value.items()}
    if isinstance(value, list):
        return [_fill(v, ids) for v in value]
    if isinstance(value, str) and value.startswith("{"):
        return str(ids[value.strip("{}")])
    return value


async def _call(client, case, ids):
    method, path, path_ids, query, body = case
    return await client.request(method, path.format(**{k: ids[v] for k, v in path_ids.items()}),
                                params=_fill(query, ids), json=_fill(body, ids))


@pytest.fixture
async def two(env):
    a, b = env.users[0], env.users[1]
    async with async_session() as db:
        (await db.get(User, b.id)).subscription_status = "active"
        await db.commit()
    env.a, env.b, env.ids = a, b, await _make(a.id)
    yield env
    async with async_session() as db:
        await db.execute(text("DELETE FROM timeiq.oauth_clients WHERE redirect_uris = '[\"https://x.test/cb\"]'"))
        await db.commit()


async def test_other_accounts_ids_are_refused(two):
    before = await _rows_of(two.a.id)
    two.as_user(two.b)
    let_in = []
    for case in CASES:
        r = await _call(two.client, case, two.ids)
        if r.status_code != 404:
            let_in.append((case[0], case[1], r.status_code, r.text[:120]))
    assert let_in == []
    assert await _rows_of(two.a.id) == before
    assert two.mail == []


async def test_the_owner_is_let_in(two):
    """The same calls work for the owner, so a 404 above means "not yours"."""
    refused = []
    for case in CASES:
        ids = two.ids if case[0] == "GET" else await _make(two.a.id)
        r = await _call(two.client, case, ids)
        if r.status_code in (401, 402, 403, 404, 422) or r.status_code >= 500 and "sync" not in case[1]:
            refused.append((case[0], case[1], r.status_code, r.text[:120]))
    assert refused == []


async def test_nested_ids_must_match_their_parent(two):
    """Your own meeting or invoice with someone else's participant or line, and your own row moved to their client."""
    mine = await _make(two.b.id)
    before = await _rows_of(two.a.id)
    two.as_user(two.b)
    c, theirs = two.client, two.ids
    for method, path, body in (
        ("DELETE", f"/api/group-meetings/{mine['meeting']}/participants/{theirs['participant']}", None),
        ("PATCH", f"/api/invoices/{mine['invoice']}/lines/{theirs['line']}", {"amount": "9"}),
        ("DELETE", f"/api/invoices/{mine['invoice']}/lines/{theirs['line']}", None),
        ("PATCH", f"/api/time-entries/{mine['entry']}", {"client_id": str(theirs["client"])}),
        ("PATCH", f"/api/timesheet-rows/{mine['row']}", {"client_id": str(theirs["client"])}),
    ):
        r = await c.request(method, path, json=body)
        assert r.status_code == 404, (method, path, r.status_code)
    r = await c.get("/api/time-entries", params={"client_id": str(theirs["client"])})
    assert r.status_code == 200 and r.json() == []
    assert await _rows_of(two.a.id) == before


async def test_lists_show_only_your_own(two):
    two.as_user(two.b)
    ids = {str(i) for i in two.ids.values()}
    for route in app.routes:
        if isinstance(route, APIRoute) and "GET" in route.methods and "{" not in route.path and _needs_user(route):
            if route.path.startswith(("/api/admin", "/api/google", "/api/microsoft", "/api/connect")):
                continue
            r = await two.client.get(route.path, params={"days": 60} if route.path.endswith("cached-events") else None)
            assert r.status_code < 500, route.path
            assert not [i for i in ids if i in r.text], route.path


async def test_handoff_belongs_to_its_account(two):
    verifier = "v" * 43
    from app.routers.calendar_handoff import _challenge

    async with async_session() as db:
        handoff = CalendarHandoff(user_id=two.a.id, provider="google", launch_token_hash=uuid.uuid4().hex, code="provider-code",
                                  app_challenge=_challenge(verifier), browser_secret="s", expires_at=START)
        db.add(handoff)
        await db.commit()
    two.as_user(two.b)
    r = await two.client.post("/api/calendar-connect/finish", json={"handoff": str(handoff.id), "verifier": verifier})
    assert r.status_code == 400
    async with async_session() as db:
        assert (await db.get(CalendarHandoff, handoff.id)).code == "provider-code"


def _calls(dependant):
    for d in dependant.dependencies:
        yield d.call
        yield from _calls(d)


def _needs_user(route) -> bool:
    return get_current_user_unrestricted in set(_calls(route.dependant))


def _id_fields(model) -> bool:
    fields = getattr(model, "model_fields", {})
    return any(n.endswith("_id") or n in ("token", "handoff", "entries") for n in fields)


def test_every_route_that_takes_an_id_is_covered():
    covered = {(c[0], c[1]) for c in CASES} | OTHER
    missing = []
    for route in app.routes:
        if not isinstance(route, APIRoute) or not _needs_user(route):
            continue
        takes_id = ("{" in route.path or any(p.name.endswith("_id") for p in route.dependant.query_params)
                    or any(_id_fields(p.field_info.annotation) for p in route.dependant.body_params))
        missing += [(m, route.path) for m in route.methods if takes_id and (m, route.path) not in covered]
    assert missing == [], "add these to CASES"
