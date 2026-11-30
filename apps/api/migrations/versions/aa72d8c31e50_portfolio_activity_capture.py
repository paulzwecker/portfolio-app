"""Preserve private owner-approved broker booking receipts."""

import sqlalchemy as sa
from alembic import op

revision = "aa72d8c31e50"
down_revision = "f8194e6c2ad0"
branch_labels = None
depends_on = None

TABLE = "portfolio_activity_captures"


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
        sa.Column("listing_id", sa.Uuid(), sa.ForeignKey("listings.id", ondelete="RESTRICT")),
        sa.Column("source_sha256", sa.String(64), nullable=False),
        sa.Column("review_sha256", sa.String(64), nullable=False),
        sa.Column("reference_sha256", sa.String(64)),
        sa.Column("booking_sha256", sa.String(64), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("draft", sa.JSON(), nullable=False),
        sa.Column("listing", sa.JSON(none_as_null=True)),
        sa.UniqueConstraint("portfolio_id", "source_sha256", name="uq_activity_capture_source"),
        sa.UniqueConstraint(
            "portfolio_id", "reference_sha256", name="uq_activity_capture_broker_reference"
        ),
        sa.CheckConstraint("length(source_sha256) = 64", name="source_sha256"),
        sa.CheckConstraint("length(review_sha256) = 64", name="review_sha256"),
    )
    op.create_index("ix_activity_capture_history", TABLE, ["portfolio_id", "approved_at", "id"])
    op.create_index("ix_activity_capture_similar", TABLE, ["portfolio_id", "booking_sha256"])


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM portfolio_activity_captures)")):
        raise RuntimeError("Approved broker activity remains. Review recovery before downgrade.")
    op.drop_table(TABLE)
