"""Bookings keep their own title ("Teamadoo"), used on invites instead of the event type's name.

Revision ID: 044_booking_title
Revises: 043_leads
"""
import sqlalchemy as sa
from alembic import op

revision = "044_booking_title"
down_revision = "043_leads"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("bookings", sa.Column("title", sa.String(200), nullable=True), schema="timeiq")


def downgrade() -> None:
    op.drop_column("bookings", "title", schema="timeiq")
