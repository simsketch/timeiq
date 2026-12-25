"""Plans: one subscription per account, and the three places that touch a
subscription without being asked (a duplicate purchase, account deletion, an
unpaid plan). Stripe is mocked."""
from __future__ import annotations

import asyncio
import json
import uuid
from types import SimpleNamespace as NS

import pytest
import stripe

from app.config import settings
from app.database import async_session
from app.models.user import User
from app.services import billing
from tests.test_guest_checkout import FakeStripe, _cleanup, _start
from tests.test_qa_db_races import env, pytestmark  # noqa: F401


def sub(sid, status, cus="cus_1", created=1, **kw):
    return {"id": sid, "status": status, "customer": cus, "created": created, "metadata": {},
            "items": {"data": [{"price": {"id": "price_founder"}, "current_period_end": 1893456000}]}, **kw}


async def put(user, **kw):
    async with async_session() as db:
        u = await db.get(User, user.id)
        for k, v in kw.items():
            setattr(u, k, v)
        await db.commit()


async def get(user):
    async with async_session() as db:
        return await db.get(User, user.id)


def events(monkeypatch):
    """Skip only the signature check."""
    monkeypatch.setattr(stripe.Webhook, "construct_event", lambda p, s, k: json.loads(p))


async def hook(env, etype, obj):
    return await env.client.post("/api/webhooks/stripe", content=json.dumps({"type": etype, "data": {"object": obj}}))


async def test_reopening_an_old_success_page_keeps_the_current_plan(env, monkeypatch):
    u = env.users[1]
    env.as_user(u)
    await put(u, stripe_customer_id=f"cus_{u.id.hex}", stripe_subscription_id=f"new_{u.id.hex}", subscription_status="active", subscription_plan="founder")
    old = {"id": "cs_old", "client_reference_id": str(u.id), "subscription": sub(f"old_{u.id.hex}", "canceled")}
    monkeypatch.setattr(stripe.checkout.Session, "retrieve", lambda *a, **k: old)
    monkeypatch.setattr(stripe.Subscription, "retrieve", lambda s, **k: old["subscription"] if s.startswith("old") else sub(s, "active", f"cus_{u.id.hex}", 9))
    monkeypatch.setattr(stripe.Subscription, "list", lambda **k: {"data": [old["subscription"], sub(f"new_{u.id.hex}", "active", f"cus_{u.id.hex}", 9)]})
    await env.client.post("/api/billing/confirm", json={"session_id": "cs_old"})
    u = await get(u)
    assert (u.subscription_status, u.stripe_subscription_id[:3]) == ("active", "new")


async def test_concurrent_webhooks_end_on_stripes_current_state(env, monkeypatch):
    events(monkeypatch)
    u = env.users[1]
    sid, cus = f"sub_{u.id.hex}", f"cus_{u.id.hex}"
    await put(u, stripe_customer_id=cus, stripe_subscription_id=sid, subscription_status="past_due")
    state = {"now": "active"}
    monkeypatch.setattr(stripe.Subscription, "retrieve", lambda s, **k: sub(sid, state["now"], cus))
    real, first, released = billing.async_session, asyncio.Event(), asyncio.Event()
    calls = []

    class Slow:  # the first delivery is slow to get a database connection (cold start, pool)
        def __init__(self):
            calls.append(1)
            self.wait, self.cm = len(calls) == 1, real()

        async def __aenter__(self):
            if self.wait:
                first.set()
                await released.wait()
            return await self.cm.__aenter__()

        async def __aexit__(self, *a):
            return await self.cm.__aexit__(*a)
    monkeypatch.setattr(billing, "async_session", Slow)
    slow = asyncio.create_task(hook(env, "customer.subscription.updated", {"id": sid, "customer": cus}))
    await asyncio.wait_for(first.wait(), 5)
    state["now"] = "canceled"
    assert (await hook(env, "customer.subscription.deleted", {"id": sid, "customer": cus})).status_code == 200
    released.set()
    await slow
    assert (await get(u)).subscription_status == "canceled"


async def test_complimentary_account_survives_a_claimed_then_cancelled_purchase(env, monkeypatch):
    events(monkeypatch)
    fake = FakeStripe(monkeypatch)
    u = env.users[1]
    await put(u, subscription_status="complimentary")
    sid = await _start(env, fake)
    s = fake.pay(sid, "other@example.com")
    env.as_user(u)
    try:
        await env.client.post("/api/billing/confirm", json={"session_id": sid})
        fake.subs[s]["status"] = "canceled"
        await hook(env, "customer.subscription.deleted", {"id": s, "customer": fake.subs[s]["customer"]})
        assert billing.is_entitled(await get(u)), (await get(u)).subscription_status
    finally:
        await _cleanup(sid)


