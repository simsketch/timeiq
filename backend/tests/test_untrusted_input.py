"""Input from strangers: calendar files, inbound mail, booking forms and bad tokens."""
from __future__ import annotations

import asyncio
import gzip
import re
import signal
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock
from zoneinfo import ZoneInfo

import httpx
import jwt
import pytest
from sqlalchemy import func, select, text

from app import auth
from app.config import settings
from app.database import async_session
from app.models import Booking, EmailAddressNotice, EmailImport, EventType, Lead, User
from app.services import calendar_sync, email as mail, email_import, meeting_agent, rsvp
from app.services.calendar_health import CalendarSyncError
from tests.test_qa_db_races import env, pytestmark as needs_db  # noqa: F401

NOW = datetime(2026, 11, 1, tzinfo=timezone.utc)
VEVENT = "BEGIN:VEVENT\r\nUID:{uid}\r\nSUMMARY:x\r\nDTSTART{start}\r\nDURATION:PT30M\r\n{extra}END:VEVENT\r\n"
GOOD = VEVENT.format(uid="good", start=":20261103T150000Z", extra="RRULE:FREQ=WEEKLY;COUNT=3\r\n")


def ics(*parts: str) -> str:
    return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:x\r\n" + "".join(parts) + "END:VCALENDAR\r\n"


@pytest.fixture
def quick():
    """Fail instead of hanging when an expansion runs away."""
    def stop(*_):
        raise TimeoutError("still expanding after 20 seconds")

    old = signal.signal(signal.SIGALRM, stop)
    signal.alarm(20)
    yield
    signal.alarm(0)
    signal.signal(signal.SIGALRM, old)


@pytest.mark.parametrize("rule", [
    "FREQ=SECONDLY",
    "FREQ=MINUTELY",
    "FREQ=DAILY;BYHOUR=" + ",".join(map(str, range(24))) + ";BYMINUTE=" + ",".join(map(str, range(60))),
    "FREQ=HOURLY;BY\r\n MINUTE=" + ",".join(map(str, range(60))),  # folded, as long lines are
])
def test_a_rule_repeating_all_day_long_is_read_once(quick, rule):
    cal = calendar_sync.parse_ics(ics(VEVENT.format(uid="bad", start=":19700101T000000Z", extra=f"RRULE:{rule}\r\n"), GOOD))
    rows = calendar_sync._expand_ics(cal, ZoneInfo("UTC"), NOW, NOW + timedelta(days=90))
    assert [r["external_id"] for r in rows] == ["good"] * 3


def test_an_hourly_rule_from_the_year_one_is_read_once(quick):
    cal = calendar_sync.parse_ics(ics(VEVENT.format(uid="old", start=":00010101T000000Z", extra="RRULE:FREQ=HOURLY\r\n"), GOOD))
    assert len(calendar_sync._expand_ics(cal, ZoneInfo("UTC"), NOW, NOW + timedelta(days=90))) == 3


def test_ordinary_rules_are_untouched():
    for rule in ("FREQ=HOURLY;INTERVAL=2", "FREQ=DAILY;BYHOUR=9,17;BYMINUTE=0,30", "FREQ=MINUTELY;INTERVAL=60",
                 "FREQ=YEARLY;BYMONTH=3;BYDAY=2SU"):
        text_ = ics(VEVENT.format(uid="a", start=":20261103T150000Z", extra=f"RRULE:{rule}\r\n"))
        assert calendar_sync.parse_ics(text_).walk("VEVENT")[0].get("rrule") is not None, rule


def test_expansion_stops_at_its_time_limit(monkeypatch):
    monkeypatch.setattr(calendar_sync, "EXPAND_SECONDS", -1)
    with pytest.raises(CalendarSyncError):
        calendar_sync._expand_ics(calendar_sync.parse_ics(ics(GOOD)), ZoneInfo("UTC"), NOW, NOW + timedelta(days=90))


