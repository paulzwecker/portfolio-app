"""Owner-only site documents and explicitly published, frozen demo projections."""

import hashlib
import json
import secrets
from collections.abc import Callable, Coroutine, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from typing import Annotated, Any, Literal, Self
from uuid import UUID, uuid4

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
    model_validator,
)
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.exc import SQLAlchemyError
from starlette.types import Message

from portfolio_api.database_write_target import DatabaseWriteTargetError
from portfolio_api.lean_schema import projects, versions
from portfolio_api.settings import Settings

PREFIX = "/v1/lean-or-leave"
DEMO_PATH = PREFIX + "/demo"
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


class LeanStudy(_Model):
    plan: dict[str, Any]
    options: dict[str, Any]


class _Operator(_Model):
    id: str = Field(pattern=r"^P[0-9]{3,8}$")
    name: str
    shift: Literal["Früh", "Spät", "Nacht"]
    skills: list[str]


class LeanDocument(_Model):
    # The web simulation engine validates the evolving Site/WeekPlan structures.
    # Preserve their JSON verbatim, including optional and future nested fields.
    site: dict[str, Any]
    study: LeanStudy | None = None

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
        codes: set[str] = set()
        for row in self.site["people"]:
            person = _Operator.model_validate(row)
            if person.name != person.id or person.id in codes:
                raise ValueError("Anonymous operator codes required")
            codes.add(person.id)
        # Reject JSON values that PostgreSQL JSONB cannot store.
        serialized = json.dumps(self.model_dump(), allow_nan=False, ensure_ascii=False).encode()
        if b"\\u0000" in serialized:
            raise ValueError("Invalid document")
        return self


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
def _transaction(request: Request) -> Iterator[Connection]:
    engine: Engine | None = request.app.state.database_engine
    if request.method != "GET" and request.url.path != DEMO_PATH:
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
        if settings.app_env == "production" or settings.database_target_environment == "production":
            raise HTTPException(503, "Workspace authentication unavailable")
        return "legacy"
    # Private reads are authenticated by the application middleware. Demo reads
    # only resolve the currently configured owner's published capability.
    owner = settings.clerk_owner_user_id
    if not owner or (
        request.url.path != DEMO_PATH and getattr(request.state, "clerk_user_id", None) != owner
    ):
        raise HTTPException(403, "Owner required")
    return owner


_p = projects.c
_v = versions.c
_identity = (_p.id, _p.work_id, _p.parent_id, _p.kind, _p.demo_digest.is_not(None).label("shared"))
_summary = (*_identity, _p.name, _p.revision, _p.updated_at)


def _project(request: Request, project_id: UUID) -> sa.ColumnElement[bool]:
    return sa.and_(_p.id == project_id, _p.owner_id == _owner(request))


def _require_revision(conn: Connection, request: Request, project_id: UUID, revision: int) -> None:
    current = conn.scalar(
        sa.select(_p.revision).where(_project(request, project_id)).with_for_update()
    )
    if current is None:
        raise HTTPException(404, "Project not found")
    if current != revision:
        raise HTTPException(409, "Project changed. Reload before saving.")


@router.get("/projects")
def list_lean_projects(request: Request) -> list[LeanSummary]:
    with _transaction(request) as conn:
        rows = conn.execute(
            sa.select(*_summary)
            .where(_p.owner_id == _owner(request))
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
                sa.select(_p.work_id).where(_project(request, value.parent_id))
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
            conn.execute(sa.select(*_summary, _p.document).where(_project(request, project_id)))
            .mappings()
            .first()
        )
        if row is None:
            raise HTTPException(404, "Project not found")
        return LeanProject.model_validate(row)


@router.put("/projects/{project_id}")
def save_lean_project(request: Request, project_id: UUID, value: LeanSave) -> LeanSummary:
    with _transaction(request) as conn:
        _require_revision(conn, request, project_id, value.revision)
        contents = dict(
            revision=value.revision + 1,
            name=value.name,
            document=value.document.model_dump(exclude_unset=True),
        )
        now = datetime.now(UTC)
        row = (
            conn.execute(
                sa.update(projects)
                .where(_project(request, project_id))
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
        _require_revision(conn, request, project_id, value.revision)
        token = secrets.token_urlsafe(32)
        conn.execute(
            sa.update(projects)
            .where(_project(request, project_id))
            .values(demo_digest=_digest(token), demo=value.demo.model_dump(exclude_none=True))
        )
        return LeanToken(token=token)


@router.delete("/projects/{project_id}/share", status_code=204)
def revoke_lean_demo(request: Request, project_id: UUID) -> None:
    with _transaction(request) as conn:
        row = conn.scalar(
            sa.update(projects)
            .where(_project(request, project_id))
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
