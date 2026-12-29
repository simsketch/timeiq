"""The in-app assistant's one-off tool tokens and its endpoint's guards."""
from __future__ import annotations

import re
import time
import uuid
from types import SimpleNamespace

import pytest

from app.config import settings
from app.services import assistant, llm


def test_token_lives_only_inside_the_request():
    user = SimpleNamespace(clerk_id="user_abc")
    with assistant.request_token(user) as token:
        assert assistant.looks_like_token(token)
        assert assistant.clerk_id_for(token) == "user_abc"
    assert assistant.clerk_id_for(token) is None


def test_expired_or_unknown_token_is_refused(monkeypatch):
    user = SimpleNamespace(clerk_id="user_abc")
    with assistant.request_token(user) as token:
        now = time.monotonic()
        monkeypatch.setattr(assistant.time, "monotonic", lambda: now + assistant.TIME_BUDGET + 60)
        assert assistant.clerk_id_for(token) is None
    assert assistant.clerk_id_for("tiqa_not-a-real-token") is None


DB = re.search(r"@localhost:5432/timeiq_qa\w*$", settings.async_database_url)


@pytest.fixture
async def env():
    if not DB:
        pytest.skip("needs a local timeiq_qa* database")
    import httpx
    from sqlalchemy import delete

    from app.database import async_session, engine
    from app.main import app
    from app.models import User

    async with async_session() as db:
        user = User(clerk_id=f"user_{uuid.uuid4().hex[:20]}", email="chat@example.com",
                    username=f"chat{uuid.uuid4().hex[:8]}", name="Chat Tester", timezone="America/New_York")
        db.add(user)
        await db.commit()
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")
    try:
        yield {"user": user, "client": client, "app": app}
    finally:
        app.dependency_overrides.clear()
        await client.aclose()
        async with async_session() as db:
            await db.execute(delete(User).where(User.id == user.id))
            await db.commit()
        await engine.dispose()


