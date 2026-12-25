"""Guests' Accept / Decline / Maybe on the calendar invite, saved on the booking."""
from __future__ import annotations

import email
import re
from datetime import datetime
from pathlib import Path

import pytest

from app.services.email_import import Attachment
from tests.test_booking_flows import FrozenDatetime, SERIES_START, _invite, env, host_payload, make_event, MONDAY_9AM  # noqa: F401

INBOX = "bookings@timeiq.app"
FIXTURES = Path(__file__).parent / "fixtures/rsvp"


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

    async def notify(user_id, title, body, data=None, refresh=False):
        pushes.append((title, body))

    monkeypatch.setattr(push, "notify", notify)

    async def deliver(data, auth="pass", sender=None, raw=None, name="invite.ics", kind="application/ics"):
        """Sent by the attendee themselves unless `sender` says otherwise. `raw` is a whole email
        whose calendar part Resend doesn't list as an attachment."""
        if raw:
            sender = sender or email.message_from_bytes(raw)["from"]
        elif sender is None:
            named = re.search(rb"ATTENDEE[^:]*:(?:mailto:)?(\S+)", data.replace(b"\r\n ", b""), re.I)
            sender = named.group(1).decode() if named else ""

        async def fetch(_id):
            detail = {"from": sender, "headers": {"from": sender}, "authentication": {"dmarc": auth},
                      "raw": {"download_url": "https://raw.test/e1"} if raw else None}
            part = Attachment(filename=name, content_type=kind, data=data or b"")
            return detail, [] if raw else [part, part]  # Google attaches it twice

        async def download(client, url, budget):
            assert url == "https://raw.test/e1"
            return raw

        monkeypatch.setattr(email_import, "fetch_email", fetch)
        monkeypatch.setattr(email_import, "_download_capped", download)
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


# --- One person answering for another ----------------------------------------------------------

async def test_a_guest_cant_answer_for_another_guest(inbox):
    """Every guest's invite carries the same UID and everyone's address, so both are known to all of them."""
    _, bid = await _book(inbox)
    forged = reply(f"{bid}@timeiq.app", "aghil@example.com", "DECLINED")
    await inbox["deliver"](forged, sender="Emad <emad@example.com>")
    await inbox["deliver"](forged, sender="someone@elsewhere.com")
    await inbox["deliver"](forged, sender="calendar-notification@google.com", auth="gray")  # not proven to be Google
    assert (await inbox["responses"]())[bid] == {} and not inbox["mail"]
    # Google sends for guests whose account has no Gmail.
    await inbox["deliver"](forged, sender="Aghil <calendar-notification@google.com>")
    assert (await inbox["responses"]())[bid] == {"aghil@example.com": "declined"}


async def test_an_answer_from_an_alias_counts(inbox):
    event = await make_event(inbox)
    r = await inbox["client"].post("/api/bookings", json=host_payload(event, MONDAY_9AM, visitor_email="sam+work@example.com"))
    bid = r.json()["id"]
    uid = f"{bid}@timeiq.app"
    # Outlook names the mailbox's main address, whatever address was invited.
    await inbox["deliver"](reply(uid, "Sam@Example.com", "TENTATIVE"))
    assert (await inbox["responses"]())[bid] == {"sam+work@example.com": "tentative"}
    # The only guest, answering for the invited address from another of theirs.
    await inbox["deliver"](reply(uid, "sam+work@example.com", "ACCEPTED", at="20261024T130000Z"), sender="sam@personal.example")
    assert (await inbox["responses"]())[bid] == {"sam+work@example.com": "accepted"}


# --- What calendar apps really send ------------------------------------------------------------
# Captured from real mail, verbatim but for the UID and address each test fills in:
#   exchange_2010_declined.ics         an Outlook user's answer (dmedvinsky/mutt-ics samples/3.ics, MIT)
#   exchange_2019_series_accepted.ics  a lab Exchange 2019 (bbrendon/exmail, Apache-2.0)
# Anonymised by their author after real mail (joltadotapp/jolta, MIT): mail_exchange-note.eml,
#   mail_google.eml, mail_apple.eml.
# Everything built inside a test is constructed, from the source its comment names.

def fixture(name, uid, address):
    """The file with this meeting's UID and guest, folded as the original folds them."""
    data = (FIXTURES / name).read_bytes().replace(b"\r\n", b"\n")
    data = re.sub(rb"UID:.*(\n[ \t].*)*", f"UID:{uid[:40]}\n {uid[40:]}".encode(), data)
    return re.sub(rb"(?i)(ATTENDEE[^:]*:mailto:).*(\n[ \t].*)*", rb"\g<1>" + f"{address[:5]}\n {address[5:]}".encode(), data).replace(b"\n", b"\r\n")


