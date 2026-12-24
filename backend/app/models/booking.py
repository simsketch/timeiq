from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        Index(
            "ix_bookings_confirmed_starts_at", "starts_at",
            postgresql_where=text("status = 'confirmed'"),
        ),
        Index("ix_bookings_source_ip_hash_created_at", "source_ip_hash", "created_at"),
        Index("ix_bookings_visitor_email_lower", text("lower(visitor_email)")),
        {"schema": "timeiq"},
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    event_type_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("timeiq.event_types.id"),
        nullable=False,
        index=True,
    )
    host_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("timeiq.users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # What the host called the meeting ("Teamadoo"); invites and emails fall back to the event type's name.
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    visitor_name: Mapped[str] = mapped_column(String(255), nullable=False)
    visitor_email: Mapped[str] = mapped_column(String(320), nullable=False)
    visitor_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    visitor_phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    visitor_company: Mapped[str | None] = mapped_column(String(255), nullable=True)
    visitor_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # More people invited alongside the visitor (host bookings only). They get
    # the visitor's confirmation and cancellation on Cc, and are on the invite.
    guest_emails: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    # Answers to the calendar invite: {"sam@x.com": {"answer": "accepted", "at": iso}}. See services/rsvp.py.
    guest_responses: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")
    starts_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    ends_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    timezone: Mapped[str] = mapped_column(String(100), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="confirmed"
    )
    cancel_token: Mapped[str | None] = mapped_column(
        String(255), unique=True, nullable=True
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Payment terms survive event type edits and travel with a reschedule.
    price_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="usd", server_default="usd")
    stripe_connect_account_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    stripe_checkout_session_id: Mapped[str | None] = mapped_column(String(255), nullable=True, unique=True)
    stripe_payment_intent_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    stripe_refund_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    refund_status: Mapped[str | None] = mapped_column(String(30), nullable=True)
    payment_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    payment_token: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True)
    checkout_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    rescheduled_from_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )
    # A week of a weekly series. Its invite is the series' one repeating event, not its own.
    series_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("timeiq.booking_series.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Calendar invite identity, shared by every booking in a reschedule chain so
    # calendar clients update one event. Null on legacy rows: see ical_uid_for().
    ical_uid: Mapped[str | None] = mapped_column(String(255), nullable=True)
    ical_sequence: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    reminder_sent: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list, server_default="[]"
    )
    email_thread_ids: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    # Each outgoing offer's Message-ID maps to the exact ordered starts shown.
    reschedule_offers: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")
    # Keyed hash of the public request's network address, for rate limits.
    source_ip_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    event_type = relationship("EventType", back_populates="bookings")
    host = relationship(
        "User", back_populates="bookings", foreign_keys=[host_user_id]
    )
    series = relationship("BookingSeries", lazy="selectin")


class BookingSeries(Base):
    """A weekly meeting: guests get one repeating invite (RRULE), and each week is
    its own Booking so availability, reminders and the dashboard work as before.
    A week that is cancelled or moved away becomes an EXDATE on the invite."""

    __tablename__ = "booking_series"
    __table_args__ = {"schema": "timeiq"}

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    host_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("timeiq.users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ical_uid: Mapped[str] = mapped_column(String(255), nullable=False)
    ical_sequence: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    # IANA zone the weeks repeat in, so 2 PM stays 2 PM across daylight saving.
    timezone: Mapped[str] = mapped_column(String(100), nullable=False)
    first_starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    interval_weeks: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    count: Mapped[int] = mapped_column(Integer, nullable=False)
    # UTC ISO starts of weeks left off the invite (skipped for a clash, cancelled, or moved).
    exdates: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )
