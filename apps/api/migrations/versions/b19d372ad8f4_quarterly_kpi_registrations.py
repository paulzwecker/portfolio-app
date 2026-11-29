"""Retain verified quarterly registrations while their proposals are reviewed."""

import sqlalchemy as sa
from alembic import op

revision = "b19d372ad8f4"
down_revision = "34d73bf611a8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "quarterly_kpi_registrations",
        sa.Column("company_id", sa.Uuid(), sa.ForeignKey("companies.id"), primary_key=True),
        sa.Column("source_url", sa.String(1500), primary_key=True),
        sa.Column("registration", sa.JSON(), nullable=False),
        sa.Column("authored_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("quarterly_kpi_registrations")
