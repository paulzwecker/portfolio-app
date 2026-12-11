"""Allow reported half-year statement durations without changing existing facts."""

from alembic import op

revision = "59a2c6e7d840"
down_revision = "cb219bd7a6e4"
branch_labels = None
depends_on = None

TABLE = "reported_fundamental_observations"
CONSTRAINT = "ck_reported_fundamental_observations_period_type"
LEGACY_CONSTRAINT = "ck_reported_fundamental_observations_ck_reported_fundam_f38c"


def upgrade() -> None:
    op.drop_constraint(op.f(LEGACY_CONSTRAINT), TABLE, type_="check")
    op.create_check_constraint(
        op.f(CONSTRAINT), TABLE, "period_type IN ('ANNUAL','HALF_YEAR','QUARTERLY','INSTANT')"
    )


def downgrade() -> None:
    op.drop_constraint(op.f(CONSTRAINT), TABLE, type_="check")
    # PostgreSQL rejects this transaction if half-year facts have been published.
    op.create_check_constraint(
        op.f(LEGACY_CONSTRAINT), TABLE, "period_type IN ('ANNUAL','QUARTERLY','INSTANT')"
    )