async def test_old_customers_event_does_not_end_the_paid_plan(env, monkeypatch):
    events(monkeypatch)
    u = env.users[1]
    # Lapsed under cus_old, then bought signed out: the claim moved them to cus_new.
    await put(u, stripe_customer_id=f"new_{u.id.hex}", stripe_subscription_id=f"subnew_{u.id.hex}", subscription_status="active")
    old = sub("sub_old", "canceled", "cus_old", metadata={"timeiq_user_id": str(u.id)})
    monkeypatch.setattr(stripe.Subscription, "retrieve", lambda s, **k: old if s == "sub_old" else sub(s, "active", f"new_{u.id.hex}", 9))
    monkeypatch.setattr(stripe.Subscription, "list", lambda customer, **k: {"data": [old] if customer == "cus_old" else [sub(f"subnew_{u.id.hex}", "active", f"new_{u.id.hex}", 9)]})
    await hook(env, "customer.subscription.deleted", {"id": "sub_old", "customer": "cus_old"})
    assert (await get(u)).subscription_status == "active"


async def test_status_says_the_plan_will_not_renew(env, monkeypatch):
    events(monkeypatch)
    u = env.users[1]
    env.as_user(u)
    cus = f"cus_{u.id.hex}"
    await put(u, stripe_customer_id=cus)
    s = sub(f"sub_{u.id.hex}", "active", cus, cancel_at_period_end=True, cancel_at=1893456000)
    monkeypatch.setattr(stripe.Subscription, "retrieve", lambda x, **k: s)
    await hook(env, "customer.subscription.updated", {"id": s["id"], "customer": cus})
    body = (await env.client.get("/api/billing/status")).json()
    assert body["cancel_at"].startswith("2030-01-01"), body


async def test_late_guest_completed_event_keeps_the_newer_plan(env, monkeypatch):
    events(monkeypatch)
    fake = FakeStripe(monkeypatch)
    u = env.users[1]
    sid = await _start(env, fake)
    first = fake.pay(sid, "x@example.com")
    env.as_user(u)
    try:
        assert (await env.client.post("/api/billing/confirm", json={"session_id": sid})).status_code == 200
        fake.subs[first]["status"] = "canceled"
        await put(u, stripe_subscription_id=f"sub2_{u.id.hex}", subscription_status="active")  # resubscribed
        await hook(env, "checkout.session.completed", {**fake.sessions[sid], "customer": fake.subs[first]["customer"]})  # Resend / retry
        assert (await get(u)).subscription_status == "active"
    finally:
        await _cleanup(sid)


async def test_portal_cancellation_is_undone_and_ended_plans_show_no_end_date(env):
    u = env.users[1]
    async with async_session() as db:
        user = await db.get(User, u.id)
        billing.apply_subscription(user, sub(f"s{u.id.hex}", "active", None, cancel_at_period_end=True))
        assert user.subscription_cancel_at == user.subscription_current_period_end
        billing.apply_subscription(user, sub(f"s{u.id.hex}", "active", None))
        assert user.subscription_cancel_at is None
        billing.apply_subscription(user, sub(f"s{u.id.hex}", "canceled", None, cancel_at=1893456000))
        assert user.subscription_cancel_at is None


async def test_webhook_log_has_no_email(env, monkeypatch, caplog):
    events(monkeypatch)
    caplog.set_level("INFO")
    u = env.users[1]
    s = sub(f"sub_{u.id.hex}", "active", f"cus_{u.id.hex}")
    await put(u, stripe_customer_id=s["customer"])
    monkeypatch.setattr(stripe.Subscription, "retrieve", lambda x, **k: s)
    await hook(env, "customer.subscription.updated", {"id": s["id"], "customer": s["customer"]})
    assert "Applied customer.subscription.updated" in caplog.text and u.email not in caplog.text


async def test_a_plan_given_by_hand_is_not_ended_by_a_webhook(env, monkeypatch):
    events(monkeypatch)
    u = env.users[1]
    s = sub(f"sub_{u.id.hex}", "canceled", f"cus_{u.id.hex}")
    await put(u, stripe_customer_id=s["customer"], stripe_subscription_id=s["id"], subscription_status="complimentary")
    monkeypatch.setattr(stripe.Subscription, "retrieve", lambda x, **k: s)
    await hook(env, "customer.subscription.deleted", {"id": s["id"], "customer": s["customer"]})
    assert (await get(u)).subscription_status == "complimentary"


