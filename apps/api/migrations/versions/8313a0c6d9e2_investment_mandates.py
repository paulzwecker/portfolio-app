"""Portfolio-specific investment strategy revisions."""

import sqlalchemy as sa
from alembic import op

revision = "8313a0c6d9e2"
down_revision = "72f08a4d39cb"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "investment_mandates",
        sa.Column("portfolio_id", sa.Uuid(), sa.ForeignKey("portfolios.id"), primary_key=True),
        sa.Column("version", sa.Integer(), primary_key=True),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewer_id", sa.Text(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("rules", sa.JSON(), nullable=False),
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT FROM investment_mandates)")):
        raise RuntimeError("Retain investment mandate history")
    op.drop_table("investment_mandates")
