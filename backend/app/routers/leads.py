"""The meeting cost report: the free resource the blog and tools offer for an email address."""
from __future__ import annotations

import hashlib
import hmac
import uuid
from datetime import datetime, timedelta, timezone
from html import escape
from urllib.parse import parse_qs

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models.lead import Lead
from app.services import email_templates as tpl
from app.services.email import FROM_EMAIL, _send

router = APIRouter(tags=["leads"])

# Per email and per IP, per hour: enough for a person, too few for a spammer to mail-bomb someone.
HOURLY_LIMIT = 3


class MeetingCostInputs(BaseModel):
    people: float = Field(ge=1, le=500)
    salary: float = Field(ge=0, le=10_000_000)
    minutes: float = Field(ge=5, le=600)
    per_week: float = Field(ge=0, le=50)
    overhead: float = Field(ge=0, le=300)


class LeadRequest(BaseModel):
    email: EmailStr
    source: str = Field(default="meeting-cost", max_length=64, pattern=r"^[a-z0-9-]+$")
    meeting: MeetingCostInputs


def meeting_cost(m: MeetingCostInputs) -> dict:
    """Same formula as the website's calculator (frontend/src/components/tools/meeting-cost.tsx)."""
    hourly = m.salary * (1 + m.overhead / 100) / 2080
    per_meeting = hourly * m.people * (m.minutes / 60)
    yearly = per_meeting * m.per_week * 50
    return {
        "per_meeting": per_meeting,
        "yearly": yearly,
        "hours_year": m.people * (m.minutes / 60) * m.per_week * 50,
        "saved_at_30": yearly * (1 - 30 / m.minutes) if m.minutes > 30 else 0.0,
    }


def _secret() -> bytes:
    if not settings.CRON_SECRET.strip():
        raise HTTPException(status_code=503, detail="Reports are unavailable right now.")
    return settings.CRON_SECRET.encode()


def unsubscribe_token(lead_id: uuid.UUID) -> str:
    sig = hmac.new(_secret(), f"lead-unsub:{lead_id.hex}".encode(), hashlib.sha256).hexdigest()
    return f"{lead_id.hex}.{sig}"


def lead_id_from_token(token: str) -> uuid.UUID | None:
    try:
        hex_id, sig = token.split(".")
        lead_id = uuid.UUID(hex=hex_id)
    except (ValueError, AttributeError):
        return None
    return lead_id if hmac.compare_digest(unsubscribe_token(lead_id).encode(), token.encode()) else None


def _money(v: float) -> str:
    return f"${v:,.0f}"


def report_email(to: str, m: MeetingCostInputs, lead_id: uuid.UUID) -> dict:
    c = meeting_cost(m)
    site = settings.FRONTEND_URL.rstrip("/")
    cta = f"{site}/?utm_source=lead&utm_campaign=meeting-cost#start"
    unsub = f"{settings.BACKEND_URL.rstrip('/')}/api/leads/unsubscribe?token={unsubscribe_token(lead_id)}"
    body = (
        tpl.h1("Your meeting cost report")
        + tpl.p(f"{int(m.people)} people, {int(m.minutes)} minutes, {m.per_week:g} times a week, at an average salary of {_money(m.salary)}.", muted=True)
        + tpl.big_number(_money(c["yearly"]), "per year")
        + tpl.details([
            ("Each meeting", _money(c["per_meeting"])),
            ("People-hours a year", f"{c['hours_year']:,.0f}"),
            ("Saved by cutting it to 30 minutes", _money(c["saved_at_30"]) if c["saved_at_30"] else "Already 30 minutes or less"),
        ])
        + tpl.h1("Five ways to cut the bill")
        + tpl.checklist([
            ("Default to 25 or 50 minutes", "Calendar apps can shorten meetings by default; the gap pays for the next one's prep.", cta),
            ("Invite deciders, send notes to everyone else", "Every extra attendee multiplies the cost above.", cta),
            ("Replace status meetings with a written update", "Most status syncs are a document that wanted to be read.", cta),
            ("Let people book one-on-ones when they need them", "A booking link beats a standing slot nobody uses.", cta),
            ("Stop the scheduling back-and-forth", "Each “what time works?” thread costs more time than the meeting it books.", cta),
        ])
        + tpl.buttons(tpl.button("Book meetings in one sentence, free", cta))
    )
    html = tpl.layout("cost", f"Your meeting costs {_money(c['yearly'])} a year.", body,
                      footer_note="You asked for this report on timeiq.app. We'll send the occasional scheduling tip; unsubscribe any time.")
    html = html.replace("</body>", f'<p style="margin:0 0 28px;text-align:center;font-family:{tpl.FONT};font-size:12px;line-height:18px;color:{tpl.MUTED};">'
                        f'<a href="{escape(unsub, quote=True)}" style="color:{tpl.MUTED};">Unsubscribe</a></p></body>')
    return {
        "from": FROM_EMAIL,
        "to": [to],
        "subject": f"Your meeting costs {_money(c['yearly'])} a year",
        "html": html,
        "headers": {"List-Unsubscribe": f"<{unsub}>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"},
    }


