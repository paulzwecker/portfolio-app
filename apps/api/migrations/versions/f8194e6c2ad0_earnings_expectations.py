"""Freeze pre-results expectations for the exact accepted model revision."""

import sqlalchemy as sa
from alembic import op

revision = "f8194e6c2ad0"
down_revision = "4c9adf7e1632"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "earnings_expectation_captures",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("model_id", sa.Uuid(), nullable=False),
        sa.Column("revision_id", sa.Uuid(), nullable=False),
        sa.Column("reporting_period_end", sa.Date(), nullable=False),
        sa.Column("expected_release_date", sa.Date(), nullable=False),
        sa.Column("captured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("request_digest", sa.String(64), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(
            ["model_id", "revision_id"],
            ["financial_model_revisions.model_id", "financial_model_revisions.id"],
            name="fk_earnings_capture_revision",
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("request_digest", name="uq_earnings_capture_request"),
        sa.CheckConstraint("reporting_period_end < expected_release_date", name="event_dates"),
    )
    op.create_index(
        "ix_earnings_expectation_captures_model_id", "earnings_expectation_captures", ["model_id"]
    )
    op.execute(
        """CREATE FUNCTION reject_earnings_capture_change() RETURNS trigger
        LANGUAGE plpgsql AS $$ BEGIN
          RAISE EXCEPTION 'Frozen earnings research records are immutable';
        END $$"""
    )
    op.execute(
        """CREATE TRIGGER immutable_earnings_expectation_capture BEFORE UPDATE OR DELETE
        ON earnings_expectation_captures FOR EACH ROW
        EXECUTE FUNCTION reject_earnings_capture_change()"""
    )

    op.create_table(
        "expectation_review_decisions",
        sa.Column("id", sa.Uuid(), sa.ForeignKey("research_revisions.id"), primary_key=True),
        sa.Column(
            "capture_id",
            sa.Uuid(),
            sa.ForeignKey("earnings_expectation_captures.id"),
            nullable=False,
        ),
        sa.Column(
            "proposal_id",
            sa.Uuid(),
            sa.ForeignKey("agent_model_revision_proposals.id"),
            unique=True,
        ),
        sa.Column("request_digest", sa.String(64), unique=True, nullable=False),
        sa.Column("decision", sa.JSON(), nullable=False),
        sa.Column("comparison", sa.JSON(), nullable=False),
    )
    op.create_index(
        "ix_expectation_review_decisions_capture_id", "expectation_review_decisions", ["capture_id"]
    )
    op.execute(
        """CREATE TRIGGER immutable_expectation_review_decision BEFORE UPDATE OR DELETE
        ON expectation_review_decisions FOR EACH ROW
        EXECUTE FUNCTION reject_earnings_capture_change()"""
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM earnings_expectation_captures)")):
        raise RuntimeError(
            "Frozen earnings expectations and decisions retain point-in-time evidence. "
            "Reviewed recovery is required before downgrade."
        )
    op.drop_table("expectation_review_decisions")
    op.drop_table("earnings_expectation_captures")
    op.execute("DROP FUNCTION reject_earnings_capture_change()")
