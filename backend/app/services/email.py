"""Transactional email: booking confirmations and cancellations, invoices,
welcome, and overdue reminders. All messages share the layout in
email_templates so they look like one product."""
from __future__ import annotations

import asyncio
import base64
import logging
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from html import escape as html_escape
from html.parser import HTMLParser
from zoneinfo import ZoneInfo

import resend

from app.services.invoicing import sender_of, split_emails

from app.config import settings
from app.models.booking import Booking
from app.models.event_type import EventType
from app.models.user import User
from app.services import email_templates as t
from app.services.availability import host_zone
from app.services.ics_generator import generate_booking_ics, ical_uid_for

logger = logging.getLogger(__name__)

FROM_EMAIL = "TimeIQ <bookings@timeiq.app>"
SENDER_ADDRESS = "bookings@timeiq.app"
MAKER_NAME = "Elon"
MAKER_ROLE = "Maker of TimeIQ"
MAKER_EMAIL = "simsketch@gmail.com"


def _init_resend() -> None:
    resend.api_key = settings.RESEND_API_KEY


def _site() -> str:
    return settings.FRONTEND_URL.rstrip("/")


def _zone(tz_name: str | None) -> ZoneInfo:
    """A stored zone that no longer loads (legacy data) falls back to UTC rather
    than failing the email, and with it the request."""
    try:
        return ZoneInfo(tz_name or "UTC")
    except Exception:
        return ZoneInfo("UTC")


def _format_datetime(dt, tz_name: str) -> str:
    local = dt.astimezone(_zone(tz_name))
    return local.strftime("%A, %B %d, %Y at %I:%M %p %Z")


def _format_time(dt, tz_name: str) -> str:
    local = dt.astimezone(_zone(tz_name))
    return local.strftime("%I:%M %p %Z")


def _when(starts_at: datetime, ends_at: datetime, tz_name: str) -> str:
    return f"{_format_datetime(starts_at, tz_name)} to {_format_time(ends_at, tz_name)}"

def _repeats(booking: Booking, tz_name: str) -> str:
    """For a week of a series: "Every Monday, 12 meetings, Nov 30 to Feb 15", plus skipped weeks."""
    series = getattr(booking, "series", None)
    if not series:
        return ""
    from app.services.booking_series import all_starts, live_starts
    zone = ZoneInfo(tz_name)
    weeks, live = all_starts(series), live_starts(series)
    day = lambda d: d.astimezone(zone).strftime("%b %-d")
    every = "Every" if series.interval_weeks == 1 else f"Every {series.interval_weeks} weeks on"
    text = f"{every} {weeks[0].astimezone(zone).strftime('%A')}, {series.count} meetings, {day(weeks[0])} to {day(weeks[-1])}"
    skipped = [day(w) for w in weeks if w not in live]
    return text + (f". Not on {', '.join(skipped)}" if skipped else "")


def _series_cancel_heading(booking: Booking, tz_name: str) -> str | None:
    series = getattr(booking, "series", None)
    if not series:
        return None
    from app.services.booking_series import live_starts
    if not live_starts(series) or series.ended_at:
        return "The weekly meeting was cancelled."
    return f"{_format_datetime(booking.starts_at, tz_name)} is cancelled. The rest of the weekly meeting stays on."



def _fmt_date(d: date) -> str:
    return d.strftime("%b %d, %Y")


