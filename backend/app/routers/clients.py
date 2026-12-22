from __future__ import annotations

import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import update, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user, require_invoicing
from app.database import get_db
from app.models.client import Client
from app.models.invoice import Invoice
from app.models.time_entry import TimeEntry
from app.models.user import User
from app.schemas.client import ClientCreate, ClientResponse, ClientUpdate

router = APIRouter(tags=["clients"], dependencies=[Depends(require_invoicing)])


async def get_owned_client(db: AsyncSession, user: User, client_id: uuid.UUID) -> Client:
    """Fetch a client that belongs to the user, or 404."""
    result = await db.execute(
        select(Client).where(Client.id == client_id, Client.user_id == user.id)
    )
    client = result.scalar_one_or_none()
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Client not found"
        )
    return client


# What an invoice line for the entry would come to (line_amount): each entry is
# rounded to cents on its own, so the unbilled total equals the invoice's.
ENTRY_AMOUNT = func.round(TimeEntry.hours * Client.hourly_rate, 2)


async def unbilled_by_client(
    db: AsyncSession, user: User
) -> dict[uuid.UUID, tuple[Decimal, Decimal]]:
    """Unbilled (hours, amount) per client for the user."""
    result = await db.execute(
        select(TimeEntry.client_id, func.sum(TimeEntry.hours), func.sum(ENTRY_AMOUNT))
        .join(Client, Client.id == TimeEntry.client_id)
        .where(TimeEntry.user_id == user.id, TimeEntry.invoice_id.is_(None))
        .group_by(TimeEntry.client_id)
    )
    return {cid: (Decimal(hours), Decimal(amount)) for cid, hours, amount in result.all()}


def to_response(client: Client, unbilled: dict[uuid.UUID, tuple[Decimal, Decimal]]) -> ClientResponse:
    data = ClientResponse.model_validate(client)
    data.unbilled_hours, data.unbilled_amount = unbilled.get(client.id, (Decimal("0"), Decimal("0")))
    return data


@router.get("/api/clients", response_model=list[ClientResponse])
async def list_clients(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    result = await db.execute(
        select(Client).where(Client.user_id == user.id).order_by(Client.name.asc())
    )
    unbilled = await unbilled_by_client(db, user)
    return [to_response(c, unbilled) for c in result.scalars().all()]


@router.post(
    "/api/clients", response_model=ClientResponse, status_code=status.HTTP_201_CREATED
)
async def create_client(
    data: ClientCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    client = Client(user_id=user.id, **data.model_dump())
    db.add(client)
    await db.flush()
    await db.refresh(client)
    return to_response(client, {})


@router.patch("/api/clients/{client_id}", response_model=ClientResponse)
async def update_client(
    client_id: uuid.UUID,
    data: ClientUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    client = await get_owned_client(db, user, client_id)
    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(client, key, value)
    await db.flush()
    # Drafts haven't gone out, so they carry the client's current contact
    # details (a newly added billing address, a fixed name). Sent invoices keep
    # what the client actually received.
    await db.execute(
        update(Invoice)
        .where(Invoice.client_id == client.id, Invoice.status == "draft")
        .values(
            client_name=client.name,
            client_contact_name=client.contact_name,
            client_billing_email=client.billing_email,
            client_address=client.address,
        )
    )
    await db.refresh(client)
    unbilled = await unbilled_by_client(db, user)
    return to_response(client, unbilled)


@router.delete("/api/clients/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_client(
    client_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    client = await get_owned_client(db, user, client_id)
    await db.delete(client)
    await db.flush()