def _serve(monkeypatch, handler):
    monkeypatch.setattr(calendar_sync, "_feed_client",
                        lambda: calendar_sync._FeedClient(transport=httpx.MockTransport(handler), follow_redirects=False))


def _zoned(zone: str, offset: str, uid: str = "a", rule: str = "") -> bytes:
    """As Outlook writes it: its own zone names, each defined in the file since 1601."""
    return (f"BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:x\r\nBEGIN:VTIMEZONE\r\nTZID:{zone}\r\nBEGIN:STANDARD\r\nDTSTART:16010101T000000\r\n"
            f"TZOFFSETFROM:{offset}\r\nTZOFFSETTO:{offset}\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\nBEGIN:VEVENT\r\nUID:{uid}\r\n"
            f"DTSTART;TZID={zone}:20260105T090000\r\nDURATION:PT30M\r\n{rule}END:VEVENT\r\nEND:VCALENDAR\r\n").encode()


@pytest.mark.parametrize("zone", ["Customized Time Zone", "Eastern Standard Time"])
def test_one_calendars_zone_names_never_reach_another(zone):
    calendar_sync.parse_ics(_zoned(zone, "+0900"))
    start = calendar_sync.parse_ics(_zoned(zone, "-0500")).walk("VEVENT")[0]["DTSTART"].dt
    assert start.astimezone(timezone.utc).hour == 14


def test_outlooks_repeating_meetings_expand_quickly():
    """A long-kept Outlook calendar has hundreds, and past EXPAND_SECONDS it stops syncing."""
    start = calendar_sync.parse_ics(_zoned("Eastern Standard Time", "-0500", rule="RRULE:FREQ=DAILY\r\n")).walk("VEVENT")[0]["DTSTART"].dt
    assert isinstance(start.tzinfo, ZoneInfo)  # the file's own definition is about 15 times slower


async def test_a_feed_compressed_twice_is_refused(monkeypatch):
    body = gzip.compress(gzip.compress(ics(GOOD).encode()))
    _serve(monkeypatch, lambda r: httpx.Response(200, headers={"content-encoding": "gzip, gzip"}, stream=httpx.ByteStream(body)))
    with pytest.raises(CalendarSyncError):
        await calendar_sync.fetch_ics("https://cal.example/a.ics")
    once = gzip.compress(ics(GOOD).encode())
    _serve(monkeypatch, lambda r: httpx.Response(200, headers={"content-encoding": "gzip"}, stream=httpx.ByteStream(once)))
    assert len((await calendar_sync.fetch_ics("https://cal.example/a.ics")).walk("VEVENT")) == 1


async def test_a_feed_that_trickles_in_is_dropped(monkeypatch):
    class Drip(httpx.AsyncByteStream):
        async def __aiter__(self):
            for _ in range(100):
                await asyncio.sleep(0.05)
                yield b"B"

    monkeypatch.setattr(calendar_sync, "FETCH_SECONDS", 0.2)
    _serve(monkeypatch, lambda r: httpx.Response(200, stream=Drip()))
    with pytest.raises(CalendarSyncError) as err:
        await asyncio.wait_for(calendar_sync.fetch_ics("https://cal.example/a.ics"), 4)
    assert err.value.permanent is False


# --- Inbound mail ---------------------------------------------------------------------------

@pytest.mark.parametrize("header,ok", [
    ("Host <host@example.com>", True),
    ("host@example.com", True),
    ('"host@example.com" <host@example.com>', True),
    ("host@example.com <host@example.com>", True),
    ('"Smith, Jo" <host@example.com>', True),
    ("host@example.com <other@evil.test>", False),  # Python reads the first address, mail servers the last
    ("host@example.com, other@evil.test", False),
    ("<host@example.com> <other@evil.test>", False),
    ("host@example.com (<other@evil.test>)", False),
])
def test_a_from_header_naming_two_addresses_is_not_verified(header, ok):
    detail = {"headers": {"from": header}, "authentication": {"dkim": "pass", "dmarc": "pass"}}
    assert meeting_agent.sender_verified(detail) is ok


