"""Private Lean or Leave projects, immutable snapshots and redacted publications."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "a152c9d74e60"
down_revision = "8313a0c6d9e2"
branch_labels = None
depends_on = None


def _schema() -> str:
    # Each PostgreSQL test has its own pair of schemas. Normal migrations
    # always create the named schema and fail if it already exists.
    schema = "lean_or_leave"
    if not op.get_context().as_sql:
        mapping = op.get_bind().get_execution_options().get("schema_translate_map") or {}
        schema = mapping.get(schema, schema)
    return schema


def upgrade() -> None:
    schema = _schema()
    op.execute(sa.schema.CreateSchema(schema))
    op.create_table(
        "projects",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("owner_id", sa.Text, nullable=False),
        sa.Column("work_id", sa.Uuid, sa.ForeignKey(f"{schema}.projects.id"), nullable=False),
        sa.Column("parent_id", sa.Uuid, sa.ForeignKey(f"{schema}.projects.id")),
        sa.Column("kind", sa.Text, nullable=False),
        sa.Column("name", sa.Text, nullable=False),
        sa.Column("revision", sa.Integer, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("document", JSONB, nullable=False),
        sa.Column("demo_digest", sa.String(64), unique=True),
        sa.Column("demo", JSONB),
        sa.CheckConstraint("revision > 0", name="positive_revision"),
        sa.CheckConstraint(
            "(kind = 'work' AND work_id = id AND parent_id IS NULL) OR "
            "(kind IN ('draft','variant') AND work_id <> id AND parent_id IS NOT NULL)",
            name="project_lineage",
        ),
        sa.CheckConstraint("(demo_digest IS NULL) = (demo IS NULL)", name="published_demo"),
        schema=schema,
    )
    op.create_table(
        "versions",
        sa.Column("project_id", sa.Uuid, sa.ForeignKey(f"{schema}.projects.id"), primary_key=True),
        sa.Column("revision", sa.Integer, primary_key=True),
        sa.Column("name", sa.Text, nullable=False),
        sa.Column("label", sa.Text, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("document", JSONB, nullable=False),
        schema=schema,
    )

    quoted = op.get_context().dialect.identifier_preparer.quote_identifier(schema)
    op.execute(f"""
        CREATE FUNCTION {quoted}.reject_version_change() RETURNS trigger
        LANGUAGE plpgsql SET search_path = pg_catalog AS $$
        BEGIN
            RAISE EXCEPTION 'Lean or Leave versions are immutable';
        END
        $$
    """)
    op.execute(f"""
        CREATE TRIGGER immutable_lean_version BEFORE UPDATE OR DELETE
        ON {quoted}.versions FOR EACH ROW EXECUTE FUNCTION {quoted}.reject_version_change()
    """)


def downgrade() -> None:
    schema = _schema()
    quoted = op.get_context().dialect.identifier_preparer.quote_identifier(schema)
    op.execute(f"LOCK TABLE {quoted}.projects IN ACCESS EXCLUSIVE MODE")
    table = sa.table("projects", schema=schema)
    if op.get_bind().scalar(sa.select(sa.exists(sa.select(1).select_from(table)))):
        raise RuntimeError("Retain Lean or Leave projects and versions")
    op.drop_table("versions", schema=schema)
    op.drop_table("projects", schema=schema)
    op.execute(f"DROP FUNCTION {quoted}.reject_version_change()")
    op.execute(sa.schema.DropSchema(schema))
