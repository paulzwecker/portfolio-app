"""Append-only model discussion snapshots."""

import sqlalchemy as sa
from alembic import op

revision = "72f08a4d39cb"
down_revision = "59a2c6e7d840"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "model_review_turns",
        sa.Column("portfolio_id", sa.Uuid(), sa.ForeignKey("portfolios.id"), primary_key=True),
        sa.Column(
            "assessment_id", sa.Uuid(), sa.ForeignKey("research_revisions.id"), primary_key=True
        ),
        sa.Column("version", sa.Integer(), primary_key=True),
        sa.Column(
            "revision_id", sa.Uuid(), sa.ForeignKey("financial_model_revisions.id"), nullable=False
        ),
        sa.Column(
            "proposal_id",
            sa.Uuid(),
            sa.ForeignKey("agent_model_revision_proposals.id"),
            unique=True,
        ),
        sa.Column("record", sa.JSON(), nullable=False),
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT FROM model_review_turns)")):
        raise RuntimeError("Retain model discussion history")
    op.drop_table("model_review_turns")