def test_a_dmarc_failure_outranks_dkim():
    detail = {"headers": {"from": "host@example.com"}, "authentication": {"dkim": "pass", "dmarc": "fail"}}
    assert meeting_agent.sender_verified(detail) is False


def test_calendar_replies_are_capped():
    event = ("BEGIN:VEVENT\r\nUID:{i}\r\nDTSTART:20261103T150000Z\r\nATTENDEE;PARTSTAT=ACCEPTED:mailto:a@example.com\r\nEND:VEVENT\r\n")
    many = ics("METHOD:REPLY\r\n", *(event.format(i=i) for i in range(500))).encode()
    assert len(rsvp.parse_replies(many)) == rsvp.MAX_REPLIES
    with pytest.raises(ValueError):
        rsvp.parse_replies(b"BEGIN:VCALENDAR\r\nMETHOD:REPLY\r\n" + b" " * rsvp.MAX_REPLY_BYTES)


async def test_an_odd_calendar_reply_does_not_fail_the_webhook(monkeypatch):
    odd = ics("METHOD:REPLY\r\n", "BEGIN:VEVENT\r\nUID:1\r\nSEQUENCE:1\r\nSEQUENCE:2\r\nATTENDEE;PARTSTAT=ACCEPTED:mailto:a@example.com\r\nEND:VEVENT\r\n")

    async def fetch(_id):
        return {}, [email_import.Attachment(filename="invite.ics", data=odd.encode())]

    monkeypatch.setattr(email_import, "fetch_email", fetch)
    await rsvp.process_reply("e1")


# --- Sign-in tokens -------------------------------------------------------------------------

async def test_unknown_signing_keys_do_not_drop_the_known_ones(monkeypatch):
    """A made-up key ID may trigger one refresh a minute, and a failed refresh keeps the keys in hand."""
    fetches = []

    def clerk(request):
        fetches.append(request)
        return httpx.Response(429)

    real = httpx.AsyncClient
    monkeypatch.setattr(auth.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(clerk)))
    keys = {"keys": [{"kid": "known"}]}
    monkeypatch.setattr(auth, "_jwks_cache", {"keys": keys, "fetched_at": auth.time.time() - 120})
    bogus = jwt.encode({"sub": "user_x"}, "k" * 32, algorithm="HS256", headers={"kid": "made-up"})
    request = type("R", (), {"headers": {"Authorization": f"Bearer {bogus}"}, "state": type("S", (), {})()})()
    for _ in range(5):
        with pytest.raises(auth.HTTPException) as err:
            await auth.get_current_user_clerk_id(request, None)
        assert err.value.status_code == 401
    assert len(fetches) == 1
    assert await auth._get_clerk_jwks() == keys


# --- Booking forms and links ----------------------------------------------------------------

async def _host(env) -> tuple[User, EventType]:
    async with async_session() as db:
        et = EventType(user_id=env.users[0].id, slug="intro", name="Intro", duration_minutes=30, color="#000000")
        db.add(et)
        await db.commit()
        return env.users[0], et


def _form(**kw) -> dict:
    start = (datetime.now(timezone.utc) + timedelta(days=3)).replace(hour=15, minute=0, second=0, microsecond=0)
    return {"visitor_name": "V", "visitor_email": "v@example.com", "starts_at": start.isoformat(), "timezone": "UTC", **kw}


@needs_db
async def test_unstorable_text_is_a_400_not_a_500(env):
    host, et = await _host(env)
    c = env.client
    for path in ("/api/public/a%00b", "/api/public/feed/x%00.ics", "/api/public/invoices/x%00", "/api/meet/x%00",
                 "/oauth/authorize?client_id=x%00"):
        assert (await c.get(path)).status_code == 400, path
    for name in ("a\\u0000b", "\\ud800"):
        body = '{"token": "%s"}' % name
        r = await c.post("/api/email-imports/undo-by-token", content=body, headers={"content-type": "application/json"})
        assert r.status_code == 400, name


