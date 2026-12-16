"""Calendar colors the user picks (null keeps the color derived from the id).

Revision ID: 048_calendar_color
Revises: 047_username_aliases
"""
import sqlalchemy as sa
from alembic import op

revision = "048_calendar_color"
down_revision = "047_username_aliases"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("calendar_sources", sa.Column("color", sa.String(7), nullable=True), schema="timeiq")


def downgrade() -> None:
    op.drop_column("calendar_sources", "color", schema="timeiq")
