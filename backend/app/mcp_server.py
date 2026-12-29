"""TimeIQ's MCP server, at /mcp (Streamable HTTP, stateless, JSON responses).

People connect MCP clients with OAuth, or with an existing personal access
token (Settings → AI assistants), sent as ``Authorization: Bearer tiq_…``.

Every tool calls TimeIQ's own HTTP API in-process with the caller's token, so
tools get exactly the validation, ownership checks and subscription gate the
web app has, and there's no second copy of the business logic to drift.

Serverless note: the SDK's session manager normally starts once in the app's
lifespan. Vercel functions don't reliably run lifespans, so each request gets a
fresh stateless manager, which the SDK supports ("create a new instance").
"""
from __future__ import annotations

import contextvars
import json
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.server.streamable_http_manager import StreamableHTTPSessionManager
from mcp_types import ToolAnnotations
from starlette.responses import JSONResponse
from starlette.types import Receive, Scope, Send

from app.config import settings
from app.database import async_session
from app.services import api_tokens, oauth

_token: contextvars.ContextVar[str] = contextvars.ContextVar("timeiq_mcp_token")

INSTRUCTIONS = """TimeIQ is a scheduling app: one booking link across all of a person's calendars, \
group scheduling, schedules imported from email or text, plus timesheets and invoices.

Times are ISO 8601. The user's own time zone is in get_profile; say times to them in it.
Before anything that emails other people or changes their calendar (booking or cancelling, \
sending group invites, sending invoices), confirm with the user first."""

mcp = MCPServer(name="TimeIQ", instructions=INSTRUCTIONS, website_url="https://timeiq.app")

READ = ToolAnnotations(read_only_hint=True, destructive_hint=False, open_world_hint=False)
WRITE = ToolAnnotations(read_only_hint=False, destructive_hint=False, open_world_hint=False)
# Changes something other people see: email, invites, cancellations.
OUTWARD = ToolAnnotations(read_only_hint=False, destructive_hint=True, open_world_hint=True)


async def _api(method: str, path: str, *, params: dict | None = None, body: Any = None) -> Any:
    from app.main import app  # imported lazily: app.main mounts this module

    params = {k: v for k, v in (params or {}).items() if v is not None}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://timeiq.internal") as client:
        response = await client.request(
            method, path, params=params, json=body, headers={"Authorization": f"Bearer {_token.get()}"}
        )
    if response.status_code == 402:
        from app.services import assistant

        # The in-app assistant also runs in the iPhone app, where Apple bars pointing to a web purchase.
        where = "" if assistant.looks_like_token(_token.get()) else " Pick a plan at https://timeiq.app/pricing."
        raise ToolError(f"This TimeIQ account has used its free meetings and has no active subscription.{where}")
    if response.status_code >= 400:
        try:
            detail = response.json().get("detail")
        except ValueError:
            detail = None
        if isinstance(detail, list):  # FastAPI validation errors
            detail = "; ".join(f"{'.'.join(str(p) for p in d.get('loc', [])[1:])}: {d.get('msg')}" for d in detail)
        raise ToolError(str(detail or f"TimeIQ returned HTTP {response.status_code}"))
    return response.json() if response.content else {"ok": True}


def _out(data: Any) -> str:
    return json.dumps(data, separators=(",", ":"), default=str)


# --- Profile, availability & bookings --------------------------------------------------------

@mcp.tool(annotations=READ)
async def get_profile() -> str:
    """The user's name, username, time zone and public booking link."""
    me = await _api("GET", "/api/me")
    me.pop("booking_logo", None)  # Image bytes aren't useful in a scheduling tool response.
    me["booking_link"] = f"{settings.FRONTEND_URL}/book/{me.get('username')}"
    return _out(me)


@mcp.tool(annotations=READ)
async def get_free_times(days: int = 7, min_minutes: int = 30) -> str:
    """The user's open time windows over the next `days` days (1–31), from every connected
    calendar and their working hours, in their time zone. Use this to answer "when am I free?"."""
    return _out(await _api("GET", "/api/availability/summary", params={"days": days, "min_minutes": min_minutes}))