class _TextExtractor(HTMLParser):
    """Plain-text rendering of our HTML mail: block tags become line breaks and
    links keep their URL, so text-only clients and spam filters see the same
    message."""

    _BLOCKS = {"p", "div", "tr", "br", "h1", "h2", "h3", "li", "table"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._href: str | None = None
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("style", "script", "head"):
            self._skip += 1
        elif tag in self._BLOCKS:
            self.parts.append("\n")
        elif tag == "td":
            self.parts.append(" ")
        elif tag == "a":
            self._href = dict(attrs).get("href")

    def handle_endtag(self, tag):
        if tag in ("style", "script", "head"):
            self._skip = max(0, self._skip - 1)
        elif tag in self._BLOCKS:
            self.parts.append("\n")
        elif tag == "a" and self._href:
            if self._href.startswith(("http://", "https://")):
                self.parts.append(f" ({self._href})")
            self._href = None

    def handle_data(self, data):
        if not self._skip:
            self.parts.append(data)


def html_to_text(html: str) -> str:
    parser = _TextExtractor()
    parser.feed(html)
    lines = [" ".join(line.split()) for line in "".join(parser.parts).splitlines()]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def with_text(payload: dict) -> dict:
    """Every message carries a plain-text part next to its HTML; HTML-only mail
    scores worse with Outlook.com and Gmail filters. Resend refuses a line break
    in a subject, which can hold a guest's name, so it becomes a space."""
    if payload.get("subject"):
        payload["subject"] = " ".join(payload["subject"].split())
    if payload.get("html") and not payload.get("text"):
        payload["text"] = html_to_text(payload["html"])
    return payload


def _send(payload: dict, what: str) -> None:
    """Send and log; booking/notification mail must never break the request."""
    try:
        resend.Emails.send(with_text(payload))
    except Exception as exc:
        logger.error("Failed to send %s: %s", what, exc)


# Retry delays after a failed send; past the last the message is dropped.
# They add up to under a day, inside Resend's 24-hour idempotency window.
OUTBOX_DELAYS = [timedelta(minutes=m) for m in (5, 15, 30, 60, 120, 240, 480)]


async def _send_durable(payload: dict, what: str, key: str) -> None:
    """Send mail the guest can't do without (their invite, their cancel and
    reschedule links). It never breaks the request either, but a failure is
    queued in the outbox, and retry_outbound_emails delivers it later under
    the same idempotency key."""
    payload = with_text(payload)
    try:
        await asyncio.to_thread(resend.Emails.send, payload, options={"idempotency_key": key})
        return
    except Exception as exc:
        logger.error("Failed to send %s, queueing a retry: %s", what, exc)
        error = f"{type(exc).__name__}: {exc}"[:500]
    from sqlalchemy.dialects.postgresql import insert as pg_insert

    from app.database import async_session
    from app.models.outbound_email import OutboundEmail

    now = datetime.now(timezone.utc)
    try:
        async with async_session() as db:
            await db.execute(
                pg_insert(OutboundEmail)
                .values(key=key, what=what, payload=payload, attempts=1, last_error=error,
                        created_at=now, next_attempt_at=now + OUTBOX_DELAYS[0])
                .on_conflict_do_nothing(index_elements=["key"])
            )
            await db.commit()
    except Exception:
        logger.exception("Could not queue %s for retry", what)


async def retry_outbound_emails(limit: int = 50) -> dict[str, int]:
    """Retry due outbox messages (cron). Delivered ones leave the outbox."""
    from sqlalchemy import delete, select

    from app.database import async_session
    from app.models.outbound_email import OutboundEmail

    _init_resend()
    now = datetime.now(timezone.utc)
    sent = failed = 0
    async with async_session() as db:
        due = (await db.execute(
            select(OutboundEmail)
            .where(OutboundEmail.next_attempt_at <= now)
            .order_by(OutboundEmail.next_attempt_at)
            .limit(limit)
            .with_for_update(skip_locked=True)
        )).scalars().all()
        for message in due:
            try:
                await asyncio.to_thread(resend.Emails.send, message.payload, options={"idempotency_key": message.key})
            except Exception as exc:
                failed += 1
                message.last_error = f"{type(exc).__name__}: {exc}"[:500]
                if message.attempts >= len(OUTBOX_DELAYS):
                    logger.error("Giving up on %s (%s) after %d attempts", message.what, message.key, message.attempts)
                    await db.delete(message)
                else:
                    message.next_attempt_at = now + OUTBOX_DELAYS[message.attempts]
                    message.attempts += 1
                continue
            sent += 1
            await db.execute(delete(OutboundEmail).where(OutboundEmail.key == message.key))
        await db.commit()
    return {"sent": sent, "failed": failed}


def _white_label(host) -> bool:
    return bool(getattr(host, "booking_white_label", False))


def _host_display(host, name: str | None = None) -> str:
    """The host's name (or the given name) made safe for an RFC 5322 display name."""
    def clean(raw: str | None) -> str:
        return " ".join(re.sub(r'[\r\n<>"\\]', " ", raw or "").split())[:60].strip()
    return clean(name) or clean(host.name) or clean((host.email or "").split("@")[0]) or "TimeIQ"


def guest_from(host, name: str | None = None) -> str:
    """From header for mail a host's guests or clients receive; name overrides the host's (invoices)."""
    name = _host_display(host, name)
    if re.search(r'[()<>\[\]:;@,.]', name):
        name = f'"{name}"'
    return f"{name} <{SENDER_ADDRESS}>" if _white_label(host) else f"{name} via TimeIQ <{SENDER_ADDRESS}>"


def guest_brand(host) -> t.Brand | None:
    """White-label hosts' guests see the host's brand in place of TimeIQ's."""
    if not _white_label(host):
        return None
    logo = getattr(host, "booking_logo", None)
    # shortcut: logos are stored as data: URLs, which mail clients block, so this is
    # always the name today; serve logos at an https URL to show them in email.
    return t.Brand(_host_display(host), logo if logo and logo.startswith("https://") else None)


def _location_row(event_type: EventType) -> tuple[str, str]:
    loc = event_type.location or ""
    if not loc:
        return ("Location", "")
    if loc.startswith(("http://", "https://")):
        return ("Location", f'<a href="{html_escape(loc, quote=True)}" style="color:{t.ACCENT};">{html_escape(loc)}</a>')
    return ("Location", html_escape(loc))


def _invite_method(booking: Booking, method: str) -> str:
    """A week of a series always carries the series' repeating invite: cancelling one
    week re-sends it with that date removed, and it's only a CANCEL once no week is left."""
    if getattr(booking, "series", None):
        from app.services.booking_series import live_starts
        return "REQUEST" if live_starts(booking.series) else "CANCEL"
    return method


def _minutes(booking) -> int:
    """The booked length, which can differ from the event type's."""
    return int((booking.ends_at - booking.starts_at).total_seconds() // 60)


def _name(booking, event_type) -> str:
    """The meeting's name: what the host called it, else its event type's."""
    return getattr(booking, "title", None) or event_type.name


def _ics(booking: Booking, event_type: EventType, host: User, summary: str, method: str = "REQUEST") -> str:
    """The booking's invite. Its UID is shared across the reschedule chain and
    its SEQUENCE grows with each change, so calendars update or (CANCEL) remove
    the one event instead of keeping a stale copy. A week of a series sends the
    series' invite instead (see _invite_method)."""
    series = getattr(booking, "series", None)
    if series:
        return generate_booking_ics(
            booking_id=booking.id,
            summary=summary,
            description=f"Weekly meeting with {host.name or host.email}\nEvent: {_name(booking, event_type)}",
            starts_at=series.first_starts_at,
            ends_at=series.first_starts_at + timedelta(minutes=series.duration_minutes),
            host_name=host.name,
            host_email=host.email,
            visitor_name=booking.visitor_name,
            visitor_email=booking.visitor_email,
            location=event_type.location,
            uid=series.ical_uid,
            sequence=series.ical_sequence or 0,
            method=_invite_method(booking, method),
            guest_emails=list(booking.guest_emails or []),
            repeat={"zone": series.timezone, "interval": series.interval_weeks, "count": series.count, "exdates": series.exdates},
        )
    return generate_booking_ics(
        booking_id=booking.id,
        summary=summary,
        description=(
            f"Booking with {host.name or host.email}\n"
            f"Event: {_name(booking, event_type)}\n"
            f"Duration: {_minutes(booking)} minutes"
        ),
        starts_at=booking.starts_at,
        ends_at=booking.ends_at,
        host_name=host.name,
        host_email=host.email,
        visitor_name=booking.visitor_name,
        visitor_email=booking.visitor_email,
        location=event_type.location,
        uid=ical_uid_for(booking),
        sequence=booking.ical_sequence or 0,
        method=method,
        guest_emails=list(getattr(booking, "guest_emails", None) or []),
        zone=host_zone(host),
    )


def _cc_guests(booking: Booking) -> dict:
    guests = [e for e in (getattr(booking, "guest_emails", None) or []) if e.lower() != booking.visitor_email.lower()]
    return {"cc": guests} if guests else {}


def _invite(booking: Booking, event_type: EventType, host: User, summary: str, method: str = "REQUEST") -> dict:
    method = _invite_method(booking, method)
    return {
        "filename": "cancel.ics" if method == "CANCEL" else "invite.ics",
        "content": _ics(booking, event_type, host, summary, method),
        "content_type": f"text/calendar; method={method}",
    }


# ---------------------------------------------------------------------------
# Bookings
# ---------------------------------------------------------------------------


def _payment_copy(booking: Booking, *, cancelled: bool = False, for_host: bool = False) -> str:
    if getattr(booking, "price_cents", None) is None:
        return ""
    if cancelled:
        refund_status = getattr(booking, "refund_status", None)
        if refund_status == "succeeded":
            return t.p("A full refund was issued to the original payment method.")
        if refund_status in ("pending", "requires_action"):
            return t.p("A full refund was requested. Stripe is processing it.")
        if refund_status == "disputed":
            return t.p("This payment is disputed with the card issuer, so it can't be refunded here. The issuer decides who keeps the money.")
        if refund_status in ("failed", "canceled"):
            amount = f"{booking.currency.upper()} {booking.price_cents / 100:,.2f}"
            return t.p(
                f"The refund of {amount} did not go through, and {booking.visitor_name} has been told to contact you. "
                "Refund the payment in your Stripe Dashboard, or pay them back another way."
                if for_host else
                f"Your refund of {amount} did not go through. Contact the host to get your money back: replying to this email reaches them."
            )
        return t.p("This guest cancellation was within 24 hours of the start, so the payment will not be refunded.")
    from app.services.booking_payments import REFUND_POLICY
    amount = f"{booking.currency.upper()} {booking.price_cents / 100:,.2f}"
    return t.p(f"Paid: {amount}.") + t.p(REFUND_POLICY, muted=True)


def render_booking_confirmation_visitor(booking: Booking, event_type: EventType, host: User) -> str:
    host_name = host.name or host.email
    tz = booking.timezone or "UTC"
    cancel_url, reschedule_url = booking_links(booking)
    body = (
        t.h1(f"You're booked with {host_name}.")
        + t.p("A calendar invite is attached. Open it to add this to your calendar.", muted=True)
        + t.details(
            [
                ("Event", html_escape(_name(booking, event_type))),
                ("When", html_escape(_when(booking.starts_at, booking.ends_at, tz))),
                ("Repeats", html_escape(_repeats(booking, tz))),
                ("Duration", f"{_minutes(booking)} minutes"),
                _location_row(event_type),
            ],
            rows_html=True,
        )
        + _payment_copy(booking)
        + (t.buttons(t.button("Move the first week", reschedule_url, secondary=True), t.button("Cancel the first week", cancel_url, secondary=True))
           if getattr(booking, "series", None) else
           t.buttons(t.button("Reschedule", reschedule_url, secondary=True), t.button("Cancel booking", cancel_url, secondary=True)))
        + t.p(
            "Reply to this email to reschedule or cancel."
            if _white_label(host)
            else "Reply to this email to ask TimeIQ to reschedule or cancel your booking.",
            muted=True,
        )
    )
    return t.layout("confirmed", f"Confirmed with {host_name}: {_format_datetime(booking.starts_at, tz)}", body, brand=guest_brand(host))


def booking_links(booking: Booking) -> tuple[str, str]:
    base = f"{_site()}/bookings/{booking.id}"
    return (f"{base}/cancel?token={booking.cancel_token}", f"{base}/reschedule?token={booking.cancel_token}")


def render_booking_reminder(booking: Booking, event_type: EventType, host: User, recipient: str) -> str:
    is_host = recipient == "host"
    tz = host.timezone if is_host else booking.timezone
    other = booking.visitor_name if is_host else (host.name or host.email)
    cancel_url, reschedule_url = booking_links(booking)
    from app.services.booking_payments import guest_can_move

    links = []
    if is_host and getattr(booking, "price_cents", None) is not None:
        # The guest's links follow the guest's refund terms; a host cancels from Bookings, with a full refund.
        links.append(t.button("Open the booking", f"{_site()}/bookings?booking={booking.id}", secondary=True))
    else:
        if getattr(booking, "price_cents", None) is None or guest_can_move(booking):
            links.append(t.button("Reschedule", reschedule_url, secondary=True))
        links.append(t.button("Cancel booking", cancel_url, secondary=True))
    body = (
        t.h1(f"Your meeting with {other} is coming up.")
        + t.details([
            ("Event", html_escape(_name(booking, event_type))),
            ("When", html_escape(_when(booking.starts_at, booking.ends_at, tz or "UTC"))),
            _location_row(event_type),
        ], rows_html=True)
        + t.buttons(*links)
    )
    return t.layout("reminder", f"Reminder: {_name(booking, event_type)} with {other}", body, brand=None if is_host else guest_brand(host))


async def send_booking_reminder(booking: Booking, event_type: EventType, host: User, minutes: int, recipient: str) -> None:
    """Let failures reach the cron so it only records successful deliveries.
    A stable provider key also covers a send followed by a failed DB commit."""
    _init_resend()
    is_host = recipient == "host"
    payload = {
        "from": FROM_EMAIL if is_host else guest_from(host),
        "to": [host.email if is_host else booking.visitor_email],
        "reply_to": booking.visitor_email if is_host else host.email,
        "subject": f"Reminder: {_name(booking, event_type)} with {booking.visitor_name if is_host else (host.name or host.email)}",
        "html": render_booking_reminder(booking, event_type, host, recipient),
    }
    await asyncio.to_thread(resend.Emails.send, with_text(payload), options={
        "idempotency_key": f"booking-reminder/{booking.id}/{minutes}/{recipient}",
    })


def render_booking_confirmation_host(booking: Booking, event_type: EventType, host: User, by_host: bool = False) -> str:
    tz = host.timezone or "UTC"
    rows = [
        ("Guest", f"{html_escape(booking.visitor_name)}<br><span style=\"color:{t.MUTED};\">{html_escape(booking.visitor_email)}</span>"),
        ("When", html_escape(_when(booking.starts_at, booking.ends_at, tz))),
        ("Repeats", html_escape(_repeats(booking, tz))),
        ("Event", html_escape(_name(booking, event_type))),
        ("Phone", html_escape(booking.visitor_phone or "")),
        ("Company", html_escape(booking.visitor_company or "")),
        ("Link", f'<a href="{html_escape(booking.visitor_url, quote=True)}" style="color:{t.ACCENT};">{html_escape(booking.visitor_url)}</a>' if booking.visitor_url else ""),
        ("Notes", html_escape(booking.visitor_notes or "")),
    ]
    # by_host: the host booked it themselves (dashboard or assistant), so the guest didn't "book" anything.
    headline = (
        f"You booked {_name(booking, event_type)} with {booking.visitor_name}" if by_host
        else f"{booking.visitor_name} booked {_name(booking, event_type)}"
    )
    body = (
        t.h1(f"{headline}.")
        + t.p("It's on your calendar; the invite is attached.", muted=True)
        + t.details(rows, rows_html=True)
        + _payment_copy(booking)
        + t.buttons(t.button("View bookings", f"{_site()}/bookings"))
        + t.p("Reply to ask TimeIQ to reschedule or cancel this booking.", muted=True)
    )
    return t.layout("new-booking", headline, body)


async def send_booking_confirmation(booking: Booking, event_type: EventType, host: User, by_host: bool = False) -> None:
    """Confirmation to the visitor and a heads-up to the host, each in their own timezone."""
    _init_resend()
    host_name = host.name or host.email
    from app.services.booking_agent import confirmation_id, reply_address
    version = f"{booking.id}/{booking.ical_sequence or 0}"
    await _send_durable(
        {
            "from": guest_from(host),
            "to": [booking.visitor_email],
            **_cc_guests(booking),
            "reply_to": reply_address(booking),
            "headers": {"Message-ID": confirmation_id(booking, "guest")},
            "subject": f"Confirmed: {_name(booking, event_type)} with {host_name}",
            "html": render_booking_confirmation_visitor(booking, event_type, host),
            "attachments": [_invite(booking, event_type, host, getattr(booking, "title", None) or f"{host_name} 1:1")],
        },
        "visitor confirmation",
        f"booking-confirm/{version}/guest",
    )
    await _send_durable(
        {
            "from": FROM_EMAIL,
            "to": [host.email],
            "reply_to": reply_address(booking),
            "headers": {"Message-ID": confirmation_id(booking, "host")},
            "subject": f"Booked: {_name(booking, event_type)} with {booking.visitor_name}" if by_host
            else f"New booking: {booking.visitor_name}, {_name(booking, event_type)}",
            "html": render_booking_confirmation_host(booking, event_type, host, by_host),
            "attachments": [_invite(booking, event_type, host, getattr(booking, "title", None) or f"{booking.visitor_name} 1:1")],
        },
        "host confirmation",
        f"booking-confirm/{version}/host",
    )


def render_cancellation_visitor(booking: Booking, event_type: EventType, host: User) -> str:
    host_name = host.name or host.email
    tz = booking.timezone or "UTC"
    rebook_url = f"{_site()}/book/{host.username}/{event_type.slug}"
    body = (
        t.h1(_series_cancel_heading(booking, tz) or "This booking was cancelled.")
        + t.details(
            [
                ("Event", _name(booking, event_type)),
                ("With", host_name),
                ("Was", _format_datetime(booking.starts_at, tz)),
            ]
        )
        + _payment_copy(booking, cancelled=True)
        + t.p(f"If you still want to meet, {host_name}'s calendar is open.", muted=True)
        + t.buttons(t.button("Book another time", rebook_url))
    )
    return t.layout("cancelled", f"Cancelled: {_name(booking, event_type)} with {host_name}", body, brand=guest_brand(host))


def render_cancellation_host(booking: Booking, event_type: EventType, host: User) -> str:
    tz = host.timezone or "UTC"
    body = (
        t.h1(_series_cancel_heading(booking, tz) or f"{booking.visitor_name} cancelled.")
        + t.details(
            [
                ("Guest", f"{booking.visitor_name} ({booking.visitor_email})"),
                ("Event", _name(booking, event_type)),
                ("Was", _format_datetime(booking.starts_at, tz)),
            ]
        )
        + _payment_copy(booking, cancelled=True, for_host=True)
        + t.p("The slot is open again on your booking page.", muted=True)
        + t.buttons(t.button("View bookings", f"{_site()}/bookings", secondary=True))
    )
    return t.layout("cancelled", f"{booking.visitor_name} cancelled {_name(booking, event_type)}", body)


async def send_cancellation_notice(booking: Booking, event_type: EventType, host: User) -> None:
    """Both sides get a METHOD:CANCEL for the booking's invite, so it leaves
    their calendars. The caller bumps booking.ical_sequence first."""
    _init_resend()
    host_name = host.name or host.email
    version = f"{booking.id}/{booking.ical_sequence or 0}"
    await _send_durable(
        {
            "from": guest_from(host),
            "to": [booking.visitor_email],
            **_cc_guests(booking),
            "reply_to": host.email,
            "subject": f"Cancelled: {_name(booking, event_type)} with {host_name}",
            "html": render_cancellation_visitor(booking, event_type, host),
            "attachments": [_invite(booking, event_type, host, getattr(booking, "title", None) or f"{host_name} 1:1", "CANCEL")],
        },
        "visitor cancellation",
        f"booking-cancel/{version}/guest",
    )
    await _send_durable(
        {
            "from": FROM_EMAIL,
            "to": [host.email],
            "reply_to": booking.visitor_email,
            "subject": f"Cancelled: {booking.visitor_name}, {_name(booking, event_type)}",
            "html": render_cancellation_host(booking, event_type, host),
            "attachments": [_invite(booking, event_type, host, getattr(booking, "title", None) or f"{booking.visitor_name} 1:1", "CANCEL")],
        },
        "host cancellation",
        f"booking-cancel/{version}/host",
    )


def _answer_subject(reply: dict) -> str:
    return "New time suggested" if reply["proposed"] else "Declined"


def _answer_html(meeting, title: str, host: User, name: str, who: str, reply: dict, next_step: str, button: str) -> str:
    """A guest declined the invite, or answered it with another time (Propose New Time)."""
    zone = host.timezone or "UTC"
    proposed = reply["proposed"]
    did = "suggested a new time for" if proposed else "declined"
    body = (
        t.h1(f"{name} suggested a new time." if proposed else f"{name} declined your invite.")
        + t.p(f"The meeting is still booked and the time is still held. {next_step}", muted=True)
        + t.details([
            ("Event", title),
            *([("Suggested time", _when(*proposed, zone))] if proposed else []),
            ("Booked for" if proposed else "When", _when(meeting.starts_at, meeting.ends_at, zone)),
            ("Suggested by" if proposed else "Declined by", who),
        ])
        + t.buttons(button)
    )
    return t.layout("proposed" if proposed else "declined", f"{name} {did} {title}", body)


async def send_answer_notice(booking: Booking, event_type: EventType, host: User, who: str, reply: dict) -> None:
    name = booking.visitor_name if who == booking.visitor_email.lower() else who
    _init_resend()
    await _send_durable(
        {
            "from": FROM_EMAIL,
            "to": [host.email],
            "reply_to": who,
            "subject": f"{_answer_subject(reply)}: {_name(booking, event_type)} with {booking.visitor_name}",
            "html": _answer_html(booking, _name(booking, event_type), host, name, who, reply, "Move it or cancel it from Bookings.",
                                 t.button("View bookings", f"{_site()}/bookings?booking={booking.id}")),
        },
        "invite answer notice",
        f"booking-declined/{booking.id}/{who}/{int(reply['at'].timestamp())}",
    )


# ---------------------------------------------------------------------------
# Invoices
# ---------------------------------------------------------------------------


def _uses_shared_agent(detail: dict) -> bool:
    from app.services.email_import import has_agent_recipient
    from app.services.meeting_agent import _addresses, _header

    people = _addresses(_header(detail, "to"), _header(detail, "cc"))
    return has_agent_recipient([*(detail.get("received_for") or []), *(e for _, e in people)])


def send_booking_agent_note(booking, owner, sender: str, detail: dict, text: str, *, message_id=None, options=None) -> None:
    from app.services.booking_agent import reply_address
    from app.services.email_import import agent_address
    from app.services.meeting_agent import thread_refs

    _init_resend()
    refs = [ref for ref in dict.fromkeys([*(booking.email_thread_ids or []), *thread_refs(detail)]) if ref != message_id][-12:]
    headers = {"References": " ".join(refs)} if refs else {}
    target = detail.get("message_id")
    if target:
        headers["In-Reply-To"] = target
    if message_id:
        headers["Message-ID"] = message_id
    paragraphs = [html_escape(text)]
    if options:
        items = "".join(f"<li>{html_escape(_local(s, owner.timezone))}</li>" for s in options)
        paragraphs += [f"<ol>{items}</ol>", "Reply with the number of the time you want to book."]
    _send({
        "from": FROM_EMAIL, "to": list(dict.fromkeys([owner.email, booking.visitor_email])) if options else [sender],
        "reply_to": [reply_address(booking), agent_address()] if _uses_shared_agent(detail) else reply_address(booking),
        "subject": _re(detail.get("subject") or "Your booking"),
        "headers": headers, "html": _agent_html(paragraphs, "TimeIQ scheduling assistant"),
    }, "booking agent reply")


def send_booking_agent_offer(booking, owner, detail, options, message_id) -> None:
    send_booking_agent_note(booking, owner, owner.email, detail,
        "Here are open times for your booking. The current booking stays in place until you choose one.",
        message_id=message_id, options=options)


def send_booking_clarification(owner, sender, detail, intent, *, message_id) -> None:
    from app.services.email_import import address_for, agent_address

    _init_resend()
    _send({
        "from": FROM_EMAIL, "to": [sender], "reply_to": [agent_address() if _uses_shared_agent(detail) else address_for(owner), owner.email],
        "subject": _re(f"{intent.capitalize()} a booking"),
        "headers": {"Message-ID": message_id, **({"In-Reply-To": detail["message_id"]} if detail.get("message_id") else {})},
        "html": _agent_html(["Which booking would you like to change? Please include the guest and current date."],
                             "TimeIQ scheduling assistant"),
    }, "booking clarification")


def render_invoice(
    invoice,
    sender: User,
    hosted_url: str,
    reminder_days: int | None = None,
    copy_sent_to: list[str] | None = None,
) -> str:
    from app.services.invoice_pdf import fmt_money

    sender_name = sender_of(invoice, sender)
    greeting = invoice.client_contact_name or invoice.client_name
    amount = fmt_money(invoice.subtotal, invoice.currency)
    if copy_sent_to is not None:
        to = ", ".join(copy_sent_to) or "your client"
        sent = f" on {_fmt_date(invoice.sent_at)}" if getattr(invoice, "sent_at", None) else ""
        headline = f"Your copy of invoice {invoice.number}"
        lede = f"This is a copy of the invoice sent to {invoice.client_name} ({to}){sent}. The PDF they received is attached."
        hero = "invoice"
    elif reminder_days is None:
        headline = f"Invoice {invoice.number} from {sender_name}"
        lede = f"Hi {greeting}, here's the invoice for {_fmt_date(invoice.period_start)} to {_fmt_date(invoice.period_end)}. The PDF is attached, and the online copy is always current."
        hero = "invoice"
    else:
        headline = f"Invoice {invoice.number} is {reminder_days} day{'s' if reminder_days != 1 else ''} past due"
        lede = f"Hi {greeting}, a friendly nudge on invoice {invoice.number}. If it's already on its way, thank you, and feel free to ignore this."
        hero = "invoice-reminder"
    body = (
        t.h1(headline)
        + t.p(lede)
        + t.big_number(amount, f"Due {_fmt_date(invoice.due_date)}")
        + t.details(
            [
                ("Invoice", invoice.number),
                ("Period", f"{_fmt_date(invoice.period_start)} to {_fmt_date(invoice.period_end)}"),
                ("Issued", _fmt_date(invoice.issue_date)),
                ("Due", _fmt_date(invoice.due_date)),
            ]
        )
        + t.buttons(t.button("View invoice online", hosted_url))
        + (
            t.p("Questions? Just reply to this email.", muted=True)
            if copy_sent_to is None
            else ""
        )
        + t.signoff(sender_name, sender.email)
    )
    brand = guest_brand(sender) if copy_sent_to is None else None
    return t.layout(hero, f"{headline}: {amount} due {_fmt_date(invoice.due_date)}", body, brand=brand)


def send_invoice(
    invoice,
    pdf_bytes: bytes,
    sender: User,
    hosted_url: str,
    reminder_days: int | None = None,
    recipients: list[str] | None = None,
    copy_sender: bool = False,
) -> None:
    """Email an invoice PDF to the client, one message with every recipient on To
    so they can reply-all. Defaults to all of the invoice's billing addresses.
    copy_sender BCCs the sender, so their copy is exactly what the client got.
    Raises RuntimeError on failure so the API can report it, unlike booking mail
    which is best-effort."""
    _init_resend()
    sender_name = sender_of(invoice, sender)
    subject = (
        f"Invoice {invoice.number} from {sender_name}"
        if reminder_days is None
        else f"Reminder: invoice {invoice.number} from {sender_name} is past due"
    )
    try:
        resend.Emails.send(with_text(
            {
                "from": guest_from(sender, sender_name),
                "to": recipients or split_emails(invoice.client_billing_email),
                **({"bcc": [sender.email]} if copy_sender else {}),
                "reply_to": sender.email,
                "subject": subject,
                "html": render_invoice(invoice, sender, hosted_url, reminder_days),
                "attachments": [
                    {
                        "filename": f"{invoice.number}.pdf",
                        "content": base64.b64encode(pdf_bytes).decode("ascii"),
                        "content_type": "application/pdf",
                    }
                ],
            }
        ))
    except Exception as exc:
        logger.error("Failed to send invoice %s: %s", invoice.number, exc)
        raise RuntimeError("Failed to send invoice email") from exc


def send_invoice_copy(invoice, pdf_bytes: bytes, sender: User, hosted_url: str) -> None:
    """Email the sender their own copy of an invoice that has already gone out."""
    _init_resend()
    try:
        resend.Emails.send(with_text(
            {
                "from": FROM_EMAIL,
                "to": [sender.email],
                "subject": f"Your copy: invoice {invoice.number} to {invoice.client_name}",
                "html": render_invoice(
                    invoice,
                    sender,
                    hosted_url,
                    copy_sent_to=split_emails(invoice.client_billing_email),
                ),
                "attachments": [
                    {
                        "filename": f"{invoice.number}.pdf",
                        "content": base64.b64encode(pdf_bytes).decode("ascii"),
                        "content_type": "application/pdf",
                    }
                ],
            }
        ))
    except Exception as exc:
        logger.error("Failed to send copy of invoice %s: %s", invoice.number, exc)
        raise RuntimeError("Failed to send your copy") from exc


def _totals(invoices: list) -> str:
    """Currencies can't be added together: one total per currency."""
    from app.services.invoice_pdf import fmt_money

    totals: dict[str, Decimal] = {}
    for inv in invoices:
        totals[inv.currency] = totals.get(inv.currency, Decimal("0")) + Decimal(inv.subtotal or 0)
    return " + ".join(fmt_money(amount, currency) for currency, amount in totals.items()) or fmt_money(Decimal("0"), "USD")


def render_overdue_digest(user: User, invoices: list, today: date) -> str:
    from app.services.invoice_pdf import fmt_money

    rows = []
    for inv in invoices:
        days = (today - inv.due_date).days
        rows.append(
            (
                inv.number,
                f'{html_escape(inv.client_name)} · {html_escape(fmt_money(inv.subtotal, inv.currency))} · '
                f'<span style="color:{t.INK};font-weight:700;">{days} day{"s" if days != 1 else ""} overdue</span> · '
                f'<a href="{_site()}/invoices/{inv.id}" style="color:{t.ACCENT};">Open</a>',
            )
        )
    total = _totals(invoices)
    body = (
        t.h1(f"{len(invoices)} invoice{'s' if len(invoices) != 1 else ''} past due")
        + t.p("These were sent but haven't been marked paid. Open one to send a reminder or mark it paid.", muted=True)
        + t.big_number(total, "outstanding")
        + t.details(rows, rows_html=True)
        + t.buttons(t.button("View invoices", f"{_site()}/invoices"))
    )
    return t.layout("overdue", f"{len(invoices)} overdue invoice(s), {total} outstanding", body)


def send_overdue_digest(user: User, invoices: list, today: date) -> None:
    _init_resend()
    _send(
        {
            "from": FROM_EMAIL,
            "to": [user.email],
            "subject": f"{len(invoices)} invoice{'s' if len(invoices) != 1 else ''} past due",
            "html": render_overdue_digest(user, invoices, today),
        },
        "overdue digest",
    )


# ---------------------------------------------------------------------------
# Calendar stopped syncing
# ---------------------------------------------------------------------------

FIX_STEPS = {
    "google": (
        "Google access to this calendar expired or was withdrawn. Open Calendars in TimeIQ and connect Google again "
        "with the same account; that repairs this calendar."
    ),
    "microsoft": (
        "Outlook access to this calendar expired or was withdrawn. Open Calendars in TimeIQ and connect Outlook again "
        "with the same account; that repairs this calendar."
    ),
    "ics_url": (
        "Get a fresh link and paste it into TimeIQ with Replace link. "
        "Outlook: Settings, Calendar, Shared calendars, Publish a calendar, then copy the ICS link. "
        "iCloud: in the Calendar app, share the calendar as a Public Calendar and copy the link. "
        "Google: Settings, your calendar, Integrate calendar, then copy the secret address in iCal format."
    ),
}


def render_calendar_broken(user: User, source) -> str:
    since = source.failing_since or source.last_sync_attempt_at
    tz = user.timezone or "America/New_York"
    rows = [("Calendar", source.name), ("Problem", source.last_sync_error or "Unknown error")]
    if source.last_synced_at:
        rows.append(("Last good sync", _format_datetime(source.last_synced_at, tz)))
    body = (
        t.h1(f"{source.name} stopped syncing")
        + t.p(
            f"TimeIQ hasn't been able to read this calendar since {_format_datetime(since, tz)}. "
            "Until it's fixed, new events on it won't block time on your booking page, so clients could book over them."
        )
        + t.details(rows)
        + t.p(FIX_STEPS.get(source.type, FIX_STEPS["ics_url"]))
        + t.buttons(t.button("Fix it in TimeIQ", f"{_site()}/calendars"))
        + t.p("TimeIQ will keep checking once a day and stop warning you as soon as it syncs again.", muted=True)
    )
    return t.layout("calendar", f"{source.name} stopped syncing with TimeIQ", body)


def send_calendar_broken(user: User, source) -> None:
    if not user.email:
        return
    _init_resend()
    _send(
        {
            "from": FROM_EMAIL,
            "to": [user.email],
            "subject": f"Your {source.name} calendar stopped syncing",
            "html": render_calendar_broken(user, source),
        },
        "calendar broken notice",
    )


# ---------------------------------------------------------------------------
# Emailed schedules
# ---------------------------------------------------------------------------

REPLY_EVENT_LIMIT = 40


def _event_line(row: dict, tz_name: str) -> tuple[str, str]:
    tz = _zone(tz_name)
    start = row["starts_at"].astimezone(tz)
    day = start.strftime("%a %b %-d")
    title = row["title"] or "Busy"  # an .ics event without a SUMMARY; calendars show it as Busy too
    if row.get("is_all_day"):
        return day, f"{title} (all day)"
    end = row["ends_at"].astimezone(tz)
    span = f"{start.strftime('%-I:%M %p')}–{end.strftime('%-I:%M %p')}".replace(":00 ", " ")
    return day, f"{title}, {span}"


def render_schedule_import(user: User, record, rows: list[dict], schedule_name: str | None) -> tuple[str, str]:
    """(subject, html) for the reply to an emailed schedule."""
    tz = user.timezone or "America/New_York"
    what = schedule_name or record.subject or "your email"
    if record.status == "imported":
        rows = sorted(rows, key=lambda r: r["starts_at"])
        shown = rows[:REPLY_EVENT_LIMIT]
        subject = f"Added {len(rows)} event{'s' if len(rows) != 1 else ''} from {what}"
        body = (
            t.h1(subject)
            + t.p(
                f"They're on your TimeIQ calendar now, in {_zone(tz).key.replace('_', ' ')} time, so nobody can book over them. "
                "They also show up in your TimeIQ calendar feed on your phone."
            )
            + t.details([_event_line(r, tz) for r in shown])
            + (t.p(f"…and {len(rows) - len(shown)} more.", muted=True) if len(rows) > len(shown) else "")
            + t.buttons(
                t.button("See your calendars", f"{_site()}/calendars"),
                t.button("Undo this import", f"{_site()}/imports/undo?token={record.undo_token}", secondary=True),
            )
            + t.p("Something wrong? Undo it, then forward the schedule again with a note about what to fix.", muted=True)
        )
        return subject, t.layout("schedule", subject, body)
    if record.status == "rejected":
        subject = "We couldn't add that schedule"
        message = record.error or "That email couldn't be imported."
    elif record.status == "empty":
        subject = "We didn't find a schedule in that email"
        message = (
            "TimeIQ couldn't find any dates and times in it. Forward the email with the schedule in it, or attach "
            "the PDF, a screenshot or an .ics file."
        )
    else:
        subject = "Something went wrong adding that schedule"
        message = "TimeIQ hit an error reading it. Please try again in a few minutes; nothing was added."
    body = t.h1(subject) + t.p(message) + t.buttons(t.button("Open TimeIQ", f"{_site()}/calendars"))
    return subject, t.layout("schedule", subject, body)


def send_schedule_import_reply(user: User, record, rows: list[dict], schedule_name: str | None, to: list[str]) -> None:
    if not to:
        return
    _init_resend()
    subject, html = render_schedule_import(user, record, rows, schedule_name)
    payload = {"from": FROM_EMAIL, "to": to, "subject": subject, "html": html}
    from app.services.email_import import agent_address

    if getattr(record, "inbound_address", None) == agent_address():
        payload["reply_to"] = agent_address()
    _send(payload, "schedule import reply")


# ---------------------------------------------------------------------------
# Welcome
# ---------------------------------------------------------------------------


def render_welcome(user: User) -> str:
    first = (user.name or "").split(" ")[0] or "there"
    site = _site()
    body = (
        t.h1(f"Welcome, {first}.")
        + t.p("TimeIQ puts every calendar behind one booking link and adds the schedules you forward it. Three quick steps and you're set.")
        + t.checklist(
            [
                ("Connect your calendar", "Google, Outlook or an iCloud link, so people only book times you're truly free.", f"{site}/calendars"),
                ("Share your booking link", f"Your page is live at {site}/book/{user.username}. Send it to anyone, or put it in your email signature.", f"{site}/event-types"),
                ("Forward a schedule", "Send TimeIQ the next practice schedule or team email and the events land on your calendar.", f"{site}/dashboard"),
            ]
        )
        + t.buttons(t.button("Open your workspace", f"{site}/dashboard"))
        + t.p("I read every reply. If anything is confusing or missing, tell me and I'll fix it.")
        + t.signoff(MAKER_NAME, MAKER_ROLE)
    )
    return t.layout("welcome", "Three quick steps to your first booking", body)


def send_welcome(user: User) -> None:
    if not user.email:
        return
    _init_resend()
    _send(
        {
            "from": f"{MAKER_NAME} at TimeIQ <bookings@timeiq.app>",
            "to": [user.email],
            "reply_to": MAKER_EMAIL,
            "subject": "Welcome to TimeIQ",
            "html": render_welcome(user),
        },
        "welcome",
    )


def render_connect_nudge(user: User, second: bool = False) -> str:
    first = (user.name or "").split(" ")[0] or "there"
    site = _site()
    body = (
        t.h1(f"Still one step left, {first}." if second else f"One step left, {first}.")
        + t.p("Your booking link is live, but TimeIQ can't see your calendar yet, so it can't tell when you're busy. Connect Google, Outlook or an iCloud link and people only book times you're truly free.")
        + t.buttons(t.button("Connect your calendar", f"{site}/calendars"))
        + t.p("With Google, the permission screen has a box for your calendar that starts unticked. Tick it, or TimeIQ gets no calendar to read.")
        + t.p("It's read-only and takes a minute. Reply to this email if anything gets in the way and I'll help.")
        + t.signoff(MAKER_NAME, MAKER_ROLE)
    )
    return t.layout("setup", "Connect your calendar so people only book when you're free", body)


async def send_connect_nudges(now: datetime | None = None) -> dict[str, int]:
    """Hourly: accounts with no calendar get a nudge 24 to 25 hours after sign-up and a last one at 72 to 73.
    The one-hour windows mean each account is picked once per nudge; the idempotency keys cover retries."""
    from sqlalchemy import exists, select

    from app.database import async_session
    from app.models.calendar_source import CONNECTED_SOURCE_TYPES, CalendarSource

    now = now or datetime.now(timezone.utc)
    sent = 0
    _init_resend()
    for hours, key, subject in (
        (24, "connect-nudge", "Connect your calendar to finish setting up TimeIQ"),
        (72, "connect-nudge-2", "Your TimeIQ link still can't see your calendar"),
    ):
        async with async_session() as db:
            users = (await db.execute(
                select(User).where(
                    User.created_at > now - timedelta(hours=hours + 1),
                    User.created_at <= now - timedelta(hours=hours),
                    User.email.is_not(None),
                    ~exists().where(CalendarSource.user_id == User.id, CalendarSource.type.in_(CONNECTED_SOURCE_TYPES)),
                )
            )).scalars().all()
        for user in users:
            await _send_durable(
                {
                    "from": f"{MAKER_NAME} at TimeIQ <bookings@timeiq.app>",
                    "to": [user.email],
                    "reply_to": MAKER_EMAIL,
                    "subject": subject,
                    "html": render_connect_nudge(user, second=hours == 72),
                },
                key,
                f"{key}/{user.id}",
            )
        sent += len(users)
    return {"sent": sent}


def render_free_meetings(user: User, left: int, free: int) -> str:
    site = _site()
    used = free - left
    if left:
        title = f"{left} free meeting{'s' if left != 1 else ''} left"
        lead = (
            f"People have booked {used} meeting{'s' if used != 1 else ''} with you through TimeIQ. "
            f"After {'one more' if left == 1 else f'{left} more'}, your booking link stops taking new bookings until you pick a plan."
        )
    else:
        title = "You've used your free meetings"
        lead = (
            f"People have booked {free} meetings with you through TimeIQ. Your booking link is paused "
            "for new bookings until you pick a plan. Every meeting already booked stays on the calendar."
        )
    body = (
        t.h1(title)
        + t.p(lead)
        + t.p("A plan is one small yearly payment for everything in TimeIQ.", muted=True)
        + t.buttons(t.button("Pick a plan", f"{site}/pricing"))
        + t.signoff(MAKER_NAME, MAKER_ROLE)
    )
    return t.layout("account", lead, body)


async def send_free_meetings_notice(user: User, left: int, free: int, key: str) -> None:
    if not user.email:
        return
    _init_resend()
    await _send_durable(
        {
            "from": f"{MAKER_NAME} at TimeIQ <bookings@timeiq.app>",
            "to": [user.email],
            "reply_to": MAKER_EMAIL,
            "subject": f"{left} free TimeIQ meeting{'s' if left != 1 else ''} left" if left else "Your booking link is paused",
            "html": render_free_meetings(user, left, free),
        },
        "free meetings notice",
        key,
    )


def render_trial_ending(trial_end: datetime, price: str, interval: str, has_account: bool) -> str:
    when = trial_end.strftime("%B %-d")
    manage = (
        t.button("Manage your subscription", f"{_site()}/settings")
        if has_account
        else t.button("Finish setting up TimeIQ", f"{_site()}/sign-up")
    )
    body = (
        t.h1(f"Your free trial ends {when}")
        + t.p(
            f"On {when} your card will be charged {price} for a {interval} of TimeIQ. "
            "There's nothing to do if you'd like to keep it."
        )
        + t.p(
            "Not for you? Cancel before then in Settings, under Billing, and you won't be charged."
            if has_account
            else "Not for you? Reply to this email before then and we'll cancel it, and you won't be charged.",
            muted=True,
        )
        + t.buttons(manage)
    )
    return t.layout("account", f"Your TimeIQ trial ends {when}: {price} per {interval} after that.", body)


async def send_trial_ending(
    email: str, *, trial_end: datetime, amount_cents: int | None, currency: str, interval: str, key: str, has_account: bool
) -> None:
    """Three days' notice before a trial's first charge. Durable: a missed
    reminder before an annual charge means a surprised customer."""
    if amount_cents is None:
        price = "the subscription price"
    elif currency.lower() == "usd":
        price = f"${amount_cents / 100:,.2f}"
    else:
        price = f"{currency.upper()} {amount_cents / 100:,.2f}"
    _init_resend()
    await _send_durable(
        {
            "from": f"{MAKER_NAME} at TimeIQ <bookings@timeiq.app>",
            "to": [email],
            "reply_to": MAKER_EMAIL,
            "subject": f"Your TimeIQ trial ends {trial_end.strftime('%B %-d')}",
            "html": render_trial_ending(trial_end, price, interval, has_account),
        },
        "trial ending reminder",
        key,
    )


def render_duplicate_purchase() -> str:
    body = (
        t.h1("You paid for TimeIQ twice")
        + t.p("This email address already has a TimeIQ plan, and a second one was just bought with it. One plan is all you need.")
        + t.p("Reply to this email and we'll refund the second payment and make sure it doesn't renew. Your first plan stays as it is.")
        + t.p("Meant it for a different TimeIQ account? Reply and tell us which one.", muted=True)
    )
    return t.layout("account", "Reply and we'll refund the second payment.", body)


async def send_duplicate_purchase(email: str, *, key: str) -> None:
    """Durable: without it, someone who never comes back to the site keeps paying twice."""
    _init_resend()
    await _send_durable(
        {
            "from": f"{MAKER_NAME} at TimeIQ <bookings@timeiq.app>",
            "to": [email],
            "reply_to": MAKER_EMAIL,
            "subject": "You paid for TimeIQ twice",
            "html": render_duplicate_purchase(),
        },
        "duplicate purchase notice",
        key,
    )


def render_monthly_drafts_digest(user: User, invoices: list, start: date, end: date) -> str:
    from app.services.invoice_pdf import fmt_money

    rows = [
        (inv.number, f'{html_escape(inv.client_name)} · {html_escape(fmt_money(inv.subtotal, inv.currency))} · <a href="{_site()}/invoices/{inv.id}" style="color:{t.ACCENT};">Review and send</a>')
        for inv in invoices
    ]
    total = _totals(invoices)
    n = len(invoices)
    body = (
        t.h1(f"{n} draft invoice{'s' if n != 1 else ''} ready for {start.strftime('%B')}")
        + t.p(f"Unbilled hours from {_fmt_date(start)} to {_fmt_date(end)} were rolled into drafts. Nothing has been sent; open each one, check the lines, and hit Send.", muted=True)
        + t.big_number(total, "ready to bill")
        + t.details(rows, rows_html=True)
        + t.buttons(t.button("Review drafts", f"{_site()}/invoices"))
    )
    return t.layout("invoice", f"{n} draft invoice(s) for {start.strftime('%B')}: {total}", body)


def send_monthly_drafts_digest(user: User, invoices: list, start: date, end: date) -> None:
    _init_resend()
    _send(
        {
            "from": FROM_EMAIL,
            "to": [user.email],
            "subject": f"{len(invoices)} draft invoice{'s' if len(invoices) != 1 else ''} ready for {start.strftime('%B')}",
            "html": render_monthly_drafts_digest(user, invoices, start, end),
        },
        "monthly drafts digest",
    )


# ---------------------------------------------------------------------------
# Group meetings
# ---------------------------------------------------------------------------


def _organizer_name(meeting) -> str:
    return meeting.organizer.name or meeting.organizer.email


def _group_ics(meeting, method: str = "REQUEST") -> dict:
    from app.services.ics_generator import generate_group_ics

    attendees = [(meeting.organizer.name, meeting.organizer.email)] + [(p.name, p.email) for p in meeting.participants]
    content = generate_group_ics(
        uid=f"group-{meeting.id}@timeiq.app",
        sequence=meeting.ical_sequence or 0,
        method=method,
        summary=meeting.title,
        description=(meeting.note or "") + f"\n\nScheduled with TimeIQ: {_site()}",
        starts_at=meeting.starts_at,
        ends_at=meeting.ends_at,
        attendees=attendees,
        location=meeting.location,
        zone=host_zone(meeting.organizer),
    )
    return {
        "filename": "cancel.ics" if method == "CANCEL" else "invite.ics",
        "content": content,
        "content_type": f"text/calendar; method={method}",
    }


def _window_text(meeting) -> str:
    return f"{meeting.window_start.strftime('%a %b %-d')} to {meeting.window_end.strftime('%a %b %-d')}"


def _timeiq_note() -> str:
    return t.p_html(
        f'Already on TimeIQ? Sign in on that page and share your calendar in one click. Only free and busy '
        f'times are shared, never what your events are. Not yet? <a href="{_site()}" style="color:{t.ACCENT};">TimeIQ</a> '
        f"finds a time with anyone and puts emailed schedules on your calendar.",
        muted=True,
    )


def _pick_url(participant, start: datetime | None = None) -> str:
    base = f"{_site()}/meet/{participant.token}"
    if start is None:
        return base
    from urllib.parse import quote

    return f"{base}?pick={quote(start.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z'))}"


def _time_buttons(participant, suggested: list[datetime], tz: str) -> str:
    """Each suggested time as its own one-tap link (a short list, Luna-style)."""
    rows = "".join(
        f'<tr><td style="padding:4px 0;"><a href="{html_escape(_pick_url(participant, s), quote=True)}" '
        f'style="display:inline-block;min-width:240px;padding:11px 16px 10px;border:1px solid {t.FREE_TINT_EDGE};'
        f'border-bottom:3px solid {t.FREE_TINT_EDGE};border-radius:12px;'
        f'font-family:{t.HEAD};font-size:15px;font-weight:700;color:{t.INK};text-decoration:none;background:{t.FREE_TINT};">'
        f"{html_escape(_local(s, tz))}</a></td></tr>"
        for s in suggested
    )
    return f'<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 18px;">{rows}</table>'


def render_group_invite(meeting, participant, suggested: list[datetime] | None = None) -> str:
    org = _organizer_name(meeting)
    tz = meeting.organizer.timezone or "UTC"
    rows = [
        ("Meeting", html_escape(meeting.title)),
        ("Length", f"{meeting.duration_minutes} minutes"),
    ]
    if meeting.location:
        rows.append(("Where", html_escape(meeting.location)))
    if suggested:
        picker = (
            t.p("Tap a time that works for you:", muted=True)
            + _time_buttons(participant, suggested, tz)
            + t.p_html(
                f'None of these work? <a href="{_pick_url(participant)}" style="color:{t.ACCENT};">Pick a different time</a>.',
                muted=True,
            )
        )
    else:
        picker = t.buttons(t.button("Pick times that work", _pick_url(participant)))
    body = (
        t.h1(f"{org} is finding a time to meet.")
        + (t.p(meeting.note) if meeting.note else "")
        + t.details(rows, rows_html=True)
        + picker
        + _timeiq_note()
    )
    return t.layout("find-time", f"{org} wants to find a time for {meeting.title}", body)


def send_group_invite(meeting, participant, reminder: bool = False, suggested: list[datetime] | None = None) -> None:
    _init_resend()
    org = _organizer_name(meeting)
    _send(
        {
            "from": FROM_EMAIL,
            "to": [participant.email],
            "reply_to": meeting.organizer.email,
            "subject": f"{'Reminder: ' if reminder else ''}{org} is finding a time for {meeting.title}",
            "html": render_group_invite(meeting, participant, suggested),
        },
        "group invite",
    )


def render_group_all_answered(meeting, best: dict | None) -> str:
    tz = meeting.organizer.timezone or "UTC"
    n = len(meeting.participants)
    if best and best["yes"] == n:
        start = datetime.fromisoformat(best["start"].replace("Z", "+00:00"))
        headline = f"Everyone can make {_format_datetime(start, tz)}."
    elif best and best["yes"]:
        start = datetime.fromisoformat(best["start"].replace("Z", "+00:00"))
        headline = f"Best time: {_format_datetime(start, tz)}, {best['yes']} of {n} can make it."
    else:
        headline = "Everyone answered, but no time works for all of you."
    body = (
        t.h1(f"Everyone answered for {meeting.title}.")
        + t.p(headline)
        + t.p("Open the meeting to book it. Everyone gets a calendar invite.", muted=True)
        + t.buttons(t.button("Book a time", f"{_site()}/meetings/{meeting.id}"))
    )
    return t.layout("new-booking", f"Everyone answered for {meeting.title}", body)


def send_group_all_answered(meeting, best: dict | None) -> None:
    if meeting.source == "email" and meeting.thread_ids:
        send_agent_all_answered(meeting, best)
        return
    _init_resend()
    _send(
        {
            "from": FROM_EMAIL,
            "to": [meeting.organizer.email],
            "subject": f"Everyone answered: {meeting.title}",
            "html": render_group_all_answered(meeting, best),
        },
        "group all answered",
    )


def render_group_booked(meeting, tz: str) -> str:
    org = _organizer_name(meeting)
    rows = [
        ("Meeting", html_escape(meeting.title)),
        ("When", html_escape(_when(meeting.starts_at, meeting.ends_at, tz))),
        ("Who", html_escape(", ".join([org] + [p.name or p.email for p in meeting.participants]))),
    ]
    if meeting.location:
        rows.append(("Where", html_escape(meeting.location)))
    body = (
        t.h1(f"{meeting.title} is booked.")
        + t.p("A calendar invite is attached. Open it to add this to your calendar.", muted=True)
        + t.details(rows, rows_html=True)
        + t.p(f"Need to change something? Reply to reach {org}.", muted=True)
    )
    return t.layout("confirmed", f"{meeting.title}: {_format_datetime(meeting.starts_at, tz)}", body)


def send_group_booked(meeting) -> None:
    if meeting.source == "email" and meeting.thread_ids:
        send_agent_booked(meeting, None)
        return
    _init_resend()
    invite = _group_ics(meeting)
    org_tz = meeting.organizer.timezone or "UTC"
    for p in meeting.participants:
        _send(
            {
                "from": FROM_EMAIL,
                "to": [p.email],
                "reply_to": meeting.organizer.email,
                "subject": f"Booked: {meeting.title}, {_format_datetime(meeting.starts_at, org_tz)}",
                "html": render_group_booked(meeting, org_tz),
                "attachments": [invite],
            },
            "group booked",
        )
    _send(
        {
            "from": FROM_EMAIL,
            "to": [meeting.organizer.email],
            "subject": f"Booked: {meeting.title}, {_format_datetime(meeting.starts_at, org_tz)}",
            "html": render_group_booked(meeting, org_tz),
            "attachments": [invite],
        },
        "group booked (organizer)",
    )


async def send_group_answer(meeting, who: str, reply: dict) -> None:
    _init_resend()
    name = next((p.name for p in meeting.participants if p.email.lower() == who and p.name), who)
    await _send_durable(
        {
            "from": FROM_EMAIL,
            "to": [meeting.organizer.email],
            "reply_to": who,
            "subject": f"{_answer_subject(reply)}: {meeting.title}",
            "html": _answer_html(meeting, meeting.title, meeting.organizer, name, who, reply,
                                 "To pick another time, cancel it and start a new one.",
                                 t.button("View meeting", f"{_site()}/meetings/{meeting.id}")),
        },
        "group invite answer notice",
        f"group-declined/{meeting.id}/{who}/{int(reply['at'].timestamp())}",
    )


def send_group_cancelled(meeting) -> None:
    _init_resend()
    org = _organizer_name(meeting)
    tz = meeting.organizer.timezone or "UTC"
    body = (
        t.h1(f"{meeting.title} is cancelled.")
        + t.p(f"{org} cancelled the meeting on {_format_datetime(meeting.starts_at, tz)}. The attached update removes it from your calendar.", muted=True)
    )
    html = t.layout("cancelled", f"Cancelled: {meeting.title}", body)
    cancel = _group_ics(meeting, "CANCEL")
    for email in [p.email for p in meeting.participants] + [meeting.organizer.email]:
        _send(
            {
                "from": FROM_EMAIL,
                "to": [email],
                "reply_to": meeting.organizer.email,
                "subject": f"Cancelled: {meeting.title}",
                "html": html,
                "attachments": [cancel],
            },
            "group cancelled",
        )


# ---------------------------------------------------------------------------
# cc TimeIQ (the meeting agent; see services/meeting_agent.py)
# ---------------------------------------------------------------------------


def _first_name(user: User) -> str:
    return (user.name or user.email.split("@")[0]).split()[0]


def _agent_from(meeting) -> str:
    from app.services.email_import import address_for

    address = getattr(meeting, "inbound_address", None) or address_for(meeting.organizer)
    # Same display-name rules as guest_from: a comma or quote in the name must not split the header.
    name = " ".join(re.sub(r'[\r\n<>"\\]', " ", _first_name(meeting.organizer)).split()) or "TimeIQ"
    name = f"{name} via TimeIQ"
    if re.search(r'[()<>\[\]:;@,.]', name):
        name = f'"{name}"'
    return f"{name} <{address}>"


def _re(subject: str | None) -> str:
    s = (subject or "").strip() or "Finding a time"
    return s if s.lower().startswith("re:") else f"Re: {s}"


def _thread_headers(meeting, in_reply_to: str | None) -> dict:
    refs = list(meeting.thread_ids or [])[-12:]
    headers = {"References": " ".join(refs)} if refs else {}
    anchor = next((ref for ref in meeting.thread_ids or []
                   if re.fullmatch(r"<timeiq-[0-9a-f]{32}@" + re.escape(settings.INBOUND_DOMAIN) + r">", ref)), None)
    if anchor:
        local, domain = anchor[1:-1].split("@", 1)
        headers["Message-ID"] = f"<{local}.{uuid.uuid4().hex}@{domain}>"
    target = in_reply_to or (refs[-1] if refs else None)
    if target:
        headers["In-Reply-To"] = target
    return headers


def _agent_html(paragraphs: list[str], footer: str) -> str:
    """A plain, personal-looking email: no banner, just text, like an assistant would write."""
    body = "".join(f'<p style="margin:0 0 14px;">{p}</p>' for p in paragraphs)
    return (
        f'<div style="font-family:{t.FONT};font-size:15px;line-height:1.55;color:{t.INK};max-width:560px;">{body}'
        f'<p style="margin:22px 0 0;font-size:12px;color:{t.MUTED};">{footer}</p></div>'
    )


def _footer(meeting) -> str:
    return (
        f'Sent by TimeIQ, {html_escape(_first_name(meeting.organizer))}\'s scheduling assistant. '
        f'<a href="{_site()}/?ref=agent" style="color:{t.MUTED};">Get your own</a>, $19/year.'
    )


def _local(dt: datetime, tz_name: str) -> str:
    local = dt.astimezone(_zone(tz_name))
    return local.strftime("%a %b %-d, %-I:%M %p").replace(":00 ", " ") + " " + local.strftime("%Z")


def _send_agent(meeting, to: list[str], subject: str, html: str, in_reply_to: str | None, what: str, attachments=None) -> None:
    _init_resend()
    payload = {
        "from": _agent_from(meeting),
        "to": to,
        "subject": _re(subject),
        "html": html,
        "headers": _thread_headers(meeting, in_reply_to),
        "reply_to": getattr(meeting, "inbound_address", None) or _agent_from(meeting),
    }
    if attachments:
        payload["attachments"] = attachments
    _send(payload, what)


def _names(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def render_agent_proposal(meeting, options: list[datetime], intro: str | None = None, participant=None) -> str:
    """The proposal for one guest, with one-tap links that only that guest gets
    (a link is that person's credential). Without ``participant``, the
    organizer's copy: the same times, and no participant links."""
    if participant is None:
        return _render_agent_summary(meeting, options, intro)
    org = _first_name(meeting.organizer)
    tz = meeting.organizer.timezone or "UTC"
    first = html_escape((participant.name or participant.email).split()[0])
    paras = [
        f"Hi {first},",
        intro
        or f"I'm TimeIQ, helping {html_escape(org)} find {meeting.duration_minutes} minutes for "
        f"<strong>{html_escape(meeting.title)}</strong>.",
    ]
    others = [html_escape((p.name or p.email).split()[0]) for p in meeting.participants if p is not participant]
    if others:
        paras.append(f"I'm asking {_names(others)} too. Each of you gets your own link, so this one is just for you.")
    if options:
        items = "".join(
            f'<li style="margin:4px 0;"><a href="{html_escape(_pick_url(participant, s), quote=True)}" '
            f'style="color:{t.ACCENT};font-weight:600;">{html_escape(_local(s, tz))}</a></li>'
            for s in options
        )
        paras.append(f"Here are {len(options)} times that work for {html_escape(org)}. Tap one, or just reply:"
                     f'<ul style="margin:6px 0 0;padding-left:20px;">{items}</ul>')
        paras.append(f'None of these work? <a href="{_pick_url(participant)}" style="color:{t.ACCENT};">Pick a different time</a>.')
    else:
        paras.append(f"{html_escape(org)} has no open time in that range yet. "
                     f'<a href="{_pick_url(participant)}" style="color:{t.ACCENT};">Tap here</a> and I\'ll show times as they open up.')
    paras.append(f"Once everyone's answered, I'll check with {html_escape(org)} and send the calendar invite.")
    return _agent_html(paras, _footer(meeting))


def _render_agent_summary(meeting, options: list[datetime], intro: str | None) -> str:
    org = html_escape(_first_name(meeting.organizer))
    tz = meeting.organizer.timezone or "UTC"
    who = _names([html_escape((p.name or p.email).split()[0]) for p in meeting.participants])
    title = html_escape(meeting.title)
    paras = [f"Hi {org},"]
    if intro:
        paras.append("The times they offered clash with your calendar, so I suggested some of yours.")
    if options:
        items = "".join(f'<li style="margin:2px 0;">{html_escape(_local(s, tz))}</li>' for s in options)
        paras.append(f"I've sent {who} these times for <strong>{title}</strong>, each with their own link to answer:"
                     f'<ul style="margin:6px 0 0;padding-left:20px;">{items}</ul>')
    else:
        paras.append(f"You have no open time in that range yet, so I've sent {who} a link for <strong>{title}</strong> "
                     "that shows times as they open up.")
    paras.append(f'I\'ll let you know once everyone\'s answered. <a href="{_site()}/meetings/{meeting.id}" '
                 f'style="color:{t.ACCENT};">Open the meeting in TimeIQ</a>')
    return _agent_html(paras, _footer(meeting))


def send_agent_proposal(meeting, options: list[datetime], detail: dict, intro: str | None = None) -> None:
    """One email per person, all on the thread: the organizer's copy has no
    participant links, and each guest's has only their own."""
    subject = meeting.thread_subject or meeting.title
    in_reply_to = detail.get("message_id")
    _send_agent(meeting, [meeting.organizer.email], subject, render_agent_proposal(meeting, options, intro),
                in_reply_to, "agent proposal (organizer)")
    for p in meeting.participants:
        _send_agent(meeting, [p.email], subject, render_agent_proposal(meeting, options, intro, participant=p),
                    in_reply_to, "agent proposal")


def send_agent_ack(meeting, participant, picked: list[datetime], detail: dict) -> None:
    tz = meeting.organizer.timezone or "UTC"
    first = html_escape((participant.name or participant.email).split()[0])
    if picked:
        times = ", ".join(html_escape(_local(s, tz)) for s in picked[:6]) + ("…" if len(picked) > 6 else "")
        line = f"Thanks {first}, noted: {times}."
    else:
        line = f"Thanks {first}, noted that none of those times work. I'll let {html_escape(_first_name(meeting.organizer))} know."
    link = f'<a href="{_site()}/meet/{participant.token}" style="color:{t.ACCENT};">See or change your times</a>.'
    _send_agent(meeting, [participant.email], meeting.thread_subject or meeting.title,
                _agent_html([line, link], _footer(meeting)), detail.get("message_id"), "agent ack")


def send_agent_booked(meeting, detail: dict | None) -> None:
    tz = meeting.organizer.timezone or "UTC"
    when = html_escape(_when(meeting.starts_at, meeting.ends_at, tz))
    paras = [
        f"<strong>{html_escape(meeting.title)}</strong> is booked for {when}.",
        "The calendar invite is attached. Open it to add it to your calendar.",
    ]
    if meeting.location:
        paras.append(f"Where: {html_escape(meeting.location)}")
    to = [meeting.organizer.email] + [p.email for p in meeting.participants]
    _send_agent(meeting, to, meeting.thread_subject or meeting.title, _agent_html(paras, _footer(meeting)),
                (detail or {}).get("message_id"), "agent booked", attachments=[_group_ics(meeting)])


def send_agent_note(meeting, detail: dict, to: list[str], text: str, link: bool = False) -> None:
    paras = [html_escape(text)]
    if link:
        paras.append(f'<a href="{_site()}/meetings/{meeting.id}" style="color:{t.ACCENT};">Open the meeting in TimeIQ</a>')
    _send_agent(meeting, to, meeting.thread_subject or meeting.title, _agent_html(paras, _footer(meeting)),
                detail.get("message_id"), "agent note")


def send_agent_all_answered(meeting, best: dict | None) -> None:
    """To the organizer only, on the thread, so a reply of "book it" reaches TimeIQ."""
    tz = meeting.organizer.timezone or "UTC"
    n = len(meeting.participants)
    if best and best["yes"]:
        start = datetime.fromisoformat(best["start"].replace("Z", "+00:00"))
        who = "everyone" if best["yes"] == n else f"{best['yes']} of {n}"
        lines = [
            f"Everyone has answered for <strong>{html_escape(meeting.title)}</strong>. "
            f"The best time is {html_escape(_local(start, tz))}, and {who} can make it.",
            'Reply "book it" and I\'ll send everyone the invite, or name a different time.',
        ]
    else:
        lines = [f"Everyone has answered for <strong>{html_escape(meeting.title)}</strong>, but no time works for all of you."]
    lines.append(f'<a href="{_site()}/meetings/{meeting.id}" style="color:{t.ACCENT};">See every answer in TimeIQ</a>')
    _send_agent(meeting, [meeting.organizer.email], meeting.thread_subject or meeting.title,
                _agent_html(lines, _footer(meeting)), None, "agent all answered")


def send_agent_accept(meeting, detail: dict) -> None:
    """Accept a time someone offered, on the thread, and ask them to send the invite."""
    tz = meeting.organizer.timezone or "UTC"
    org = html_escape(_first_name(meeting.organizer))
    names = [html_escape((p.name or p.email).split()[0]) for p in meeting.participants]
    hello = f"Hi {names[0]}," if len(names) == 1 else "Hi all,"
    paras = [
        hello,
        f"I'm TimeIQ, {org}'s scheduling assistant. <strong>{html_escape(_local(meeting.starts_at, tz))}</strong> works for {org}.",
        f"Please send the calendar invite to {html_escape(meeting.organizer.email)}. I've held the time on {org}'s calendar.",
    ]
    to = [meeting.organizer.email] + [p.email for p in meeting.participants]
    _send_agent(meeting, to, meeting.thread_subject or meeting.title, _agent_html(paras, _footer(meeting)),
                detail.get("message_id"), "agent accept")


def send_alias_confirmation(email: str, token: str, owner: User) -> None:
    url = f"{_site()}/email-addresses/confirm?token={token}"
    subject = "Confirm your email address for TimeIQ"
    body = (
        t.h1(subject)
        + t.p(f"Confirm this address for the TimeIQ account {owner.email} to cc or forward email to its scheduling assistant. You'll be asked to sign in to that account. This link expires in 7 days.")
        + t.buttons(t.button("Confirm email address", url))
        + t.p("If you did not request this, you can leave this email unanswered.", muted=True)
    )
    _init_resend()
    _send({"from": FROM_EMAIL, "to": [email], "subject": subject,
           "html": t.layout("account", subject, body)}, "address confirmation")


def send_unknown_agent_sender(sender: str) -> None:
    subject = "Link your email address to TimeIQ"
    body = (
        t.p("We couldn't match this email to a TimeIQ account. Sign in and add this address under Calendars → Email a schedule, or sign up at timeiq.app.")
        + t.buttons(t.button("Open TimeIQ", f"{_site()}/calendars"))
    )
    _init_resend()
    _send({"from": FROM_EMAIL, "to": [sender], "subject": subject,
           "headers": {"Auto-Submitted": "auto-replied"},
           "html": t.layout("account", subject, body)}, "unknown agent sender")
