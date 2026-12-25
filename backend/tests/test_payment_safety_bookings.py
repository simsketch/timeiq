"""Paid bookings when something goes wrong: refunds Stripe refuses, hosts who disconnect, late and odd payments."""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace as NS

import pytest
import stripe
from sqlalchemy import delete, select

from app.database import async_session
from app.models.booking import Booking
from app.models.event_type import EventType
from app.models.user import User
from app.services import booking_payments as P
from tests.test_paid_bookings import book, env, pay, payload, webhook  # noqa: F401


async def load(b):
    async with async_session() as db:
        return await db.get(Booking, b.id)


async def edit(b, **kw):
    async with async_session() as db:
        row = await db.get(Booking, b.id)
        for k, v in kw.items():
            setattr(row, k, v)
        await db.commit()


def refuse(code):
    def f(**kw):
        raise stripe.InvalidRequestError(f"Stripe: {code}", "payment_intent", code=code)
    return f


def revoked(*a, **k):
    """Shaped like stripe-python's own: the code is only in the body, never on the exception."""
    body = {"error": {"code": "account_invalid", "type": "invalid_request_error",
                      "message": "The provided key does not have access to account 'acct_test_host'"}}
    raise stripe.PermissionError(body["error"]["message"], json.dumps(body), 403, body)


async def test_host_can_cancel_after_refunding_in_the_stripe_dashboard(env, monkeypatch):
    b = await book(env)
    await pay(env, b)
    monkeypatch.setattr(stripe.Refund, "create", refuse("charge_already_refunded"))
    r = await env.client.patch(f"/api/bookings/{b.id}")
    assert r.status_code == 200, r.text
    assert (await load(b)).refund_status == "succeeded" and "full refund was issued" in env.mail[-1]["html"]


async def test_guest_can_cancel_after_disputing(env, monkeypatch):
    b = await book(env)
    await pay(env, b)
    monkeypatch.setattr(stripe.Refund, "create", refuse("charge_disputed"))
    r = await env.client.post(f"/api/public/bookings/{b.id}/cancel?token={b.cancel_token}")
    assert r.status_code == 200, r.text
    assert (await load(b)).refund_status == "disputed"
    assert all("disputed with the card issuer" in m["html"] for m in env.mail[-2:])


async def test_account_deletion_survives_one_unrefundable_booking(env, monkeypatch):
    first = await book(env)
    await pay(env, first)
    second = await book(env, visitor_email="b@example.com", starts_at=(first.starts_at + timedelta(hours=2)).isoformat())
    await pay(env, second)
    real = env.fake.refund

    def one_bad(**kw):
        if kw["payment_intent"].endswith(second.stripe_checkout_session_id):
            refuse("charge_already_refunded")()
        return real(**kw)
    monkeypatch.setattr(stripe.Refund, "create", one_bad)
    err = None
    async with async_session() as db:
        try:
            await P.cancel_upcoming_bookings(db, await db.get(User, env.host.id))
        except Exception as e:
            err = e
            await db.rollback()
    assert err is None