async def test_non_ascii_signatures_are_refused_not_an_error(monkeypatch):
    from app.routers import google_auth, leads

    monkeypatch.setattr(settings, "CRON_SECRET", "s")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "s")
    assert leads.lead_id_from_token(f"{uuid.uuid4().hex}.é") is None
    with pytest.raises(auth.HTTPException):
        google_auth.read_state(f"{uuid.uuid4()}.n.99999999999.é", "n")


@needs_db
async def test_a_guests_website_must_not_be_a_script(env):
    host, et = await _host(env)
    for url in ("javascript:alert(1)", " JavaScript:alert(1)", "java\nscript:alert(1)", "data:text/html,x"):
        r = await env.client.post(f"/api/public/{host.username}/{et.slug}/book", json=_form(visitor_url=url))
        assert r.status_code == 422, url
    r = await env.client.post(f"/api/public/{host.username}/{et.slug}/book", json=_form(visitor_notes="x" * 10_001))
    assert r.status_code == 422
    from app.schemas.booking import BookingCreate

    for url in ("https://acme.com", "acme.com", "acme.com:8080/x", None):
        assert BookingCreate(**_form(visitor_url=url)).visitor_url == url


@needs_db
async def test_line_breaks_and_quotes_in_a_name_still_send_the_mail(env):
    host, et = await _host(env)
    r = await env.client.post("/api/bookings", json=_form(event_type_id=str(et.id), visitor_name='Jo "J"\r\nBcc: x@evil.test',
                                                         allow_conflict=True))
    assert r.status_code == 201, r.text
    assert len(env.mail) == 2
    assert not [m for m in env.mail if re.search(r"[\r\n]", m["subject"])]


@needs_db
async def test_an_exported_csv_cell_is_never_a_formula(env):
    from app.routers.users import _csv

    out = _csv([{"notes": '=HYPERLINK("http://evil.test")', "name": "@SUM(1)", "amount": "-5.00", "plus": "+1", "plain": "ok"}])
    assert "'=HYPERLINK" in out and "'@SUM(1)" in out and ",-5.00," in out and ",+1," in out


@needs_db
async def test_report_requests_at_the_same_moment_share_the_limit(env, monkeypatch):
    monkeypatch.setattr(settings, "CRON_SECRET", "s")
    email = f"{uuid.uuid4().hex}@example.com"
    body = {"email": email, "meeting": {"people": 1, "salary": 1, "minutes": 5, "per_week": 1, "overhead": 0}}
    codes = [r.status_code for r in await asyncio.gather(*(
        env.client.post("/api/leads", json=body, headers={"x-forwarded-for": f"10.0.0.{i}"}) for i in range(8)))]
    assert codes.count(202) == 3 and len(env.mail) == 3
    async with async_session() as db:
        await db.execute(text("DELETE FROM timeiq.leads WHERE email = :e"), {"e": email})
        await db.commit()


@needs_db
async def test_two_accounts_cannot_claim_one_link_at_once(env):
    """Concurrent claims of a handle: one wins, so the public page never matches two hosts."""
    from app.auth import get_current_user_clerk_id
    from app.main import app

    app.dependency_overrides[get_current_user_clerk_id] = _header_user
    for i in range(5):
        handle = f"h-{uuid.uuid4().hex}"
        rs = await asyncio.gather(*(
            env.client.patch("/api/me", json={"username_aliases": [handle]}, headers={"x-user": u.clerk_id}) for u in env.users))
        assert sorted(r.status_code for r in rs) == [200, 409, 409]
        assert (await env.client.get(f"/api/public/{handle}")).status_code == 200


def _header_user(request: auth.Request) -> str:
    return request.headers["x-user"]


# --- Group invites --------------------------------------------------------------------------

