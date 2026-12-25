"""Index for the per-email booking limits, which every public booking checks.

Revision ID: 054_booking_email_index
Revises: 051_group_responses
"""
import sqlalchemy as sa
from alembic import op

revision = "054_booking_email_index"
down_revision = "051_group_responses"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_bookings_visitor_email_lower", "bookings", [sa.text("lower(visitor_email)")], schema="timeiq")


def downgrade() -> None:
    op.drop_index("ix_bookings_visitor_email_lower", table_name="bookings", schema="timeiq")
