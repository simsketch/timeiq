from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError
from starlette.routing import Route
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import engine

# Import all models so they are registered with Base.metadata
from app.models import (  # noqa: F401
    AvailabilityRule,
    Booking,
    CachedEvent,
    CalendarSource,
    Client,
    EventType,
    Invoice,
    InvoiceLine,
    TimeEntry,
    TimesheetRow,
    User,
)
from app.routers import (
    admin,
    attribution,
    api_tokens,
    assistant,
    push_devices,
    availability,
    billing,
    bookings,
    calendars,
    clients,
    connect,
    cron,
    email_imports,
    email_aliases,
    group_meetings,
    event_types,
    calendar_handoff,
    google_auth,
    microsoft_auth,
    invoices,
    leads,
    oauth,
    public,
    time_entries,
    timesheet_rows,
    users,
    webhooks,
    weekly_summary,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown events."""
    logger.info("TimeIQ API starting up")
    yield
    # Cleanup
    await engine.dispose()


app = FastAPI(
    title="TimeIQ",
    description="Scheduling and booking API",
    version="1.0.0",
    lifespan=lifespan,
)


@app.exception_handler(DBAPIError)
async def unstorable_text(request: Request, exc: DBAPIError):
    """Postgres text can't hold a NUL or half a surrogate pair. Such a value is the caller's
    mistake wherever it was sent; every other database error stays a 500."""
    if any(m in str(exc.orig) for m in ("CharacterNotInRepertoireError", "invalid byte sequence for encoding", "surrogates not allowed")):
        return JSONResponse({"detail": "That contains a character TimeIQ can't read. Remove it and try again."}, status_code=400)
    raise exc


# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.FRONTEND_URL,
        "http://localhost:3000",
        "http://localhost:3001",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.add_middleware(oauth.OAuthPublicCors)
app.include_router(oauth.router)
app.include_router(webhooks.router)
app.include_router(email_imports.router)
app.include_router(email_aliases.router)
app.include_router(group_meetings.router)
app.include_router(billing.router)
app.include_router(connect.router)
app.include_router(users.router)
app.include_router(admin.router)
app.include_router(attribution.router)
app.include_router(event_types.router)
app.include_router(availability.router)
app.include_router(bookings.router)
app.include_router(calendars.router)
app.include_router(clients.router)
app.include_router(time_entries.router)
app.include_router(timesheet_rows.router)
app.include_router(invoices.router)
app.include_router(invoices.public_router)  # before public.router: see invoices.py
app.include_router(google_auth.router)
app.include_router(microsoft_auth.router)
app.include_router(calendar_handoff.router)
app.include_router(leads.router)
app.include_router(public.router)
app.include_router(cron.router)
app.include_router(weekly_summary.router)
app.include_router(api_tokens.router)
app.include_router(push_devices.router)
app.include_router(assistant.router)

# MCP server (Streamable HTTP): AI assistants connect with OAuth or a personal token.
# Imported on the first /mcp request: the MCP SDK is slow to load, and every
# serverless cold start would otherwise pay for it.
class _LazyMCPEndpoint:
    _endpoint = None

    async def __call__(self, scope, receive, send):
        if _LazyMCPEndpoint._endpoint is None:
            from app.mcp_server import MCPEndpoint

            _LazyMCPEndpoint._endpoint = MCPEndpoint()
        await _LazyMCPEndpoint._endpoint(scope, receive, send)


app.router.routes.append(Route("/mcp", endpoint=_LazyMCPEndpoint(), methods=["GET", "POST", "DELETE"]))


@app.get("/api/health")
async def health_check():
    """Health check endpoint."""
    return {"status": "ok", "service": "timeiq-api"}