async def test_one_hosts_revoked_account_does_not_stop_everyone_elses_holds(env, monkeypatch):
    key = "00" + uuid.uuid4().hex
    async with async_session() as db:
        other = User(id=uuid.UUID(int=1), clerk_id=key, username=key, email="o@example.com", timezone="UTC", subscription_status="active",
                     stripe_connect_account_id=f"acct_{key}", stripe_connect_charges_enabled=True, stripe_connect_payouts_enabled=True)
        db.add(other)
        await db.flush()
        et = EventType(user_id=other.id, name="X", slug="x", duration_minutes=30, price_cents=5000, currency="usd")
        db.add(et)
        await db.flush()
        at = datetime.now(timezone.utc) + timedelta(days=4)
        bad = Booking(event_type_id=et.id, host_user_id=other.id, visitor_name="G", visitor_email="g2@example.com", starts_at=at,
                      ends_at=at + timedelta(minutes=30), timezone="UTC", status="pending_payment", price_cents=5000,
                      stripe_connect_account_id=f"acct_{key}", stripe_checkout_session_id=f"cs_{key}",
                      payment_expires_at=datetime.now(timezone.utc) - timedelta(hours=1))
        db.add(bad)
        await db.commit()
    good = await book(env)
    await edit(good, payment_expires_at=datetime.now(timezone.utc) - timedelta(minutes=1))
    real = stripe.checkout.Session.retrieve
    monkeypatch.setattr(stripe.checkout.Session, "retrieve", lambda sid, **kw: revoked() if sid == f"cs_{key}" else real(sid, **kw))
    codes = []
    try:
        for _ in range(3):
            codes.append((await env.client.get("/api/cron/expire-booking-payments", headers={"authorization": "Bearer cron_test"})).status_code)
        g = await load(good)
        print("cron:", codes, "| other host's hold:", g.status)
        assert codes == [200] * 3 and g.status == "expired"
    finally:
        async with async_session() as db:
            await db.execute(delete(User).where(User.clerk_id == key))
            await db.commit()


async def test_free_events_stay_bookable_when_the_hosts_stripe_is_disconnected(env, monkeypatch):
    b = await book(env)
    await edit(b, payment_expires_at=datetime.now(timezone.utc) - timedelta(minutes=1))
    async with async_session() as db:
        db.add(EventType(user_id=env.host.id, name="Free", slug="free", duration_minutes=30))
        await db.commit()
    monkeypatch.setattr(stripe.checkout.Session, "retrieve", revoked)
    monkeypatch.setattr(stripe.Account, "retrieve", revoked)
    day = (b.starts_at + timedelta(days=1)).date()
    slots = await env.client.get(f"/api/public/{env.host.username}/free/slots?date={day}")
    booked = await env.client.post(f"/api/public/{env.host.username}/free/book", json=payload(starts_at=(b.starts_at + timedelta(days=1)).isoformat()))
    assert (slots.status_code, booked.status_code) == (200, 201)


async def test_disconnected_host_can_reconnect_and_priced_events_hide(env, monkeypatch):
    monkeypatch.setattr(stripe.Account, "retrieve", revoked)
    st = await env.client.get("/api/connect/status")
    assert (st.status_code, st.json()["status"]) == (200, "not_connected")
    assert (await env.client.get(f"/api/public/{env.host.username}")).json()["event_types"] == []

    env.fake.account["id"] = f"acct_new_{uuid.uuid4().hex}"
    monkeypatch.setattr(stripe.AccountLink, "create", lambda account, **k: revoked() if account == "acct_test_host" else env.fake.link(account=account, **k))
    assert (await env.client.post("/api/connect/onboarding", json={"country": "US"})).status_code == 200
    async with async_session() as db:
        assert (await db.get(User, env.host.id)).stripe_connect_account_id == env.fake.account["id"]


async def test_deauthorized_event_unlinks_only_an_account_that_is_really_gone(env, monkeypatch):
    async def linked():
        async with async_session() as db:
            return (await db.get(User, env.host.id)).stripe_connect_account_id
    gone = ("account.application.deauthorized", {"id": "ca_1", "object": "application"})
    await webhook(env, *gone)  # Stripe still lets us in: a stray or delayed event
    assert await linked() == "acct_test_host"
    monkeypatch.setattr(stripe.Account, "retrieve", revoked)
    await webhook(env, *gone)
    assert await linked() is None


@pytest.mark.parametrize("error", [
    lambda: stripe.APIConnectionError("down"),
    lambda: stripe.PermissionError("Restricted key", '{"error": {"code": "secret_key_required"}}', 403, {"error": {"code": "secret_key_required"}}),
])
async def test_other_stripe_failures_do_not_look_like_a_disconnected_host(env, monkeypatch, error):
    b = await book(env)
    await pay(env, b)

    def fail(*a, **k):
        raise error()
    monkeypatch.setattr(stripe.Refund, "create", fail)
    monkeypatch.setattr(stripe.Account, "retrieve", fail)
    assert (await env.client.patch(f"/api/bookings/{b.id}")).status_code == 502
    assert (await env.client.get("/api/connect/status")).status_code == 502
    assert ((await load(b)).status, (await load(b)).refund_status) == ("confirmed", None)


