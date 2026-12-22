from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import ROUND_HALF_UP, Decimal

CENTS = Decimal("0.01")
QUARTER = Decimal("0.25")


def line_amount(hours: Decimal, rate: Decimal) -> Decimal:
    """Hours times rate, rounded half-up to cents."""
    return (Decimal(hours) * Decimal(rate)).quantize(CENTS, rounding=ROUND_HALF_UP)


def local_today(user, now: datetime | None = None) -> date:
    """Today's date where the user is. Issue dates, due dates and days past due are
    the user's calendar days; in UTC they are a day off every evening west of it
    (and every morning east of it)."""
    from app.services.calendar_sync import host_zone

    return (now or datetime.now(timezone.utc)).astimezone(host_zone(getattr(user, "timezone", None))).date()


def format_invoice_number(n: int) -> str:
    return f"INV-{n:04d}"


def duration_to_hours(starts_at: datetime, ends_at: datetime) -> Decimal:
    """Event duration as hours rounded to the nearest quarter hour, minimum 0.25."""
    minutes = Decimal((ends_at - starts_at).total_seconds()) / Decimal(60)
    quarters = (minutes / Decimal(60) / QUARTER).quantize(
        Decimal("1"), rounding=ROUND_HALF_UP
    )
    hours = quarters * QUARTER
    if hours < QUARTER:
        hours = QUARTER
    return hours.quantize(CENTS)


def parse_keywords(raw: str | None) -> list[str]:
    """Split a comma-separated keyword string into unique lowercase keywords."""
    if not raw:
        return []
    seen: list[str] = []
    for part in raw.split(","):
        kw = part.strip().lower()
        if kw and kw not in seen:
            seen.append(kw)
    return seen


def title_matches(title: str | None, keywords: list[str]) -> bool:
    if not title or not keywords:
        return False
    lowered = title.lower()
    return any(kw in lowered for kw in keywords)


# The billing email column holds one or more addresses, stored as "a, b".
EMAIL_LIST_MAX = 320


def split_emails(raw: str | None) -> list[str]:
    """Addresses from a stored or typed list; commas, semicolons or whitespace split them."""
    import re

    return [part for part in re.split(r"[,;\s]+", raw or "") if part]


def normalize_email_list(raw: str | list[str] | None) -> str | None:
    """Validate each address, drop case-insensitive duplicates, and join as "a, b".

    Raises ValueError naming the first bad address, which pydantic reports as a 422."""
    from email_validator import EmailNotValidError, validate_email

    parts = raw if isinstance(raw, list) else split_emails(raw)
    cleaned: list[str] = []
    seen: set[str] = set()
    for part in parts:
        part = part.strip()
        if not part:
            continue
        try:
            address = validate_email(part, check_deliverability=False).normalized
        except EmailNotValidError:
            raise ValueError(f"{part} is not a valid email address")
        if address.lower() not in seen:
            seen.add(address.lower())
            cleaned.append(address)
    if not cleaned:
        return None
    joined = ", ".join(cleaned)
    if len(joined) > EMAIL_LIST_MAX:
        raise ValueError("Too many billing addresses; keep the list under 320 characters")
    return joined


def sender_of(invoice, user) -> str:
    """Who an invoice is from; invoices from before sender_name existed fall back to the user."""
    return getattr(invoice, "sender_name", None) or user.name or user.email