async def test_tool_token_authenticates_the_api_and_then_dies(env):
    with assistant.request_token(env["user"]) as token:
        r = await env["client"].get("/api/me", headers={"Authorization": f"Bearer {token}"})
        assert r.status_code == 200, r.text
    r = await env["client"].get("/api/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401


async def test_assistant_refuses_token_auth(env, monkeypatch):
    # A leaked token (or the assistant's own tool token) can't start a chat that spends money.
    monkeypatch.setattr(settings, "ANTHROPIC_API_KEY", "test")
    with assistant.request_token(env["user"]) as token:
        r = await env["client"].post("/api/me/assistant", json={"messages": [{"role": "user", "content": "hi"}]},
                                     headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 403


async def test_assistant_needs_a_user_message_last(env, monkeypatch):
    from app.auth import get_current_user_clerk_id

    monkeypatch.setattr(settings, "ANTHROPIC_API_KEY", "test")
    env["app"].dependency_overrides[get_current_user_clerk_id] = lambda: env["user"].clerk_id
    r = await env["client"].post("/api/me/assistant", json={"messages": [{"role": "assistant", "content": "hi"}]},
                                 headers={"Authorization": "Bearer x"})
    assert r.status_code == 422


def _reply(text="Done.", **usage):
    from anthropic.types import Message

    return Message.model_validate({
        "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-sonnet-5-5",
        "content": [{"type": "text", "text": text}], "stop_reason": "end_turn", "stop_sequence": None,
        "usage": {"input_tokens": 0, "output_tokens": 0, **usage},
    })


@pytest.fixture
async def chat(env, monkeypatch):
    """Signed in, a direct Anthropic key, and a fake model that records each request."""
    from app.auth import get_current_user_clerk_id

    monkeypatch.setattr(settings, "ANTHROPIC_API_KEY", "test")
    monkeypatch.setattr(settings, "AI_GATEWAY_API_KEY", "")
    monkeypatch.delenv("VERCEL_OIDC_TOKEN", raising=False)
    env["app"].dependency_overrides[get_current_user_clerk_id] = lambda: env["user"].clerk_id
    calls = []

    async def create(**kwargs):
        calls.append(kwargs)
        if env.get("fail"):
            raise RuntimeError("model down")
        return _reply(input_tokens=12, output_tokens=34, cache_read_input_tokens=1000, cache_creation_input_tokens=5)

    monkeypatch.setattr(llm, "client", lambda: SimpleNamespace(messages=SimpleNamespace(create=create)))

    async def post():
        return await env["client"].post("/api/me/assistant", json={"messages": [{"role": "user", "content": "hi"}]},
                                        headers={"Authorization": "Bearer x"})

    env.update(calls=calls, post=post)
    return env


async def _turns(user, count, ago):
    from datetime import datetime, timezone

    from app.database import async_session
    from app.models import AssistantTurn

    async with async_session() as db:
        db.add_all(AssistantTurn(user_id=user.id, created_at=datetime.now(timezone.utc) - ago) for _ in range(count))
        await db.commit()


async def _rows(user):
    from sqlalchemy import select

    from app.database import async_session
    from app.models import AssistantTurn

    async with async_session() as db:
        return (await db.execute(select(AssistantTurn).where(AssistantTurn.user_id == user.id))).scalars().all()


async def test_turn_records_token_usage_and_caches_the_prompt(chat):
    r = await chat["post"]()
    assert r.status_code == 200, r.text
    assert r.json()["reply"] == "Done." and "usage" not in r.json()
    [row] = await _rows(chat["user"])
    assert (row.input_tokens, row.output_tokens, row.model) == (1017, 34, "claude-sonnet-5-5")
    assert (row.prompt, row.reply) == ("hi", "Done.") and row.transcript[-1]["role"] == "assistant"
    [call] = chat["calls"]
    assert call["model"] == "claude-sonnet-5-5" and call["extra_body"] is None
    assert call["system"][0]["cache_control"] == {"type": "ephemeral"}
    assert call["tools"][-1]["cache_control"] == {"type": "ephemeral"}


async def test_failed_turn_does_not_count(chat):
    chat["fail"] = True
    r = await chat["post"]()
    assert r.status_code == 502
    assert await _rows(chat["user"]) == []


async def test_minute_limit(chat):
    from datetime import timedelta

    await _turns(chat["user"], assistant.TURNS_PER_MINUTE, timedelta(seconds=20))
    r = await chat["post"]()
    assert r.status_code == 429 and "minute" in r.json()["detail"]
    assert chat["calls"] == []  # checked before the model is called


async def test_daily_limit_free_vs_paid(chat):
    from datetime import timedelta

    from sqlalchemy import update

    from app.database import async_session
    from app.models import User

    await _turns(chat["user"], assistant.TURNS_PER_DAY_FREE, timedelta(hours=2))
    await _turns(chat["user"], 5, timedelta(hours=25))  # outside the window
    r = await chat["post"]()
    assert r.status_code == 429 and r.json()["detail"].startswith("You've reached today's limit for Ask TimeIQ")
    assert chat["calls"] == []

    async with async_session() as db:
        await db.execute(update(User).where(User.id == chat["user"].id).values(subscription_status="active"))
        await db.commit()
    assert (await chat["post"]()).status_code == 200
    await _turns(chat["user"], assistant.TURNS_PER_DAY_PAID - assistant.TURNS_PER_DAY_FREE - 1, timedelta(hours=2))
    r = await chat["post"]()
    assert r.status_code == 429 and "today's limit" in r.json()["detail"]


def _tool_call(name, args):
    from anthropic.types import Message

    return Message.model_validate({
        "id": "msg_2", "type": "message", "role": "assistant", "model": "claude-sonnet-5-5",
        "content": [{"type": "text", "text": "I'll book Mon 2:00 PM with sam@example.com."},
                    {"type": "tool_use", "id": "tu_1", "name": name, "input": args}],
        "stop_reason": "tool_use", "stop_sequence": None, "usage": {"input_tokens": 0, "output_tokens": 0},
    })


@pytest.fixture
async def held(chat, monkeypatch):
    """The model asks to book a meeting (an outward tool), then says it's done."""
    replies = [_tool_call("book_meeting", {"email": "sam@example.com", "starts_at": "2030-01-07T14:00:00-05:00"})]

    async def create(**kwargs):
        chat["calls"].append(kwargs)
        return replies.pop(0) if replies else _reply("Booked.")

    ran = []

    async def run_tool(_server, name, args):
        ran.append(name)
        chat.setdefault("args", []).append(args)
        return True, "{}"

    monkeypatch.setattr(llm, "client", lambda: SimpleNamespace(messages=SimpleNamespace(create=create)))
    monkeypatch.setattr(assistant, "_run_tool", run_tool)

    async def send(messages, decision=None, cards=True):
        return await chat["client"].post("/api/me/assistant", json={"messages": messages, "decision": decision, "confirm_cards": cards},
                                         headers={"Authorization": "Bearer x"})

    chat.update(ran=ran, send=send)
    return chat


async def test_outward_tools_wait_for_confirm(held):
    r = await held["send"]([{"role": "user", "content": "book sam tomorrow at 2"}])
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["pending"] == [{"tool": "book_meeting", "input": {"email": "sam@example.com", "starts_at": "2030-01-07T14:00:00-05:00"}}]
    assert body["reply"].startswith("Book sam@example.com on ") and held["ran"] == []
    # What the apps show is the card's own text, even though the model wrote something too.
    assert [b["text"] for b in body["messages"][-1]["content"] if b["type"] == "text"] == [body["reply"]]

    r = await held["send"](body["messages"], "confirm")
    assert r.status_code == 200, r.text
    assert r.json()["reply"] == "Booked." and r.json()["pending"] is None
    assert held["ran"] == ["book_meeting"]
    assert "allow_conflict" not in held["args"][-1]  # the card showed no overlap, so Confirm doesn't book over one
    rows = sorted(await _rows(held["user"]), key=lambda t: t.created_at)
    assert [t.prompt for t in rows] == ["book sam tomorrow at 2", "[Confirmed]"]
    # The admin log keeps which tool ran but never what it returned (users' calendar data).
    results = [b for m in rows[-1].transcript if isinstance(m["content"], list) for b in m["content"] if b["type"] == "tool_result"]
    assert results == [{"type": "tool_result", "tool_use_id": "tu_1"}]


async def _busy(user, title="Dentist"):
    """An event on the user's calendar over the held 2030-01-07 2:00 PM (New York) meeting."""
    from datetime import datetime, timezone

    from app.database import async_session
    from app.models import CachedEvent, CalendarSource

    async with async_session() as db:
        # Just synced, so booking doesn't re-fetch the (made-up) feed.
        src = CalendarSource(user_id=user.id, type="ics_url", name="Work", ics_url="https://x.test/a.ics", is_active=True,
                             last_synced_at=datetime.now(timezone.utc))
        db.add(src)
        await db.flush()
        db.add(CachedEvent(calendar_source_id=src.id, user_id=user.id, title=title,
                           starts_at=datetime(2030, 1, 7, 19, tzinfo=timezone.utc), ends_at=datetime(2030, 1, 7, 20, tzinfo=timezone.utc)))
        await db.commit()


async def test_confirm_books_over_an_overlap_the_card_named(held):
    await _busy(held["user"])
    body = (await held["send"]([{"role": "user", "content": "book sam monday at 2"}])).json()
    assert 'It overlaps "Dentist" on your calendar. Confirm books it anyway.' in body["reply"]
    r = await held["send"](body["messages"], "confirm")
    assert r.status_code == 200, r.text
    assert held["args"][-1]["allow_conflict"] is True


async def test_the_model_cannot_book_over_an_overlap_the_card_did_not_show(held, monkeypatch):
    call = _tool_call("book_meeting", {"email": "sam@example.com", "starts_at": "2030-01-07T14:00:00-05:00", "allow_conflict": True})

    async def create(**kwargs):
        return call if not held["calls"].append(kwargs) and len(held["calls"]) == 1 else _reply("Booked.")

    monkeypatch.setattr(llm, "client", lambda: SimpleNamespace(messages=SimpleNamespace(create=create)))
    body = (await held["send"]([{"role": "user", "content": "book sam monday at 2"}])).json()
    assert "overlaps" not in body["reply"] and "allow_conflict" not in body["pending"][0]["input"]
    await held["send"](body["messages"], "confirm")
    assert "allow_conflict" not in held["args"][-1]


async def test_an_overlap_that_appears_after_the_card_is_refused_and_returned(chat, monkeypatch):
    """The card showed a free time; an event lands on it before Confirm. Nothing is booked, and the
    clash goes back to the user (through the model) to confirm knowingly."""
    from sqlalchemy import select

    from app.database import async_session
    from app.models import Booking, EventType
    from app.services import email as email_service

    user = chat["user"]
    monkeypatch.setattr(email_service.resend.Emails, "send", lambda p, **kw: {"id": "m"})
    async with async_session() as db:
        db.add(EventType(user_id=user.id, name="Call", slug="call-late-clash", duration_minutes=30))
        await db.commit()
    replies = [_tool_call("book_meeting", {"email": "sam@example.com", "starts_at": "2030-01-07T14:00:00-05:00", "title": "Intro"}),
               _reply("That time now overlaps Dentist. Book it anyway?")]

    async def create(**kwargs):
        chat["calls"].append(kwargs)
        return replies.pop(0)

    monkeypatch.setattr(llm, "client", lambda: SimpleNamespace(messages=SimpleNamespace(create=create)))

    async def send(messages, decision=None):
        return await chat["client"].post("/api/me/assistant", json={"messages": messages, "decision": decision, "confirm_cards": True},
                                         headers={"Authorization": "Bearer x"})

    body = (await send([{"role": "user", "content": "book sam monday at 2"}])).json()
    assert body["pending"] and "overlaps" not in body["reply"]
    await _busy(user)
    r = await send(body["messages"], "confirm")
    assert r.status_code == 200, r.text
    done = r.json()
    assert done["steps"] == [{"tool": "book_meeting", "ok": False}] and done["pending"] is None
    assert done["reply"] == "That time now overlaps Dentist. Book it anyway?"
    [result] = [b for m in chat["calls"][-1]["messages"] if isinstance(m["content"], list) for b in m["content"] if b["type"] == "tool_result"]
    assert result["is_error"] and "This time overlaps: Dentist" in result["content"]
    async with async_session() as db:
        assert (await db.execute(select(Booking).where(Booking.host_user_id == user.id))).scalars().all() == []


async def test_confirm_card_reads_a_start_without_an_offset_as_utc_like_the_api(env, monkeypatch):
    """No offset means UTC to the booking API, so the card says that time (it used to be the
    server's local time, and the clash check failed the whole turn)."""
    import time as clock

    monkeypatch.setenv("TZ", "America/Los_Angeles")  # a server that isn't on UTC
    clock.tzset()
    try:
        user = SimpleNamespace(id=env["user"].id, timezone="America/New_York")
        card = await assistant._describe(user, [{"tool": "book_meeting", "input": {"email": "sam@example.com", "starts_at": "2030-01-07T19:00:00"}}])
        assert card == "Book sam@example.com on Mon Jan 7, 2:00 PM. They get a calendar invite."
        series = await assistant._describe(user, [{"tool": "book_meeting", "input": {
            "email": "sam@example.com", "starts_at": "2030-01-07T19:00:00", "repeat_weeks": 3}}])
        assert series.startswith("Book sam@example.com every Monday at 2:00 PM, 3 meetings from Jan 7 to Jan 21.")
        # Times and counts the API refuses don't break the card either.
        for bad in ({"starts_at": "9999-12-31T23:59:59-12:00"}, {"starts_at": "0001-01-01T00:00:00+14:00"},
                    {"starts_at": "2030-01-07T19:00:00Z", "duration_minutes": 10**12},
                    {"starts_at": "2030-01-07T19:00:00Z", "repeat_weeks": 10**9}):
            await assistant._describe(user, [{"tool": "book_meeting", "input": {"email": "sam@example.com", **bad}}])
    finally:
        monkeypatch.delenv("TZ")
        clock.tzset()


async def test_cancel_skips_the_tool_and_the_model(held):
    body = (await held["send"]([{"role": "user", "content": "book sam"}])).json()
    calls = len(held["calls"])
    r = await held["send"](body["messages"], "cancel")
    assert r.status_code == 200 and r.json()["reply"] == "OK, I didn't do that."
    assert held["ran"] == [] and len(held["calls"]) == calls
    assert len(await _rows(held["user"])) == 1  # a cancel doesn't use up a turn


async def test_typing_past_the_card_cancels_the_held_tool(held):
    body = (await held["send"]([{"role": "user", "content": "book sam"}])).json()
    r = await held["send"]([*body["messages"], {"role": "user", "content": "actually make it 3pm"}])
    assert r.status_code == 200, r.text
    sent = held["calls"][-1]["messages"]
    i = next(i for i, m in enumerate(sent) if m["content"] == "actually make it 3pm")
    assert sent[i - 1]["content"][0]["type"] == "tool_result" and sent[i - 1]["content"][0]["is_error"]
    assert held["ran"] == []


async def test_confirm_needs_something_held(held):
    r = await held["send"]([{"role": "user", "content": "hi"}], "confirm")
    assert r.status_code == 422


async def test_older_apps_run_tools_after_a_text_yes(held):
    r = await held["send"]([{"role": "user", "content": "book sam"}], cards=False)
    assert r.status_code == 200 and r.json()["pending"] is None
    assert held["ran"] == ["book_meeting"]
    system = held["calls"][0]["system"][0]["text"]
    assert "Shall I go ahead?" in system and "Confirm and Cancel" not in system


async def test_the_card_says_what_confirm_will_do(held, monkeypatch):
    """Built from the held call, even when the model wrote nothing: moving Emad from 2 PM to 1 PM."""
    import uuid
    from datetime import datetime, timezone
    from app.database import async_session
    from app.models import Booking, EventType

    user = held["user"]
    async with async_session() as db:
        event = EventType(user_id=user.id, name="Call", slug="call-move", duration_minutes=30)
        db.add(event)
        await db.flush()
        booking = Booking(id=uuid.uuid4(), event_type_id=event.id, host_user_id=user.id, visitor_name="Emad",
                          visitor_email="emad@example.com", starts_at=datetime(2030, 1, 7, 19, tzinfo=timezone.utc),
                          ends_at=datetime(2030, 1, 7, 19, 30, tzinfo=timezone.utc), timezone="UTC", status="confirmed",
                          cancel_token=uuid.uuid4().hex)
        db.add(booking)
        await db.commit()
    silent = _tool_call("reschedule_booking", {"booking_id": str(booking.id), "starts_at": "2030-01-07T18:00:00+00:00"})
    silent.content = [b for b in silent.content if b.type == "tool_use"]
    replies = [silent]

    async def create(**kwargs):
        held["calls"].append(kwargs)
        return replies.pop(0)

    monkeypatch.setattr(llm, "client", lambda: SimpleNamespace(messages=SimpleNamespace(create=create)))
    body = (await held["send"]([{"role": "user", "content": "move emad to 1pm"}])).json()
    zone = user.timezone or "UTC"
    assert body["reply"].startswith("Move Emad's meeting from Mon Jan 7, ") and body["pending"], (zone, body["reply"])
    assert body["messages"][-1]["content"][0] == {"type": "text", "text": body["reply"]}
    assert held["ran"] == [] and len(held["calls"]) == 1


async def test_moving_a_booking_books_over_only_an_overlap_the_card_named(env):
    from datetime import datetime, timezone

    from app.database import async_session
    from app.models import Booking, EventType

    user = env["user"]
    async with async_session() as db:
        event = EventType(user_id=user.id, name="Call", slug="call-move-clash", duration_minutes=30)
        db.add(event)
        await db.flush()
        booking = Booking(id=uuid.uuid4(), event_type_id=event.id, host_user_id=user.id, visitor_name="Emad",
                          visitor_email="emad@example.com", starts_at=datetime(2030, 1, 8, 19, tzinfo=timezone.utc),
                          ends_at=datetime(2030, 1, 8, 19, 30, tzinfo=timezone.utc), timezone="UTC", status="confirmed",
                          cancel_token=uuid.uuid4().hex)
        db.add(booking)
        await db.commit()
    held = lambda: [{"tool": "reschedule_booking", "input": {  # the model asks to book over anything
        "booking_id": str(booking.id), "starts_at": "2030-01-07T19:00:00+00:00", "allow_conflict": True}}]
    free = held()
    assert "overlaps" not in await assistant._describe(user, free) and "allow_conflict" not in free[0]["input"]
    await _busy(user)
    clash = held()
    assert 'It overlaps "Dentist"' in await assistant._describe(user, clash) and clash[0]["input"]["allow_conflict"] is True


async def test_confirm_card_names_every_guest():
    from types import SimpleNamespace

    import uuid as _uuid

    user = SimpleNamespace(id=_uuid.uuid4(), timezone="America/New_York")
    card = await assistant._describe(user, [{"tool": "book_meeting", "input": {
        "email": "aghil@hotmail.com", "guest_emails": ["emad@gmail.com", "sam@example.com"],
        "starts_at": "2026-11-30T14:00:00-05:00", "duration_minutes": 45}}])
    assert card == ("Book aghil@hotmail.com, emad@gmail.com and sam@example.com on Mon Nov 30, 2:00 PM "
                    "for 45 minutes. Everyone gets a calendar invite.")


async def test_confirm_card_names_the_meeting():
    from types import SimpleNamespace

    import uuid as _uuid

    user = SimpleNamespace(id=_uuid.uuid4(), timezone="America/New_York")
    card = await assistant._describe(user, [{"tool": "book_meeting", "input": {
        "email": "aghil@hotmail.com", "title": "Teamadoo", "starts_at": "2026-11-30T14:00:00-05:00"}}])
    assert card.startswith("Book \u201cTeamadoo\u201d with aghil@hotmail.com on Mon Nov 30, 2:00 PM.")


async def test_confirm_card_describes_a_weekly_series(env):
    from types import SimpleNamespace

    user = SimpleNamespace(id=env["user"].id, timezone="America/New_York")
    card = await assistant._describe(user, [{"tool": "book_meeting", "input": {
        "email": "aghil@hotmail.com", "guest_emails": ["emad@gmail.com"], "starts_at": "2030-01-07T14:00:00-05:00",
        "duration_minutes": 45, "repeat_weeks": 12}}])
    assert card.startswith("Book aghil@hotmail.com and emad@gmail.com every Monday at 2:00 PM for 45 minutes, "
                           "12 meetings from Jan 7 to Mar 25. Everyone gets one repeating calendar invite.")
    assert "only checked through" in card  # 2030 is past the calendar sync horizon


async def test_confirm_card_says_a_series_will_book_over_clashes(env):
    """allow_conflict books the clashing weeks too, so the card can't stay silent about them."""
    await _busy(env["user"])
    card = await assistant._describe(env["user"], [{"tool": "book_meeting", "input": {
        "email": "a@example.com", "starts_at": "2030-01-07T19:00:00+00:00", "repeat_weeks": 3, "allow_conflict": True}}])
    assert "Jan 7 (Dentist)" in card and "books" in card and "Skipped" not in card


async def test_confirm_card_says_when_nobody_is_emailed():
    from types import SimpleNamespace

    card = await assistant._describe(SimpleNamespace(id=uuid.uuid4(), timezone="UTC"), [{"tool": "find_time_with", "input": {
        "title": "Plan", "emails": ["a@example.com"], "send_invites": False}}])
    assert not card.startswith("Email") and "a@example.com" in card and "Plan" in card


async def test_confirm_card_names_the_refund(env):
    """Cancelling a paid booking as the host sends the money back."""
    from datetime import datetime, timezone

    from app.database import async_session
    from app.models import Booking, EventType

    async with async_session() as db:
        event = EventType(user_id=env["user"].id, name="Call", slug="call-paid", duration_minutes=30)
        db.add(event)
        await db.flush()
        booking = Booking(event_type_id=event.id, host_user_id=env["user"].id, visitor_name="Emad", visitor_email="emad@example.com",
                          starts_at=datetime(2030, 1, 8, 19, tzinfo=timezone.utc), ends_at=datetime(2030, 1, 8, 20, tzinfo=timezone.utc),
                          timezone="UTC", status="confirmed", cancel_token=uuid.uuid4().hex, price_cents=5000, currency="usd",
                          stripe_payment_intent_id="pi_card")
        db.add(booking)
        await db.commit()
    assert "refunded in full" in await assistant._describe(env["user"], [{"tool": "cancel_booking", "input": {"booking_id": str(booking.id)}}])


async def test_book_meeting_with_repeat_weeks_books_a_series(monkeypatch):
    from app import mcp_server

    calls = []

    async def api(method, path, *, params=None, body=None):
        calls.append((method, path, body))
        return [{"id": "et1", "duration": 45, "is_active": True}] if path == "/api/event-types" else {"timezone": "America/New_York"}

    monkeypatch.setattr(mcp_server, "_api", api)
    await mcp_server.book_meeting(email="a@example.com", starts_at="2030-01-07T14:00:00-05:00", duration_minutes=45,
                                  repeat_weeks=12, every_weeks=2)
    method, path, body = calls[-1]
    assert (method, path, body["weeks"], body["interval_weeks"], body["event_type_id"]) == ("POST", "/api/bookings/series", 12, 2, "et1")


def test_long_chats_shrink_old_tool_results_then_drop_old_turns():
    from app.routers.assistant import MAX_BYTES, fit

    big = "x" * (MAX_BYTES // 2)
    turn = lambda q: [{"role": "user", "content": q},
                      {"role": "assistant", "content": [{"type": "tool_use", "id": q, "name": "get_free_times", "input": {}}]},
                      {"role": "user", "content": [{"type": "tool_result", "tool_use_id": q, "content": big}]},
                      {"role": "assistant", "content": [{"type": "text", "text": "ok"}]}]
    history = [*turn("a"), *turn("b"), {"role": "user", "content": "c"}]
    kept = fit(history)
    assert [m["content"] for m in kept if isinstance(m["content"], str)] == ["a", "b", "c"]  # nothing dropped
    assert "(earlier result omitted)" in str(kept[2]) and len(str(kept)) < MAX_BYTES
    huge = [{"role": "user", "content": "old " + "y" * MAX_BYTES}, {"role": "assistant", "content": "ok"}, {"role": "user", "content": "new"}]
    assert fit(huge) == [{"role": "user", "content": "new"}]


def test_confirm_fits_when_the_lookups_behind_it_were_huge():
    """One question whose own lookups pass the limit: Confirm has to go through, held call intact."""
    from app.routers.assistant import MAX_BYTES, fit

    held = {"role": "assistant", "content": [{"type": "tool_use", "id": "b", "name": "book_meeting", "input": {"email": "a@example.com"}}]}
    kept = fit([{"role": "user", "content": "book it"},
                {"role": "assistant", "content": [{"type": "tool_use", "id": "a", "name": "list_bookings", "input": {}}]},
                {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "a", "content": "x" * MAX_BYTES}]}, held])
    assert len(kept) == 4 and kept[0]["content"] == "book it" and kept[-1] == held
    assert kept[2]["content"][0] == {"type": "tool_result", "tool_use_id": "a", "content": "(earlier result omitted)"}
