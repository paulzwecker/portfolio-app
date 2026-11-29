"""Stage dated public evidence for the exact model revision researched."""

import sqlalchemy as sa
from alembic import op

revision = "4c9adf7e1632"
down_revision = "f31b9056e7a4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "model_input_evidence",
        sa.Column("id", sa.Uuid(), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column(
            "revision_id",
            sa.Uuid(),
            sa.ForeignKey("financial_model_revisions.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("metric", sa.String(120), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("period_end", sa.Date(), nullable=False),
        sa.Column("fiscal_period", sa.String(40), nullable=False),
        sa.Column("as_of", sa.Date(), nullable=False),
        sa.Column("value", sa.Numeric(), nullable=False),
        sa.Column("unit", sa.String(80), nullable=False),
        sa.Column("basis", sa.String(250), nullable=False),
        sa.Column("publisher", sa.String(160), nullable=False),
        sa.Column("source_url", sa.String(1000), nullable=False),
        sa.Column("locator", sa.String(350), nullable=False),
        sa.Column(
            "retrieved_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.UniqueConstraint(
            "revision_id",
            "metric",
            "kind",
            "period_end",
            "fiscal_period",
            "as_of",
            "publisher",
            "unit",
            "basis",
            "value",
            name="uq_model_input_evidence_observation",
        ),
        sa.CheckConstraint(
            "kind IN ('ANALYST_CONSENSUS','ANALYST_ESTIMATE',"
            "'REPORTED_ACTUAL','MANAGEMENT_GUIDANCE')",
            name="kind",
        ),
        sa.CheckConstraint("source_url ~ '^https://[^/[:space:]]+/'", name="source_url"),
        sa.CheckConstraint(
            "as_of <= (retrieved_at AT TIME ZONE 'UTC')::date AND "
            "(kind <> 'REPORTED_ACTUAL' OR period_end <= as_of)",
            name="dates",
        ),
        sa.CheckConstraint(
            "value::text NOT IN ('NaN','Infinity','-Infinity')", name="finite_value"
        ),
        sa.CheckConstraint(
            "length(trim(metric)) > 0 AND length(trim(fiscal_period)) > 0 AND "
            "length(trim(unit)) > 0 AND length(trim(basis)) > 0 AND "
            "length(trim(publisher)) > 0 AND length(trim(locator)) > 0",
            name="labels",
        ),
    )


def downgrade() -> None:
    op.drop_table("model_input_evidence")