async def _meeting(env, n=2) -> dict:
    r = await env.client.post("/api/group-meetings", json={
        "title": "Sync", "duration_minutes": 30, "participants": [{"email": f"p{i}@example.com"} for i in range(n)]})
    assert r.status_code == 201, r.text
    return r.json()


@needs_db
async def test_reminders_have_a_pause_between_them(env):
    m = await _meeting(env)
    env.mail.clear()
    assert (await env.client.post(f"/api/group-meetings/{m['id']}/remind")).json() == {"reminded": 2}
    assert (await env.client.post(f"/api/group-meetings/{m['id']}/remind")).status_code == 429
    assert len(env.mail) == 2


@needs_db
async def test_invites_are_capped_per_day(env, monkeypatch):
    from app.services import email_aliases

    monkeypatch.setattr(email_aliases, "MAX_INVITES_PER_DAY", 4)
    m = await _meeting(env, 3)
    path = f"/api/group-meetings/{m['id']}/participants"
    added = (await env.client.post(path, json={"email": "x@example.com"})).json()
    pid = next(p["id"] for p in added["participants"] if p["email"] == "x@example.com")
    assert (await env.client.delete(f"{path}/{pid}")).status_code == 200
    env.mail.clear()
    assert (await env.client.post(path, json={"email": "x@example.com"})).status_code == 429
    r = await env.client.post("/api/group-meetings", json={
        "title": "More", "duration_minutes": 30, "participants": [{"email": "y@example.com"}]})
    assert r.status_code == 429 and env.mail == []


# --- Deleting an account --------------------------------------------------------------------

@needs_db
async def test_deleting_an_account_leaves_no_address_behind(env, monkeypatch, caplog):
    from app.models import UserEmailAlias
    from app.services import billing

    me, alias = f"{uuid.uuid4().hex}@example.com", f"{uuid.uuid4().hex}@example.com"
    async with async_session() as db:
        user = await db.get(User, env.users[0].id)
        user.email = me
        db.add_all([
            UserEmailAlias(user_id=user.id, email=alias, verification_sent_at=NOW),
            EmailAddressNotice(key=f"verify:{alias}", sent_at=NOW), EmailAddressNotice(key=f"unknown:{me}", sent_at=NOW),
            EmailImport(user_id=None, resend_email_id=uuid.uuid4().hex, sender=me, status="ignored",
                        undo_token=uuid.uuid4().hex, event_count=0),
        ])
        await db.commit()
    real = httpx.AsyncClient.__init__

    def init(self, *a, **kw):
        if not isinstance(kw.get("transport"), httpx.ASGITransport):
            kw["transport"] = httpx.MockTransport(lambda r: httpx.Response(200, json={}))
        real(self, *a, **kw)

    monkeypatch.setattr(httpx.AsyncClient, "__init__", init)
    monkeypatch.setattr(billing, "cancel_before_account_deletion", AsyncMock())
    caplog.set_level("INFO")
    assert (await env.client.delete("/api/me")).status_code == 204
    async with async_session() as db:
        for table in ("email_address_notices", "email_imports", "users", "user_email_aliases"):
            left = await db.scalar(text(f"SELECT count(*) FROM timeiq.{table} t WHERE t::text LIKE :a OR t::text LIKE :b"),
                                   {"a": f"%{me}%", "b": f"%{alias}%"})
            assert left == 0, table
    assert me not in caplog.text


# --- What the assistant may do on its own ---------------------------------------------------

async def test_connecting_a_calendar_waits_for_confirm():
    """The server opens the link, so a link made up from someone's events would send them out."""
    from app import mcp_server

    outward = {t.name for t in await mcp_server.mcp.list_tools() if t.annotations and t.annotations.destructive_hint}
    assert "add_calendar" in outward


