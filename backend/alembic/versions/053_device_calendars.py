"""Calendars shared from a phone: which phone each one comes from.

Revision ID: 053_device_calendars
Revises: 054_booking_email_index
"""
import sqlalchemy as sa
from alembic import op

revision = "053_device_calendars"
down_revision = "054_booking_email_index"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("calendar_sources", sa.Column("device_id", sa.Uuid(), nullable=True), schema="timeiq")
    op.create_unique_constraint("uq_calendar_sources_user_device", "calendar_sources", ["user_id", "device_id"], schema="timeiq")


def downgrade() -> None:
    op.drop_constraint("uq_calendar_sources_user_device", "calendar_sources", schema="timeiq")
    op.drop_column("calendar_sources", "device_id", schema="timeiq")
