from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth import get_current_user, require_invoicing
from app.config import settings
from app.database import get_db
from app.models.client import Client
from app.models.invoice import Invoice, InvoiceLine
from app.models.time_entry import TimeEntry
from app.models.user import User
from app.routers.clients import get_owned_client
from app.schemas.invoice import (
    MarkPaid,
    ExpenseLineCreate,
    ExpenseLineUpdate,
    InvoiceCreate,
    InvoiceLineResponse,
    InvoicePreview,
    InvoiceResponse,
    InvoiceSummary,
    InvoiceUpdate,
    PublicInvoiceResponse,
    SendInvoiceRequest,
)
from app.services.email import send_invoice, send_invoice_copy
from app.services.invoice_pdf import build_invoice_pdf
from app.services.invoicing import line_amount, local_today, sender_of, split_emails
from app.services.invoicing_ops import (
    attach_entries,
    create_invoice_from_entries,
    recompute_subtotal,
    claim_unbilled_entries,
    lock_billing,
    unbilled_entries,
)

router = APIRouter(tags=["invoices"], dependencies=[Depends(require_invoicing)])

# A send of an invoice that went out less than this long ago is treated as a
# repeat of that send (double submission) rather than a deliberate resend.
DUPLICATE_SEND_WINDOW = timedelta(seconds=5)

# Token-addressed, unauthenticated routes. Registered in main.py ahead of the
# generic public router so its /{username}/{event_slug} route can't shadow these.
public_router = APIRouter(prefix="/api/public/invoices", tags=["public"])


async def get_owned_invoice(
    db: AsyncSession, user: User, invoice_id: uuid.UUID, *, lock: bool = False
) -> Invoice:
    """Load one of the user's invoices. ``lock=True`` row-locks it (FOR UPDATE)
    until the transaction ends and refreshes any copy already in the session."""
    query = (
        select(Invoice)
        .options(selectinload(Invoice.lines))
        .where(Invoice.id == invoice_id, Invoice.user_id == user.id)
    )
    if lock:
        await lock_billing(db, user.id)
        query = query.with_for_update(of=Invoice).execution_options(populate_existing=True)
    result = await db.execute(query)
    invoice = result.scalar_one_or_none()
    if invoice is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found"
        )
    return invoice


def require_status(invoice: Invoice, *allowed: str) -> None:
    if invoice.status not in allowed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Invoice is {invoice.status}; action requires {' or '.join(allowed)}",
        )


async def release_entries(db: AsyncSession, invoice: Invoice) -> None:
    """Make the invoice's entries unbilled again."""
    await db.execute(
        update(TimeEntry)
        .where(TimeEntry.invoice_id == invoice.id)
        .values(invoice_id=None)
    )


def pdf_response(invoice: Invoice, user: User, disposition: str) -> Response:
    pdf = build_invoice_pdf(invoice, sender_of(invoice, user), user.email)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'{disposition}; filename="{invoice.number}.pdf"'
        },
    )


# /preview is declared before /{invoice_id} so it matches first.


