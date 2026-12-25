from __future__ import annotations

import uuid
from datetime import time

from sqlalchemy import (
    Boolean,
    ForeignKey,
    SmallInteger,
    Time,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class AvailabilityRule(Base):
    __tablename__ = "availability_rules"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "day_of_week",
            name="uq_availability_rules_user_id_day_of_week",
        ),
        {"schema": "timeiq"},
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("timeiq.users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    day_of_week: Mapped[int] = mapped_column(
        SmallInteger, nullable=False
    )  # 0=Monday, 6=Sunday
    start_time = mapped_column(Time, nullable=False)
    end_time = mapped_column(Time, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    # Relationships
    user = relationship("User", back_populates="availability_rules")


def starter_hours(user_id: uuid.UUID) -> list[AvailabilityRule]:
    """Monday to Friday, 9 to 5: without saved hours a booking page never offers a time."""
    return [
        AvailabilityRule(user_id=user_id, day_of_week=day, start_time=time(9), end_time=time(17), is_active=day < 5)
        for day in range(7)
    ]