def _ip_hash(request: Request) -> str | None:
    ip = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip() or (request.client.host if request.client else "")
    return hashlib.sha256(f"{settings.CRON_SECRET}:{ip}".encode()).hexdigest() if ip else None


@router.post("/api/leads", status_code=202)
async def create_lead(body: LeadRequest, request: Request, db: AsyncSession = Depends(get_db)):
    email = body.email.strip().lower()
    ip = _ip_hash(request)
    # Requests sent at the same moment must count each other.
    await db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended('timeiq-leads', 0))"))
    since = datetime.now(timezone.utc) - timedelta(hours=1)
    recent = await db.scalar(
        select(func.count()).select_from(Lead).where(Lead.created_at >= since, (Lead.email == email) | (Lead.ip_hash == ip))
    )
    if recent and recent >= HOURLY_LIMIT:
        raise HTTPException(status_code=429, detail="Too many requests. Try again in an hour.")
    lead = Lead(id=uuid.uuid4(), email=email, source=body.source, data=body.meeting.model_dump(), ip_hash=ip)
    db.add(lead)
    await db.commit()
    _send(report_email(email, body.meeting, lead.id), "meeting cost report")
    return {"ok": True}


async def _lead(db: AsyncSession, token: str) -> Lead:
    lead_id = lead_id_from_token(token)
    lead = await db.get(Lead, lead_id) if lead_id else None
    if lead is None:
        raise HTTPException(status_code=400, detail="This unsubscribe link is invalid.")
    return lead


@router.get("/api/leads/unsubscribe", response_class=HTMLResponse)
async def unsubscribe_page(token: str = Query(..., max_length=200), db: AsyncSession = Depends(get_db)):
    await _lead(db, token)
    # Email scanners follow GET links. Only a POST changes anything.
    return HTMLResponse(
        '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">'
        "<title>Unsubscribe</title><body><h1>Unsubscribe from TimeIQ tips</h1>"
        '<form method="post"><input type="hidden" name="List-Unsubscribe" value="One-Click">'
        '<button type="submit">Unsubscribe</button></form></body></html>',
        headers={"Referrer-Policy": "no-referrer", "Cache-Control": "no-store"},
    )


@router.post("/api/leads/unsubscribe", response_class=HTMLResponse)
async def unsubscribe(request: Request, token: str = Query(..., max_length=200), db: AsyncSession = Depends(get_db)):
    raw = await request.body()
    if len(raw) > 1000 or parse_qs(raw.decode(errors="replace")).get("List-Unsubscribe") != ["One-Click"]:
        raise HTTPException(status_code=400, detail="Use the unsubscribe button in the email.")
    lead = await _lead(db, token)
    now = datetime.now(timezone.utc)
    for other in (await db.scalars(select(Lead).where(Lead.email == lead.email, Lead.unsubscribed_at.is_(None)))).all():
        other.unsubscribed_at = now
    await db.commit()
    return HTMLResponse("<p>You're unsubscribed. We won't email you again.</p>", headers={"Cache-Control": "no-store"})
