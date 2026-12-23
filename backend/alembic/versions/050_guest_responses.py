"""Guests' answers to the calendar invite, per booking.

Revision ID: 050_guest_responses
Revises: 049_alias_claims
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "050_guest_responses"
down_revision = "049_alias_claims"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("bookings", sa.Column("guest_responses", JSONB(), nullable=False, server_default="{}"), schema="timeiq")


def downgrade() -> None:
    op.drop_column("bookings", "guest_responses", schema="timeiq")
