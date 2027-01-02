"""Owner-only site documents and explicitly published, frozen demo projections."""

import hashlib
import json
import secrets
from collections.abc import Callable, Coroutine, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from typing import Annotated, Any, Literal, Self
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

import sqlalchemy as sa
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationError,
    field_validator,
    model_validator,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.exc import SQLAlchemyError
from starlette.types import Message

from portfolio_api.database_write_target import DatabaseWriteTargetError
from portfolio_api.lean_chat import (
    TwinBacklogItem,
    TwinChatRequest,
    TwinChatResponse,
    chat_about_twin,
    check_backlog_text,
)
from portfolio_api.lean_lookup import TwinLookupRequest, TwinLookupResult, lookup_twin
from portfolio_api.lean_public_twin import (
    public_twin,
    resource_records,
    validate_absence,
    validate_purchase_timing,
    validate_shift_models,
)
from portfolio_api.lean_schema import projects, versions
from portfolio_api.lean_vsm import VsmRequest, VsmResponse, draft_vsm
from portfolio_api.settings import Settings

PREFIX = "/v1/lean-or-leave"
DEMO_PATH = PREFIX + "/demo"
TWIN_PATH = PREFIX + "/factory-twin"
PUBLIC_TWIN_PATH = TWIN_PATH + "/public"
Name = Annotated[
    str,
    StringConstraints(strip_whitespace=True),
    Field(min_length=1, max_length=120, pattern=r"^[^\x00-\x1f]+$"),
]
Kind = Literal["work", "draft", "variant"]
Count = Annotated[int, Field(strict=True, ge=0, le=9_007_199_254_740_991)]
Percent = Annotated[int, Field(strict=True, ge=0, le=100)]
Revision = Annotated[int, Field(strict=True, ge=1, le=2_147_483_647)]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class _Operator(_Model):
    id: str = Field(pattern=r"^P[0-9]{3,8}$")
    name: str
    shift: Literal["Früh", "Spät", "Nacht"]
    skills: list[str]
    training: list[str] = Field(default_factory=list)
    rotation: dict[str, Any] | None = None
    absence: dict[str, Any] | None = None
    assignment: str | None = None

    @field_validator("absence")
    @classmethod
    def check_absence(cls, value: Any) -> dict[str, Any]:
        return validate_absence(value)


class _Plant(_Model):
    # The web simulation engine validates the evolving Site/WeekPlan structures.
    # Preserve their JSON verbatim, including optional and future nested fields.
    site: dict[str, Any]

    @model_validator(mode="after")
    def check_document(self) -> Self:
        if (
            not isinstance(self.site.get("name"), str)
            or not all(
                isinstance(self.site.get(key), list) for key in ("assets", "people", "products")
            )
            or not all(
                type(self.site.get(key)) in (int, float) and self.site[key] > 0
                for key in ("width", "height")
            )
        ):
            raise ValueError("Invalid site")
        machines = {
            asset["id"]
            for asset in self.site["assets"]
            if isinstance(asset, dict)
            and isinstance(asset.get("id"), str)
            and asset.get("kind") in ("mixer", "film", "tape", "slitter", "rewinder")
        }
        codes: set[str] = set()
        for row in self.site["people"]:
            person = _Operator.model_validate(row)
            if person.name != person.id or person.id in codes:
                raise ValueError("Anonymous operator codes required")
            training = set(person.training)
            if (
                not training <= machines
                or len(training) != len(person.training)
                or training.intersection(person.skills)
            ):
                raise ValueError("Invalid training assignment")
            if "assignment" in row and (
                person.assignment not in person.skills + person.training
                or person.assignment not in machines
            ):
                raise ValueError("Assign operators to qualified equipment or equipment in training")
            codes.add(person.id)
        # Support rosters have the same privacy boundary as operators, including
        # pinned scenarios. Reject additional fields rather than storing names.
        for key, records in resource_records(self.site, private=True).items():
            if self.site[key] != records:
                raise ValueError("Unexpected team or resource fields")
        validate_shift_models(self.site)
        validate_purchase_timing(self.site)
        # Reject JSON values that PostgreSQL JSONB cannot store.
        serialized = json.dumps(self.model_dump(), allow_nan=False, ensure_ascii=False).encode()
        if b"\\u0000" in serialized:
            raise ValueError("Invalid document")
        return self


class LeanPeriod(_Model):
    weeks: int = Field(strict=True, ge=1, le=52)
    week: int = Field(strict=True, ge=1, le=52)
    demand: Literal["carry", "pool", "repeat"]

    @model_validator(mode="after")
    def check_period(self) -> Self:
        if self.week > self.weeks or (self.demand == "repeat" and self.weeks < 3):
            raise ValueError("Invalid planning horizon")
        return self


