from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Integer, String, Text, or_
from sqlalchemy.dialects.postgresql import ARRAY, UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = {"schema": "timeiq"}

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    clerk_id: Mapped[str] = mapped_column(
        String(255), unique=True, nullable=False, index=True
    )
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    username: Mapped[str] = mapped_column(
        String(100), unique=True, nullable=False, index=True
    )
    # Extra names that also open /book/<name>; unique across everyone's usernames and aliases.
    username_aliases: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)), nullable=False, default=list, server_default="{}"
    )
    timezone: Mapped[str] = mapped_column(
        String(100), nullable=False, default="America/New_York"
    )
    image_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    feed_token: Mapped[str | None] = mapped_column(
        String(64), unique=True, nullable=True
    )
    feed_obfuscate: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    next_invoice_number: Mapped[int] = mapped_column(
        Integer, nullable=False, default=101, server_default="101"
    )
    weekly_hours_target: Mapped[int] = mapped_column(
        Integer, nullable=False, default=40, server_default="40"
    )
    weekly_summary_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    # Time tracking and invoicing are hidden unless switched on for the account.
    invoicing_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    weekly_summary_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Which 3D scene the public booking page shows; null means the default.
    booking_scene: Mapped[str | None] = mapped_column(String(32), nullable=True)
    booking_logo: Mapped[str | None] = mapped_column(Text, nullable=True)
    booking_white_label: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    # Opt-in feature tips by push in the first days (services/push_tips.py).
    push_tips_step: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    push_tips_opt_in: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    push_tips_asked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    push_tips_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    signup_attribution: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    # Billing
    stripe_connect_account_id: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    stripe_connect_charges_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    stripe_connect_payouts_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    stripe_customer_id: Mapped[str | None] = mapped_column(
        String(255), unique=True, nullable=True
    )
    stripe_subscription_id: Mapped[str | None] = mapped_column(
        String(255), unique=True, nullable=True
    )
    subscription_status: Mapped[str] = mapped_column(
        String(30), nullable=False, default="none", server_default="none"
    )
    subscription_plan: Mapped[str | None] = mapped_column(String(20), nullable=True)
    subscription_current_period_end: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Set when the subscription is due to end instead of renewing.
    subscription_cancel_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Secret part of the address schedules are emailed to: schedule-<token>@timeiq.app.
    inbound_token: Mapped[str | None] = mapped_column(String(32), unique=True, nullable=True)
    # Set when a founder-price checkout opens; the seat counts as taken until
    # this passes or the subscription lands (see services/billing.py).
    founder_reserved_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    calendar_sources = relationship(
        "CalendarSource", back_populates="user", cascade="all, delete-orphan"
    )
    cached_events = relationship(
        "CachedEvent", back_populates="user", cascade="all, delete-orphan"
    )
    event_types = relationship(
        "EventType", back_populates="user", cascade="all, delete-orphan"
    )
    availability_rules = relationship(
        "AvailabilityRule", back_populates="user", cascade="all, delete-orphan"
    )
    bookings = relationship(
        "Booking",
        back_populates="host",
        cascade="all, delete-orphan",
        foreign_keys="Booking.host_user_id",
    )
    clients = relationship(
        "Client", back_populates="user", cascade="all, delete-orphan"
    )
    invoices = relationship(
        "Invoice", back_populates="user", cascade="all, delete-orphan"
    )


def handle_is(name: str):
    """Match the user whose booking page is /book/<name>: their username or one of their aliases."""
    name = name.lower()
    return or_(User.username == name, User.username_aliases.any(name))