@mcp.tool(annotations=READ)
async def list_event_types() -> str:
    """The user's meeting types (name, length, location) with each one's booking link. One with
    is_active false is switched off: never book with it or offer it."""
    me = await _api("GET", "/api/me")
    types = await _api("GET", "/api/event-types")
    for t in types:
        t["booking_link"] = f"{settings.FRONTEND_URL}/book/{me.get('username')}/{t.get('slug')}"
    return _out(types)


@mcp.tool(annotations=READ)
async def list_bookings(status: Optional[str] = None, limit: Optional[int] = None, offset: int = 0) -> str:
    """Bookings guests have made on the user's booking page. `status`: confirmed or cancelled.
    Earliest first. `limit` gives only that many of the latest start times; add `offset` to page further back.
    `guest_responses` holds each person's answer to the calendar invite (accepted, declined or
    tentative); someone missing from it hasn't answered. `proposed_times` holds any new time they suggested with it."""
    bookings = await _api("GET", "/api/bookings", params={"status": status, "limit": limit, "offset": offset})
    # The guest's own cancel link secret, and the user's id on every row: no use to a model.
    return _out([{k: v for k, v in b.items() if k not in ("cancel_token", "host_user_id")} for b in bookings])


@mcp.tool(annotations=OUTWARD)
async def book_meeting(
    email: str,
    starts_at: str,
    duration_minutes: Optional[int] = None,
    name: Optional[str] = None,
    event_type_id: Optional[str] = None,
    guest_emails: Optional[list[str]] = None,
    note: Optional[str] = None,
    allow_conflict: bool = False,
    repeat_weeks: Optional[int] = None,
    every_weeks: int = 1,
    title: Optional[str] = None,
) -> str:
    """Book a meeting at a fixed time and send the person a calendar invite, like booking by hand
    from the dashboard. Always pass `title`, the meeting's name on the invite and emails: what the
    user calls it ("Teamadoo"), or else a short one you pick from the conversation ("Intro call with Sam"). For a repeating meeting ("every Monday"), set `repeat_weeks` to the number of
    meetings (2-52; use 12 when the user doesn't say) and `every_weeks` (1 weekly, 2 every other
    week, so 12 meetings every other week span 24 weeks): everyone gets one
    repeating invite, and weeks that clash with the user's calendar are skipped unless
    `allow_conflict`. `starts_at` is ISO 8601 with an offset. The meeting uses `event_type_id`, or
    else the switched-on event type closest in length to `duration_minutes`. Any future
    time works, or one up to 10 minutes ago; a time that overlaps the user's calendar is refused unless `allow_conflict` (ask the
    user first). To change the time of an existing booking, use reschedule_booking instead. Confirm
    the person, time and length with the user first."""
    types = await _api("GET", "/api/event-types")
    if not types:
        raise ToolError("Create an event type first (Event types in the app).")
    types = [t for t in types if t["is_active"]]
    if not types:
        raise ToolError("Every event type is switched off. Ask the user to switch one on (Event types in the app).")
    if event_type_id:
        chosen = next((t for t in types if str(t["id"]) == event_type_id), None)
        if chosen is None:
            raise ToolError("That event type is switched off or doesn't exist. Pick an active one from list_event_types.")
    else:  # the API calls the length "duration"; with no length asked for, the first one wins
        chosen = min(types, key=lambda t: abs(t["duration"] - (duration_minutes or types[0]["duration"])))
    me = await _api("GET", "/api/me")
    body = {
        "event_type_id": str(chosen["id"]),
        "title": title,
        "visitor_name": name or email.split("@")[0],
        "visitor_email": email,
        "visitor_notes": note,
        "guest_emails": guest_emails or [],
        "starts_at": starts_at,
        "duration_minutes": duration_minutes,
        "timezone": me.get("timezone") or "UTC",
        "allow_conflict": allow_conflict,
    }
    body = {k: v for k, v in body.items() if v is not None}
    if repeat_weeks:
        return _out(await _api("POST", "/api/bookings/series", body={**body, "weeks": repeat_weeks, "interval_weeks": every_weeks}))
    return _out(await _api("POST", "/api/bookings", body=body))


