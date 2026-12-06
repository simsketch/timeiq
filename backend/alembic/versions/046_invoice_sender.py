"""Who an invoice is from, frozen on the invoice, and an optional business name per client.

Revision ID: 046_invoice_sender
Revises: 045_event_travel
"""
import sqlalchemy as sa
from alembic import op

revision = "046_invoice_sender"
down_revision = "045_event_travel"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("invoices", sa.Column("sender_name", sa.String(255), nullable=True), schema="timeiq")
    op.add_column("clients", sa.Column("bill_as", sa.String(255), nullable=True), schema="timeiq")
    # Freeze existing invoices under the name they went out with.
    op.execute(
        "UPDATE timeiq.invoices i SET sender_name = COALESCE(NULLIF(u.name, ''), u.email) "
        "FROM timeiq.users u WHERE u.id = i.user_id"
    )


def downgrade() -> None:
    op.drop_column("clients", "bill_as", schema="timeiq")
    op.drop_column("invoices", "sender_name", schema="timeiq")
