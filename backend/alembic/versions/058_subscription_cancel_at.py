"""When a cancelled subscription ends, and which network opened a guest checkout.

Revision ID: 058_subscription_cancel_at
Revises: 055_silent_push
"""
import sqlalchemy as sa
from alembic import op

revision = "058_subscription_cancel_at"
down_revision = "055_silent_push"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("subscription_cancel_at", sa.DateTime(timezone=True), nullable=True), schema="timeiq")
    op.add_column("guest_checkouts", sa.Column("source_ip_hash", sa.String(64), nullable=True), schema="timeiq")


def downgrade() -> None:
    op.drop_column("guest_checkouts", "source_ip_hash", schema="timeiq")
    op.drop_column("users", "subscription_cancel_at", schema="timeiq")