class LeanBaseline(_Plant):
    # The comparison snapshot must meet the same operator privacy rules as the live site.
    plan: dict[str, Any]
    options: dict[str, Any]


class LeanStudy(_Model):
    plan: dict[str, Any]
    options: dict[str, Any]
    # Owner-only context. The public projection copies only plan and options.
    period: LeanPeriod | None = None
    pinned: LeanBaseline | None = None


class LeanBacklogEntry(TwinBacklogItem):
    # Preserve the wire spelling of references in snapshots and SQL JSONB.
    model_config = ConfigDict(serialize_by_alias=True)
    id: str = Field(min_length=1, max_length=500)
    source: Literal["check", "assistant", "manual"]
    status: Literal["open", "resolved", "dismissed"]
    scope: str = Field(max_length=240)
    block_id: str = Field(alias="blockId", max_length=180)
    rule: str = Field(max_length=150)

    @field_validator("id", "block_id", "scope", "rule")
    @classmethod
    def check_reference(cls, value: str) -> str:
        if value != value.strip():
            raise ValueError("Invalid backlog reference")
        return check_backlog_text(value)


class LeanDocument(_Plant):
    study: LeanStudy | None = None
    backlog: list[LeanBacklogEntry] | None = Field(default=None, max_length=200, repr=False)

    @field_validator("backlog")
    @classmethod
    def unique_entries(cls, rows: list[LeanBacklogEntry] | None) -> list[LeanBacklogEntry] | None:
        if rows and len({row.id for row in rows}) != len(rows):
            raise ValueError("Duplicate backlog entry")
        return rows


class LeanCreate(_Model):
    name: Name
    document: LeanDocument
    kind: Kind
    parent_id: UUID | None = None

    @model_validator(mode="after")
    def check_kind(self) -> Self:
        if (self.kind == "work") != (self.parent_id is None):
            raise ValueError("A draft or variant must have a parent")
        return self


class LeanSave(_Model):
    revision: Revision
    name: Name
    document: LeanDocument
    label: Name | None = None


class LeanSummary(_Model):
    id: UUID
    work_id: UUID
    parent_id: UUID | None
    kind: Kind
    name: Name
    revision: Revision
    updated_at: datetime
    shared: bool


class LeanProject(LeanSummary):
    document: LeanDocument


class TwinSave(_Model):
    revision: int = Field(strict=True, ge=0, le=2_147_483_646)
    name: Name = "The Plant"
    document: LeanDocument
    label: Name | None = None


class TwinSummary(LeanSummary):
    published_revision: Revision | None


class TwinProject(TwinSummary):
    document: LeanDocument


class TwinPublication(_Model):
    revision: Revision


class LeanVersion(_Model):
    revision: Revision
    label: Name
    created_at: datetime


class LeanAsset(_Model):
    kind: Literal[
        "mixer",
        "film",
        "tape",
        "slitter",
        "rewinder",
        "hall",
        "wall",
        "road",
        "freezer",
        "cold",
        "rack",
        "buffer",
        "lab",
        "inbound",
        "outbound",
        "kanban",
        "room",
    ]
    x: Percent = Field(multiple_of=5)
    y: Percent = Field(multiple_of=5)
    width: Percent = Field(multiple_of=5)
    height: Percent = Field(multiple_of=5)


class LeanDemo(_Model):
    """No identifiers, labels, raw coordinates, inputs, recipes or free text."""

    assets: list[LeanAsset]
    people: Count
    products: Count
    materials: Count
    quality: Percent
    area: Count | None = None
    on_time: Count | None = None
    orders: Count | None = None
    baseline_area: Count | None = None
    baseline_on_time: Count | None = None
    completed: Count | None = None
    lots: Count | None = None


class LeanPublish(_Model):
    revision: Revision
    demo: LeanDemo


class LeanToken(_Model):
    token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


class _PrivateRoute(APIRoute):
    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handle = super().get_route_handler()

        async def private(request: Request) -> Response:
            remaining = 512 if request.url.path == DEMO_PATH else 3_500_000
            if request.method in ("POST", "PUT") and (
                request.headers.get("content-type", "").split(";")[0].lower() != "application/json"
            ):
                raise HTTPException(415, "Expected JSON")

            async def receive() -> Message:
                nonlocal remaining
                message = await request.receive()
                remaining -= len(message.get("body", b""))
                if remaining < 0:
                    raise HTTPException(413, "Request too large")
                return message

            try:
                response = await handle(Request(request.scope, receive))
            except HTTPException as error:
                error.headers = {**(error.headers or {}), "Cache-Control": "no-store"}
                raise
            except (RequestValidationError, RecursionError):
                # Never echo names, submitted documents or share tokens in errors.
                response = Response(status_code=422)
            response.headers["Cache-Control"] = "no-store"
            return response

        return private


