"""Store execution review requests and their source-bound results."""

import sqlalchemy as sa
from alembic import op

revision = "2a7f4e91c6d3"
down_revision = "b6392c0f1a74"
branch_labels = None
depends_on = None

TABLE = "execution_review_runs"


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
        sa.Column("trigger", sa.String(16), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("basis_sha256", sa.String(64), nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.Column("failure_code", sa.String(40)),
        sa.Column("result", sa.JSON(none_as_null=True)),
        sa.CheckConstraint("trigger IN ('MANUAL','INPUT_CHANGE')", name="trigger"),
        sa.CheckConstraint(
            "status IN ('QUEUED','RUNNING','COMPLETE','FAILED','SUPERSEDED')", name="status"
        ),
        sa.CheckConstraint("length(basis_sha256) = 64", name="basis_sha256"),
    )
    op.create_index(
        "uq_execution_review_active",
        TABLE,
        ["portfolio_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('QUEUED','RUNNING')"),
    )
    op.create_index("ix_execution_review_history", TABLE, ["portfolio_id", "requested_at", "id"])


def downgrade() -> None:
    if op.get_bind().scalar(sa.text(f"SELECT EXISTS (SELECT 1 FROM {TABLE})")):
        raise RuntimeError("Execution reviews remain. Review recovery before downgrade.")
    op.drop_table(TABLE)
