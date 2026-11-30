"""Weekly booking series: one repeating invite, one booking per week.

Revision ID: 040_booking_series
Revises: 039_assistant_transcripts
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = "040_booking_series"
down_revision = "039_assistant_transcripts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "booking_series",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("host_user_id", UUID(as_uuid=True), sa.ForeignKey("timeiq.users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("ical_uid", sa.String(255), nullable=False),
        sa.Column("ical_sequence", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("timezone", sa.String(100), nullable=False),
        sa.Column("first_starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column("interval_weeks", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("exdates", JSONB(), nullable=False, server_default="[]"),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        schema="timeiq",
    )
    op.add_column("bookings", sa.Column("series_id", UUID(as_uuid=True), nullable=True), schema="timeiq")
    op.create_foreign_key("fk_bookings_series_id", "bookings", "booking_series", ["series_id"], ["id"],
                          source_schema="timeiq", referent_schema="timeiq", ondelete="SET NULL")
    op.create_index("ix_timeiq_bookings_series_id", "bookings", ["series_id"], schema="timeiq")


def downgrade() -> None:
    op.drop_index("ix_timeiq_bookings_series_id", "bookings", schema="timeiq")
    op.drop_constraint("fk_bookings_series_id", "bookings", schema="timeiq", type_="foreignkey")
    op.drop_column("bookings", "series_id", schema="timeiq")
    op.drop_table("booking_series", schema="timeiq")
