"""One bad event must not stop a whole calendar from syncing.

The DB tests run only against a local throwaway timeiq_qa* database.
"""
from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from icalendar import Calendar
from sqlalchemy import delete, select

from app.config import settings
from app.models.cached_event import CachedEvent
from app.models.calendar_source import CalendarSource
from app.models.user import User
from app.services import calendar_sync

local_db = pytest.mark.skipif(
    not re.search(r"@localhost:5432/timeiq_qa\w*$", settings.async_database_url),
    reason="needs a local timeiq_qa* database",
)

W0 = datetime(2026, 11, 1, tzinfo=timezone.utc)
W1 = W0 + timedelta(days=90)
GOOD = "UID:good\r\nDTSTART:20261102T140000Z\r\nDTEND:20261102T150000Z\r\nSUMMARY:Dentist"


def _cal(*events: str) -> Calendar:
    body = "".join(f"BEGIN:VEVENT\r\n{e}\r\nEND:VEVENT\r\n" for e in events)
    return Calendar.from_ical(f"BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//t//t//EN\r\n{body}END:VCALENDAR\r\n")


@pytest.mark.parametrize("bad", [
    "UID:tbd\r\nSUMMARY:Game, time to be announced",
    "UID:tbd\r\nDTSTART:\r\nSUMMARY:Game, time to be announced",
    "UID:tbd\r\nDTSTART:TBD\r\nSUMMARY:Game, time to be announced",
])
def test_an_event_without_a_start_is_skipped_and_the_rest_still_sync(bad):
    rows = calendar_sync._expand_ics(_cal(GOOD, bad), calendar_sync.host_zone("UTC"), W0, W1)
    assert [r["external_id"] for r in rows] == ["good"]


def test_ics_titles_lose_nul_characters():
    # Emailed .ics files are stored straight from these rows.
    bad = "UID:nul\r\nDTSTART:20261103T140000Z\r\nDTEND:20261103T150000Z\r\nSUMMARY:Bud\x00get review"
    [row] = calendar_sync._expand_ics(_cal(bad), calendar_sync.host_zone("UTC"), W0, W1)
    assert row["title"] == "Budget review"


@local_db
async def test_a_nul_character_in_a_title_does_not_fail_the_sync():
    from app.database import async_session

    key = uuid.uuid4().hex[:10]
    async with async_session() as db:
        user = User(clerk_id=f"sr_{key}", username=f"sr_{key}", email=f"sr_{key}@example.com", name="SR")
        db.add(user)
        await db.flush()
        source = CalendarSource(user_id=user.id, type="ics_url", name="Feed", ics_url="https://example.com/a.ics")
        db.add(source)
        await db.commit()
        user_id = user.id
        try:
            rows = calendar_sync._google_rows([
                {"id": "good", "summary": "Dentist",
                 "start": {"dateTime": "2026-11-02T14:00:00Z"}, "end": {"dateTime": "2026-11-02T15:00:00Z"}},
                {"id": "nul", "summary": "Bud\x00get review",
                 "start": {"dateTime": "2026-11-03T14:00:00Z"}, "end": {"dateTime": "2026-11-03T15:00:00Z"}},
            ], calendar_sync.host_zone("UTC"))
            assert await calendar_sync._replace_cached_events(db, source, rows) == 2
            await db.commit()
            titles = (await db.execute(
                select(CachedEvent.title).where(CachedEvent.calendar_source_id == source.id).order_by(CachedEvent.starts_at)
            )).scalars().all()
            assert titles == ["Dentist", "Budget review"]
        finally:
            await db.rollback()
            await db.execute(delete(User).where(User.id == user_id))
            await db.commit()


@local_db
async def test_sync_all_counts_only_calendars_that_have_a_feed(monkeypatch):
    from app.database import async_session
    from app.routers import calendars

    key = uuid.uuid4().hex[:10]
    async with async_session() as db:
        user = User(clerk_id=f"sr_{key}", username=f"sr_{key}", email=f"sr_{key}@example.com", name="SR")
        db.add(user)
        await db.flush()
        feed = CalendarSource(user_id=user.id, type="ics_url", name="Feed", ics_url="https://example.com/a.ics")
        db.add_all([
            feed,
            CalendarSource(user_id=user.id, type="email", name="From email"),
            CalendarSource(user_id=user.id, type="meetings", name="Meetings"),
        ])
        await db.commit()
        user_id, feed_id = user.id, feed.id
        tried = []

        async def fake_sync(source_id, **kw):
            tried.append(source_id)
            return "synced"

        monkeypatch.setattr(calendars, "sync_source", fake_sync)
        try:
            assert await calendars.sync_all_calendars(user=user, db=db) == {"synced": 1, "failed": 0}
            assert tried == [feed_id]
        finally:
            await db.rollback()
            await db.execute(delete(User).where(User.id == user_id))
            await db.commit()


@pytest.mark.asyncio
async def test_a_refused_link_does_not_promise_a_retry(monkeypatch):
    """Adding or replacing a link saves nothing when the check fails, so nothing will retry it."""
    from fastapi import HTTPException

    from app.routers import calendars

    async def unreachable(_url):
        raise httpx.ConnectError("no route")

    monkeypatch.setattr(calendars, "fetch_ics", unreachable)
    with pytest.raises(HTTPException) as refused:
        await calendars._check_ics_link("https://example.com/a.ics")
    assert refused.value.detail == "TimeIQ couldn't reach the calendar's server. Try again in a moment."