async def test_captured_exchange_answers(inbox):
    _, bid = await _book(inbox)
    # Folded lines, MAILTO: in capitals, a Windows zone name, a COMMENT.
    await inbox["deliver"](fixture("exchange_2010_declined.ics", f"{bid}@timeiq.app", "Aghil@Example.com"))
    assert (await inbox["responses"]())[bid] == {"aghil@example.com": "declined"}

    event = await make_event(inbox, name="Weekly")
    body = (await inbox["client"].post("/api/bookings/series", json={**host_payload(event, SERIES_START), "weeks": 2})).json()
    await inbox["deliver"](fixture("exchange_2019_series_accepted.ics", f"{body['series_id']}@timeiq.app", "aghil@example.com"))
    answers = await inbox["responses"]()
    assert [answers[b["id"]] for b in body["bookings"]] == [{"aghil@example.com": "accepted"}] * 2


@pytest.mark.parametrize("name, answer", [("exchange-note", "declined"), ("google", "accepted"), ("apple", "accepted")])
async def test_the_calendar_part_is_read_out_of_the_whole_email(inbox, name, answer):
    """Outlook and Apple send the answer only as an unnamed (or inline) text/calendar alternative."""
    event = await make_event(inbox)
    r = await inbox["client"].post("/api/bookings", json=host_payload(event, MONDAY_9AM, visitor_email="bo@example.com"))
    bid = r.json()["id"]
    from sqlalchemy import update
    from app.database import async_session
    from app.models import Booking

    async with async_session() as db:
        await db.execute(update(Booking).where(Booking.id == bid).values(ical_uid="design-crit-1113@example.com"))
        await db.commit()
    await inbox["deliver"](None, raw=(FIXTURES / f"mail_{name}.eml").read_bytes())
    assert (await inbox["responses"]())[bid] == {"bo@example.com": answer}


async def _weeks(inbox):
    event = await make_event(inbox)
    body = (await inbox["client"].post("/api/bookings/series", json={**host_payload(event, SERIES_START), "weeks": 3})).json()

    async def answered():
        rows = await inbox["responses"]()
        return [rows[b["id"]].get("aghil@example.com") for b in body["bookings"]]

    return f"{body['series_id']}@timeiq.app", answered


@pytest.mark.parametrize("line", [
    'RECURRENCE-ID;TZID="tzone://Microsoft/Utc":20261102T190000',  # Exchange Online, for a time in UTC
    "RECURRENCE-ID;TZID=Eastern Standard Time:20261102T140000",  # Exchange (MS-OXCICAL 2.1.3.1.1.20.20)
    "RECURRENCE-ID;TZID=America/New_York:20261102T140000",
    "RECURRENCE-ID;TZID=Customized Time Zone:20261102T140000",  # a zone nobody can look up
    "RECURRENCE-ID:20261102T140000",  # no zone: the invite's own clock
    "RECURRENCE-ID;VALUE=DATE:20261102",
])
async def test_every_way_of_naming_one_week(inbox, line):
    uid, answered = await _weeks(inbox)
    await inbox["deliver"](reply(uid, "aghil@example.com", "DECLINED").replace(b"SEQUENCE:", line.encode() + b"\r\nSEQUENCE:"))
    assert await answered() == [None, "declined", None]


async def test_an_unreadable_week_is_not_applied_to_all_of_them(inbox):
    uid, answered = await _weeks(inbox)
    await inbox["deliver"](reply(uid, "aghil@example.com", "DECLINED", week="garbage"))
    assert await answered() == [None] * 3


async def test_proposing_a_new_time_is_an_answer_too(inbox):
    """Outlook's Propose New Time: METHOD:COUNTER, no ORGANIZER, the proposal in DTSTART and the week it
    is about only in X-MS-OLK-ORIGINALSTART (shape of ical4j-extensions samples/Bodypart2.ics)."""
    def counter(uid, original, day="20261104", at="20261024T120000Z"):
        return (
            "BEGIN:VCALENDAR\r\nMETHOD:COUNTER\r\nPRODID:Microsoft Exchange Server 2007\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\n"
            "ATTENDEE;PARTSTAT=TENTATIVE;CN=aghil@example.com:MAILTO:aghil@example.com\r\n"
            f"DTSTART;TZID=Eastern Standard Time:{day}T140000\r\nDTEND;TZID=Eastern Standard Time:{day}T143000\r\n"
            f"{original}SUMMARY;LANGUAGE=en-US:New Time Proposed: Call\r\nUID:{uid}\r\nSEQUENCE:0\r\n"
            f"DTSTAMP:{at}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"
        ).encode()

    uid, answered = await _weeks(inbox)
    inbox["mail"].clear()
    await inbox["deliver"](counter(uid, ""))  # no telling which week
    assert await answered() == [None] * 3
    original = "X-MS-OLK-ORIGINALSTART;TZID=Eastern Standard Time:20261102T140000\r\n"
    await inbox["deliver"](counter(uid, original))
    assert await answered() == [None, "tentative", None]

    # The host hears which time, once per proposal, by email, push and on the booking.
    assert [m["subject"].split(":")[0] for m in inbox["mail"]] == ["New time suggested"]
    html = inbox["mail"][0]["html"]
    assert "suggested a new time" in html and "Wednesday, November 04, 2026 at 02:00 PM EST to 02:30 PM EST" in html
    assert "Monday, November 02, 2026 at 02:00 PM EST" in html
    assert inbox["pushes"][0][0] == "New time suggested" and "Wed Nov 4, 2:00 PM" in inbox["pushes"][0][1]
    await inbox["deliver"](counter(uid, original, "20261105", "20261024T130000Z"))
    assert len(inbox["mail"]) == len(inbox["pushes"]) == 2
    listed = (await inbox["client"].get("/api/bookings")).json()
    assert [b["proposed_times"] for b in listed] == [{}, {"aghil@example.com": "2026-11-05T19:00:00Z"}, {}]