@pytest.mark.parametrize("as_host", [True, False])
async def test_cancelling_after_the_host_disconnected_says_the_refund_failed(env, monkeypatch, as_host):
    b = await book(env)
    await pay(env, b)
    monkeypatch.setattr(stripe.Refund, "create", revoked)
    if as_host:
        r = await env.client.patch(f"/api/bookings/{b.id}")
    else:
        r = await env.client.post(f"/api/public/bookings/{b.id}/cancel?token={b.cancel_token}")
    assert (r.status_code, r.json()["refund_status"]) == (200, "failed")
    guest, host = env.mail[-2:]
    assert guest["to"] == ["guest@example.com"] and "Your refund of USD 50.00 did not go through" in guest["html"]
    assert guest["reply_to"] == "host@example.com" and "Contact the host" in guest["html"]
    assert host["to"] == ["host@example.com"] and "Refund the payment in your Stripe Dashboard" in host["html"]


async def test_refund_stripe_refuses_outright_does_not_block_cancelling(env, monkeypatch):
    b = await book(env)
    await pay(env, b)
    monkeypatch.setattr(stripe.Refund, "create", lambda **k: {"id": "re_f", "status": "failed"})
    r = await env.client.patch(f"/api/bookings/{b.id}")
    assert (r.status_code, r.json()["refund_status"]) == (200, "failed") and "did not go through" in env.mail[-1]["html"]


async def test_unpaid_hold_can_be_cancelled_after_the_host_disconnected(env, monkeypatch):
    b = await book(env)
    monkeypatch.setattr(stripe.checkout.Session, "retrieve", revoked)
    assert (await env.client.patch(f"/api/bookings/{b.id}")).status_code == 200
    assert (await load(b)).status == "cancelled" and env.mail == []


async def test_guest_cannot_move_a_paid_booking_inside_24_hours_but_the_host_can(env):
    b = await book(env)
    await pay(env, b)
    soon = datetime.now(timezone.utc) + timedelta(hours=2)
    await edit(b, starts_at=soon, ends_at=soon + timedelta(minutes=30))
    r = await env.client.post(f"/api/public/bookings/{b.id}/reschedule?token={b.cancel_token}", json=payload())
    assert r.status_code == 400 and "can't be moved within 24 hours" in r.json()["detail"]
    assert (await load(b)).status == "confirmed"
    r = await env.client.post(f"/api/bookings/{b.id}/reschedule", json={"starts_at": payload()["starts_at"], "allow_conflict": True})
    assert r.status_code == 201 and env.fake.refunds == []


async def test_guest_can_move_a_free_booking_inside_24_hours(env):
    await env.client.patch(f"/api/event-types/{env.event.id}", json={"price_cents": None})
    b = await book(env)
    soon = datetime.now(timezone.utc) + timedelta(hours=2)
    await edit(b, starts_at=soon, ends_at=soon + timedelta(minutes=30))
    r = await env.client.post(f"/api/public/bookings/{b.id}/reschedule?token={b.cancel_token}", json=payload())
    assert r.status_code == 201, r.text


