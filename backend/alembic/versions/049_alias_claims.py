"""An address can be pending under several accounts; only one can hold it once confirmed.

Revision ID: 049_alias_claims
Revises: 048_calendar_color
"""
import sqlalchemy as sa
from alembic import op

revision = "049_alias_claims"
down_revision = "048_calendar_color"
branch_labels = None
depends_on = None

TABLE = "user_email_aliases"


def upgrade() -> None:
    op.drop_constraint("uq_user_email_aliases_email", TABLE, schema="timeiq", type_="unique")
    op.create_index("uq_user_email_aliases_user_email", TABLE, ["user_id", "email"], unique=True, schema="timeiq")
    op.create_index("uq_user_email_aliases_verified_email", TABLE, ["email"], unique=True, schema="timeiq",
                    postgresql_where=sa.text("verified_at IS NOT NULL"))


def downgrade() -> None:
    # One row per address again: drop unconfirmed claims on an address someone else also claims.
    op.execute(
        "DELETE FROM timeiq.user_email_aliases a USING timeiq.user_email_aliases b "
        "WHERE a.email = b.email AND a.id <> b.id AND a.verified_at IS NULL "
        "AND (b.verified_at IS NOT NULL OR b.created_at < a.created_at OR (b.created_at = a.created_at AND b.id < a.id))"
    )
    op.drop_index("uq_user_email_aliases_verified_email", table_name=TABLE, schema="timeiq")
    op.drop_index("uq_user_email_aliases_user_email", table_name=TABLE, schema="timeiq")
    op.create_unique_constraint("uq_user_email_aliases_email", TABLE, ["email"], schema="timeiq")
