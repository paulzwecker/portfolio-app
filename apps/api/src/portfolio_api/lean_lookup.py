"""Small, revision-bound projections of an owner's saved Factory Twin.

Search values are parameters, never SQL, JSON paths or column names. A typed
filter is sufficient here: no document, conversation or API key is needed.
"""

import re
from typing import Annotated, Any, Literal, Self
from uuid import UUID

import sqlalchemy as sa
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import Connection

from portfolio_api.lean_schema import projects

Topic = Literal["map", "equipment", "people", "materials"]
Text = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\x00-\x1f]+$"
    ),
]
_MACHINES = ("mixer", "film", "tape", "slitter", "rewinder")
_ROOMS = ("room", "freezer", "cold")
_SHIFTS = {"early": "Früh", "late": "Spät", "night": "Nacht"}


Kind = Literal[
    "mixer",
    "film",
    "tape",
    "slitter",
    "rewinder",
    "hall",
    "room",
    "rack",
    "buffer",
    "cold",
    "freezer",
    "wall",
    "road",
    "lab",
    "inbound",
    "outbound",
    "kanban",
]
Hazard = Literal[
    "any",
    "Toxic",
    "Highly flammable",
    "Water hazardous",
    "Corrosive",
    "Environmental hazard",
]
Role = Literal["production", "warehouse", "lab"]
Shift = Literal["early", "late", "night"]
Skills = Annotated[list[Text], Field(max_length=10)]


class TwinLookupFilter(BaseModel):
    """The model may choose these filters, never the project or revision."""

    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)
    topic: Topic
    search: Text | None
    exact: bool = Field(strict=True)
    kind: Kind | None
    hazard: Hazard | None
    role: Role | None
    skills: Skills
    shift: Shift | None

    @model_validator(mode="after")
    def check_filter(self) -> Self:
        if (
            (self.topic != "people" and (self.role or self.skills or self.shift))
            or (self.topic != "materials" and self.hazard)
            or (self.kind and self.topic not in ("equipment", "map"))
            or (self.topic == "equipment" and self.kind and self.kind not in _MACHINES)
            or (self.exact and not self.search)
        ):
            raise ValueError("Choose filters for this topic")
        return self


class TwinLookupRequest(TwinLookupFilter):
    project_id: UUID
    revision: int = Field(strict=True, ge=1, le=2_147_483_647)
    limit: int = Field(default=12, ge=1, le=25, strict=True)

    search: Text | None = None
    exact: bool = Field(default=False, strict=True)
    kind: Kind | None = None
    hazard: Hazard | None = None
    role: Role | None = None
    skills: Skills = Field(default_factory=list)
    shift: Shift | None = None


class TwinLookupResult(BaseModel):
    revision: int
    topic: Topic
    total: int
    rows: list[str]


# Only the requested array is expanded. A small name index resolves linked
# qualifications and room references without fetching recipes or other objects.
_p = projects.c
_site = _p.document["site"]


def _items(source: sa.ColumnElement[Any]) -> sa.TableValuedAlias:
    return sa.func.jsonb_array_elements(source).table_valued(
        sa.column("value", JSONB), with_ordinality="ordinality", joins_implicitly=True
    )


def _references(
    conn: Connection,
    scope: sa.ColumnElement[bool],
    query: TwinLookupRequest,
) -> dict[str, dict[str, Any]]:
    if query.topic != "people" and not (query.topic == "map" and query.kind in (None, "rack")):
        return {}
    key = {"warehouse": "vehicles", "lab": "labDevices"}.get(query.role or "", "assets")
    row = _items(_site[key]).c.value
    refs = (
        sa.select(row["id"].astext, row["name"].astext)
        .select_from(projects)
        .where(scope, sa.func.jsonb_typeof(row["name"]) == "string")
    )
    if query.topic == "map":
        refs = refs.add_columns(
            row["storage"]["temperatureC"].label("temperature"),
            row["kind"].astext.label("kind"),
            row["storage"]["allowed"].label("allowed"),
            row["storage"]["heightM"].label("heightM"),
        ).where(row["kind"].astext.in_(_ROOMS))
    elif key == "assets":
        refs = refs.where(row["kind"].astext.in_(_MACHINES))
    return {
        r[0]: {
            "name": r[1],
            **(
                {"temperature": r[2], "kind": r[3], "allowed": r[4], "heightM": r[5]}
                if query.topic == "map"
                else {}
            ),
        }
        for r in conn.execute(refs)
        if r[0] and r[1]
    }


