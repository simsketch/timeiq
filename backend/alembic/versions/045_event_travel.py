"""Travel time around a synced event, blocked before and after it.

Revision ID: 045_event_travel
Revises: 044_booking_title
"""
import sqlalchemy as sa
from alembic import op

revision = "045_event_travel"
down_revision = "044_booking_title"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("cached_events", sa.Column("travel_minutes", sa.Integer(), nullable=False, server_default="0"), schema="timeiq")


def downgrade() -> None:
    op.drop_column("cached_events", "travel_minutes", schema="timeiq")
