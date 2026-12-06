"""Store investor challenges and attributed thesis decisions."""

import sqlalchemy as sa
from alembic import op

revision = "cb219bd7a6e4"
down_revision = "2a7f4e91c6d3"
branch_labels = None
depends_on = None

TABLE = "execution_challenges"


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
        sa.Column(
            "run_id",
            sa.Uuid(),
            sa.ForeignKey("execution_review_runs.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "company_id",
            sa.Uuid(),
            sa.ForeignKey("companies.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("request_sha256", sa.String(64), nullable=False),
        sa.Column("requested_by", sa.String(160), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.Column("failure_code", sa.String(32)),
        sa.Column("context", sa.JSON(), nullable=False),
        sa.Column("result", sa.JSON(none_as_null=True)),
        sa.Column("decision", sa.JSON(none_as_null=True)),
        sa.Column(
            "accepted_thesis_revision_id",
            sa.Uuid(),
            sa.ForeignKey("investment_thesis_revisions.id", ondelete="RESTRICT"),
        ),
        sa.CheckConstraint("status IN ('QUEUED','RUNNING','COMPLETE','FAILED')", name="status"),
        sa.CheckConstraint("attempts BETWEEN 0 AND 3", name="attempts"),
        sa.CheckConstraint("length(request_sha256) = 64", name="request_sha256"),
        sa.UniqueConstraint(
            "run_id", "company_id", "request_sha256", name="uq_execution_challenge_request"
        ),
    )
    op.create_index("ix_execution_challenge_history", TABLE, ["portfolio_id", "created_at", "id"])
    op.create_index(
        "uq_execution_challenge_active",
        TABLE,
        ["portfolio_id", "company_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('QUEUED','RUNNING')"),
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text(f"SELECT EXISTS (SELECT 1 FROM {TABLE})")):
        raise RuntimeError("Execution challenges remain. Review recovery before downgrade.")
    op.drop_table(TABLE)