router = APIRouter(prefix=PREFIX, tags=["Lean or Leave"], route_class=_PrivateRoute)


@contextmanager
def _transaction(request: Request, *, read_only: bool = False) -> Iterator[Connection]:
    engine: Engine | None = request.app.state.database_engine
    if not read_only and request.method != "GET" and request.url.path != DEMO_PATH:
        engine = getattr(request.app.state, "lean_writer", engine)
    if engine is None:
        raise HTTPException(503, "Site storage unavailable")
    try:
        with engine.begin() as conn:
            yield conn
    except (SQLAlchemyError, ValidationError, DatabaseWriteTargetError):
        raise HTTPException(503, "Site storage unavailable") from None


def _owner(request: Request) -> str:
    settings: Settings = request.app.state.settings
    if not settings.clerk_enabled:
        if (
            settings.app_env == "production"
            or settings.database_target_environment == "production"
            or request.url.path.startswith(TWIN_PATH)
        ):
            raise HTTPException(503, "Workspace authentication unavailable")
        return "legacy"
    # Private reads are authenticated by the application middleware. Demo reads
    # only resolve the currently configured owner's published capability.
    owner = settings.clerk_owner_user_id
    if not owner or (
        request.url.path not in (DEMO_PATH, PUBLIC_TWIN_PATH)
        and getattr(request.state, "clerk_user_id", None) != owner
    ):
        raise HTTPException(403, "Owner required")
    return owner


_p = projects.c
_v = versions.c
_identity = (_p.id, _p.work_id, _p.parent_id, _p.kind, _p.demo_digest.is_not(None).label("shared"))
_summary = (*_identity, _p.name, _p.revision, _p.updated_at)
_twin_summary = (*_summary, _p.demo["revision"].as_integer().label("published_revision"))


def _twin_id(owner: str) -> UUID:
    # One stable, owner-scoped root. Legacy projects always use random UUID4s.
    return uuid5(NAMESPACE_URL, f"urn:lean-lab:factory-twin:{owner}")


def _twin_marker(project_id: UUID) -> str:
    # This cannot equal any hex digest accepted by the legacy capability route.
    return f"factory-twin:{project_id}"


def _project(request: Request, project_id: UUID) -> sa.ColumnElement[bool]:
    return sa.and_(_p.id == project_id, _p.owner_id == _owner(request))


def _legacy_project(request: Request, project_id: UUID) -> sa.ColumnElement[bool]:
    if project_id == _twin_id(_owner(request)):
        raise HTTPException(404, "Project not found")
    return _project(request, project_id)


def _require_revision(conn: Connection, where: sa.ColumnElement[bool], revision: int) -> None:
    current = conn.scalar(sa.select(_p.revision).where(where).with_for_update())
    if current is None:
        raise HTTPException(404, "Project not found")
    if current != revision:
        raise HTTPException(409, "Project changed. Reload before saving.")


@router.get("/projects")
def list_lean_projects(request: Request) -> list[LeanSummary]:
    with _transaction(request) as conn:
        owner = _owner(request)
        rows = conn.execute(
            sa.select(*_summary)
            .where(_p.owner_id == owner, _p.id != _twin_id(owner))
            .order_by(_p.updated_at.desc(), _p.id)
        )
        return [LeanSummary.model_validate(row) for row in rows.mappings()]


@router.post("/projects", response_model_exclude_unset=True)
def create_lean_project(request: Request, value: LeanCreate) -> LeanProject:
    with _transaction(request) as conn:
        project_id = uuid4()
        work_id = project_id
        if value.parent_id is not None:
            parent_work = conn.scalar(
                sa.select(_p.work_id).where(_legacy_project(request, value.parent_id))
            )
            if parent_work is None:
                raise HTTPException(404, "Parent not found")
            work_id = parent_work
        row = (
            conn.execute(
                sa.insert(projects)
                .values(
                    id=project_id,
                    work_id=work_id,
                    parent_id=value.parent_id,
                    owner_id=_owner(request),
                    kind=value.kind,
                    name=value.name,
                    document=value.document.model_dump(exclude_unset=True),
                    revision=1,
                    updated_at=datetime.now(UTC),
                )
                .returning(*_summary, _p.document)
            )
            .mappings()
            .one()
        )
        return LeanProject.model_validate(row)


