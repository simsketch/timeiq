from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class CachedEvent(Base):
    __tablename__ = "cached_events"
    __table_args__ = {"schema": "timeiq"}

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    calendar_source_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("timeiq.calendar_sources.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("timeiq.users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # Set for events read from an emailed schedule, so the import can be undone.
    email_import_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("timeiq.email_imports.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    # Set for a booked group meeting, so cancelling it removes these events.
    group_meeting_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("timeiq.group_meetings.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    title: Mapped[str | None] = mapped_column(String(500), nullable=True)
    starts_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    ends_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    is_all_day: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    external_id: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Video call link (Meet, Zoom, Teams...) so the calendar can offer "Join meeting".
    meeting_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    # The invite's iCalendar UID, so synced copies of TimeIQ's own invites can be recognised.
    ical_uid: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Set by the user; also blocked before and after the event. Syncs carry it over.
    travel_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    calendar_source = relationship("CalendarSource", back_populates="cached_events")
    user = relationship("User", back_populates="cached_events")
