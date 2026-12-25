from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class PushDevice(Base):
    """A phone running the TimeIQ app, by its Expo push token. One token is one
    device, so signing in elsewhere moves it to the new account."""

    __tablename__ = "push_devices"
    __table_args__ = {"schema": "timeiq"}

    token: Mapped[str] = mapped_column(String(255), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("timeiq.users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    platform: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    # The last silent push, and the pace for the next ones (services/push.py).
    silent_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    silent_busy_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
