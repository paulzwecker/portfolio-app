"""Keep immutable market expectations and shared exposure analyses in the app."""

import sqlalchemy as sa
from alembic import op

revision = "e723f4c18b90"
down_revision = "aa72d8c31e50"
branch_labels = None
depends_on = None

TABLE = "investor_agent_runs"


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("agent", sa.String(32), nullable=False),
        sa.Column("model_id", sa.Uuid(), sa.ForeignKey("financial_models.id", ondelete="RESTRICT")),
        sa.Column("portfolio_id", sa.Uuid(), sa.ForeignKey("portfolios.id", ondelete="RESTRICT")),
        sa.Column("sequence", sa.Integer(), nullable=False),
        sa.Column("trigger", sa.String(20), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("input_fingerprint", sa.String(64), nullable=False),
        sa.Column("result", sa.JSON(), nullable=False),
        sa.CheckConstraint(
            "(agent = 'MARKET_EXPECTATIONS' AND model_id IS NOT NULL AND portfolio_id IS NULL) "
            "OR (agent = 'SHARED_EXPOSURES' AND portfolio_id IS NOT NULL AND model_id IS NULL)",
            name="agent_subject",
        ),
        sa.CheckConstraint("trigger IN ('MANUAL', 'INPUT_CHANGE')", name="run_trigger"),
        sa.CheckConstraint("sequence > 0", name="run_sequence"),
        sa.CheckConstraint("length(input_fingerprint) = 64", name="input_fingerprint"),
        sa.UniqueConstraint("model_id", "sequence", name="uq_agent_model_run_sequence"),
        sa.UniqueConstraint("portfolio_id", "sequence", name="uq_agent_portfolio_run_sequence"),
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM investor_agent_runs)")):
        raise RuntimeError("Investor agent results remain. Review recovery before downgrade.")
    op.drop_table(TABLE)
