"""Private project storage, conflict handling and revocable publication boundary."""

import hashlib
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from typing import Any
from uuid import UUID, uuid4

import pytest
import sqlalchemy as sa
from alembic import command
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy.engine import Engine
from test_clerk_session import PROXY, add_portfolio, production_settings, session

from portfolio_api.database_write_target import (
    LEAN_WRITE_OPERATION,
    DatabaseWriteTargetError,
    install_database_write_target_guard,
)
from portfolio_api.lean_schema import projects, versions
from portfolio_api.lean_sites import DEMO_PATH, PREFIX
from portfolio_api.main import create_app
from portfolio_api.migrations import alembic_config
from portfolio_api.production_migration_preflight import (
    LEAN_RELEASE,
    ProductionMigrationPreflightError,
    _check_lean_schema,
)
from portfolio_api.settings import Settings

PATH = PREFIX + "/projects"
SERVICE = PROXY["X-API-Access-Token"]
PERSON = {"id": "P001", "name": "P001", "skills": ["mixer"], "shift": "Früh"}
SITE = {
    "name": "Private site",
    "width": 500,
    "height": 800,
    "assets": [{"id": "Confidential"}],
    "people": [PERSON],
    "products": [],
    "materials": [],
}
DOCUMENT = {"site": SITE, "study": {"plan": {"campaign": 2}, "options": {"packaging": "recipe"}}}
WORK = {"name": "My work", "kind": "work", "document": DOCUMENT}
ASSET = {"kind": "mixer", "x": 5, "y": 10, "width": 10, "height": 5}
DEMO: dict[str, Any] = {
    "assets": [ASSET],
    "people": 1,
    "products": 2,
    "materials": 3,
    "quality": 83,
    "orders": 20,
    "baseline_area": 11,
    "area": 14,
    "baseline_on_time": 12,
    "on_time": 14,
    "completed": 2,
    "lots": 4,
}


def _client(engine: Engine | None, owner: str | None = None) -> TestClient:
    # Drive production HTTP authentication with no cloud connection or workers.
    settings = Settings(
        _env_file=None,
        app_env="production",
        api_access_token=SecretStr(SERVICE),
        database_url=SecretStr(
            "postgresql+psycopg://user:pw@127.0.0.1/lean_test?sslmode=verify-full"
        ),
        clerk_owner_user_id=owner,
    )
    if owner:
        settings = production_settings(uuid4())
        settings.clerk_owner_user_id = owner
    elif engine is not None:
        settings = Settings(_env_file=None, app_env="development")
    app = create_app(settings)
    app.state.database_engine = engine
    app.state.lean_writer = engine
    return TestClient(app, headers={"X-API-Access-Token": SERVICE})


@pytest.fixture(scope="module")
def unavailable() -> TestClient:
    return _client(None)


def test_service_auth_and_request_limits(unavailable: TestClient) -> None:
    for path in (PATH, DEMO_PATH):
        assert (
            unavailable.post(path, json={}, headers={"X-API-Access-Token": "wrong"}).status_code
            == 401
        )
    assert unavailable.get(PATH).status_code == 503
    assert unavailable.post(PATH, content="private").status_code == 415
    assert unavailable.post(PATH, json={"private": "x" * 3_500_000}).status_code == 413
    assert unavailable.post(DEMO_PATH, json={"token": "x" * 512}).status_code == 413
    assert unavailable.get(DEMO_PATH).status_code == 404
    assert unavailable.post(DEMO_PATH + "?token=private").status_code == 404
    assert unavailable.post(DEMO_PATH, headers={"Authorization": "Bearer wrong"}).status_code == 404
    response = unavailable.post(DEMO_PATH, json={"token": "private"})
    assert response.status_code == 422 and "private" not in response.text
    assert response.headers["Cache-Control"] == "no-store"