# ---- A subscriber pays again while signed out -------------------------------------------------


@pytest.fixture
async def second(env, monkeypatch):
    """A subscriber who just paid for a second plan as a guest. ``own`` and ``bought`` are Stripe's copies."""
    fake = FakeStripe(monkeypatch)
    u = env.users[1]
    own = sub(f"own_{u.id.hex}", "active", f"cus_{u.id.hex}")
    fake.subs[own["id"]] = own
    await put(u, stripe_customer_id=own["customer"], stripe_subscription_id=own["id"], subscription_status="active", subscription_plan="founder")
    cancelled = []
    monkeypatch.setattr(stripe.Subscription, "cancel", lambda s, **k: cancelled.append(s) or fake.subs[s].update(status="canceled"))
    sid = await _start(env, fake)

    async def pay(email=u.email, extra={}, **changes):
        bought = fake.subs[fake.pay(sid, email)]
        bought["metadata"] = dict(fake.created[0]["subscription_data"]["metadata"]) | extra
        bought.update(changes)
        assert (await env.client.get(f"/api/billing/guest-session/{sid}")).status_code == 200
        env.as_user(u)
        env.mail.clear()
        return bought, await env.client.post("/api/billing/confirm", json={"session_id": sid})
    yield NS(user=u, own=own, sid=sid, fake=fake, cancelled=cancelled, pay=pay)
    await _cleanup(sid)


async def test_second_plan_stops_renewing_and_the_payer_hears_how_to_get_a_refund(env, second, caplog):
    bought, r = await second.pay()
    assert (r.status_code, r.json()["detail"]) == (409, "duplicate_subscription_cancelled")
    assert second.cancelled == [bought["id"]]
    u = await get(second.user)
    assert (u.stripe_subscription_id, u.subscription_status) == (second.own["id"], "active")
    assert [m["to"] for m in env.mail] == [[u.email]] and "refund the second payment" in env.mail[0]["html"]
    assert f"paid for {bought['id']}, which won't renew" in caplog.text
    # Opening the page again changes nothing more.
    assert (await env.client.post("/api/billing/confirm", json={"session_id": second.sid})).status_code == 409
    assert second.cancelled == [bought["id"]]


@pytest.mark.parametrize("own", [
    {"status": "past_due"},  # their first plan may be about to end
    {"status": "trialing"},
    {"customer": "cus_someone_else"},
])
async def test_second_plan_is_left_when_the_first_is_not_certain(env, second, caplog, own):
    second.own.update(own)
    _, r = await second.pay()
    assert (r.status_code, r.json()["detail"]) == (409, "duplicate_subscription")
    assert second.cancelled == [] and "LEFT RUNNING" in caplog.text
    assert "refund the second payment" in env.mail[0]["html"]


@pytest.mark.parametrize("own", [
    {"status": "canceled"}, {"status": "unpaid"}, {"cancel_at_period_end": True}, {"cancel_at": 1893456000},
])
async def test_second_plan_replaces_one_that_ended_or_is_ending(env, second, own):
    second.own.update(own)
    bought, r = await second.pay()
    assert r.status_code == 200, r.text
    assert second.cancelled == [] and (await get(second.user)).stripe_subscription_id == bought["id"]


async def test_second_plan_paid_with_another_address_is_left_for_that_account(env, second, caplog):
    bought, r = await second.pay(email=env.users[2].email)
    assert r.json()["detail"] == "duplicate_subscription"
    assert second.cancelled == [] and env.mail == [] and "LEFT RUNNING" in caplog.text
    env.as_user(env.users[2])  # the account it was meant for can still claim it
    assert (await env.client.post("/api/billing/confirm", json={"session_id": second.sid})).status_code == 200
    assert (await get(env.users[2])).stripe_subscription_id == bought["id"]


@pytest.mark.parametrize("changes", [{"metadata": {}}, {"extra": {"timeiq_user_id": "someone"}}])
async def test_a_subscription_that_is_not_this_purchase_is_left(second, changes):
    _, r = await second.pay(**changes)
    assert r.json()["detail"] == "duplicate_subscription" and second.cancelled == []


async def test_a_subscription_another_account_uses_is_left(env, second):
    bought = second.fake.subs[second.fake.pay(second.sid, second.user.email)]
    bought["metadata"] = dict(second.fake.created[0]["subscription_data"]["metadata"])
    await env.client.get(f"/api/billing/guest-session/{second.sid}")
    await put(env.users[2], stripe_subscription_id=bought["id"], subscription_status="active")
    env.as_user(second.user)
    r = await env.client.post("/api/billing/confirm", json={"session_id": second.sid})
    assert r.json()["detail"] == "duplicate_subscription" and second.cancelled == []


