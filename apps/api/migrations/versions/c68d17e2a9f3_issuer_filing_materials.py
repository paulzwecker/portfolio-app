"""Preserve issuer reporting dates and financial statement tables or PDF pages."""

import sqlalchemy as sa
from alembic import op

revision = "c68d17e2a9f3"
down_revision = "b19d372ad8f4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("filing_inspections", sa.Column("reporting_end", sa.Date()))
    op.add_column("filing_inspections", sa.Column("report_materials", sa.JSON()))


def downgrade() -> None:
    op.drop_column("filing_inspections", "report_materials")
    op.drop_column("filing_inspections", "reporting_end")
