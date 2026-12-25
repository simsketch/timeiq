"""When a phone was last sent a silent push, so each gets only a few an hour.

Revision ID: 055_silent_push
Revises: 053_device_calendars
"""
import sqlalchemy as sa
from alembic import op

revision = "055_silent_push"
down_revision = "053_device_calendars"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for name in ("silent_sent_at", "silent_busy_until"):
        op.add_column("push_devices", sa.Column(name, sa.DateTime(timezone=True), nullable=True), schema="timeiq")


def downgrade() -> None:
    for name in ("silent_busy_until", "silent_sent_at"):
        op.drop_column("push_devices", name, schema="timeiq")