@mcp.tool(annotations=OUTWARD)
async def reschedule_booking(booking_id: str, starts_at: str, allow_conflict: bool = False) -> str:
    """Move a booking to a new start time (ISO 8601 with an offset), keeping its length. For one week
    of a weekly meeting, this moves only that week (it becomes its own meeting); to move every week,
    cancel with whole_series and book a new series. A start up to
    10 minutes ago is fine (the user is running late). The guest's
    calendar invite moves to the new time. Use this, not cancel_booking plus book_meeting, to change a
    booking's time. A time that overlaps the user's calendar is refused unless `allow_conflict` (ask the
    user first)."""
    return _out(await _api("POST", f"/api/bookings/{booking_id}/reschedule",
                           body={"starts_at": starts_at, "allow_conflict": allow_conflict}))


@mcp.tool(annotations=OUTWARD)
async def cancel_booking(booking_id: str, whole_series: bool = False) -> str:
    """Cancel a booking as the host. The guest is emailed and the invite is withdrawn. For a week of
    a weekly meeting (it has a series_id), this cancels just that week; `whole_series` cancels every
    upcoming week instead. Confirm with the user first."""
    if whole_series:
        return _out(await _api("POST", f"/api/bookings/{booking_id}/cancel-series"))
    return _out(await _api("PATCH", f"/api/bookings/{booking_id}"))


# --- Group scheduling -----------------------------------------------------------------------

@mcp.tool(annotations=OUTWARD)
async def find_time_with(
    title: str,
    emails: list[str],
    duration_minutes: int = 30,
    window_start: Optional[date] = None,
    window_end: Optional[date] = None,
    note: Optional[str] = None,
    location: Optional[str] = None,
    send_invites: bool = True,
) -> str:
    """Find a time with other people: creates a group meeting and (by default) emails each person a
    link to pick the times that work, suggesting three of the user's free times. Dates bound the
    search (default: the next week). When the user already picked the time, use book_meeting
    instead. Confirm the people and the window with the user first."""
    body = {
        "title": title,
        "duration_minutes": duration_minutes,
        "window_start": window_start.isoformat() if window_start else None,
        "window_end": window_end.isoformat() if window_end else None,
        "note": note,
        "location": location,
        "participants": [{"email": e} for e in emails],
        "send_invites": send_invites,
    }
    return _out(await _api("POST", "/api/group-meetings", body={k: v for k, v in body.items() if v is not None}))


@mcp.tool(annotations=READ)
async def list_group_meetings() -> str:
    """The user's group meetings and their state (collecting answers, booked, cancelled)."""
    return _out(await _api("GET", "/api/group-meetings"))


@mcp.tool(annotations=READ)
async def get_group_meeting(meeting_id: str) -> str:
    """One group meeting: who has answered, and the candidate times ranked by how many can make them.
    Once booked, each participant's `invite_answer` is their answer to the calendar invite
    (accepted, declined or tentative; null means they haven't answered it)."""
    return _out(await _api("GET", f"/api/group-meetings/{meeting_id}"))


@mcp.tool(annotations=OUTWARD)
async def book_group_meeting(meeting_id: str, starts_at: str) -> str:
    """Book a group meeting at `starts_at` (ISO 8601, one of its candidate times): sends everyone a
    calendar invite. Confirm the time with the user first."""
    return _out(await _api("POST", f"/api/group-meetings/{meeting_id}/book", body={"starts_at": starts_at}))


