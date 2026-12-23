"""Guests' Accept / Decline / Maybe on the calendar invite, saved on the booking."""
from __future__ import annotations

from datetime import datetime

import pytest

from app.services.email_import import Attachment
from tests.test_booking_flows import FrozenDatetime, SERIES_START, _invite, env, host_payload, make_event, MONDAY_9AM  # noqa: F401

INBOX = "bookings@timeiq.app"


def reply(uid, email, answer, *, sequence=0, at="20261024T120000Z", week=None, method="REPLY"):
    """As Google Calendar writes it."""
    recurrence = f"RECURRENCE-ID:{week}\r\n" if week else ""
    return (
        f"BEGIN:VCALENDAR\r\nPRODID:-//Google Inc//Google Calendar 70.9054//EN\r\nVERSION:2.0\r\nMETHOD:{method}\r\n"
        f"BEGIN:VEVENT\r\nDTSTART:20261102T140000Z\r\nDTSTAMP:{at}\r\nORGANIZER;CN=TimeIQ:mailto:{INBOX}\r\nUID:{uid}\r\n{recurrence}"
        f"ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT={answer};CN=A:mailto:{email}\r\n"
        f"SEQUENCE:{sequence}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"
    ).encode()


@pytest.fixture
def inbox(env, monkeypatch):  # noqa: F811
    from app.services import email_import, push, rsvp

    monkeypatch.setattr(rsvp, "datetime", FrozenDatetime)
    pushes = []

    async def notify(user_id, title, body, data=None):
        pushes.append((title, body))

    monkeypatch.setattr(push, "notify", notify)

    async def deliver(data, auth="pass"):
        async def fetch(_id):
            ics = Attachment(filename="invite.ics", content_type="application/ics", data=data)
            return {"authentication": {"dmarc": auth}}, [ics, ics]  # Google attaches it twice

        monkeypatch.setattr(email_import, "fetch_email", fetch)
        assert await email_import.process_inbound({"data": {"email_id": "e1", "from": "a@example.com", "to": [INBOX]}}) is None

    async def responses():
        rows = (await env["client"].get("/api/bookings")).json()
        return {b["id"]: b["guest_responses"] for b in rows if b["status"] == "confirmed"}

    env.update(deliver=deliver, responses=responses, pushes=pushes)
    return env


async def _book(env, **kw):  # noqa: F811
    event = await make_event(env)
    r = await env["client"].post("/api/bookings", json=host_payload(event, MONDAY_9AM, guest_emails=["Emad@example.com"], **kw))
    assert r.status_code == 201, r.text
    env["mail"].clear()
    return event, r.json()["id"]


async def test_each_guests_answer_is_saved_and_a_decline_tells_the_host_once(inbox):
    _, bid = await _book(inbox)
    uid = f"{bid}@timeiq.app"
    assert (await inbox["responses"]())[bid] == {}
    await inbox["deliver"](reply(uid, "aghil@example.com", "ACCEPTED"))
    await inbox["deliver"](reply(uid, "emad@example.com", "TENTATIVE"))
    assert (await inbox["responses"]())[bid] == {"aghil@example.com": "accepted", "emad@example.com": "tentative"}
    assert not inbox["mail"] and not inbox["pushes"]

    declined = reply(uid, "aghil@example.com", "DECLINED", at="20261024T130000Z")
    await inbox["deliver"](declined)
    await inbox["deliver"](declined)  # redelivered
    await inbox["deliver"](reply(uid, "aghil@example.com", "ACCEPTED"))  # an older answer arriving late
    assert (await inbox["responses"]())[bid]["aghil@example.com"] == "declined"
    assert [m["to"] for m in inbox["mail"]] == [["host@example.com"]] and "declined your invite" in inbox["mail"][0]["html"]
    assert [p[0] for p in inbox["pushes"]] == ["Invite declined"]


async def test_answers_that_dont_count_are_ignored(inbox):
    _, bid = await _book(inbox)
    uid = f"{bid}@timeiq.app"
    await inbox["deliver"](reply(uid, "stranger@example.com", "DECLINED"))
    await inbox["deliver"](reply(uid, "host@example.com", "ACCEPTED"))  # the host's own answer
    await inbox["deliver"](reply(uid, "aghil@example.com", "NEEDS-ACTION"))
    await inbox["deliver"](reply(uid, "aghil@example.com", "ACCEPTED", method="REQUEST"))
    await inbox["deliver"](reply(uid, "aghil@example.com", "DECLINED"), auth="fail")
    await inbox["deliver"](reply("nope@timeiq.app", "aghil@example.com", "DECLINED"))
    await inbox["deliver"](b"not a calendar")
    assert (await inbox["responses"]())[bid] == {} and not inbox["mail"]


async def test_moving_a_booking_asks_everyone_again(inbox):
    _, bid = await _book(inbox)
    uid = f"{bid}@timeiq.app"
    await inbox["deliver"](reply(uid, "aghil@example.com", "ACCEPTED"))
    r = await inbox["client"].post(f"/api/bookings/{bid}/reschedule", json={"starts_at": "2026-11-03T09:00:00-05:00"})
    new = r.json()["id"]
    assert (await inbox["responses"]())[new] == {}
    await inbox["deliver"](reply(uid, "aghil@example.com", "ACCEPTED", at="20261024T140000Z"))  # to the old time
    assert (await inbox["responses"]())[new] == {}
    await inbox["deliver"](reply(uid, "aghil@example.com", "ACCEPTED", sequence=1, at="20261024T150000Z"))
    assert (await inbox["responses"]())[new] == {"aghil@example.com": "accepted"}


async def test_a_weekly_answer_covers_every_week_and_one_week_can_differ(inbox):
    event = await make_event(inbox)
    body = (await inbox["client"].post("/api/bookings/series", json={**host_payload(event, SERIES_START), "weeks": 3})).json()
    inbox["mail"].clear()
    first, second, third = (b["id"] for b in body["bookings"])
    uid = f"{body['series_id']}@timeiq.app"
    await inbox["deliver"](reply(uid, "aghil@example.com", "ACCEPTED"))
    await inbox["deliver"](reply(uid, "aghil@example.com", "DECLINED", at="20261024T130000Z", week="20261102T190000Z"))
    answers = {k: v["aghil@example.com"] for k, v in (await inbox["responses"]()).items()}
    assert answers == {first: "accepted", second: "declined", third: "accepted"}
    assert len(inbox["mail"]) == 1


async def test_invites_and_the_feed_are_written_in_the_hosts_zone(env):  # noqa: F811
    from app.services.ics_generator import generate_feed_ics
    from app.models import Booking
    from zoneinfo import ZoneInfo

    event = await make_event(env)
    await env["client"].post("/api/bookings", json=host_payload(event, MONDAY_9AM))
    ics = env["mail"][0]["attachments"][0]["content"]
    # In UTC, Apple Calendar shows "9 AM (2 PM GMT)".
    assert "DTSTART;TZID=America/New_York:20261102T090000" in ics
    cal = _invite(env["mail"][0])
    assert cal.walk("VTIMEZONE") and cal.walk("VEVENT")[0]["DTSTART"].dt == datetime.fromisoformat(MONDAY_9AM)
    start = datetime.fromisoformat(MONDAY_9AM)
    booking = Booking(starts_at=start, ends_at=start, status="confirmed", visitor_name="A")
    feed = generate_feed_ics("x", [booking], [], True, ZoneInfo("America/New_York"))
    assert "DTSTART;TZID=America/New_York:20261102T090000" in feed and "BEGIN:VTIMEZONE" in feed
