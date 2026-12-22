from datetime import datetime, timezone
from decimal import Decimal

from app.services.invoicing import (
    duration_to_hours,
    format_invoice_number,
    line_amount,
    parse_keywords,
    title_matches,
)


def test_line_amount_rounds_half_up_to_cents():
    assert line_amount(Decimal("1.25"), Decimal("150.00")) == Decimal("187.50")
    assert line_amount(Decimal("0.33"), Decimal("100.00")) == Decimal("33.00")
    assert line_amount(Decimal("1.005"), Decimal("1")) == Decimal("1.01")


def test_format_invoice_number_pads_to_four():
    assert format_invoice_number(1) == "INV-0001"
    assert format_invoice_number(12345) == "INV-12345"


def test_duration_to_hours_rounds_to_quarter_with_minimum():
    s = datetime(2026, 9, 1, 9, 0, tzinfo=timezone.utc)
    assert duration_to_hours(s, s.replace(hour=10)) == Decimal("1.00")
    assert duration_to_hours(s, s.replace(minute=50)) == Decimal("0.75")
    assert duration_to_hours(s, s.replace(minute=5)) == Decimal("0.25")
    assert duration_to_hours(s, s.replace(hour=10, minute=8)) == Decimal("1.25")


def test_parse_keywords_normalises():
    assert parse_keywords(" Acme, acme corp ,,ACME ") == ["acme", "acme corp"]
    assert parse_keywords(None) == []


def test_title_matches_is_case_insensitive_substring():
    kws = parse_keywords("acme, standup")
    assert title_matches("Weekly ACME sync", kws)
    assert title_matches("standup", kws)
    assert not title_matches("Dentist", kws)
    assert not title_matches(None, kws)
    assert not title_matches("anything", [])


def test_previous_month_handles_january_and_month_lengths():
    from datetime import date
    from app.services.invoicing_ops import previous_month

    assert previous_month(date(2026, 9, 10)) == (date(2026, 8, 1), date(2026, 8, 31))
    assert previous_month(date(2026, 3, 1)) == (date(2026, 2, 1), date(2026, 2, 28))
    assert previous_month(date(2027, 1, 1)) == (date(2026, 12, 1), date(2026, 12, 31))


def test_invoice_dates_follow_the_users_day_not_utc():
    from datetime import date, datetime, timezone
    from types import SimpleNamespace

    from app.services.invoicing import local_today

    # 4:05 pm on Dec 22 in Los Angeles is already Dec 23 in UTC: the invoice is issued on the 22nd.
    now = datetime(2026, 12, 23, 0, 5, tzinfo=timezone.utc)
    assert local_today(SimpleNamespace(timezone="America/Los_Angeles"), now) == date(2026, 12, 22)
    # 8 am on Dec 22 in Sydney is still Dec 21 in UTC: an invoice due the 21st is one day past due.
    now = datetime(2026, 12, 21, 21, 0, tzinfo=timezone.utc)
    assert local_today(SimpleNamespace(timezone="Australia/Sydney"), now) == date(2026, 12, 22)
    assert local_today(SimpleNamespace(timezone=None), now) == date(2026, 12, 21)  # New York fallback


async def test_reminder_counts_days_past_due_in_the_users_zone(monkeypatch):
    import uuid
    from datetime import date, datetime, timezone
    from types import SimpleNamespace

    from app.routers import invoices
    from app.services import invoicing

    class Frozen(datetime):  # 8 am on Dec 22 in Sydney; still Dec 21 in UTC
        @classmethod
        def now(cls, tz=None):
            fixed = datetime(2026, 12, 21, 21, 0, tzinfo=timezone.utc)
            return fixed.astimezone(tz) if tz else fixed

    monkeypatch.setattr(invoices, "datetime", Frozen)
    monkeypatch.setattr(invoicing, "datetime", Frozen)
    invoice = SimpleNamespace(due_date=date(2026, 12, 21), public_token="t", status="sent")
    sent = {}

    async def owned(*a, **k):
        return invoice

    async def no_sender(*a, **k):
        return None

    monkeypatch.setattr(invoices, "get_owned_invoice", owned)
    monkeypatch.setattr(invoices, "apply_sender", no_sender)
    monkeypatch.setattr(invoices, "pick_recipients", lambda *a: ["ap@client.test"])
    monkeypatch.setattr(invoices, "sender_of", lambda *a: "Me")
    monkeypatch.setattr(invoices, "build_invoice_pdf", lambda *a: b"%PDF")
    monkeypatch.setattr(invoices, "send_invoice", lambda *a, **k: sent.update(k))
    user = SimpleNamespace(timezone="Australia/Sydney", email="me@example.com")
    await invoices.remind_invoice(uuid.uuid4(), None, user=user, db=None)
    assert sent["reminder_days"] == 1


async def test_new_invoice_is_issued_on_the_users_date(monkeypatch):
    import uuid
    from datetime import date, datetime, timezone
    from decimal import Decimal
    from types import SimpleNamespace

    from app.services import invoicing, invoicing_ops

    class Frozen(datetime):  # 4:05 pm on Dec 22 in Los Angeles; already Dec 23 in UTC
        @classmethod
        def now(cls, tz=None):
            fixed = datetime(2026, 12, 23, 0, 5, tzinfo=timezone.utc)
            return fixed.astimezone(tz) if tz else fixed

    async def number(*a):
        return 7

    async def attach(*a):
        return None

    async def flush():
        return None

    monkeypatch.setattr(invoicing, "datetime", Frozen)
    monkeypatch.setattr(invoicing_ops, "allocate_invoice_number", number)
    monkeypatch.setattr(invoicing_ops, "attach_entries", attach)
    user = SimpleNamespace(id=uuid.uuid4(), timezone="America/Los_Angeles", name="Me", email="me@example.com")
    client = SimpleNamespace(id=uuid.uuid4(), payment_terms_days=30, currency="USD", hourly_rate=Decimal("100"), name="Acme",
                             contact_name=None, billing_email="ap@acme.test", address=None, bill_as=None)
    db = SimpleNamespace(add=lambda obj: None, flush=flush)
    invoice = await invoicing_ops.create_invoice_from_entries(db, user, client, [object()], date(2026, 12, 1), date(2026, 12, 22))
    assert invoice.issue_date == date(2026, 12, 22)
    assert invoice.due_date == date(2027, 1, 21)
