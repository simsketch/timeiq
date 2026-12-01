"""Leads: people who asked for a free resource (the meeting cost report).

Revision ID: 043_leads
Revises: 042_event_ical_uid
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = "043_leads"
down_revision = "042_event_ical_uid"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "leads",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("email", sa.String(320), nullable=False, index=True),
        sa.Column("source", sa.String(64), nullable=False),
        sa.Column("data", JSONB, nullable=False, server_default="{}"),
        sa.Column("ip_hash", sa.String(64), nullable=True, index=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("unsubscribed_at", sa.DateTime(timezone=True), nullable=True),
        schema="timeiq",
    )


def downgrade() -> None:
    op.drop_table("leads", schema="timeiq")
