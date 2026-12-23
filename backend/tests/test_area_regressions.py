"""Regressions from the calendar/email/cron bug hunt. Nothing here touches a network or a database."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from types import SimpleNamespace as NS

import httpx
import pytest

from app.config import settings
from app.models.calendar_source import CalendarSource
from app.models.user import User
from app.routers import google_auth
from app.services import email as mail
from app.services.calendar_health import CalendarSyncError, record_failure


def test_overdue_digest_totals_each_currency_on_its_own():
    invoices = [
        NS(id=uuid.uuid4(), number="INV-1", client_name="Acme", subtotal=Decimal("1000"), currency="USD", due_date=date(2026, 12, 1)),
        NS(id=uuid.uuid4(), number="INV-2", client_name="Berlin GmbH", subtotal=Decimal("500"), currency="EUR", due_date=date(2026, 12, 5)),
    ]
    html = mail.render_overdue_digest(User(email="a@b.c"), invoices, date(2026, 12, 22))
    assert "USD 1,500.00" not in html
    assert "USD 1,000.00 + EUR 500.00" in html


def test_broken_outlook_email_says_to_reconnect_not_to_replace_a_link():
    s = CalendarSource(name="Outlook · a@b.c", type="microsoft", sync_status="ok", sync_failures=0)
    record_failure(s, CalendarSyncError("Outlook access expired or was revoked. Reconnect Outlook in TimeIQ.", permanent=True),
                   datetime(2026, 12, 1, tzinfo=timezone.utc))
    html = mail.render_calendar_broken(User(email="a@b.c", timezone="America/New_York"), s)
    assert "Replace link" not in html
    assert "connect Outlook again" in html


async def test_google_callback_goes_back_to_the_calendars_page_when_google_is_unreachable(monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "client")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")
    monkeypatch.setattr(settings, "FRONTEND_URL", "https://timeiq.test")

    def timeout(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("timed out", request=request)

    real = httpx.AsyncClient
    monkeypatch.setattr(google_auth.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(timeout), **kw))
    user = User(id=uuid.uuid4(), email="a@b.c")

    class Db:
        async def execute(self, *_):
            return NS(scalar_one_or_none=lambda: user)

        async def rollback(self):
            pass

    response = await google_auth.google_callback(
        state=google_auth.make_state(user.id, "n1"), code="c", error=None, nonce_cookie="n1", db=Db()
    )
    assert response.headers["location"] == "https://timeiq.test/calendars?google=failed"


@pytest.mark.parametrize("reason", ["rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded"])
async def test_google_rate_limit_403_is_retried_not_called_a_missing_permission(monkeypatch, reason):
    from app.services import calendar_sync

    body = {"error": {"code": 403, "message": "Rate Limit Exceeded",
                      "errors": [{"domain": "usageLimits", "reason": reason, "message": "Rate Limit Exceeded"}]}}
    real = httpx.AsyncClient
    monkeypatch.setattr(calendar_sync.httpx, "AsyncClient",
                        lambda **kw: real(transport=httpx.MockTransport(lambda r: httpx.Response(403, json=body)), **kw))
    source = CalendarSource(id=uuid.uuid4(), user_id=uuid.uuid4(), type="google", name="G", google_access_token="tok")
    with pytest.raises(CalendarSyncError) as e:
        await calendar_sync.sync_google_source(None, source)
    assert not e.value.permanent
    assert "access" not in e.value.message


def test_schedule_reply_never_lists_an_untitled_event_as_none():
    # An emailed .ics event with no SUMMARY is stored with no title.
    rows = [{"title": None, "is_all_day": False,
             "starts_at": datetime(2026, 12, 23, 15, tzinfo=timezone.utc), "ends_at": datetime(2026, 12, 23, 16, tzinfo=timezone.utc)}]
    record = NS(status="imported", subject="Practice", undo_token="u", error=None)
    _, html = mail.render_schedule_import(User(email="a@b.c", timezone="America/New_York"), record, rows, None)
    assert "None" not in html
    assert "Busy, 10 AM" in html


@pytest.mark.parametrize("name", ["Smith, Jane", 'Jo"e <x@evil.test> Bloggs', "Dr. Who"])
def test_assistant_from_header_stays_one_address_whatever_the_owners_name(monkeypatch, name):
    from email.utils import getaddresses

    monkeypatch.setattr(settings, "INBOUND_DOMAIN", "in.timeiq.test")
    meeting = NS(inbound_address="agent@in.timeiq.test", organizer=User(email="owner@example.com", name=name))
    assert [email for _, email in getaddresses([mail._agent_from(meeting)])] == ["agent@in.timeiq.test"]


def _fake_api(monkeypatch, types=None):
    from app import mcp_server

    calls = []

    async def api(method, path, *, params=None, body=None):
        calls.append((method, path, params, body))
        if path == "/api/event-types":
            return types or []
        return {"timezone": "America/New_York"} if path == "/api/me" else []

    monkeypatch.setattr(mcp_server, "_api", api)
    return mcp_server, calls


async def test_book_meeting_tool_picks_the_event_type_of_the_asked_length(monkeypatch):
    # /api/event-types names the length "duration" (EventTypeResponse), not "duration_minutes".
    mcp_server, calls = _fake_api(monkeypatch, [
        {"id": "hour", "duration": 60, "is_active": True}, {"id": "half", "duration": 30, "is_active": True}])
    await mcp_server.book_meeting(email="a@example.com", starts_at="2030-01-07T14:00:00-05:00", duration_minutes=30)
    assert calls[-1][3]["event_type_id"] == "half"


async def test_book_meeting_tool_never_uses_a_switched_off_event_type(monkeypatch):
    from mcp.server.mcpserver.exceptions import ToolError

    vip = {"id": "vip", "duration": 90, "is_active": False}
    args = {"email": "a@example.com", "starts_at": "2030-01-07T14:00:00-05:00"}
    mcp_server, calls = _fake_api(monkeypatch, [
        vip, {"id": "half", "duration": 30, "is_active": True}, {"id": "hour", "duration": 60, "is_active": True}])
    await mcp_server.book_meeting(**args, duration_minutes=90)  # nothing active is 90 minutes: the closest one
    assert calls[-1][3]["event_type_id"] == "hour" and calls[-1][3]["duration_minutes"] == 90
    await mcp_server.book_meeting(**args)
    assert calls[-1][3]["event_type_id"] == "half"
    with pytest.raises(ToolError, match="switched off"):
        await mcp_server.book_meeting(**args, event_type_id="vip")
    mcp_server, calls = _fake_api(monkeypatch, [vip])
    with pytest.raises(ToolError, match="switched off"):
        await mcp_server.book_meeting(**args)
    assert not [c for c in calls if c[0] == "POST"]


async def test_calendar_events_tool_covers_whole_days_in_the_users_zone(monkeypatch):
    mcp_server, calls = _fake_api(monkeypatch)
    await mcp_server.list_calendar_events(start=date(2026, 12, 23), end=date(2026, 12, 23))  # "what's on Wednesday?"
    params = calls[-1][2]
    assert datetime.fromisoformat(params["start"]) == datetime(2026, 12, 23, 5, tzinfo=timezone.utc)
    assert datetime.fromisoformat(params["end"]) == datetime(2026, 12, 24, 5, tzinfo=timezone.utc)

    await mcp_server.list_calendar_events(start=date(2026, 12, 28))  # only a start: the week from then
    params = calls[-1][2]
    assert datetime.fromisoformat(params["start"]) == datetime(2026, 12, 28, 5, tzinfo=timezone.utc)
    assert datetime.fromisoformat(params["end"]) == datetime(2027, 1, 4, 5, tzinfo=timezone.utc)

    await mcp_server.list_calendar_events()
    assert calls[-1][2] == {"days": 7}


@pytest.mark.parametrize("userinfo", ["timeout", "not json"])
async def test_google_connect_fails_cleanly_when_the_account_lookup_breaks(monkeypatch, userinfo):
    from fastapi import HTTPException

    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "client")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "oauth2.googleapis.com":
            return httpx.Response(200, json={"access_token": "x", "scope": f"openid email {google_auth.CALENDAR_SCOPE}"})
        if userinfo == "timeout":
            raise httpx.ReadTimeout("timed out", request=request)
        return httpx.Response(200, text="<html>oops</html>")

    real = httpx.AsyncClient
    monkeypatch.setattr(google_auth.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    with pytest.raises(HTTPException) as e:
        await google_auth.connect_google(None, User(id=uuid.uuid4(), email="a@b.c"), "code")
    assert e.value.status_code == 400


async def test_google_connect_fails_cleanly_on_an_unreadable_token_answer(monkeypatch):
    from fastapi import HTTPException

    real = httpx.AsyncClient
    monkeypatch.setattr(google_auth.httpx, "AsyncClient",
                        lambda **kw: real(transport=httpx.MockTransport(lambda r: httpx.Response(200, text="<html>")), **kw))
    with pytest.raises(HTTPException) as e:
        await google_auth.connect_google(None, User(id=uuid.uuid4(), email="a@b.c"), "code")
    assert e.value.status_code == 400


def test_guest_confirmation_states_the_booked_length_not_the_event_types():
    booking = NS(id=uuid.uuid4(), title="Call", timezone="America/New_York", cancel_token="t",
                 starts_at=datetime(2026, 12, 23, 20, tzinfo=timezone.utc), ends_at=datetime(2026, 12, 23, 21, 30, tzinfo=timezone.utc))
    html = mail.render_booking_confirmation_visitor(booking, NS(name="1 Hour", duration_minutes=60, location=None), User(email="a@b.c", name="Al"))
    assert "90 minutes" in html and "60 minutes" not in html
