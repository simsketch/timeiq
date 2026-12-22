from __future__ import annotations

import uuid
from datetime import time

from pydantic import BaseModel, Field, field_validator


class AvailabilityRuleCreate(BaseModel):
    day_of_week: int = Field(..., ge=0, le=6)
    start_time: time
    end_time: time
    is_active: bool = True

    @field_validator("start_time", "end_time")
    @classmethod
    def wall_clock(cls, value: time) -> time:
        # Hours are in the account's time zone; an offset can't be compared or stored.
        if value.tzinfo is not None:
            raise ValueError("Send the time without a UTC offset, like 09:00.")
        return value


class AvailabilityRuleResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    day_of_week: int
    start_time: time
    end_time: time
    is_active: bool

    model_config = {"from_attributes": True}


class AvailabilityRuleBulkUpdate(BaseModel):
    rules: list[AvailabilityRuleCreate]


class AvailableSlot(BaseModel):
    start: str  # ISO 8601 datetime string
