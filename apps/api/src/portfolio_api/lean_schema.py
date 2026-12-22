"""Private, explicitly qualified tables outside the Portfolio data model."""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

SCHEMA = "lean_or_leave"
metadata = sa.MetaData(schema=SCHEMA)
projects = sa.Table(
    "projects",
    metadata,
    sa.Column("id", sa.Uuid, primary_key=True),
    sa.Column("owner_id", sa.Text, nullable=False),
    sa.Column("work_id", sa.Uuid, sa.ForeignKey("projects.id"), nullable=False),
    sa.Column("parent_id", sa.Uuid, sa.ForeignKey("projects.id")),
    sa.Column("kind", sa.Text, nullable=False),
    sa.Column("name", sa.Text, nullable=False),
    sa.Column("revision", sa.Integer, nullable=False),
    sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    sa.Column("document", JSONB, nullable=False),
    sa.Column("demo_digest", sa.String(64), unique=True),
    sa.Column("demo", JSONB),
    sa.CheckConstraint("revision > 0"),
    sa.CheckConstraint(
        "(kind = 'work' AND work_id = id AND parent_id IS NULL) OR "
        "(kind IN ('draft','variant') AND work_id <> id AND parent_id IS NOT NULL)"
    ),
    sa.CheckConstraint("(demo_digest IS NULL) = (demo IS NULL)"),
)
versions = sa.Table(
    "versions",
    metadata,
    sa.Column("project_id", sa.Uuid, sa.ForeignKey("projects.id"), primary_key=True),
    sa.Column("revision", sa.Integer, primary_key=True),
    sa.Column("name", sa.Text, nullable=False),
    sa.Column("label", sa.Text, nullable=False),
    sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    sa.Column("document", JSONB, nullable=False),
)