@mcp.tool(annotations=OUTWARD)
async def remind_group_meeting(meeting_id: str) -> str:
    """Re-send the invite link to everyone who hasn't answered yet."""
    return _out(await _api("POST", f"/api/group-meetings/{meeting_id}/remind"))


@mcp.tool(annotations=OUTWARD)
async def cancel_group_meeting(meeting_id: str) -> str:
    """Cancel a group meeting; anyone already invited is told. Confirm with the user first."""
    return _out(await _api("POST", f"/api/group-meetings/{meeting_id}/cancel"))


# --- Calendars & schedules ------------------------------------------------------------------

@mcp.tool(annotations=READ)
async def list_calendars() -> str:
    """Connected calendars and their sync health (ok, retrying, or not syncing, with the reason).
    One of type "device" is read from an iPhone while its owner uses the TimeIQ app there, and in the
    background only when iOS allows it, which can be hours apart. Events added since its last_synced_at
    may be missing; if that is over a day old, say so."""
    return _out(await _api("GET", "/api/calendars"))


@mcp.tool(annotations=OUTWARD)  # TimeIQ's server opens the link, wherever it points
async def add_calendar(name: str, ics_url: str) -> str:
    """Connect a calendar by its iCal/ICS link (Google, Outlook, iCloud and webcal:// links work).
    Its busy times then block the user's booking page. Only use a link the user gave you, and
    confirm it with them first."""
    return _out(await _api("POST", "/api/calendars", body={"name": name, "ics_url": ics_url}))


@mcp.tool(annotations=WRITE)
async def sync_calendars() -> str:
    """Re-sync every connected calendar now."""
    return _out(await _api("POST", "/api/calendars/sync-all"))


@mcp.tool(annotations=READ)
async def list_calendar_events(start: Optional[date] = None, end: Optional[date] = None) -> str:
    """Events from the user's connected calendars from `start` through `end`, both whole days in the
    user's time zone (default: the next 7 days; only `start`: the week from then). TimeIQ bookings
    aren't among them: list_bookings has those. An all-day event runs from start_date to the day before end_date."""
    if not start and not end:
        return _out(await _api("GET", "/api/calendars/cached-events", params={"days": 7}))
    try:
        zone = ZoneInfo((await _api("GET", "/api/me")).get("timezone") or "UTC")
    except (ZoneInfoNotFoundError, ValueError):
        zone = ZoneInfo("UTC")
    first = start or datetime.now(zone).date()
    last = end or first + timedelta(days=6)

    def edge(day: date) -> str:
        # The API reads a bare date as midnight UTC; send the user's own midnight.
        return datetime.combine(day, time.min, tzinfo=zone).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    params = {"start": edge(first), "end": edge(last + timedelta(days=1))}
    return _out(await _api("GET", "/api/calendars/cached-events", params=params))


@mcp.tool(annotations=WRITE)
async def set_travel_time(event_ids: list[str], travel_minutes: int) -> str:
    """Block time to get to and from events on the user's connected calendars ("add an hour of
    travel to Rafi's away games"): `travel_minutes` (0-120, 0 removes it) is blocked before and
    after each event, so nobody can book them on the road. Find the events and their ids with
    list_calendar_events. Setting it on one event of a repeating series sets it on every repeat."""
    for event_id in dict.fromkeys(event_ids):
        await _api("PATCH", f"/api/calendars/cached-events/{event_id}", body={"travel_minutes": travel_minutes})
    return _out({"updated": len(set(event_ids)), "travel_minutes": travel_minutes})


@mcp.tool(annotations=WRITE)
async def import_schedule_text(text: str, name: Optional[str] = None) -> str:
    """Add a schedule to the user's calendar from pasted text (a soccer season, band rehearsals,
    a class timetable). Every date and time found becomes an event that blocks their booking page;
    it can be undone from TimeIQ's Calendars page."""
    return _out(await _api("POST", "/api/email-imports/text", body={"text": text, "name": name}))


@mcp.tool(annotations=READ)
async def get_schedule_email_address() -> str:
    """The shared agent address, private forwarding address and recent schedule imports."""
    return _out(await _api("GET", "/api/email-imports"))


