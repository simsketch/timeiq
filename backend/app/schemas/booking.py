from __future__ import annotations

import re
import uuid
from datetime import datetime
from typing import Optional

from zoneinfo import ZoneInfo

from pydantic import BaseModel, EmailStr, Field, field_validator


def validate_iana_timezone(value: str) -> str:
    """Reject anything ZoneInfo can't load, so a bad zone is a 422, not a 500 later."""
    try:
        ZoneInfo(value)
    except Exception:
        raise ValueError(f"Unknown timezone: {value!r}. Use an IANA zone such as America/New_York.")
    return value


def validate_start(value: datetime) -> datetime:
    """Reject years no meeting is in: near year 1 or 9999 the UTC conversion overflows (a 500)."""
    if not 2000 <= value.year <= 2100:
        raise ValueError("Choose a date between 2000 and 2100.")
    return value


# Longer than any real note; it is stored and emailed for every booking.
MAX_NOTES = 10_000


class BookingCreate(BaseModel):
    visitor_name: str = Field(..., min_length=1, max_length=255)
    visitor_email: EmailStr
    visitor_notes: Optional[str] = Field(default=None, max_length=MAX_NOTES)
    visitor_phone: Optional[str] = Field(default=None, max_length=50)
    visitor_company: Optional[str] = Field(default=None, max_length=255)
    visitor_url: Optional[str] = Field(default=None, max_length=500)
    starts_at: datetime
    timezone: str = Field(..., min_length=1, max_length=100)

    @field_validator("visitor_url")
    @classmethod
    def check_url(cls, value: Optional[str]) -> Optional[str]:
        # The host clicks this link. Browsers skip whitespace and control characters in a scheme.
        if value and re.sub(r"[\x00-\x20]", "", value).lower().startswith(("javascript:", "data:", "vbscript:")):
            raise ValueError("Enter a web address, like https://example.com.")
        return value

    @field_validator("timezone")
    @classmethod
    def check_timezone(cls, value: str) -> str:
        return validate_iana_timezone(value)

    @field_validator("starts_at")
    @classmethod
    def check_start(cls, value: datetime) -> datetime:
        return validate_start(value)


class HostBookingCreate(BaseModel):
    """A booking the host makes by hand from the dashboard."""
    event_type_id: uuid.UUID
    # The meeting's own name; the event type's name when left out.
    title: Optional[str] = Field(default=None, max_length=200)
    visitor_name: str = Field(..., min_length=1, max_length=255)
    visitor_email: EmailStr
    visitor_notes: Optional[str] = None
    # Anyone else to invite. They're on the invite and Cc'd on its emails.
    guest_emails: list[EmailStr] = Field(default_factory=list, max_length=10)
    starts_at: datetime
    # Length in minutes, e.g. from dragging on the calendar; the event type's by default.
    duration_minutes: Optional[int] = Field(default=None, ge=5, le=24 * 60)
    timezone: str = Field(..., min_length=1, max_length=100)
    # Book even when the time overlaps a calendar event or another booking.
    allow_conflict: bool = False

    @field_validator("timezone")
    @classmethod
    def check_timezone(cls, value: str) -> str:
        return validate_iana_timezone(value)

    @field_validator("starts_at")
    @classmethod
    def check_start(cls, value: datetime) -> datetime:
        return validate_start(value)


class HostSeriesCreate(HostBookingCreate):
    """A weekly meeting booked by the host: `weeks` is the number of meetings, one every `interval_weeks`."""
    weeks: int = Field(..., ge=2, le=52)
    interval_weeks: int = Field(default=1, ge=1, le=4)


class HostReschedule(BaseModel):
    """The host moving a booking, e.g. by dragging it on the calendar."""
    starts_at: datetime
    allow_conflict: bool = False

    @field_validator("starts_at")
    @classmethod
    def check_start(cls, value: datetime) -> datetime:
        return validate_start(value)


class BookingResponse(BaseModel):
    price_cents: Optional[int] = None
    currency: str = "usd"
    refund_status: Optional[str] = None
    id: uuid.UUID
    event_type_id: uuid.UUID
    host_user_id: uuid.UUID
    title: Optional[str] = None
    visitor_name: str
    visitor_email: str
    visitor_notes: Optional[str]
    visitor_phone: Optional[str] = None
    visitor_company: Optional[str] = None
    visitor_url: Optional[str] = None
    guest_emails: list[str] = []
    # Lowercased address -> accepted, declined or tentative. Not there: no answer yet.
    guest_responses: dict[str, str] = {}
    # Lowercased address -> the start of the new time they suggested with that answer (Outlook's Propose New Time).
    proposed_times: dict[str, datetime] = Field(default={}, validation_alias="guest_responses")
    starts_at: datetime
    ends_at: datetime
    timezone: str
    status: str
    cancel_token: Optional[str] = None
    cancelled_at: Optional[datetime]
    rescheduled_from_id: Optional[uuid.UUID] = None
    series_id: Optional[uuid.UUID] = None
    created_at: datetime

    model_config = {"from_attributes": True}

    @field_validator("guest_responses", mode="before")
    @classmethod
    def answers_only(cls, value):
        return {email: r["answer"] if isinstance(r, dict) else r for email, r in (value or {}).items()}


    @field_validator("proposed_times", mode="before")
    @classmethod
    def proposals_only(cls, value):
        return {email: r["proposed"] for email, r in (value or {}).items() if isinstance(r, dict) and "proposed" in r}


class SkippedWeek(BaseModel):
    starts_at: datetime
    conflicts: list[str]


class SeriesResponse(BaseModel):
    series_id: uuid.UUID
    bookings: list[BookingResponse]
    # Weeks left off because they clash with the host's calendar.
    skipped: list[SkippedWeek]


class BookingPublicResponse(BaseModel):
    """Response for public booking endpoints -- hides cancel_token."""

    id: uuid.UUID
    event_type_id: uuid.UUID
    visitor_name: str
    visitor_email: str
    starts_at: datetime
    ends_at: datetime
    timezone: str
    status: str
    created_at: datetime
    checkout_url: Optional[str] = None
    price_cents: Optional[int] = None
    currency: str = "usd"
    refund_status: Optional[str] = None

    model_config = {"from_attributes": True}