def test_reject_invalid_documents_and_operational_pii(unavailable: TestClient) -> None:
    cases: list[dict[str, Any]] = [
        {"kind": "draft"},
        {"parent_id": str(uuid4())},
        {"name": "  "},
        {"document": {"site": {}}},
        {"document": {"site": {**SITE, "people": [{**PERSON, "name": "Sensitive"}]}}},
        {"document": {"site": {**SITE, "people": [{**PERSON, "email": "Sensitive"}]}}},
        {"document": {"site": {**SITE, "people": [PERSON, PERSON]}}},
        {"document": {"site": {**SITE, "assets": ["Sensitive\0"]}}},
    ]
    for invalid in cases:
        response = unavailable.post(PATH, json={**WORK, **invalid})
        assert response.status_code == 422 and "Sensitive" not in response.text


def test_reject_free_text_and_unquantized_demo_data(unavailable: TestClient) -> None:
    for invalid in (
        {"title": "Sensitive"},
        {"assets": [{**ASSET, "id": "Sensitive"}]},
        {"assets": [{**ASSET, "kind": "Sensitive"}]},
        {"assets": [{**ASSET, "x": 1.1}]},
        {"assets": [{**ASSET, "x": 13}]},
        {"assets": [{**ASSET, "height": 110}]},
        {"area": "12"},
        {"people": -1},
        {"quality": True},
    ):
        response = unavailable.post(
            f"{PATH}/{uuid4()}/share", json={"revision": 1, "demo": {**DEMO, **invalid}}
        )
        assert response.status_code == 422 and "Sensitive" not in response.text


