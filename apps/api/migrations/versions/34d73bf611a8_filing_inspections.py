"""Retain the primary filing and its reviewed inspection alongside the SEC document."""

import sqlalchemy as sa
from alembic import op

revision = "34d73bf611a8"
down_revision = "29c47aaa5d71"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "filing_inspections",
        sa.Column(
            "source_document_id",
            sa.Uuid(),
            sa.ForeignKey("source_documents.id", ondelete="RESTRICT"),
            primary_key=True,
        ),
        sa.Column("source_url", sa.Text(), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("primary_html_gzip", sa.LargeBinary(), nullable=False),
        sa.Column("facts", sa.JSON(), nullable=False),
        sa.Column("statements", sa.JSON(), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("filing_inspections")
