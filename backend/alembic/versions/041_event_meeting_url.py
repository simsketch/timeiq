"""Synced events keep their video call link, for "Join meeting" in the calendar.

Revision ID: 041_event_meeting_url
Revises: 040_booking_series
"""
import sqlalchemy as sa
from alembic import op

revision = "041_event_meeting_url"
down_revision = "040_booking_series"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("cached_events", sa.Column("meeting_url", sa.String(1000), nullable=True), schema="timeiq")


def downgrade() -> None:
    op.drop_column("cached_events", "meeting_url", schema="timeiq")
