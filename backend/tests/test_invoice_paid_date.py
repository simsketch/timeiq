import asyncio
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.routers import invoices
from app.schemas.invoice import MarkPaid


class FakeDb:
    async def flush(self):
        pass


def run(inv, body, monkeypatch):
    async def owned(db, user, invoice_id, lock=False):
        return inv
    monkeypatch.setattr(invoices, "get_owned_invoice", owned)
    return asyncio.run(invoices.mark_paid(None, body, user=None, db=FakeDb()))


def test_mark_paid_today_backdated_and_corrected(monkeypatch):
    inv = SimpleNamespace(status="sent", paid_at=None)
    run(inv, None, monkeypatch)
    assert inv.status == "paid" and inv.paid_at.date() == datetime.now(timezone.utc).date()

    run(inv, MarkPaid(paid_on=date(2026, 11, 30)), monkeypatch)  # fix the date on a paid invoice
    assert inv.paid_at == datetime(2026, 11, 30, 12, tzinfo=timezone.utc)

    run(inv, None, monkeypatch)  # re-marking without a date keeps the existing date
    assert inv.paid_at == datetime(2026, 11, 30, 12, tzinfo=timezone.utc)

    with pytest.raises(HTTPException):
        run(inv, MarkPaid(paid_on=date.today() + timedelta(days=5)), monkeypatch)

    with pytest.raises(HTTPException):
        run(SimpleNamespace(status="draft", paid_at=None), None, monkeypatch)