async def test_a_complimentary_account_keeps_its_plan_and_the_purchase_is_left(env, second):
    await put(second.user, subscription_status="complimentary", stripe_subscription_id=None, stripe_customer_id=None)
    _, r = await second.pay()
    assert r.json()["detail"] == "duplicate_subscription" and second.cancelled == []
    assert (await get(second.user)).subscription_status == "complimentary"


async def test_stripe_outage_while_checking_a_duplicate_cancels_nothing(env, second, monkeypatch):
    real = stripe.Subscription.retrieve

    def down(s, **k):
        if s == second.own["id"]:
            raise stripe.APIConnectionError("down")
        return real(s)
    monkeypatch.setattr(stripe.Subscription, "retrieve", down)
    _, r = await second.pay()
    assert r.status_code == 502 and second.cancelled == []


async def test_a_second_purchase_that_is_never_claimed_still_gets_the_email(env, second, monkeypatch, caplog):
    events(monkeypatch)
    second.fake.pay(second.sid, second.user.email)
    await hook(env, "checkout.session.completed", second.fake.sessions[second.sid])
    assert [m["subject"] for m in env.mail] == ["You paid for TimeIQ twice"] and second.cancelled == []


async def test_a_first_purchase_gets_no_duplicate_email(env, monkeypatch):
    events(monkeypatch)
    fake = FakeStripe(monkeypatch)
    sid = await _start(env, fake)
    fake.pay(sid, env.users[2].email)
    try:
        await hook(env, "checkout.session.completed", fake.sessions[sid])
        assert env.mail == []
    finally:
        await _cleanup(sid)


# ---- Deleting the account ---------------------------------------------------------------------


async def delete_plans(monkeypatch, user, subs, sessions=()):
    """Run the billing half of an account deletion. Returns what was cancelled and what was expired."""
    cancelled, expired = [], []
    monkeypatch.setattr(stripe.Subscription, "cancel", lambda s, **k: cancelled.append(s))
    monkeypatch.setattr(stripe.Subscription, "list", lambda **k: {"data": list(subs)})
    monkeypatch.setattr(stripe.checkout.Session, "list", lambda **k: {"data": list(sessions)})
    monkeypatch.setattr(stripe.checkout.Session, "expire", lambda s, **k: expired.append(s))
    async with async_session() as db:
        await billing.cancel_before_account_deletion(db, await db.get(User, user.id))
        await db.rollback()
    return cancelled, expired


async def test_deletion_stops_a_payment_we_have_not_recorded(env, monkeypatch):
    u = env.users[1]
    cus = f"cus_{u.id.hex}"
    await put(u, stripe_customer_id=cus)  # paid in another tab, webhook still in flight
    mine = sub("sub_live", "active", cus, metadata={"timeiq_user_id": str(u.id)})
    assert await delete_plans(monkeypatch, u, [mine], [{"id": "cs_open", "mode": "subscription"}]) == (["sub_live"], ["cs_open"])


async def test_deletion_leaves_subscriptions_that_do_not_name_the_account(env, monkeypatch, caplog):
    u = env.users[1]
    cus = f"cus_{u.id.hex}"
    await put(u, stripe_customer_id=cus)
    others = [sub("sub_other_user", "active", cus, metadata={"timeiq_user_id": str(env.users[2].id)}),
              sub("sub_by_hand", "active", cus),
              sub("sub_wrong_customer", "active", "cus_x", metadata={"timeiq_user_id": str(u.id)}),
              sub("sub_done", "canceled", cus, metadata={"timeiq_user_id": str(u.id)})]
    assert await delete_plans(monkeypatch, u, others) == ([], [])
    assert caplog.text.count("LEFT RUNNING") == 3 and "sub_done" not in caplog.text


async def test_deletion_stops_when_stripe_cannot_list(env, monkeypatch):
    u = env.users[1]
    await put(u, stripe_customer_id=f"cus_{u.id.hex}")

    def down(**k):
        raise stripe.APIConnectionError("down")
    monkeypatch.setattr(stripe.checkout.Session, "list", down)
    assert (await env.client.get("/api/me")).status_code == 200
    env.as_user(u)
    assert (await env.client.delete("/api/me")).status_code == 502
    assert (await get(u)) is not None


