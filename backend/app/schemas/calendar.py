from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Optional

from pydantic import AwareDatetime, BaseModel, Field, model_validator

from app.services.availability import MAX_BUFFER_MINUTES
from app.services.calendar_sync import MAX_OCCURRENCES


class CalendarSourceCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    ics_url: str = Field(..., min_length=1)
    calendar_type: Optional[str] = Field(default="ics")


class CalendarSourceUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    ics_url: Optional[str] = Field(default=None, min_length=1)
    color: Optional[str] = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class CalendarSourceResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    type: str
    name: str
    google_calendar_id: Optional[str]
    ics_url: Optional[str]
    device_id: Optional[uuid.UUID] = None
    is_active: bool
    color: Optional[str] = None
    last_synced_at: Optional[datetime]
    sync_status: str = "ok"
    last_sync_error: Optional[str] = None
    last_sync_attempt_at: Optional[datetime] = None
    failing_since: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class DeviceEvent(BaseModel):
    """One occurrence read from a phone. An all-day event gives its dates as midnight UTC
    (the end is the day after the last), since the phone can be in another zone than the account."""

    uid: Optional[str] = Field(default=None, max_length=500)
    title: Optional[str] = Field(default=None, max_length=500)
    starts_at: AwareDatetime
    ends_at: AwareDatetime
    is_all_day: bool = False
    meeting_url: Optional[str] = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def _in_order(self):
        if self.ends_at < self.starts_at:
            raise ValueError("ends_at is before starts_at")
        return self


class DeviceCalendarsUpload(BaseModel):
    # The Clerk user the phone read these events for; refused for anyone else.
    clerk_user_id: str = Field(..., max_length=100)
    name: str = Field(..., min_length=1, max_length=255)
    # True only when the person just chose to share, so a refresh can't bring back a removed calendar.
    connect: bool = False
    events: list[DeviceEvent] = Field(..., max_length=MAX_OCCURRENCES)


class TravelTimeUpdate(BaseModel):
    travel_minutes: int = Field(..., ge=0, le=MAX_BUFFER_MINUTES)


class CachedEventResponse(BaseModel):
    id: uuid.UUID
    calendar_source_id: uuid.UUID
    title: Optional[str]
    starts_at: datetime
    ends_at: datetime
    is_all_day: bool
    # All-day events only: the first date and the date after the last. Read these, not starts_at,
    # which is midnight in the account's zone.
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    source_name: Optional[str] = None
    source_color: Optional[str] = None
    meeting_url: Optional[str] = None
    travel_minutes: int = 0

    model_config = {"from_attributes": True}