async def test_a_new_time_in_winmail_dat_reaches_the_host(inbox):
    """Constructed from MS-OXTNEF's MsgPropertyTag and MS-OXPROPS 2.20 and 2.21; there is no captured sample."""
    def prop(number, at):
        ticks = int((datetime.fromisoformat(at) - datetime.fromisoformat("1601-01-01T00:00:00+00:00")).total_seconds()) * 10**7
        return (b"\x40\0\x12\x80" + bytes.fromhex("0220060000000000C000000000000046") + bytes(4)
                + number.to_bytes(4, "little") + ticks.to_bytes(8, "little"))

    _, bid = await _book(inbox)
    data = winmail(f"{bid}@timeiq.app", b"A") + prop(0x8250, "2026-11-04T19:00:00+00:00") + prop(0x8251, "2026-11-04T19:30:00+00:00")
    await inbox["deliver"](data, sender="aghil@example.com", name="winmail.dat", kind="application/ms-tnef")
    assert (await inbox["responses"]())[bid] == {"aghil@example.com": "tentative"}
    assert "Wednesday, November 04, 2026 at 02:00 PM EST" in inbox["mail"][0]["html"]


async def test_a_new_time_in_an_unknown_zone_is_not_guessed(inbox):
    _, bid = await _book(inbox)
    data = reply(f"{bid}@timeiq.app", "aghil@example.com", "DECLINED", method="COUNTER").replace(
        b"DTSTART:20261102T140000Z", b"DTSTART;TZID=Nowhere/Real:20261104T140000\r\nDTEND;TZID=Nowhere/Real:20261104T143000")
    await inbox["deliver"](data)
    assert [m["subject"].split(":")[0] for m in inbox["mail"]] == ["Declined"]


async def test_an_address_only_in_email_and_an_empty_sequence(inbox):
    _, bid = await _book(inbox)
    data = reply(f"{bid}@timeiq.app", "x", "ACCEPTED")
    # iCloud can name people by principal path; Horde writes an empty SEQUENCE (both seen in real invites).
    data = data.replace(b"CN=A:mailto:x", b'CN=A;EMAIL="aghil@example.com":/1234567/principal/').replace(b"SEQUENCE:0", b"SEQUENCE:")
    await inbox["deliver"](data, sender="aghil@example.com")
    assert (await inbox["responses"]())[bid] == {"aghil@example.com": "accepted"}


def winmail(uid, answer, day=(0, 0, 0)):
    """Constructed from MS-OXTNEF 2.2.3.4 (message class) and MS-OXCICAL 2.1.3.1.1.20.26 (a foreign UID in PidLidGlobalObjectId)."""
    def goid(y, m, d):
        inner = b"vCal-Uid\x01\0\0\0" + uid.encode()
        return (bytes.fromhex("040000008200E00074C5B7101A82E008") + y.to_bytes(2, "big") + bytes([m, d]) + bytes(16)
                + len(inner).to_bytes(4, "little") + inner)

    name = b"IPM.Microsoft Schedule.MtgResp" + answer + b"\0"
    return (b"\x78\x9f\x3e\x22\x01\x00\x01\x08\x80\x07\x00" + len(name).to_bytes(4, "little") + name
            + b"\x02\x01" + goid(0, 0, 0) + b"@\0" + goid(*day) + b"@\0")


async def test_an_answer_in_winmail_dat_is_the_senders(inbox):
    uid, answered = await _weeks(inbox)
    tnef = {"name": "winmail.dat", "kind": "application/ms-tnef"}
    await inbox["deliver"](winmail(uid, b"N", (2026, 11, 2)), sender="aghil@example.com", **tnef)
    assert await answered() == [None, "declined", None]
    await inbox["deliver"](winmail(uid, b"P"), sender="stranger@example.com", **tnef)
    await inbox["deliver"](b"\x78\x9f\x3e\x22 just a note", sender="aghil@example.com", **tnef)
    assert await answered() == [None, "declined", None]