@pytest.mark.parametrize("sender,moved", [("guest@example.com", False), ("host@example.com", True)])
async def test_email_reply_follows_the_same_rule(env, monkeypatch, sender, moved):
    from unittest.mock import AsyncMock

    from app.services import booking_agent as A, meeting_agent
    b = await book(env)
    await pay(env, b)
    soon = datetime.now(timezone.utc) + timedelta(hours=2)
    await edit(b, starts_at=soon, ends_at=soon + timedelta(minutes=30))
    monkeypatch.setattr(A, "read_action", AsyncMock(return_value=A.BookingAction(intent="reschedule")))
    monkeypatch.setattr(meeting_agent, "claim_message", AsyncMock(return_value=True))
    monkeypatch.setattr(A, "open_times", AsyncMock(return_value=[datetime.fromisoformat(payload()["starts_at"])]))
    env.mail.clear()
    async with async_session() as db:
        outcome = await A.handle(db, await db.get(User, env.host.id), {
            "from": sender, "to": [A.reply_address(b)], "authentication": {"dmarc": "pass"}, "text": "Move it", "message_id": f"<{uuid.uuid4()}@x>",
        }, sender, [], datetime.now(timezone.utc))
    assert outcome == "meeting_reply"
    assert ("open times" in env.mail[-1]["html"]) is moved
    assert ("within 24 hours of its start" in env.mail[-1]["html"]) is not moved


def test_reminder_links_match_who_may_move_a_paid_booking():
    from app.services.email import render_booking_reminder
    at = datetime.now(timezone.utc) + timedelta(hours=1)
    b = NS(id=uuid.uuid4(), cancel_token="tok", visitor_name="Guest", visitor_email="g@example.com", timezone="UTC", title=None,
           starts_at=at, ends_at=at + timedelta(minutes=30), price_cents=5000, currency="usd", series=None)
    et = NS(name="Call", location=None, slug="call")
    host = NS(name="Host", email="h@example.com", timezone="UTC", username="h", booking_logo=None, booking_white_label=False)
    guest_mail, host_mail = (render_booking_reminder(b, et, host, who) for who in ("guest", "host"))
    assert "/cancel?token=" in guest_mail and "/reschedule?token=" not in guest_mail
    assert "tok" not in host_mail.split("Open the booking")[0][-400:] and "/cancel?token=" not in host_mail
    b.price_cents = None
    assert all("/reschedule?token=" in render_booking_reminder(b, et, host, who) for who in ("guest", "host"))


async def test_a_paid_checkout_whose_total_differs_is_not_lost(env):
    """amount_total includes tax or a discount added by the host's Stripe settings."""
    b = await book(env)
    s = env.fake.pay(b.stripe_checkout_session_id)
    env.fake.sessions[b.stripe_checkout_session_id]["amount_total"] = 5400
    await webhook(env, "checkout.session.completed", {**s, "amount_total": 5400})
    await edit(b, payment_expires_at=datetime.now(timezone.utc) - timedelta(minutes=1))
    slots = await env.client.get(f"/api/public/{env.host.username}/call/slots?date={b.starts_at.date()}")
    now = await load(b)
    assert (now.status == "confirmed" or env.fake.refunds) and slots.status_code == 200


async def test_paid_checkouts_held_at_the_limit(env):
    async with async_session() as db:
        (await db.get(User, env.host.id)).subscription_status = "none"
        await db.commit()
    from app.services import billing
    codes, day = [], (datetime.now(timezone.utc) + timedelta(days=3)).replace(minute=0, second=0, microsecond=0)
    for i in range(5):
        r = await env.client.post(f"/api/public/{env.host.username}/call/book", json=payload(visitor_email=f"h{i}@example.com", starts_at=day.replace(hour=10 + i).isoformat()))
        codes.append(r.status_code)
    assert codes == [201] * billing.FREE_MEETINGS + [403] * (5 - billing.FREE_MEETINGS)
    async with async_session() as db:
        holds = (await db.execute(select(Booking).where(Booking.host_user_id == env.host.id))).scalars().all()
    for h in holds:
        await pay(env, h)
    async with async_session() as db:
        used = await billing.meetings_used(db, env.host.id)
    assert used <= billing.FREE_MEETINGS, f"{used} paid meetings confirmed on a {billing.FREE_MEETINGS}-meeting allowance"


