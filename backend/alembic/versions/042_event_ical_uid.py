"""Synced events keep their iCalendar UID, so copies of TimeIQ's own invites don't count as clashes.

Revision ID: 042_event_ical_uid
Revises: 041_event_meeting_url
"""
import sqlalchemy as sa
from alembic import op

revision = "042_event_ical_uid"
down_revision = "041_event_meeting_url"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("cached_events", sa.Column("ical_uid", sa.String(500), nullable=True), schema="timeiq")


def downgrade() -> None:
    op.drop_column("cached_events", "ical_uid", schema="timeiq")