@router.get("/api/invoices/preview", response_model=InvoicePreview)
async def preview_invoice(
    client_id: uuid.UUID = Query(...),
    period_start: date = Query(...),
    period_end: date = Query(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    client = await get_owned_client(db, user, client_id)
    entries = await unbilled_entries(db, user, client_id, period_start, period_end)
    hours = sum((Decimal(e.hours) for e in entries), Decimal("0"))
    subtotal = sum(
        (line_amount(e.hours, client.hourly_rate) for e in entries), Decimal("0")
    )
    return InvoicePreview(
        entry_count=len(entries),
        total_hours=hours,
        subtotal=subtotal,
        currency=client.currency,
    )


@router.post(
    "/api/invoices", response_model=InvoiceResponse, status_code=status.HTTP_201_CREATED
)
async def create_invoice(
    data: InvoiceCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    client = await get_owned_client(db, user, data.client_id)
    entries = await claim_unbilled_entries(
        db, user, client.id, data.period_start, data.period_end
    )
    if not entries:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No unbilled time entries in that period",
        )

    invoice = await create_invoice_from_entries(db, user, client, entries, data.period_start, data.period_end, data.notes)
    db.expire(invoice, ["lines"])
    return await get_owned_invoice(db, user, invoice.id)


@router.get("/api/invoices", response_model=list[InvoiceSummary])
async def list_invoices(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    result = await db.execute(
        select(Invoice)
        .where(Invoice.user_id == user.id)
        .order_by(Invoice.created_at.desc())
    )
    return result.scalars().all()


@router.get("/api/invoices/{invoice_id}", response_model=InvoiceResponse)
async def get_invoice(
    invoice_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await get_owned_invoice(db, user, invoice_id)


@router.patch("/api/invoices/{invoice_id}", response_model=InvoiceResponse)
async def update_invoice(
    invoice_id: uuid.UUID,
    data: InvoiceUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    invoice = await get_owned_invoice(db, user, invoice_id, lock=True)
    changes = data.model_dump(exclude_unset=True)
    # The weekly summary is presentation only, so it can be toggled any time.
    if set(changes) - {"show_weekly_breakdown"}:
        require_status(invoice, "draft")
    for key, value in changes.items():
        setattr(invoice, key, value)
    if invoice.due_date < invoice.issue_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Due date is before issue date",
        )
    await db.flush()
    return invoice


@router.post("/api/invoices/{invoice_id}/refresh", response_model=InvoiceResponse)
async def refresh_invoice(
    invoice_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Pull any unbilled hours in the draft's period onto it, such as a day
    logged after the draft was created."""
    invoice = await get_owned_invoice(db, user, invoice_id, lock=True)
    require_status(invoice, "draft")
    entries = await unbilled_entries(
        db, user, invoice.client_id, invoice.period_start, invoice.period_end, lock=True
    )
    if entries:
        await attach_entries(db, invoice, entries)
    db.expire(invoice)
    return await get_owned_invoice(db, user, invoice_id)


def pick_recipients(invoice: Invoice, data: SendInvoiceRequest | None) -> list[str]:
    """The addresses to email: all on the invoice, or a chosen subset of them.

    Only the invoice's own billing addresses are allowed, so a send can't be
    pointed at arbitrary people."""
    on_file = split_emails(invoice.client_billing_email)
    if not on_file:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Client has no billing email. Add one to the client, then send.",
        )
    if data is None or data.recipients is None:
        return on_file
    by_key = {a.lower(): a for a in on_file}
    chosen = [by_key.get(a.strip().lower()) for a in data.recipients]
    if not chosen or None in chosen:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Choose at least one of the client's billing addresses",
        )
    return list(dict.fromkeys(chosen))


async def apply_sender(db: AsyncSession, user: User, invoice: Invoice, data: SendInvoiceRequest | None) -> None:
    """Use the name chosen in the send dialog, and remember it for the client if asked."""
    if not data or not data.sender_name:
        return
    invoice.sender_name = data.sender_name
    if data.remember_for_client:
        await db.execute(
            update(Client).where(Client.id == invoice.client_id, Client.user_id == user.id).values(bill_as=data.sender_name)
        )


@router.post("/api/invoices/{invoice_id}/send", response_model=InvoiceResponse)
async def send_invoice_route(
    invoice_id: uuid.UUID,
    data: SendInvoiceRequest | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Note the state this request started from, then take the row lock so
    # overlapping sends (a double click, a client retry) run one at a time.
    # If another send finished while we waited, the state has moved on and
    # this copy is a duplicate of that send, so it returns without emailing.
    seen = (
        await db.execute(
            select(Invoice.status, Invoice.sent_at).where(
                Invoice.id == invoice_id, Invoice.user_id == user.id
            )
        )
    ).one_or_none()
    invoice = await get_owned_invoice(db, user, invoice_id, lock=True)
    require_status(invoice, "draft", "sent")
    if seen is not None and (seen.status, seen.sent_at) != (invoice.status, invoice.sent_at):
        return invoice
    if (
        invoice.status == "sent"
        and invoice.sent_at is not None
        and datetime.now(timezone.utc) - invoice.sent_at < DUPLICATE_SEND_WINDOW
    ):
        # It went out moments ago; a deliberate resend comes later than this.
        return invoice
    recipients = pick_recipients(invoice, data)
    await apply_sender(db, user, invoice, data)
    pdf = build_invoice_pdf(invoice, sender_of(invoice, user), user.email)
    hosted_url = f"{settings.FRONTEND_URL}/invoice/{invoice.public_token}"
    try:
        send_invoice(
            invoice, pdf, user, hosted_url, recipients=recipients,
            copy_sender=bool(data and data.copy_me),
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))
    invoice.status = "sent"
    invoice.sent_at = datetime.now(timezone.utc)
    await db.flush()
    return invoice


@router.post("/api/invoices/{invoice_id}/remind", response_model=InvoiceResponse)
async def remind_invoice(
    invoice_id: uuid.UUID,
    data: SendInvoiceRequest | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Re-send a sent invoice to the client as a past-due reminder."""
    invoice = await get_owned_invoice(db, user, invoice_id, lock=True)
    require_status(invoice, "sent")
    # Past due somewhere: the apps offer the reminder by the device's date, which can be a day ahead of UTC's.
    if invoice.due_date > datetime.now(timezone.utc).date():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This invoice isn't past due yet. You can send a reminder after {invoice.due_date:%b %-d}.",
        )
    recipients = pick_recipients(invoice, data)
    await apply_sender(db, user, invoice, data)
    days = max((local_today(user) - invoice.due_date).days, 0)
    pdf = build_invoice_pdf(invoice, sender_of(invoice, user), user.email)
    hosted_url = f"{settings.FRONTEND_URL}/invoice/{invoice.public_token}"
    try:
        send_invoice(
            invoice, pdf, user, hosted_url, reminder_days=days, recipients=recipients,
            copy_sender=bool(data and data.copy_me),
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))
    return invoice


@router.post("/api/invoices/{invoice_id}/copy", response_model=InvoiceResponse)
async def email_me_a_copy(
    invoice_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Email the signed-in user their own copy of an invoice that has gone out."""
    invoice = await get_owned_invoice(db, user, invoice_id)
    require_status(invoice, "sent", "paid")
    pdf = build_invoice_pdf(invoice, sender_of(invoice, user), user.email)
    hosted_url = f"{settings.FRONTEND_URL}/invoice/{invoice.public_token}"
    try:
        send_invoice_copy(invoice, pdf, user, hosted_url)
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))
    return invoice


@router.post("/api/invoices/{invoice_id}/mark-paid", response_model=InvoiceResponse)
async def mark_paid(
    invoice_id: uuid.UUID,
    body: MarkPaid | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    invoice = await get_owned_invoice(db, user, invoice_id, lock=True)
    require_status(invoice, "sent", "paid")
    now = datetime.now(timezone.utc)
    if body and body.paid_on:
        # A day ahead of UTC is still "today" somewhere.
        if body.paid_on > now.date() + timedelta(days=1):
            raise HTTPException(status_code=422, detail="The paid date can't be in the future.")
        # Noon UTC keeps the date on the same day (and month) however it's bucketed.
        invoice.paid_at = datetime.combine(body.paid_on, datetime.min.time(), tzinfo=timezone.utc) + timedelta(hours=12)
    elif invoice.status == "sent":
        invoice.paid_at = now
    invoice.status = "paid"
    await db.flush()
    return invoice


@router.post("/api/invoices/{invoice_id}/void", response_model=InvoiceResponse)
async def void_invoice(
    invoice_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    invoice = await get_owned_invoice(db, user, invoice_id, lock=True)
    require_status(invoice, "draft", "sent")
    await release_entries(db, invoice)
    invoice.status = "void"
    await db.flush()
    return invoice


@router.delete("/api/invoices/{invoice_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_invoice(
    invoice_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    invoice = await get_owned_invoice(db, user, invoice_id, lock=True)
    require_status(invoice, "draft")
    await release_entries(db, invoice)
    await db.delete(invoice)
    await db.flush()


@router.get("/api/invoices/{invoice_id}/pdf")
async def download_pdf(
    invoice_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    invoice = await get_owned_invoice(db, user, invoice_id)
    return pdf_response(invoice, user, "attachment")


async def _public_invoice(token: str, db: AsyncSession) -> tuple[Invoice, User]:
    result = await db.execute(
        select(Invoice)
        .options(selectinload(Invoice.lines), selectinload(Invoice.user))
        .where(Invoice.public_token == token)
    )
    invoice = result.scalar_one_or_none()
    if invoice is None or invoice.status == "void":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found"
        )
    return invoice, invoice.user


@public_router.get("/{token}", response_model=PublicInvoiceResponse)
async def public_invoice(token: str, db: AsyncSession = Depends(get_db)):
    invoice, sender = await _public_invoice(token, db)
    return PublicInvoiceResponse(
        number=invoice.number,
        status=invoice.status,
        issue_date=invoice.issue_date,
        due_date=invoice.due_date,
        period_start=invoice.period_start,
        period_end=invoice.period_end,
        currency=invoice.currency,
        hourly_rate=invoice.hourly_rate,
        subtotal=invoice.subtotal,
        client_name=invoice.client_name,
        client_contact_name=invoice.client_contact_name,
        client_billing_email=invoice.client_billing_email,
        client_address=invoice.client_address,
        notes=invoice.notes,
        show_weekly_breakdown=invoice.show_weekly_breakdown,
        sender_name=sender_of(invoice, sender),
        sender_email=sender.email,
        lines=[InvoiceLineResponse.model_validate(l) for l in invoice.lines],
    )


@public_router.get("/{token}/pdf")
async def public_invoice_pdf(token: str, db: AsyncSession = Depends(get_db)):
    invoice, sender = await _public_invoice(token, db)
    return pdf_response(invoice, sender, "inline")


# ---------------------------------------------------------------------------
# Expense lines (draft invoices only)
# ---------------------------------------------------------------------------


async def _draft_with_line(
    db: AsyncSession, user: User, invoice_id: uuid.UUID, line_id: uuid.UUID
) -> tuple[Invoice, InvoiceLine]:
    invoice = await get_owned_invoice(db, user, invoice_id, lock=True)
    require_status(invoice, "draft")
    line = next((l for l in invoice.lines if l.id == line_id), None)
    if line is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Line not found")
    if line.kind != "expense":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only expense lines can be edited; time lines come from your timesheet",
        )
    return invoice, line


@router.post(
    "/api/invoices/{invoice_id}/lines",
    response_model=InvoiceResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_expense_line(
    invoice_id: uuid.UUID,
    data: ExpenseLineCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Add a flat-amount expense (software, travel, hardware) to a draft."""
    invoice = await get_owned_invoice(db, user, invoice_id, lock=True)
    require_status(invoice, "draft")
    db.add(
        InvoiceLine(
            invoice_id=invoice.id,
            kind="expense",
            line_date=data.line_date or invoice.period_end,
            description=data.description.strip(),
            hours=None,
            rate=None,
            amount=data.amount,
        )
    )
    await db.flush()
    await recompute_subtotal(db, invoice)
    await db.flush()
    db.expire(invoice, ["lines"])
    return await get_owned_invoice(db, user, invoice_id)


@router.patch("/api/invoices/{invoice_id}/lines/{line_id}", response_model=InvoiceResponse)
async def update_expense_line(
    invoice_id: uuid.UUID,
    line_id: uuid.UUID,
    data: ExpenseLineUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    invoice, line = await _draft_with_line(db, user, invoice_id, line_id)
    changes = data.model_dump(exclude_unset=True)
    if "description" in changes:
        line.description = changes["description"].strip()
    if "amount" in changes:
        line.amount = changes["amount"]
    if "line_date" in changes and changes["line_date"]:
        line.line_date = changes["line_date"]
    await db.flush()
    await recompute_subtotal(db, invoice)
    await db.flush()
    db.expire(invoice, ["lines"])
    return await get_owned_invoice(db, user, invoice_id)


@router.delete(
    "/api/invoices/{invoice_id}/lines/{line_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_expense_line(
    invoice_id: uuid.UUID,
    line_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    invoice, line = await _draft_with_line(db, user, invoice_id, line_id)
    await db.delete(line)
    await db.flush()
    await recompute_subtotal(db, invoice)
    await db.flush()