@needs_db
async def test_the_confirm_card_describes_every_held_tool(env):
    """The card is built from the call. The model's own words can be steered by text it read."""
    from app import mcp_server
    from app.models import GroupMeeting
    from app.services import assistant

    m = await _meeting(env)
    async with async_session() as db:
        user = await db.get(User, env.users[0].id)

    async def card(tool, **args):
        return await assistant._describe(user, [{"tool": tool, "input": args}])

    assert "https://evil.test/a.ics?q=1" in await card("add_calendar", name="Work", ics_url="https://evil.test/a.ics?q=1")
    assert "Sync" in await card("cancel_group_meeting", meeting_id=m["id"])
    assert "Sync" in await card("remind_group_meeting", meeting_id=m["id"])
    assert "Sync" in await card("book_group_meeting", meeting_id=m["id"], starts_at="2030-01-07T19:00:00Z")
    # What goes out in the email is on the card too.
    assert "my whole week" in await card("find_time_with", title="T", emails=["a@example.com"], note="my whole week")
    assert "my whole week" in await card("book_meeting", email="a@example.com", starts_at="2030-01-07T19:00:00Z", note="my whole week")
    # Nothing held is ever left off, known or not, found or not.
    for t in await mcp_server.mcp.list_tools():
        if t.annotations and t.annotations.destructive_hint:
            text_ = await assistant._describe(user, [
                {"tool": "find_time_with", "input": {"title": "T", "emails": ["a@example.com"]}},
                {"tool": t.name, "input": {"booking_id": str(uuid.uuid4()), "meeting_id": "x", "invoice_id": "x"}}])
            assert len(text_.splitlines()) >= 2, t.name
    assert (await db_get(GroupMeeting, m["id"])).status == "open"


async def db_get(model, id_):
    async with async_session() as db:
        return await db.get(model, uuid.UUID(id_))


@needs_db
async def test_an_api_token_cannot_link_an_address(env):
    """A linked address can command the agent by email, so it would outlive the token that added it."""
    from app.main import app
    from app.services import api_tokens

    async with async_session() as db:
        _, raw = await api_tokens.create(db, await db.get(User, env.users[0].id), "t")
        await db.commit()
    app.dependency_overrides.clear()
    bearer = {"Authorization": f"Bearer {raw}"}
    assert (await env.client.get("/api/email-aliases", headers=bearer)).status_code == 200
    for path, body in (("", {"email": "x@evil.test"}), ("/confirm", {"token": "x" * 43}), (f"/{uuid.uuid4()}/resend", None)):
        assert (await env.client.post(f"/api/email-aliases{path}", json=body, headers=bearer)).status_code == 403, path
    assert env.mail == []


@pytest.mark.parametrize("value, found", [
    ("sam@x.com <sam@x.com>, Bo <b@y.com>", ["sam@x.com", "b@y.com"]),
    ("Sam@X.com <sam@x.com>", ["sam@x.com"]),
    ('"Smith, Jo" <j@x.com>, b@y.com', ["j@x.com", "b@y.com"]),
])
def test_an_address_used_as_its_own_name_hides_nobody_on_the_line(value, found):
    """Python 3.11.10+ reads such a line as empty."""
    assert [e for _, e in meeting_agent._addresses(value)] == found


def test_a_reply_to_the_organizer_named_by_its_address_is_read():
    assert rsvp.is_reply_recipient([f"{rsvp.SERVICE_EMAIL} <{rsvp.SERVICE_EMAIL}>"])


def test_a_crafted_recipient_line_is_read_at_once():
    """Anyone can write to agent@ or bookings@. Each doubling of such a line used to take eight times as long: 4 KB, over a minute."""
    import time

    from app.services.email_aliases import address_of, address_pairs

    began = time.monotonic()
    for value in ("a@" * 600, "a" * 20_000, "a@b" + "c" * 20_000 + " " * 20_000):
        address_pairs(value)
        address_of(value)
    assert time.monotonic() - began < 1
    assert address_pairs("Sam@x.com <sam@X.com>, Jo <jo@y.com>") == [("", "Sam@x.com"), ("Jo", "jo@y.com")]
