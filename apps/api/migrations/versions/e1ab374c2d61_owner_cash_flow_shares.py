"""Retain scenario-specific forecast share counts on owner cash-flow revisions."""

import sqlalchemy as sa
from alembic import op

revision = "e1ab374c2d61"
down_revision = "c68d17e2a9f3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "owner_cash_flow_year_assumptions", sa.Column("diluted_shares", sa.Numeric(38, 18))
    )


def downgrade() -> None:
    op.drop_column("owner_cash_flow_year_assumptions", "diluted_shares")