async def test_checkout_waits_for_a_deletion_and_then_refuses(env, monkeypatch):
    monkeypatch.setattr(stripe.checkout.Session, "create", lambda **k: pytest.fail("sold a plan to a deleted account"))
    monkeypatch.setattr(stripe.checkout.Session, "list", lambda **k: {"data": []})
    monkeypatch.setattr(stripe.Subscription, "list", lambda **k: {"data": []})
    u = env.users[1]
    await put(u, stripe_customer_id=f"cus_{u.id.hex}")
    env.as_user(u)
    async with async_session() as db:
        user = await db.get(User, u.id)
        await billing.cancel_before_account_deletion(db, user)
        other_tab = asyncio.create_task(env.client.post("/api/billing/checkout"))
        await asyncio.sleep(0.3)
        assert not other_tab.done()
        await db.delete(user)
        await db.commit()
    assert (await other_tab).status_code == 404


async def test_a_payment_without_an_account_is_logged_and_never_cancelled(env, monkeypatch, caplog):
    """A missing row can also mean this server is looking at the wrong database."""
    events(monkeypatch)
    gone = str(uuid.uuid4())
    monkeypatch.setattr(stripe.Subscription, "retrieve", lambda s, **k: sub("sub_x", "active", "cus_gone", metadata={"timeiq_user_id": gone}))
    monkeypatch.setattr(stripe.Subscription, "cancel", lambda s, **k: pytest.fail("cancelled"))
    r = await hook(env, "checkout.session.completed", {"customer": "cus_gone", "subscription": "sub_x", "client_reference_id": gone})
    assert r.status_code == 200 and "sub_x is live but its TimeIQ account is gone" in caplog.text


# ---- An unpaid plan ---------------------------------------------------------------------------


@pytest.mark.parametrize("invoices,sold", [([{"id": "in_1"}], False), ([], True)])
async def test_unpaid_plan_is_paid_off_instead_of_sold_again(env, monkeypatch, caplog, invoices, sold):
    fake = FakeStripe(monkeypatch)
    u = env.users[1]
    env.as_user(u)
    cus = f"cus_{u.id.hex}"
    await put(u, stripe_customer_id=cus, stripe_subscription_id="sub_unpaid" + u.id.hex, subscription_status="unpaid")
    monkeypatch.setattr(stripe.Subscription, "list", lambda **k: {"data": [sub("sub_unpaid", "unpaid", cus)]})
    monkeypatch.setattr(stripe.Subscription, "cancel", lambda s, **k: pytest.fail("the unpaid plan was cancelled"))
    monkeypatch.setattr(stripe.checkout.Session, "list", lambda **k: {"data": []})
    monkeypatch.setattr(stripe.Invoice, "list", lambda **k: {"data": invoices if k == {"subscription": "sub_unpaid", "status": "open", "limit": 1} else []})
    monkeypatch.setattr(stripe.billing_portal.Session, "create", lambda **k: {"url": "https://portal"})
    r = await env.client.post("/api/billing/checkout")
    assert r.status_code == 200 and bool(fake.created) is sold
    assert sold or r.json()["url"] == "https://portal"
    assert ("left in place" in caplog.text) is sold


# ---- Who may open what ------------------------------------------------------------------------


async def test_tokens_cannot_open_billing_or_payouts(env, monkeypatch):
    from app.main import app
    from app.services import assistant

    monkeypatch.setattr(settings, "STRIPE_CONNECT_WEBHOOK_SECRET", "whsec_x")
    monkeypatch.setattr(stripe.billing_portal.Session, "create", lambda **k: pytest.fail("portal opened"))
    monkeypatch.setattr(stripe.Account, "create", lambda **k: pytest.fail("payout account created"))
    u = env.users[1]
    await put(u, stripe_customer_id=f"cus_{u.id.hex}")
    app.dependency_overrides.clear()  # real token auth
    with assistant.request_token(await get(u)) as token:
        for path in ("/api/billing/portal", "/api/connect/onboarding"):
            r = await env.client.post(path, json={}, headers={"Authorization": f"Bearer {token}"})
            assert r.status_code == 403, (path, r.text)


async def test_guest_checkout_has_an_hourly_limit_per_network(env, monkeypatch):
    import httpx

    from app.main import app
    fake = FakeStripe(monkeypatch)
    monkeypatch.setattr(billing, "MAX_GUEST_CHECKOUTS_PER_SOURCE", 2)
    transport = httpx.ASGITransport(app=app, client=("203.0.113.9", 4000))
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as remote:
            codes = [r.status_code for r in await asyncio.gather(*[remote.post("/api/billing/guest-checkout") for _ in range(4)])]
        assert sorted(codes) == [200, 200, 429, 429]
        assert (await env.client.post("/api/billing/guest-checkout")).status_code == 200  # another source
    finally:
        await _cleanup(*fake.sessions)