async def test_hkd_minimum(env):
    body = {"name": "Call", "duration": 30, "price_cents": 100, "currency": "hkd"}
    assert (await env.client.post("/api/event-types", json=body)).status_code == 422
    assert (await env.client.post("/api/event-types", json={**body, "price_cents": 400})).status_code == 201
    url = f"/api/event-types/{env.event.id}"
    assert (await env.client.patch(url, json={"price_cents": 300})).status_code == 200  # 3.00 in USD
    assert (await env.client.patch(url, json={"currency": "hkd"})).status_code == 422  # the stored price counts too
    assert (await env.client.patch(url, json={"price_cents": 400, "currency": "hkd"})).status_code == 200
    assert (await env.client.patch(url, json={"price_cents": 100})).status_code == 422


def refund_event(monkeypatch, b, rid, status, amount=5000):
    """The event, and what Stripe answers when asked for that refund."""
    refund = {"id": rid, "object": "refund", "status": status, "amount": amount, "payment_intent": f"pi_{b.stripe_checkout_session_id}"}
    monkeypatch.setattr(stripe.Refund, "retrieve", lambda r, **k: refund)
    return refund


async def test_failed_refund_is_recorded(env, monkeypatch):
    b = await book(env)
    await pay(env, b)
    monkeypatch.setattr(stripe.Refund, "create", lambda **k: {"id": "re_p", "status": "pending"})
    assert (await env.client.patch(f"/api/bookings/{b.id}")).status_code == 200
    failed = refund_event(monkeypatch, b, "re_p", "failed")
    await webhook(env, "refund.failed", failed)
    assert (await load(b)).refund_status == "failed"
    await webhook(env, "refund.updated", {**failed, "status": "pending"})  # an older event arriving late
    assert (await load(b)).refund_status == "failed"
    await pay(env, b)  # a repeated checkout event doesn't start another refund
    assert env.fake.refunds == []
    await webhook(env, "refund.created", refund_event(monkeypatch, b, "re_again", "succeeded"))  # the host refunds it by hand
    assert (await load(b)).refund_status == "succeeded"


async def test_host_dashboard_refund_reaches_the_booking(env, monkeypatch):
    b = await book(env)
    await pay(env, b)
    await webhook(env, "refund.created", refund_event(monkeypatch, b, "re_h", "succeeded"), account="acct_someone_else")
    await webhook(env, "refund.created", refund_event(monkeypatch, b, "re_part", "succeeded", amount=1000))
    assert (await load(b)).refund_status is None
    await webhook(env, "refund.created", refund_event(monkeypatch, b, "re_h", "succeeded"))
    assert (await load(b)).refund_status == "succeeded"
    # Moved, then cancelled late by the guest: still shown as refunded, and not refunded twice.
    r = await env.client.post(f"/api/public/bookings/{b.id}/reschedule?token={b.cancel_token}", json=payload(starts_at=(b.starts_at + timedelta(hours=1)).isoformat()))
    async with async_session() as db:
        moved = await db.get(Booking, uuid.UUID(r.json()["id"]))
    soon = datetime.now(timezone.utc) + timedelta(hours=2)
    await edit(moved, starts_at=soon, ends_at=soon + timedelta(minutes=30))
    r = await env.client.post(f"/api/public/bookings/{moved.id}/cancel?token={moved.cancel_token}")
    assert r.json()["refund_status"] == "succeeded" and env.fake.refunds == []


async def test_dashboard_refund_that_fails_leaves_a_live_booking_refundable(env, monkeypatch):
    b = await book(env)
    await pay(env, b)
    await webhook(env, "refund.created", refund_event(monkeypatch, b, "re_h", "pending"))
    await webhook(env, "refund.failed", refund_event(monkeypatch, b, "re_h", "failed"))
    assert (await env.client.patch(f"/api/bookings/{b.id}")).json()["refund_status"] == "succeeded"
    assert len(env.fake.refunds) == 1


async def test_unconnected_webhook_and_late_payment_after_cancel(env):
    """Control: a cancelled hold that gets paid anyway is refunded."""
    b = await book(env)
    assert (await env.client.patch(f"/api/bookings/{b.id}")).status_code == 200
    await pay(env, b)
    assert len(env.fake.refunds) == 1
