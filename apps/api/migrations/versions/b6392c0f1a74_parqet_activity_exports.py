"""Retain versioned owner activity exports and their individually sourced rows."""

import sqlalchemy as sa
from alembic import op

revision = "b6392c0f1a74"
down_revision = "f091ba712c63"
branch_labels = None
depends_on = None

EXPORTS = "portfolio_activity_exports"
ACTIVITIES = "portfolio_export_activities"


def upgrade() -> None:
    op.create_table(
        EXPORTS,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "portfolio_id",
            sa.Uuid(),
            sa.ForeignKey("portfolios.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("through", sa.Date(), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source_sha256", sa.String(64), nullable=False),
        sa.Column("mapping_sha256", sa.String(64), nullable=False),
        sa.Column("raw_data", sa.LargeBinary(), nullable=False),
        sa.UniqueConstraint("portfolio_id", "revision", name="uq_parqet_export_revision"),
        sa.CheckConstraint("revision > 0", name="positive_revision"),
        sa.CheckConstraint("length(source_sha256) = 64", name="source_sha256"),
        sa.CheckConstraint("length(mapping_sha256) = 64", name="mapping_sha256"),
    )
    op.create_table(
        ACTIVITIES,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "export_id",
            sa.Uuid(),
            sa.ForeignKey(f"{EXPORTS}.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("listing_id", sa.Uuid(), sa.ForeignKey("listings.id", ondelete="RESTRICT")),
        sa.Column("row_number", sa.Integer(), nullable=False),
        sa.Column("booking_date", sa.Date(), nullable=False),
        sa.Column("effective_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("asset_type", sa.String(12), nullable=False),
        sa.Column("identifier", sa.String(12)),
        sa.Column("holding_ref", sa.String(128)),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("original_currency", sa.String(3)),
        sa.Column("fx_rate", sa.Numeric(38, 18)),
        *(
            sa.Column(field, sa.Numeric(38, 18), nullable=False)
            for field in ("shares", "price", "amount", "fee", "tax", "cash_effect")
        ),
        sa.UniqueConstraint("export_id", "row_number", name="uq_parqet_export_row"),
        sa.CheckConstraint("row_number > 0", name="positive_row_number"),
        sa.CheckConstraint(
            "kind IN ('BUY','SELL','DIVIDEND','DEPOSIT','WITHDRAWAL','INTEREST')", name="kind"
        ),
        sa.CheckConstraint("asset_type IN ('CASH','SECURITY')", name="asset_type"),
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text(f"SELECT EXISTS (SELECT 1 FROM {EXPORTS})")):
        raise RuntimeError("Activity exports remain. Review recovery before downgrade.")
    op.drop_table(ACTIVITIES)
    op.drop_table(EXPORTS)
