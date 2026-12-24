"""Guests' answers to the calendar invite, per group meeting.

Revision ID: 051_group_responses
Revises: 050_guest_responses
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "051_group_responses"
down_revision = "050_guest_responses"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("group_meetings", sa.Column("guest_responses", JSONB(), nullable=False, server_default="{}"), schema="timeiq")


def downgrade() -> None:
    op.drop_column("group_meetings", "guest_responses", schema="timeiq")
