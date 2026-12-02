"""Preserve original portfolio transactions alongside their journal amendments."""

import sqlalchemy as sa
from alembic import op

revision = "f091ba712c63"
down_revision = "e723f4c18b90"
branch_labels = None
depends_on = None

TABLE = "portfolio_transaction_corrections"


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "portfolio_id",
            sa.Uuid(),
            sa.ForeignKey("portfolios.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("transaction_id", sa.Uuid(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("previous_version_sha256", sa.String(64), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("original_draft", sa.JSON(), nullable=False),
        sa.Column("draft", sa.JSON(), nullable=False),
        sa.Column("listing", sa.JSON(none_as_null=True)),
        sa.UniqueConstraint(
            "portfolio_id", "transaction_id", "revision", name="uq_transaction_revision"
        ),
        sa.CheckConstraint("revision > 0", name="positive_revision"),
        sa.CheckConstraint("length(previous_version_sha256) = 64", name="previous_version_sha256"),
    )


def downgrade() -> None:
    if op.get_bind().scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM portfolio_transaction_corrections)")
    ):
        raise RuntimeError("Transaction amendments remain. Review recovery before downgrade.")
    op.drop_table(TABLE)
