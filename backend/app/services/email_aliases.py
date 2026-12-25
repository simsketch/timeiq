"""Verified addresses allowed to send commands to the shared agent inbox."""
from __future__ import annotations

import hashlib
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from email.utils import getaddresses, parseaddr

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.email_import import EmailImport
from app.models.lead import Lead
from app.models.user import User
from app.models.user_email_alias import EmailAddressNotice, UserEmailAlias

TOKEN_LIFETIME = timedelta(days=7)
MAX_ALIASES = 10
# People one account can email in 24 hours by inviting them: group invites and reminders, and bookings it makes by hand.
MAX_INVITES_PER_DAY = 500


# Both start only where a word does: tried from every letter, a long crafted line takes minutes.
_ADDRESS = re.compile(r'(?<![^\s<>(),;:"])[^\s<>(),;:"]+@[^\s<>(),;:"]+')
_REPEATED = re.compile(r'(?<![^\s<>(),;:"])([^\s<>(),;:"@]+@[^\s<>(),;:"@]+)\s*<\s*\1\s*>', re.I)


def addresses_in(raw: str) -> set[str]:
    """Every address a From or To names, outside a quoted display name."""
    return {a.lower() for a in _ADDRESS.findall(re.sub(r'"(?:\\.|[^"\\])*"', "", raw))}


def address_of(raw: str) -> str:
    """The address in one From or To. Newer Pythons' parseaddr gives nothing for
    "sam@x.com <sam@x.com>", which some mail apps send, so a lone address is taken as it is."""
    found = addresses_in(raw)
    return found.pop() if len(found) == 1 else parseaddr(raw)[1].strip().lower()


def address_pairs(value: str) -> list[tuple[str, str]]:
    """(name, address) of everyone in one To or Cc value. An address used as its own unquoted
    name makes newer Pythons' getaddresses drop the whole value, so the repeat goes first."""
    return getaddresses([_REPEATED.sub(r"<\1>", value)])


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def sender_user(db: AsyncSession, email: str) -> User | None:
    account = (await db.execute(select(User).where(func.lower(User.email) == email.lower()))).scalars().first()
    if account is not None:
        return account
    return (await db.execute(
        select(User).join(UserEmailAlias, UserEmailAlias.user_id == User.id).where(
            UserEmailAlias.email == email.lower(), UserEmailAlias.verified_at.is_not(None)
        )
    )).scalar_one_or_none()


async def owner_addresses(db: AsyncSession, owner: User) -> set[str]:
    aliases = (await db.execute(select(UserEmailAlias.email).where(
        UserEmailAlias.user_id == owner.id, UserEmailAlias.verified_at.is_not(None)
    ))).scalars().all()
    return {(owner.email or "").lower(), *aliases}


async def reserve_notice(db: AsyncSession, key: str, now: datetime, cooldown: timedelta) -> bool:
    """Reserve before sending, so concurrent deliveries can only send once."""
    won = await db.scalar(pg_insert(EmailAddressNotice).values(key=key, sent_at=now).on_conflict_do_update(
        index_elements=["key"], set_={"sent_at": now}, where=EmailAddressNotice.sent_at <= now - cooldown,
    ).returning(EmailAddressNotice.key))
    return won is not None


async def count_invites(db: AsyncSession, user: User, n: int) -> None:
    """Reserve n emails from today's allowance, or 429. Removing a person doesn't give one back."""
    now = datetime.now(timezone.utc)
    mine = EmailAddressNotice.key.startswith(f"invite:{user.id}:")
    await db.execute(select(User.id).where(User.id == user.id).with_for_update())
    await db.execute(delete(EmailAddressNotice).where(mine, EmailAddressNotice.sent_at <= now - timedelta(days=1)))
    sent = await db.scalar(select(func.count()).select_from(EmailAddressNotice).where(mine))
    if (sent or 0) + n > MAX_INVITES_PER_DAY:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="That's a lot of invites for one day. Try again tomorrow.")
    db.add_all([EmailAddressNotice(key=f"invite:{user.id}:{uuid.uuid4().hex}", sent_at=now) for _ in range(n)])


async def forget_addresses(db: AsyncSession, user: User) -> None:
    """Before deleting an account: rows that hold its addresses without belonging to it."""
    addresses = {(user.email or "").lower(), *(await db.scalars(
        select(UserEmailAlias.email).where(UserEmailAlias.user_id == user.id)))}
    await db.execute(delete(EmailAddressNotice).where(
        EmailAddressNotice.key.in_([f"{kind}:{a}" for a in addresses for kind in ("verify", "unknown")])
        | EmailAddressNotice.key.startswith(f"invite:{user.id}:")
    ))
    await db.execute(delete(Lead).where(Lead.email.in_(addresses)))
    # Mail to agent@ from an address that wasn't linked yet.
    await db.execute(delete(EmailImport).where(EmailImport.user_id.is_(None), func.lower(EmailImport.sender).in_(addresses)))


def issue_token(alias: UserEmailAlias, now: datetime | None = None) -> str:
    token = secrets.token_urlsafe(32)
    alias.verify_token_hash = token_hash(token)
    alias.verification_sent_at = now or datetime.now(timezone.utc)
    return token