@pytest.fixture
def owner(postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    # Real session verification and production binding checks with an isolated
    # issuer, test portfolio and a guarded, loopback-only PostgreSQL connection.
    target = uuid4()
    add_portfolio(postgres_engine, target)
    settings = Settings(
        _env_file=None,
        app_env="development",
        database_target_environment="development",
        database_target_database=postgres_engine.url.database,
        database_local_test_writes_authorized=True,
    )
    install_database_write_target_guard(postgres_engine, settings, operation=LEAN_WRITE_OPERATION)

    monkeypatch.setattr(
        "portfolio_api.main.create_database_engine", lambda *a, **kw: postgres_engine
    )
    with TestClient(create_app(production_settings(target)), headers=PROXY | session()) as client:
        yield client


@pytest.mark.integration
def test_work_tree_is_independent_and_owner_only(
    owner: TestClient, postgres_engine: Engine
) -> None:
    first = owner.post(PATH, json=WORK).json()
    assert first["work_id"] == first["id"] and not first["shared"] and first["parent_id"] is None
    assert first["document"] == DOCUMENT
    second = owner.post(PATH, json={**WORK, "name": "Werk 2"}).json()
    draft = owner.post(PATH, json={**WORK, "kind": "draft", "parent_id": first["id"]}).json()
    variant = owner.post(PATH, json={**WORK, "kind": "variant", "parent_id": draft["id"]}).json()
    assert first["work_id"] == draft["work_id"] == variant["work_id"] != second["work_id"]
    assert variant["parent_id"] == draft["id"]
    path = f"{PATH}/{first['id']}"
    assert owner.get(path).json() == first
    summaries = owner.get(PATH).json()
    assert len(summaries) == 4 and all("document" not in item for item in summaries)
    assert (
        owner.post(PATH, json={**WORK, "kind": "variant", "parent_id": str(uuid4())}).status_code
        == 404
    )
    other = _client(postgres_engine, "user_other")
    assert other.get(PATH).status_code == 401
    other.headers.update(session())
    assert other.get(PATH).status_code == 403
    other.headers.update(session(sub="user_other"))
    assert other.get(PATH).json() == [] and other.get(path).status_code == 404
    assert (
        other.post(PATH, json={**WORK, "kind": "variant", "parent_id": first["id"]}).status_code
        == 404
    )
    assert other.get(path + "/versions").status_code == 404
    assert other.delete(path + "/share").status_code == 404
    assert other.post(path + "/share", json={"revision": 1, "demo": DEMO}).status_code == 404


@pytest.mark.integration
def test_concurrent_save_immutable_versions_and_restore(
    owner: TestClient, postgres_engine: Engine
) -> None:
    path = f"{PATH}/{owner.post(PATH, json=WORK).json()['id']}"

    def save(name: str) -> int:
        return owner.put(
            path, json={"revision": 1, "name": name, "label": "Before change", "document": DOCUMENT}
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(save, ["Alpha", "Beta"])) == [200, 409]
    current = owner.get(path).json()
    assert current["revision"] == 2
    update = {"revision": 2, "name": "Changed", "document": {"site": SITE}}
    assert owner.put(path, json=update).json()["revision"] == 3
    assert owner.get(path).json()["document"] == {"site": SITE}
    snapshot = owner.get(path + "/versions/2").json()
    assert snapshot == current
    assert owner.get(path + "/versions/3").status_code == 404
    assert owner.get(path + "/versions").json() == [
        {"revision": 2, "label": "Before change", "created_at": snapshot["updated_at"]}
    ]
    assert (
        owner.put(
            path,
            json={
                "revision": 3,
                "label": "Restored",
                "name": snapshot["name"],
                "document": snapshot["document"],
            },
        ).json()["revision"]
        == 4
    )
    assert owner.get(path).json()["document"] == DOCUMENT
    assert owner.get(path + "/versions/2").json() == snapshot
    for mutation in (
        sa.delete(projects),
        sa.update(versions).values(label="mutated"),
        sa.text("DELETE FROM companies"),
    ):
        with (
            pytest.raises(DatabaseWriteTargetError, match="write_permission_scope_mismatch"),
            postgres_engine.begin() as conn,
        ):
            conn.execute(mutation)


@pytest.mark.integration
def test_publication_is_redacted_frozen_rotatable_and_revocable(
    owner: TestClient, postgres_engine: Engine
) -> None:
    public = _client(postgres_engine, "user_owner")
    project = owner.post(PATH, json=WORK).json()
    path = f"{PATH}/{project['id']}"
    share = path + "/share"
    token = owner.post(share, json={"revision": 1, "demo": DEMO}).json()
    assert len(token["token"]) == 43 and set(token) == {"token"}
    assert owner.get(path).json() == {**project, "shared": True}
    with postgres_engine.connect() as conn:
        digest, redacted = conn.execute(sa.select(projects.c.demo_digest, projects.c.demo)).one()
        assert digest == hashlib.sha256(token["token"].encode()).hexdigest() and redacted == DEMO
    assert (
        owner.put(
            path,
            json={
                "name": "New private name",
                "revision": 1,
                "document": {"site": {**SITE, "assets": []}},
            },
        ).status_code
        == 200
    )
    assert owner.post(share, json={"revision": 1, "demo": DEMO}).status_code == 409
    projection = public.post(DEMO_PATH, json=token)
    assert projection.json() == DEMO and projection.headers["Cache-Control"] == "no-store"
    assert _client(postgres_engine, "user_other").post(DEMO_PATH, json=token).status_code == 404
    replacement = owner.post(
        share, json={"revision": 2, "demo": {**DEMO, "assets": [], "lots": None}}
    ).json()
    assert public.post(DEMO_PATH, json=token).status_code == 404
    new = public.post(DEMO_PATH, json=replacement).json()
    assert new["assets"] == [] and "lots" not in new
    assert owner.delete(share).status_code == 204
    assert public.post(DEMO_PATH, json=replacement).status_code == 404
    assert not owner.get(path).json()["shared"]


@pytest.mark.integration
def test_schema_protects_recorded_work(postgres_engine: Engine) -> None:
    client = _client(postgres_engine)
    project = client.post(PATH, json=WORK).json()
    path = f"{PATH}/{project['id']}"
    assert (
        client.put(
            path, json={"name": "New", "revision": 1, "label": "v2", "document": DOCUMENT}
        ).status_code
        == 200
    )
    with postgres_engine.begin() as connection:
        _check_lean_schema(connection, require_empty=False)
        with pytest.raises(ProductionMigrationPreflightError, match="lean_schema_not_empty"):
            _check_lean_schema(connection, require_empty=True)
    with pytest.raises(sa.exc.DBAPIError, match="immutable"), postgres_engine.begin() as conn:
        conn.execute(sa.delete(versions).where(versions.c.project_id == UUID(project["id"])))
    with pytest.raises(RuntimeError, match="Retain Lean"), postgres_engine.begin() as conn:
        config = alembic_config()
        config.attributes["connection"] = conn
        command.downgrade(config, LEAN_RELEASE.predecessor)
    assert client.get(path + "/versions/2").json()["name"] == "New"
