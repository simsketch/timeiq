"""Booking page aliases: extra usernames that also open /book/<name>.

Revision ID: 047_username_aliases
Revises: 046_invoice_sender
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "047_username_aliases"
down_revision = "046_invoice_sender"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("username_aliases", postgresql.ARRAY(sa.String(100)), nullable=False, server_default="{}"),
        schema="timeiq",
    )
    op.create_index("ix_users_username_aliases", "users", ["username_aliases"], schema="timeiq", postgresql_using="gin")


def downgrade() -> None:
    op.drop_index("ix_users_username_aliases", table_name="users", schema="timeiq")
    op.drop_column("users", "username_aliases", schema="timeiq")