def _skill_ids(refs: dict[str, dict[str, Any]], skills: list[str]) -> list[str]:
    resolved = []
    for skill in skills:
        ids = [k for k, v in refs.items() if v["name"].casefold() == skill.casefold()]
        if len(ids) != 1:
            raise HTTPException(422, "Each qualification must match exactly one resource.")
        resolved.append(ids[0])
    return resolved


def lookup_twin(
    conn: Connection, project: sa.ColumnElement[bool], query: TwinLookupRequest
) -> TwinLookupResult:
    # Each SELECT checks owner, id and revision. Even if a save occurs between
    # queries, neither answers nor reference maps can mix two revisions.
    scope = sa.and_(project, _p.revision == query.revision)
    refs = _references(conn, scope, query)
    if query.topic == "people":
        source = (
            _site["teams"][query.role.capitalize()]
            if query.role in ("warehouse", "lab")
            else _site["people"]
        )
        keys = "id shift skills training assignment rotation"
    elif query.topic == "materials":
        source = _site["materials"]
        keys = (
            "name materialType unit container quantity packVariants carrier containersPerSlot "
            "massKg spoolLengthM twoSigmaPct hazards minTemperatureC maxTemperatureC "
            "deliveryLeadDays"
        )
    else:
        source = _site["assets"]
        keys = (
            "name kind capacity crew parts"
            if query.topic == "equipment"
            else "name kind capacity width height x y gates"
        )
    items = _items(source)
    entry = items.c.value
    columns = [entry[k].label(k) for k in keys.split()]
    if query.topic == "equipment":
        columns.append(sa.func.jsonb_array_length(entry["recipes"]).label("recipes"))
    if query.topic == "map":
        columns.extend(
            entry["storage"][k].label(k)
            for k in ("parentId", "heightM", "temperatureC", "layout", "mode", "allowed")
        )
    if query.topic == "materials":
        columns.extend(
            entry["inspection"][k].label(k)
            for k in ("trigger", "triggers", "shelfLifeDays", "agePercent")
        )
    if query.topic == "people":
        models = _items(_site["shiftModels"]).c.value
        columns.append(
            sa.select(models["name"].astext)
            .where(models["id"].astext == entry["rotation"]["modelId"].astext)
            .correlate(projects, items)
            .scalar_subquery()
            .label("pattern")
        )

    # Count before limiting, so a first page is never mistaken for a complete roster.
    stmt = (
        sa.select(*columns, sa.func.count().over().label("total"))
        .select_from(projects)
        .where(scope)
    )
    if query.topic != "people":
        stmt = stmt.where(sa.func.jsonb_typeof(entry["name"]) == "string")
    if query.topic == "equipment":
        stmt = stmt.where(entry["kind"].astext.in_(_MACHINES))
    if query.kind == "room":
        # Cold and freezer are still present in earlier saved works.
        stmt = stmt.where(entry["kind"].astext.in_(_ROOMS))
    elif query.kind:
        stmt = stmt.where(entry["kind"].astext == query.kind)
    if query.hazard:
        hazards = entry["hazards"]
        stmt = stmt.where(
            sa.func.jsonb_array_length(hazards) > 0
            if query.hazard == "any"
            else hazards.contains([query.hazard])
        )
    if query.shift:
        # A rotating person's shift is only a legacy placeholder, never evidence
        # of permanent membership in the early, late or night shift.
        stmt = stmt.where(
            entry["rotation"].is_(None), entry["shift"].astext == _SHIFTS[query.shift]
        )
    if query.search:
        name = sa.func.lower(entry["id" if query.topic == "people" else "name"].astext)
        literal = sa.func.lower(query.search)
        stmt = stmt.where(name == literal if query.exact else sa.func.strpos(name, literal) > 0)
        stmt = stmt.order_by((name == literal).desc())
    if query.skills:
        if not refs:
            _check_revision(conn, project, query.revision)
        stmt = stmt.where(entry["skills"].contains(_skill_ids(refs, query.skills)))

    rows = conn.execute(stmt.order_by(items.c.ordinality).limit(query.limit)).mappings().all()
    if not rows:
        _check_revision(conn, project, query.revision)
    try:
        labels = [_summary(query.topic, dict(row), refs) for row in rows]
    except (ValueError, KeyError, TypeError, AttributeError):
        # Private documents can contain earlier or unsupported nested structures.
        raise HTTPException(422, "Check the selected saved records in the editor.") from None
    return TwinLookupResult(
        revision=query.revision,
        topic=query.topic,
        total=rows[0]["total"] if rows else 0,
        rows=labels,
    )