@router.get("/projects/{project_id}", response_model_exclude_unset=True)
def read_lean_project(request: Request, project_id: UUID) -> LeanProject:
    with _transaction(request) as conn:
        row = (
            conn.execute(
                sa.select(*_summary, _p.document).where(_legacy_project(request, project_id))
            )
            .mappings()
            .first()
        )
        if row is None:
            raise HTTPException(404, "Project not found")
        return LeanProject.model_validate(row)


@router.put("/projects/{project_id}")
def save_lean_project(request: Request, project_id: UUID, value: LeanSave) -> LeanSummary:
    with _transaction(request) as conn:
        where = _legacy_project(request, project_id)
        _require_revision(conn, where, value.revision)
        contents = dict(
            revision=value.revision + 1,
            name=value.name,
            document=value.document.model_dump(exclude_unset=True),
        )
        now = datetime.now(UTC)
        row = (
            conn.execute(
                sa.update(projects)
                .where(where)
                .values(**contents, updated_at=now)
                .returning(*_summary)
            )
            .mappings()
            .one()
        )
        if value.label is not None:
            conn.execute(
                sa.insert(versions).values(
                    **contents, project_id=project_id, label=value.label, created_at=now
                )
            )
        return LeanSummary.model_validate(row)


@router.get("/projects/{project_id}/versions")
def list_lean_versions(request: Request, project_id: UUID) -> list[LeanVersion]:
    with _transaction(request) as conn:
        if not conn.scalar(sa.select(_p.id).where(_project(request, project_id))):
            raise HTTPException(404, "Project not found")
        rows = conn.execute(
            sa.select(_v.revision, _v.label, _v.created_at)
            .where(_v.project_id == project_id)
            .order_by(_v.revision.desc())
        )
        return [LeanVersion.model_validate(row) for row in rows.mappings()]


@router.get("/projects/{project_id}/versions/{revision}", response_model_exclude_unset=True)
def read_lean_version(request: Request, project_id: UUID, revision: int) -> LeanProject:
    with _transaction(request) as conn:
        row = (
            conn.execute(
                sa.select(
                    *_identity, _v.name, _v.revision, _v.created_at.label("updated_at"), _v.document
                )
                .join_from(projects, versions)
                .where(_project(request, project_id), _v.revision == revision)
            )
            .mappings()
            .first()
        )
        if row is None:
            raise HTTPException(404, "Version not found")
        return LeanProject.model_validate(row)


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


@router.post("/projects/{project_id}/share")
def publish_lean_demo(request: Request, project_id: UUID, value: LeanPublish) -> LeanToken:
    with _transaction(request) as conn:
        where = _legacy_project(request, project_id)
        _require_revision(conn, where, value.revision)
        token = secrets.token_urlsafe(32)
        conn.execute(
            sa.update(projects)
            .where(where)
            .values(demo_digest=_digest(token), demo=value.demo.model_dump(exclude_none=True))
        )
        return LeanToken(token=token)


@router.delete("/projects/{project_id}/share", status_code=204)
def revoke_lean_demo(request: Request, project_id: UUID) -> None:
    with _transaction(request) as conn:
        row = conn.scalar(
            sa.update(projects)
            .where(_legacy_project(request, project_id))
            .values(demo_digest=None, demo=sa.null())
            .returning(_p.id)
        )
        if row is None:
            raise HTTPException(404, "Project not found")


@router.post("/demo", response_model_exclude_none=True)
def read_lean_demo(request: Request, value: LeanToken) -> LeanDemo:
    with _transaction(request) as conn:
        projection = conn.scalar(
            sa.select(_p.demo).where(
                _p.demo_digest == _digest(value.token), _p.owner_id == _owner(request)
            )
        )
        if projection is None:
            raise HTTPException(404, "Demo not found")
        return LeanDemo.model_validate(projection)


@router.get("/factory-twin", response_model_exclude_unset=True)
def read_twin(request: Request) -> TwinProject:
    with _transaction(request) as conn:
        project_id = _twin_id(_owner(request))
        row = (
            conn.execute(
                sa.select(*_twin_summary, _p.document).where(_project(request, project_id))
            )
            .mappings()
            .first()
        )
        if row is None:
            raise HTTPException(404, "Draft not found")
        return TwinProject.model_validate(row)


