"""Store source-aligned economic assumptions on canonical native revisions."""

from dataclasses import asdict
from datetime import UTC, datetime

import sqlalchemy as sa
from alembic import op

from portfolio_api.return_semantics import (
    DEFINITION_BY_CODE,
    DEFINITION_ID_BY_CODE,
    REVIEWED_EQUITY_RETURN,
)

revision = "f31b9056e7a4"
down_revision = "e1ab374c2d61"
branch_labels = None
depends_on = None


def constraint(extra):
    name = op.f("ck_financial_model_revisions_model_type")
    op.drop_constraint(name, "financial_model_revisions", type_="check")
    op.create_check_constraint(
        name,
        "financial_model_revisions",
        "model_type IN ('UFCF_DCF_10Y_FADE','OWNER_CASH_FLOW_10Y','RESIDUAL_INCOME_10Y_FADE'"
        + extra
        + ")",
    )


def upgrade():
    constraint(",'SOURCE_SCENARIO_V1'")
    op.create_table(
        "source_scenario_assumptions",
        sa.Column(
            "revision_id",
            sa.Uuid(),
            sa.ForeignKey("financial_model_revisions.id", ondelete="RESTRICT"),
            primary_key=True,
        ),
        sa.Column("inputs", sa.JSON(), nullable=False),
    )
    fields = asdict(DEFINITION_BY_CODE[REVIEWED_EQUITY_RETURN])
    fields.update(
        id=DEFINITION_ID_BY_CODE[REVIEWED_EQUITY_RETURN],
        effective_from=datetime(2026, 9, 2, tzinfo=UTC),
        recorded_at=datetime.now(UTC),
    )
    table = sa.Table("return_methodology_definitions", sa.MetaData(), autoload_with=op.get_bind())
    op.get_bind().execute(table.insert().values(**fields))


def downgrade():
    constraint("")
    op.drop_table("source_scenario_assumptions")
    op.execute(
        "DELETE FROM return_methodology_definitions WHERE code='REVIEWED_EQUITY_RETURN' "
        "AND version=1"
    )