def _check_revision(conn: Connection, project: sa.ColumnElement[bool], revision: int) -> None:
    current = conn.scalar(sa.select(_p.revision).where(project))
    if current is None:
        raise HTTPException(404, "Project not found")
    if current != revision:
        raise HTTPException(409, "Project changed. Reload before asking again.")


def _text(value: object) -> str:
    return " ".join(value.split())[:120] if isinstance(value, str) else ""


def _number(value: object, unit: str) -> str:
    return f"{value} {unit}".strip() if type(value) in (float, int) else ""


def _pack(pack: dict[str, Any], unit: str) -> str:
    values = [_text(pack.get("container")), _number(pack.get("quantity"), unit)]
    if pack.get("twoSigmaPct"):
        values.append("2σ ±" + _number(pack["twoSigmaPct"], "%"))
    for key, label in (("massKg", "kg"), ("spoolLengthM", "m"), ("containersPerSlot", "per slot")):
        values.append(_number(pack.get(key), label))
    if carrier := pack.get("carrier"):
        values.extend([_text(carrier.get("kind")), _number(carrier.get("grossKg"), "kg gross")])
        dimensions = [_number(carrier.get(k), "") for k in ("widthMm", "depthMm", "heightMm")]
        if all(dimensions):
            values.append(" × ".join(dimensions) + " mm")
    return " ".join(filter(None, values))


def _person(row: dict[str, Any], refs: dict[str, dict[str, Any]]) -> list[str]:
    def label(key: str) -> str:
        return _text(refs.get(key, {}).get("name")) or "unknown resource"

    code = row["id"]
    if not re.fullmatch(r"[PWL][0-9]{3,8}", code) or row["shift"] not in _SHIFTS.values():
        raise HTTPException(422, "Invalid profile")
    rotation = row["rotation"]
    fields = [
        code,
        (
            _text(row["pattern"]) + " / Team " + chr(65 + rotation["team"])
            if rotation
            else _text(row["shift"])
        ),
    ]
    if row["assignment"]:
        fields.append("assigned " + label(row["assignment"]))
    for key in ("skills", "training"):
        if row[key]:
            fields.append(key + " " + ", ".join(label(i) for i in row[key]))
    return fields


def _material(row: dict[str, Any]) -> list[str]:
    fields = [_text(row["name"])]
    unit = _text(row["unit"])
    fields += [_text(row["materialType"]), "default " + _pack(row, unit)]
    variants = row["packVariants"] or []
    if variants:
        fields.append(
            _number(len(variants), "alternative" if len(variants) == 1 else "alternatives")
        )
        fields += [_pack(v, unit) for v in variants[:5]]
        if len(variants) > 5:
            fields.append("…")
    fields += [
        _number(row["minTemperatureC"], "°C min"),
        _number(row["maxTemperatureC"], "°C max"),
        _number(row["deliveryLeadDays"], "days lead time"),
    ]
    fields.extend(_text(h) for h in row["hazards"] or [])
    triggers = [_text(t) for t in row["triggers"] or [row["trigger"]] if t]
    if triggers:
        fields.append("test " + ", ".join(triggers))
        fields.extend(
            [
                _number(row["shelfLifeDays"], "days shelf life"),
                _number(row["agePercent"], "% shelf life"),
            ]
        )
    return fields