@router.put("/factory-twin")
def save_twin(request: Request, value: TwinSave) -> TwinSummary:
    """Save a private revision. Only revision zero can create the first draft."""
    with _transaction(request) as conn:
        owner = _owner(request)
        project_id = _twin_id(owner)
        now = datetime.now(UTC)
        first = value.revision == 0
        contents = dict(
            revision=value.revision + 1,
            name="The Plant" if first else value.name,
            document=value.document.model_dump(exclude_unset=True),
        )
        if first:
            # Conflict handling also covers two simultaneous first saves.
            row = (
                conn.execute(
                    insert(projects)
                    .values(
                        **contents,
                        id=project_id,
                        work_id=project_id,
                        owner_id=owner,
                        kind="work",
                        updated_at=now,
                    )
                    .on_conflict_do_nothing(index_elements=[_p.id])
                    .returning(*_twin_summary)
                )
                .mappings()
                .first()
            )
            if row is None:
                raise HTTPException(409, "Draft already exists. Reload before saving.")
        else:
            where = _project(request, project_id)
            _require_revision(conn, where, value.revision)
            row = (
                conn.execute(
                    sa.update(projects)
                    .where(where)
                    .values(**contents, updated_at=now)
                    .returning(*_twin_summary)
                )
                .mappings()
                .one()
            )
        label = "Initial draft" if first else value.label
        if label:
            conn.execute(
                sa.insert(versions).values(
                    **contents, project_id=project_id, label=label, created_at=now
                )
            )
        return TwinSummary.model_validate(row)


def _project_twin(raw: Any) -> LeanDocument:
    # Validate anonymous operator IDs before projection, including on reads of
    # stored snapshots. Never send new private extension fields to a visitor.
    document = LeanDocument.model_validate(raw)
    projected = public_twin(document.model_dump(exclude_unset=True, exclude={"backlog"}))
    return LeanDocument.model_validate(projected)


@router.post("/factory-twin/publish")
def publish_twin(request: Request, value: TwinPublication) -> TwinPublication:
    """Publish exactly the saved revision. A later draft save cannot change it."""
    with _transaction(request) as conn:
        project_id = _twin_id(_owner(request))
        where = _project(request, project_id)
        _require_revision(conn, where, value.revision)
        row = conn.execute(sa.select(_p.name, _p.document).where(where)).one()
        try:
            projection = _project_twin(row.document)
        except ValueError:
            raise HTTPException(422, "Invalid Factory Twin data") from None
        # A manual checkpoint for this revision has priority. Republishing
        # cannot change a checkpoint, even its label or creation time.
        conn.execute(
            insert(versions)
            .values(
                project_id=project_id,
                revision=value.revision,
                name=row.name,
                label="Published",
                created_at=datetime.now(UTC),
                document=row.document,
            )
            .on_conflict_do_nothing(index_elements=[_v.project_id, _v.revision])
        )
        conn.execute(
            sa.update(projects)
            .where(where)
            .values(
                demo_digest=_twin_marker(project_id),
                demo={
                    "revision": value.revision,
                    "document": projection.model_dump(exclude_unset=True),
                },
            )
        )
        return value


@router.get("/factory-twin/public", response_model_exclude_unset=True)
def read_public_twin(request: Request) -> LeanDocument:
    """Service-only read of the current public copy. Never falls back to a draft."""
    with _transaction(request) as conn:
        project_id = _twin_id(_owner(request))
        projection = conn.scalar(
            sa.select(_p.demo["document"]).where(
                _project(request, project_id), _p.demo_digest == _twin_marker(project_id)
            )
        )
        if projection is None:
            raise HTTPException(404, "Factory Twin not published")
        try:
            return _project_twin(projection)
        except ValueError:
            raise HTTPException(503, "Published copy unavailable") from None


def _review_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    if not settings.clerk_enabled:
        raise HTTPException(503, "Workspace authentication unavailable")
    _owner(request)
    return settings


@router.post("/vsm/draft")
def propose_process(request: Request, value: VsmRequest) -> VsmResponse:
    return draft_vsm(value, _review_settings(request))


@router.post("/assistant/chat")
def discuss_twin(request: Request, value: TwinChatRequest) -> TwinChatResponse:
    return chat_about_twin(value, _review_settings(request))


@router.post("/assistant/lookup")
def lookup_saved_plant(request: Request, value: TwinLookupRequest) -> TwinLookupResult:
    """Get matching saved records only, using the authenticated owner's read connection."""
    _review_settings(request)
    with _transaction(request, read_only=True) as conn:
        return lookup_twin(conn, _project(request, value.project_id), value)