# --- Time & invoices ------------------------------------------------------------------------

@mcp.tool(annotations=READ)
async def list_clients() -> str:
    """The user's clients, with hourly rate, currency and billing emails."""
    return _out(await _api("GET", "/api/clients"))


@mcp.tool(annotations=WRITE)
async def log_time(client_id: str, entry_date: date, hours: float, description: str) -> str:
    """Log hours worked for a client on a date."""
    body = {"client_id": client_id, "entry_date": entry_date.isoformat(), "hours": hours, "description": description}
    return _out(await _api("POST", "/api/time-entries", body=body))


@mcp.tool(annotations=READ)
async def list_time_entries(start: Optional[date] = None, end: Optional[date] = None, client_id: Optional[str] = None) -> str:
    """Time entries between `start` and `end`, optionally for one client."""
    params = {"start": start.isoformat() if start else None, "end": end.isoformat() if end else None, "client_id": client_id}
    return _out(await _api("GET", "/api/time-entries", params=params))


@mcp.tool(annotations=READ)
async def get_hours_and_money() -> str:
    """This week's hours against the weekly target, unbilled amounts, outstanding invoices and
    this month's payments, per currency."""
    return _out(await _api("GET", "/api/dashboard/money"))


@mcp.tool(annotations=READ)
async def list_unbilled_time() -> str:
    """Unbilled hours and amounts per client."""
    return _out(await _api("GET", "/api/time-entries/summary"))


@mcp.tool(annotations=READ)
async def list_invoices() -> str:
    """The user's invoices with status (draft, sent, paid, overdue, void), totals and due dates."""
    return _out(await _api("GET", "/api/invoices"))


@mcp.tool(annotations=WRITE)
async def create_invoice(client_id: str, period_start: date, period_end: date, notes: Optional[str] = None) -> str:
    """Create a draft invoice for a client from the time logged in the period. Nothing is sent."""
    body = {"client_id": client_id, "period_start": period_start.isoformat(), "period_end": period_end.isoformat(), "notes": notes}
    return _out(await _api("POST", "/api/invoices", body={k: v for k, v in body.items() if v is not None}))


@mcp.tool(annotations=OUTWARD)
async def send_invoice(invoice_id: str) -> str:
    """Email an invoice to the client's billing contacts. Confirm with the user first."""
    return _out(await _api("POST", f"/api/invoices/{invoice_id}/send"))


# --- HTTP endpoint ----------------------------------------------------------------------------

def _unauthorized(detail: str) -> JSONResponse:
    return JSONResponse(
        {"error": "invalid_token", "error_description": detail},
        status_code=401,
        headers={"WWW-Authenticate": f'Bearer resource_metadata="{oauth.issuer()}/.well-known/oauth-protected-resource/mcp", scope="{oauth.SCOPE}"',
                 "Cache-Control": "no-store"},
    )


class MCPEndpoint:
    """ASGI app for /mcp: check the token, then serve the request on a fresh stateless manager."""

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return
        headers = {k.decode().lower(): v.decode() for k, v in scope.get("headers", [])}
        auth = headers.get("authorization", "")
        raw = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
        if not raw:
            await _unauthorized("Connect TimeIQ using OAuth, or send a personal token from Settings → AI assistants.")(scope, receive, send)
            return
        async with async_session() as db:
            user = await oauth.user_for(db, raw) if oauth.looks_like_token(raw) else await api_tokens.user_for(db, raw)
        if user is None:
            await _unauthorized("This token expired or was revoked. Reconnect TimeIQ or create a personal token in Settings.")(scope, receive, send)
            return

        reset = _token.set(raw)
        try:
            manager = StreamableHTTPSessionManager(app=mcp._lowlevel_server, stateless=True, json_response=True)
            async with manager.run():
                await manager.asgi_app(scope, receive, send)
        finally:
            _token.reset(reset)