def _machine(row: dict[str, Any]) -> list[str]:
    fields = [_number(row["crew"], "crew"), _number(row["recipes"], "stored recipes")]
    parts = row["parts"] or []
    if parts:
        fields.append(_number(len(parts), "component" if len(parts) == 1 else "components"))
    for part in parts[:5]:
        service = part.get("maintenance") or {}
        fields += [_text(part.get("name")), _number(part.get("hours"), "h interval")]
        if service:
            fields.extend(
                [
                    "scheduled" if service.get("scheduled", True) else "unscheduled",
                    _number(service.get("duration"), "min"),
                    _number(service.get("staff", 1), "staff"),
                    _text(service.get("lastService")),
                    "stop" if service.get("requiresStop", True) else "no stop",
                    "clean first" if service.get("requiresCleaning") else "no cleaning",
                ]
            )
    if len(parts) > 5:
        fields.append("…")
    return fields


def _location(row: dict[str, Any], refs: dict[str, dict[str, Any]]) -> list[str]:
    kind = row["kind"]
    fields: list[str] = []
    for key, label in (
        ("width", "width"),
        ("height", "depth"),
        ("heightM", "height"),
        ("x", "X"),
        ("y", "Y"),
    ):
        if row[key] is not None:
            fields.append(label + " " + _number(row[key], "m"))
    if kind in (*_ROOMS, "rack"):
        parent = refs.get(row["parentId"] or "", {})
        if parent:
            fields.append("room " + _text(parent["name"]))
        default = {"freezer": -18, "cold": 4}.get(parent.get("kind", kind), 20)
        temperature = (
            row["temperatureC"] if row["temperatureC"] is not None else parent.get("temperature")
        )
        fields.append(_number(default if temperature is None else temperature, "°C base"))
        if row["mode"]:
            fields.append("base use " + _text(row["mode"]))
        allowed = row["allowed"] if row["allowed"] is not None else parent.get("allowed")
        if allowed:
            fields.append("base allows " + ", ".join(_text(x) for x in allowed))
        if row["heightM"] is None:
            height = min(3, parent.get("heightM") or 6) if kind == "rack" else 6
            fields.append("height " + _number(height, "m"))
        if layout := row["layout"]:
            fields.extend(_number(layout.get(k), k) for k in ("bays", "levels"))
            fields.append(_number(layout.get("slots"), "slots per bay-level"))
        gates = row["gates"] or []
        if gates:
            fields.append(_number(len(gates), "gate" if len(gates) == 1 else "gates"))
            fields.extend(
                " ".join(
                    filter(
                        None,
                        (
                            _text(g.get("name")),
                            _number(g.get("widthM"), "m"),
                            _text(g.get("side")),
                            _number(g.get("offset"), "%"),
                        ),
                    )
                )
                for g in gates[:5]
            )
            if len(gates) > 5:
                fields.append("…")
    return fields


def _summary(topic: Topic, row: dict[str, Any], refs: dict[str, dict[str, Any]]) -> str:
    if topic == "people":
        fields = _person(row, refs)
    elif topic == "materials":
        fields = _material(row)
    else:
        fields = [_text(row["name"])]
        kind = _text(row["kind"])
        fields.append(kind)
        if kind in _MACHINES:
            fields.append(_number(row["capacity"], "kg" if kind == "mixer" else "m/min"))
        elif kind in (*_ROOMS, "rack", "buffer", "inbound", "outbound", "kanban"):
            fields.append(_number(row["capacity"], "slots"))
        fields.extend(_machine(row) if topic == "equipment" else _location(row, refs))
    summary = " · ".join(filter(None, fields))
    return summary if len(summary) <= 480 else summary[:478] + " …"
