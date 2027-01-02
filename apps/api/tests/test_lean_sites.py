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
from portfolio_api.lean_public_twin import public_twin
from portfolio_api.lean_schema import projects, versions
from portfolio_api.lean_sites import DEMO_PATH, PREFIX, PUBLIC_TWIN_PATH, TWIN_PATH, LeanDocument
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
BACKLOG = {
    "component": "Private transport note",
    "kind": "model",
    "purpose": "Bring a sample to the lab.",
    "priority": "medium",
    "rationale": "Delay before release is unknown.",
    "targetId": "process:previous",
    "question": "Who walks the sample to the lab?",
    "id": "sample-transport",
    "source": "assistant",
    "status": "open",
    "scope": "Incoming lot",
    "blockId": "sample",
    "rule": "",
}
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


PUBLISH = TWIN_PATH + "/publish"


def test_twin_requires_owner_or_unambiguous_public_proxy(unavailable: TestClient) -> None:
    service = _client(None, "user_owner")
    assert service.get(TWIN_PATH).status_code == 401
    assert service.put(TWIN_PATH, json={}).status_code == 401
    assert service.post(PUBLISH, json={"revision": 1}).status_code == 401
    assert service.get(TWIN_PATH, headers=session(sub="user_other")).status_code == 403
    assert service.get(TWIN_PATH, headers=session()).status_code == 503
    assert service.get(PUBLIC_TWIN_PATH).status_code == 503
    assert service.get(PUBLIC_TWIN_PATH + "?revision=1").status_code == 404
    assert service.get(PUBLIC_TWIN_PATH, headers=session()).status_code == 404
    assert service.post(PUBLIC_TWIN_PATH, json={}).status_code == 404
    assert service.get(PUBLIC_TWIN_PATH, headers={"X-API-Access-Token": "wrong"}).status_code == 401
    service.headers.clear()
    assert service.get(PUBLIC_TWIN_PATH).status_code == 404
    assert (
        service.get(PUBLIC_TWIN_PATH, headers=[("X-API-Access-Token", SERVICE)] * 2).status_code
        == 404
    )
    for invalid in ({"revision": 0}, {"revision": 1, "document": DOCUMENT}):
        assert unavailable.post(PUBLISH, json=invalid).status_code == 422
    for invalid_revision in (-1, 0.1, "1", True, 2_147_483_647):
        assert (
            unavailable.put(
                TWIN_PATH, json={"revision": invalid_revision, "document": DOCUMENT}
            ).status_code
            == 422
        )


def test_only_public_maintenance_and_kanban_inputs_survive_projection() -> None:
    service = {"duration": 30, "elapsed": 99, "notes": "private"}
    supply = {"unitsPerSlot": 12.5, "leadMinutes": 20, "owner": "private"}
    part = {"name": "Motor", "hours": 100, "maintenance": service}
    assets = [
        {"id": "M1", "parts": [part]},
        {"id": "K1", "place": {"reorderAt": 1, "replenishment": supply}},
    ]
    doc = {"site": {**SITE, "assets": assets}}
    projected = public_twin(doc)
    machine, kanban = projected["site"]["assets"]
    assert machine["parts"][0]["maintenance"] == {"duration": 30, "elapsed": 99}
    assert kanban["place"]["replenishment"] == {"unitsPerSlot": 12.5, "leadMinutes": 20}
    assert "private" not in str(projected)
    assert public_twin(projected) == projected
    for field, invalid in [("elapsed", 101), ("duration", 0), ("elapsed", True)]:
        with pytest.raises(ValueError):
            public_twin(
                {
                    "site": {
                        **SITE,
                        "assets": [
                            {"parts": [{**part, "maintenance": {**service, field: invalid}}]}
                        ],
                    }
                }
            )
    for field, bad_input in [("unitsPerSlot", 0), ("leadMinutes", True), ("leadMinutes", 12.5)]:
        with pytest.raises(ValueError):
            public_twin(
                {
                    "site": {
                        **SITE,
                        "assets": [{"place": {"replenishment": {**supply, field: bad_input}}}],
                    }
                }
            )


def test_shift_policy_and_attendance_are_projected_without_private_data() -> None:
    policy = {
        "enabled": True,
        "mode": "adaptive",
        "walkMinutes": 3,
        "handoverMinutes": 5,
        "seed": 1,
        "relief": True,
        "interruptSetup": True,
        "autonomousMixing": True,
        "regular": {"earliest": 180, "latest": 270, "duration": 30, "notes": "private"},
        "flexible": {"earliest": 315, "latest": 420, "duration": 15},
        "notes": "private",
    }
    phase = {"name": "Dispense", "minutes": 10, "attendance": "continuous", "notes": "private"}
    site = {**SITE, "shiftPolicy": policy, "assets": [{"recipes": [{"phases": [phase]}]}]}
    study = {"plan": {"orders": []}, "options": {"breakMode": "random"}}
    published = public_twin({"site": site, "study": study})
    assert "private" not in str(published)
    assert published["site"]["shiftPolicy"]["regular"]["duration"] == 30
    assert published["site"]["assets"][0]["recipes"][0]["phases"][0]["attendance"] == "continuous"
    assert published["study"]["options"]["breakMode"] == "random"
    assert public_twin(published) == published
    invalid_policies: list[dict[str, object]] = [
        {"mode": "other"},
        {"seed": True},
        {"walkMinutes": -1},
        {"flexible": {"earliest": 270, "latest": 420, "duration": 15}},
    ]
    for invalid in invalid_policies:
        with pytest.raises(ValueError):
            public_twin({"site": {**site, "shiftPolicy": {**policy, **invalid}}})


def test_mixer_charges_are_linked_ordered_and_safe_to_publish() -> None:
    material = {"id": "base", "name": "Base", "unit": "kg"}
    line = {"name": "Base", "materialId": "base", "amount": 25, "unit": "kg"}
    phase = {"name": "Pour", "minutes": 3, "attendance": "manual"}
    charge = {**phase, "charge": "base"}
    settings = {"materialId": "base", "shortfall": 0.25, "topUpMinutes": 5}
    check = {**phase, "name": "Confirm", "check": settings}

    def publish(
        phases: list[dict[str, Any]],
        *,
        kind: str = "mixer",
        duplicate: bool = False,
    ) -> dict[str, Any]:
        recipe = {"phases": phases, "inputs": [line, line] if duplicate else [line]}
        asset = {"id": "M1", "kind": kind, "recipes": [recipe]}
        template = {"steps": [{"kind": kind, **recipe}]}
        return public_twin(
            {"site": {**SITE, "assets": [asset], "products": [template], "materials": [material]}}
        )

    exported = publish(
        [{**charge, "private": "hide"}, {**check, "check": {**settings, "notes": "hide"}}]
    )
    assert exported["site"]["assets"][0]["recipes"][0]["phases"] == [charge, check]
    assert exported["site"]["products"][0]["steps"][0]["phases"] == [charge, check]
    assert public_twin(exported) == exported
    assert "hide" not in str(exported)
    publish([charge, {**check, "check": {**settings, "shortfall": 0}}])
    for invalid in (
        {"materialId": "missing"},
        {"shortfall": 25},
        {"shortfall": -0.1},
        {"shortfall": False},
        {"topUpMinutes": 0},
        {"topUpMinutes": 1.5},
        {"topUpMinutes": 10081},
    ):
        with pytest.raises(ValueError):
            publish([charge, {**check, "check": {**settings, **invalid}}])
    for invalid_phases in (
        [check, charge],
        [charge, charge],
        [charge, check, check],
        [{**charge, "attendance": "automatic"}],
        [{**charge, "name": "Cleaning"}],
        [{**charge, "charge": "unknown"}],
        [{**charge, "check": settings}],
    ):
        with pytest.raises(ValueError):
            publish(invalid_phases)
    with pytest.raises(ValueError):
        publish([charge], kind="film")
    with pytest.raises(ValueError):
        publish([charge], duplicate=True)


def test_public_web_recipes_preserve_both_scrap_lengths_and_exclude_notes() -> None:
    web = {"rolls": 2, "lengthM": 500, "minM": 400, "maxM": 1000, "widthM": 1}
    recipe = {"web": web, "startupScrapM": 12.5, "changeoverScrapM": 0}

    def publish(kind: str, values: dict[str, Any]) -> dict[str, Any]:
        asset = {"kind": kind, "id": "T1", "recipes": [values]}
        result = public_twin({"site": {**SITE, "assets": [asset]}})
        return dict(result["site"]["assets"][0]["recipes"][0])

    for kind in ("film", "tape"):
        assert publish(kind, {**recipe, "private": "omit"}) == recipe
    for value in (True, "20", -1, 0.001, 1_000_001):
        with pytest.raises(ValueError):
            publish("film", {**recipe, "startupScrapM": value})
    for kind, unit, field in (
        ("mixer", "kg", "startupScrapKg"),
        ("slitter", "m", "changeoverScrapM"),
    ):
        values = {"inputs": [{"unit": unit, "amount": 100}], field: 5}
        assert publish(kind, values) == values
        with pytest.raises(ValueError):
            publish(kind, {**values, field: 100})
    with pytest.raises(ValueError):
        publish("mixer", recipe)
    with pytest.raises(ValueError):
        publish("film", {"changeoverScrapM": 3})


def test_timed_filling_uses_an_allowed_output_pack_and_projects_only_its_times() -> None:
    defaults: dict[str, Any] = {"minutesPerContainer": 6, "minutesPerSlot": 0}
    settings = {**defaults, "container": "Drum"}
    variant = {"container": "Drum", "quantity": 80, "containersPerSlot": 2}
    product = {"id": "p", "steps": [{"kind": "mixer", "id": "mix", "outputMaterialId": "h"}]}
    resin = {
        "id": "h",
        "unit": "kg",
        "container": "Crate",
        "quantity": 250,
        "packVariants": [variant],
    }
    recipe = {
        "productId": "p",
        "stepId": "mix",
        "phases": [
            {"name": "Mix", "minutes": 40},
            {"name": "Fill containers", "minutes": 25},
            {"name": "Cleaning", "minutes": 5},
        ],
        "inputs": [{"name": "Base", "amount": 485, "unit": "kg"}],
    }

    def publish(config: dict[str, Any], *, kind: str = "mixer", **overrides: Any) -> dict[str, Any]:
        r = {**recipe, "filling": config, **overrides}
        mixer = {"kind": kind, "id": "M1", "recipes": [r]}
        site = {**SITE, "materials": [resin], "products": [product], "assets": [mixer]}
        return public_twin({"site": site})

    for config in [settings, defaults]:
        exported = publish({**config, "private": "hide", "quantity": 999})
        assert exported["site"]["assets"][0]["recipes"][0]["filling"] == config
        assert public_twin(exported) == exported
    # 228 / 0.57 rounds slightly above 400. Only a genuine extra partial
    # drum needs a 201st slot. Count the complete BOM, not just its first row.
    variant["quantity"] = 0.57
    inputs = [{"amount": 200, "unit": "kg"}, {"amount": 28, "unit": "kg"}]
    publish(settings, inputs=inputs)
    with pytest.raises(ValueError, match="200 load units"):
        publish(settings, inputs=[*inputs, {"amount": 0.001, "unit": "kg"}])
    variant["quantity"] = 80
    for invalid in (
        {"container": "Cup"},
        {"container": " Drum"},
        {"minutesPerSlot": 0.5},
        {"minutesPerSlot": -1},
        {"minutesPerContainer": 0},
        {"minutesPerContainer": True},
        {"minutesPerContainer": 10081},
    ):
        with pytest.raises(ValueError):
            publish({**settings, **invalid})
    overrides: tuple[dict[str, Any], ...] = (
        {"kind": "film"},
        {"stepId": "missing"},
        {"inputs": []},
        {"inputs": [{"name": "Base", "amount": 485, "unit": "l"}]},
        {"packaging": {"kind": "moulds", "kgPerBox": 260}},
        {"phases": [{"name": "Fill", "minutes": 5}, {"name": "Mix", "minutes": 10}]},
    )
    for override in overrides:
        with pytest.raises(ValueError):
            publish(settings, **override)
    with pytest.raises(ValueError):
        publish(settings, phases=[{"name": "Cleaning", "minutes": 3}])
    variant["container"] = "Crate"
    with pytest.raises(ValueError):
        publish({**settings, "container": "Crate"})


@pytest.mark.parametrize(
    ("material_id", "pack", "kg", "per_slot"),
    [("h", "Drum", 200, 2), ("h4", "Drum", 80, 2), ("h", "Pail", 10, 25), ("h", "Drum", 80, 1)],
)
def test_legacy_occupancy_in_the_default_filling_pack(
    material_id: str, pack: str, kg: int, per_slot: int
) -> None:
    resin = {"id": material_id, "unit": "kg", "container": pack, "quantity": kg}
    step = {"kind": "mixer", "id": "mix", "outputMaterialId": material_id}
    line = {"name": "Base", "amount": 200 * per_slot * kg, "unit": "kg"}
    recipe = {
        "productId": "p",
        "stepId": "mix",
        "inputs": [line],
        "phases": [{"name": "Mix", "minutes": 10}],
        "filling": {"minutesPerContainer": 1, "minutesPerSlot": 0},
    }
    site = {
        **SITE,
        "materials": [resin],
        "products": [{"id": "p", "steps": [step]}],
        "assets": [{"kind": "mixer", "id": "M1", "recipes": [recipe]}],
    }
    public = public_twin({"site": site})
    assert public_twin(public) == public
    with pytest.raises(ValueError, match="200 load units"):
        public_twin({"site": {**site, "materials": [{**resin, "quantity": kg / 2}]}})


def test_public_resin_review_keeps_only_scenario_inputs_on_each_production_order() -> None:
    scenarios = [
        {"hold": False, "delayMinutes": 0},
        {"hold": True, "delayMinutes": 10080, "mixerScrapMinutes": 1},
        {"hold": False, "delayMinutes": 20, "coldScrapMinutes": 10080},
        {"hold": True, "delayMinutes": 5, "mixerScrapMinutes": 40, "coldScrapMinutes": 60},
    ]
    orders: list[dict[str, Any]] = [
        {"id": str(i), "resinReview": config} for i, config in enumerate(scenarios)
    ]
    draft = [
        {
            **row,
            "resinReview": {
                **row["resinReview"],
                "release": True,
                "bypass": True,
                "heldAt": 30,
                "operator": "Private",
                "notes": {"reason": "Private"},
            },
        }
        for row in orders
    ]
    study = {"plan": {"orders": draft}, "options": {"resinReview": scenarios[0]}}
    doc = LeanDocument.model_validate({"site": SITE, "study": study}).model_dump(exclude_unset=True)
    assert doc["study"] == study
    public = public_twin(doc)
    assert public["study"] == {"plan": {"orders": orders}, "options": {}}
    assert public_twin(public) == public


def test_public_resin_review_rejects_bad_times_and_never_waives_a_hold() -> None:
    config = {"hold": False, "delayMinutes": 0}
    graph = {"blocks": [{"id": "ok", "kind": "activity"}, {"id": "stop", "hold": True}]}
    site = {**SITE, "workflows": [{"id": "w", "graph": graph}]}

    def publish(review: object, **fields: Any) -> None:
        order = {"resinReview": review, **fields}
        public_twin({"site": site, "study": {"plan": {"orders": [order]}, "options": {}}})

    malformed: tuple[object, ...] = (
        None,
        [],
        "hold",
        {},
        {"hold": True},
        {"delayMinutes": 0},
        {**config, "hold": 1},
    )
    for invalid in malformed:
        with pytest.raises(ValueError):
            publish(invalid)
    for key in ("delayMinutes", "mixerScrapMinutes", "coldScrapMinutes"):
        for value in (None, False, 0.5, "1", 10081, -1 if key == "delayMinutes" else 0):
            with pytest.raises(ValueError):
                publish({**config, key: value})
    process = {"modelId": "w", "stage": "resin", "releaseId": "ok"}
    publish(config, process=process)
    with pytest.raises(ValueError, match="production order"):
        publish(config, process={**process, "stage": "delivery"})
    with pytest.raises(ValueError, match="weekly process"):
        publish(config, process={**process, "releaseId": "stop"})


def test_project_mixer_cleaning_crew_without_review_evidence() -> None:
    def publish(kind: str, crew: object) -> dict[str, Any]:
        asset = {
            "id": "M2",
            "kind": kind,
            "changeEvents": {"resinCleaningCrew": crew, "reason": "Private"},
            "recipes": [{"phases": [], "uncertainty": {"cycle": {"note": "Private"}}}],
        }
        return public_twin({"site": {**SITE, "assets": [asset]}})

    projected = publish("mixer", 2)
    assert projected["site"]["assets"][0]["changeEvents"] == {"resinCleaningCrew": 2}
    assert projected["site"]["assets"][0]["recipes"] == [{"phases": []}]
    assert public_twin(projected) == projected
    for invalid in [True, 0, 31, 1.5, "2", {"name": "Private"}]:
        with pytest.raises(ValueError):
            publish("mixer", invalid)
    with pytest.raises(ValueError):
        publish("film", 2)


def test_public_material_keeps_loaded_dimensions_and_temperature_bounds() -> None:
    carrier = {
        "kind": "euro-pallet",
        "widthMm": 1200,
        "depthMm": 800,
        "heightMm": 1050,
        "grossKg": 850.5,
    }
    material = {
        "id": "resin",
        "quantity": 200,
        "unit": "kg",
        "containersPerSlot": 4,
        "hazards": ["Toxic", "Water hazardous"],
        "minTemperatureC": -20,
        "maxTemperatureC": 0,
        "carrier": carrier,
    }

    def publish(**changes: Any) -> dict[str, Any]:
        row = {**material, "carrier": {**carrier, "private": "omit"}, **changes}
        return public_twin({"site": {**SITE, "materials": [row, {"id": "legacy"}]}})

    projected = publish()
    assert projected["site"]["materials"] == [material, {"id": "legacy"}]
    assert public_twin(projected) == projected
    invalid_rows: list[dict[str, Any]] = [
        {"minTemperatureC": 1},
        {"maxTemperatureC": False},
        {"maxTemperatureC": 1001},
        {"containersPerSlot": 5},
        {"containersPerSlot": True},
        {"unit": {}},
        {"quantity": -1},
        {"carrier": [carrier]},
        {"carrier": {**carrier, "kind": "other"}},
        {"carrier": {**carrier, "kind": "ibc"}},
        {"carrier": {**carrier, "grossKg": 799}},
        {"carrier": {**carrier, "heightMm": "1000"}},
        {"carrier": {**carrier, "widthMm": 0}},
        {"carrier": {**carrier, "depthMm": float("nan")}},
    ]
    for invalid in invalid_rows:
        with pytest.raises(ValueError):
            publish(**invalid)


def test_public_storage_preserves_inheritance_and_only_known_settings() -> None:
    room = {
        "parentId": "hall",
        "heightM": 4.5,
        "floorSlots": 10,
        "temperatureC": -18,
        "allowed": ["Toxic", "Highly flammable"],
    }
    rack: dict[str, Any] = {
        "parentId": "room",
        "heightM": 3,
        "mode": "kanban",
        "layout": {"bays": 2, "levels": 3, "slots": 4},
        "overrides": [
            {"bay": 1, "temperatureC": -10},
            {"bay": 1, "level": 2, "allowed": []},
            {"bay": 1, "level": 2, "slot": 3, "allowed": ["Toxic"]},
        ],
    }

    def publish(**changes: Any) -> dict[str, Any]:
        storage = {
            **rack,
            "layout": {**rack["layout"], "notes": "Private"},
            "overrides": [{**item, "source": "Private"} for item in rack["overrides"]],
            "draft": "Private",
            **changes,
        }
        assets = [
            {"id": "hall", "kind": "hall"},
            {"id": "room", "kind": "room", "capacity": 24, "storage": {**room, "notes": "Private"}},
            {"id": "rack", "kind": "rack", "capacity": 24, "storage": storage},
        ]
        return public_twin({"site": {**SITE, "assets": assets}})

    result = publish()
    assert result["site"]["assets"][1]["storage"] == room
    assert result["site"]["assets"][2]["storage"] == rack
    assert public_twin(result) == result
    for invalid in (
        {"parentId": "Private"},
        {"parentId": "hall"},
        {"mode": "Private"},
        {"heightM": True},
        {"temperatureC": "Private"},
        {"layout": {"bays": 2, "levels": True, "slots": 4}},
        {"allowed": ["Private"]},
        {"overrides": [{"bay": 1, "allowed": ["Private"]}]},
        {"overrides": [{"bay": 1, "level": 4, "temperatureC": -10}]},
        {"overrides": [{"bay": 1, "slot": 3, "temperatureC": -10}]},
    ):
        with pytest.raises(ValueError):
            publish(**invalid)


def test_public_rack_usage_and_floor_buffers_preserve_assignments_only() -> None:
    private = {"source": "Secret", "notes": "Secret", "futureField": "Secret"}
    place = {
        "material": "Base",
        "materialId": "base",
        "machineId": "m1",
        "occupied": 0,
        "incoming": 1,
    }
    rule = {"unitsPerSlot": 12.5, "leadMinutes": 20}
    level: dict[str, Any] = {
        "level": 1,
        "role": "inbound",
        "place": {**place, "materialIds": ["base", "filler"]},
    }
    slot: dict[str, Any] = {
        "bay": 2,
        "level": 1,
        "slot": 2,
        "role": "kanban",
        "place": {**place, "reorderAt": 0, "replenishment": rule},
    }
    settings = {
        "layout": {"bays": 2, "levels": 2, "slots": 2},
        "mode": "outbound",
        "overrides": [{"level": 1, "temperatureC": -20}],
        "uses": [level, slot],
    }
    draft = {
        **settings,
        "uses": [
            {**level, **private, "place": {**level["place"], **private}},
            {**slot, **private, "place": {**slot["place"], "replenishment": {**rule, **private}}},
        ],
    }
    buffer = {"mode": "inbound", "heightM": 1.5}
    assets = [
        {"id": "m1", "kind": "mixer"},
        {"id": "r", "kind": "rack", "capacity": 8, "storage": draft, "place": {**place, **private}},
        {
            "id": "f",
            "kind": "buffer",
            "capacity": 6,
            "storage": {**buffer, **private},
            "place": place,
        },
    ]
    doc = {"site": {**SITE, "assets": assets, "materials": [{"id": "base"}, {"id": "filler"}]}}
    result = public_twin(doc)
    _, rack, floor = result["site"]["assets"]
    assert rack["storage"] == settings
    assert floor["storage"] == buffer
    assert rack["place"] == floor["place"] == place
    assert "Secret" not in repr(result)
    assert public_twin(result) == result


def test_public_room_gates_preserve_geometry_only() -> None:
    north = {"id": "n", "name": "North", "side": "N", "offset": 25, "widthM": 3}
    east = {"id": "e", "name": "East", "side": "E", "offset": 50, "widthM": 2}
    room = {"id": "r", "kind": "cold", "width": 10, "height": 4}

    def publish(*gates: dict[str, Any], kind: str = "cold") -> dict[str, Any]:
        asset = {**room, "kind": kind, "gates": list(gates)}
        return public_twin({"site": {**SITE, "assets": [asset]}})

    result = publish({**north, "notes": {"private": True}}, east)
    assert result["site"]["assets"] == [{**room, "gates": [north, east]}]
    assert public_twin(result) == result
    for patch in (
        {"id": "n"},
        {"name": "North"},
        {"name": {"notes": "private"}},
        {"side": "N", "offset": 34},
        {"side": "X"},
        {"offset": 95},
        {"offset": False},
        {"widthM": 0},
        {"widthM": "1"},
    ):
        with pytest.raises(ValueError):
            publish(north, {**east, **patch})
    with pytest.raises(ValueError):
        publish(north, kind="rack")


def test_public_storage_rejects_malformed_usage_and_addresses() -> None:
    place = {"material": "", "occupied": 0, "incoming": 0}
    level = {"level": 1, "role": "outbound", "place": place}
    layout = {"bays": 2, "levels": 2, "slots": 2}

    def publish(kind: str, **storage: Any) -> None:
        asset = {"id": "asset", "kind": kind, "capacity": 8, "storage": storage}
        public_twin({"site": {**SITE, "assets": [asset]}})

    invalid: dict[str, Any]
    for invalid in (
        {"level": True},
        {"bay": 3},
        {"level": 0},
        {"slot": 2},
        {"role": "Private"},
        {"role": "kanban"},
        {"place": None},
        {"place": {}},
        {"place": {**place, "materialId": True}},
        {"place": {**place, "machineId": 2}},
        {"place": {**place, "occupied": 0.5}},
        {"place": {**place, "incoming": "Private"}},
        {"place": {**place, "materialIds": [{"name": "Private"}]}},
    ):
        with pytest.raises(ValueError):
            publish("rack", layout=layout, uses=[{**level, **invalid}])
    for invalid in (
        {"uses": [level]},
        {"layout": layout, "uses": [level, level]},
        {"layout": layout, "uses": [{"role": "random", "place": place}]},
        {"layout": layout, "overrides": [{"level": 1, "slot": 1, "allowed": []}]},
    ):
        with pytest.raises(ValueError):
            publish("rack", **invalid)
    for invalid in ({"mode": "kanban"}, {"layout": layout}, {"floorSlots": 8}, {"heightM": True}):
        with pytest.raises(ValueError):
            publish("buffer", **invalid)
    with pytest.raises(ValueError):
        publish("room", mode="inbound")


def test_twin_projection_is_recursive_and_preserves_simulation_inputs() -> None:
    private = {"provenance": {"source": "Secret"}, "notes": "Secret", "futureField": "Secret"}
    endpoint = {"role": "Secret"}
    step = {"id": "test", "sample": {"recipients": "secret", "people": 1, **private}}
    flow = {"from": endpoint, "to": {"role": "different"}, "id": "signal"}
    state = {"id": "wait", "condition": "signal", "next": "go", "minutes": 2}
    block = {"id": "test", "states": [{**state, **private}], "position": {"x": 1, **private}}
    site = {
        **SITE,
        **private,
        "assets": [
            {
                "id": "M2",
                "recipes": [{"inputs": [{"amount": 2, **private}], **private}],
                "changeEvents": {"mode": {"paper": "extra", **private}},
                **private,
            }
        ],
        "materials": [{"id": "B", "inspection": {"quantity": 4, **private}, **private}],
        "products": [{"steps": [step], "flows": [flow], **private}],
        "workflows": [{"graph": {"blocks": [block], **private}, **private}],
        "support": {"oven": {"operators": 1, **private}},
    }
    plan = {"campaigns": {"M2": 4, "Secret": 3}, "orders": [{"id": "A1", **private}]}
    result = public_twin(
        {"site": site, "study": {"plan": plan, "options": {"labSlots": 2, **private}}, **private}
    )
    assert "secret" not in str(result).lower() and public_twin(result) == result
    assert result["study"] == {
        "plan": {"campaigns": {"M2": 4}, "orders": [{"id": "A1"}]},
        "options": {"labSlots": 2},
    }
    assert result["site"]["people"] == [PERSON]
    assert result["site"]["materials"] == [{"id": "B", "inspection": {"quantity": 4}}]
    assert result["site"]["assets"] == [
        {
            "id": "M2",
            "recipes": [{"inputs": [{"amount": 2}]}],
            "changeEvents": {"mode": {"paper": "extra"}},
        }
    ]
    assert result["site"]["support"] == {"oven": {"operators": 1}}
    product = result["site"]["products"][0]
    assert product["steps"][0]["sample"] == {"recipients": "Role 1", "people": 1}
    assert product["flows"][0]["from"] == {"role": "Role 1"}
    assert product["flows"][0]["to"] == {"role": "Role 2"}
    assert result["site"]["workflows"][0]["graph"]["blocks"] == [
        {"id": "test", "states": [state], "position": {"x": 1}}
    ]
    with pytest.raises(ValueError):
        public_twin({"site": {**SITE, "assets": [{"name": private}]}})


@pytest.mark.integration
def test_twin_is_one_owner_draft_with_independent_frozen_publication(
    owner: TestClient, postgres_engine: Engine
) -> None:
    public = _client(postgres_engine, "user_owner")
    other = _client(postgres_engine, "user_other")
    assert owner.get(TWIN_PATH).status_code == 404
    assert public.get(PUBLIC_TWIN_PATH).status_code == 404
    assert owner.post(PUBLISH, json={"revision": 1}).status_code == 404
    legacy = owner.post(PATH, json=WORK).json()
    planner = {"sequence": "due", "minutes": 15, "recovery": "review", "reviewMinutes": 5}
    initial_site = {**SITE, "name": "First layout", "planner": planner}
    initial_doc = {"site": {**initial_site, "notes": "Private marker"}, "backlog": [BACKLOG]}
    create = {"revision": 0, "document": initial_doc, "name": "Ignored", "label": "Ignored"}

    def save_first(_: int) -> int:
        return owner.put(TWIN_PATH, json=create).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(save_first, [1, 2])) == [200, 409]
    draft = owner.get(TWIN_PATH).json()
    path = f"{PATH}/{draft['id']}"
    assert draft["revision"] == 1 and draft["published_revision"] is None
    assert draft["document"] == initial_doc and draft["name"] == "The Plant"
    assert draft["id"] == draft["work_id"] and draft["kind"] == "work"
    assert not draft["shared"] and public.get(PUBLIC_TWIN_PATH).status_code == 404
    assert [row["id"] for row in owner.get(PATH).json()] == [legacy["id"]]
    assert owner.get(path).status_code == 404
    assert owner.put(path, json={**create, "revision": 1}).status_code == 404
    assert owner.post(path + "/share", json={"revision": 1, "demo": DEMO}).status_code == 404
    assert (
        owner.post(PATH, json={**WORK, "kind": "draft", "parent_id": draft["id"]}).status_code
        == 404
    )

    assert owner.post(PUBLISH, json={"revision": 1}).json() == {"revision": 1}
    assert owner.delete(path + "/share").status_code == 404
    assert owner.get(path + "/versions").json()[0]["label"] == "Initial draft"
    assert owner.get(path + "/versions/1").json()["document"] == initial_doc
    first = public.get(PUBLIC_TWIN_PATH)
    assert first.headers["Cache-Control"] == "no-store"
    assert first.json() == {"site": initial_site}
    assert other.get(PUBLIC_TWIN_PATH).status_code == 404
    other.headers.update(session(sub="user_other"))
    assert other.get(TWIN_PATH).status_code == 404
    assert other.get(path + "/versions/1").status_code == 404
    assert other.post(PUBLISH, json={"revision": 1}).status_code == 404

    study = {
        "plan": {"campaign": 2},
        "options": {"packaging": "recipe"},
        "period": {"weeks": 6, "week": 4, "demand": "repeat"},
        "pinned": {"site": {**SITE, "name": "Private baseline"}, "plan": {}, "options": {}},
    }
    private = {"site": SITE, "study": study, "backlog": [{**BACKLOG, "status": "resolved"}]}
    save = {"revision": 1, "document": private, "name": "Private project title"}
    updated = owner.put(TWIN_PATH, json=save).json()
    assert updated["revision"] == 2 and updated["published_revision"] == 1
    assert updated["shared"] and owner.get(TWIN_PATH).json() == {**updated, "document": private}
    assert owner.put(TWIN_PATH, json=save).status_code == 409
    assert owner.post(PUBLISH, json={"revision": 1}).status_code == 409
    assert public.get(PUBLIC_TWIN_PATH).json() == first.json()
    assert owner.post(PUBLISH, json={"revision": 2}).json() == {"revision": 2}
    checkpoints = owner.get(path + "/versions").json()
    assert checkpoints[0]["revision"] == 2 and checkpoints[0]["label"] == "Published"
    assert owner.get(path + "/versions/2").json()["document"] == private
    assert owner.get(path + "/versions/1").json()["document"]["site"]["planner"] == planner
    assert owner.post(PUBLISH, json={"revision": 2}).json() == {"revision": 2}
    assert owner.get(path + "/versions").json() == checkpoints
    assert owner.get(TWIN_PATH).json()["published_revision"] == 2
    assert public.get(PUBLIC_TWIN_PATH).json() == DOCUMENT
    assert owner.get(f"{PATH}/{legacy['id']}").json() == legacy

    # Malformed nested objects cannot smuggle text or replace a working publication.
    invalid = {"site": {**SITE, "assets": [{"id": {"note": "Private marker"}}]}}
    assert owner.put(TWIN_PATH, json={"revision": 2, "document": invalid}).status_code == 200
    rejected = owner.post(PUBLISH, json={"revision": 3})
    assert rejected.status_code == 422 and "Private marker" not in rejected.text
    assert owner.get(path + "/versions").json() == checkpoints
    assert public.get(PUBLIC_TWIN_PATH).json() == DOCUMENT


def test_twin_planning_fields_round_trip_without_private_extensions() -> None:
    material = {
        "id": "resin",
        "materialType": "raw",
        "containersPerSlot": 2,
        "deliveryLeadDays": 10,
        "supplierLeadHours": 16,
        "purchaseReviewHours": 4,
        "inspection": {"trigger": "receipt", "frequency": "order"},
    }
    person = {**PERSON, "assignment": "mixer"}
    site = {
        **SITE,
        "assets": [{"kind": "mixer", "id": "mixer"}],
        "people": [person],
        "materials": [{**material, "private": "do not copy"}],
        "workflows": [{"id": "test", "productId": "product", "private": "draft"}],
    }
    published = public_twin(LeanDocument(site=site).model_dump(exclude_unset=True))["site"]
    for patch in (
        {"supplierLeadHours": 8761},
        {"supplierLeadHours": False},
        {"purchaseReviewHours": -1},
        {"purchaseReviewHours": "2"},
        {"purchaseReviewHours": 1.5},
        {"materialType": "finished"},
    ):
        invalid_site = {**site, "materials": [{**material, **patch}]}
        with pytest.raises(ValueError, match="purchasing times"):
            public_twin({"site": invalid_site})
        with pytest.raises(ValueError, match="purchasing times"):
            LeanDocument(site=invalid_site)
    assert published["materials"] == [material]
    assert published["people"] == [person]
    assert published["workflows"] == [{"id": "test", "productId": "product"}]
    for invalid in [
        {**person, "skills": []},
        {**person, "assignment": "unknown", "skills": ["unknown"]},
    ]:
        with pytest.raises(ValueError, match="qualified equipment"):
            LeanDocument(site={**site, "people": [invalid]})


def test_resource_rosters_stay_anonymous_in_plant_baseline_and_public_snapshot() -> None:
    device = {"id": "test", "name": "Tester", "labId": "lab", "status": "maintenance"}
    vehicle = {
        "id": "lift",
        "name": "Forklift",
        "status": "available",
        "type": "forklift",
        "slots": 2,
        "payloadKg": 2_500,
        "speedKmh": 4.5,
        "refrigerated": False,
    }
    worker = {**PERSON, "id": "W002", "name": "W002", "skills": ["lift"], "assignment": "lift"}
    tech = {**PERSON, "id": "L005", "name": "L005", "skills": ["test"]}
    site = {
        **SITE,
        "assets": [{"kind": "lab", "id": "lab"}],
        "labDevices": [device],
        "vehicles": [vehicle],
        "teams": {"Warehouse": [worker], "Lab": [tech]},
    }
    ref = {"site": site, "plan": {}, "options": {}}
    doc = {"site": site, "study": {"plan": {}, "options": {}, "pinned": ref}}
    assert LeanDocument.model_validate(doc).model_dump(exclude_unset=True) == doc
    expected = {"site": site, "study": {"plan": {}, "options": {}}}
    assert public_twin(doc) == expected
    assert public_twin(expected) == expected
    empty = {"site": {**SITE, "teams": {"Lab": []}}}
    assert public_twin(empty) == empty
    private = {
        **site,
        "vehicles": [{**vehicle, "notes": "private"}],
        "labDevices": [{**device, "owner": "private"}],
        "teams": {"Warehouse": [{**worker, "initials": "private"}], "Lab": [tech]},
    }
    assert public_twin({"site": private}) == {"site": site}
    with pytest.raises(ValueError):
        LeanDocument(site=private)
    for bad in (
        {**tech, "name": "Personal name"},
        {**tech, "id": "W005", "name": "W005"},
        {**tech, "assignment": "other"},
        {**tech, "skills": ["lift"]},
        {**tech, "skills": ["test", "test"]},
        {**tech, "shift": "other"},
    ):
        invalid = {**site, "teams": {"Lab": [bad]}}
        with pytest.raises(ValueError):
            LeanDocument(site=invalid)
        with pytest.raises(ValueError):
            public_twin({"site": invalid})
        with pytest.raises(ValueError):
            LeanDocument(
                site=site, study={"plan": {}, "options": {}, "pinned": {**ref, "site": invalid}}
            )


def test_resource_inventory_checks_links_limits_and_duplicate_codes() -> None:
    truck = {"id": "v", "name": "Truck", "status": "available", "type": "truck", "slots": 1}
    device = {"id": "d", "name": "Tester", "status": "available"}
    roster = [{**PERSON, "id": f"W{i:03}", "name": f"W{i:03}", "skills": []} for i in range(100)]
    LeanDocument(site={**SITE, "teams": {"Warehouse": roster[:99]}})
    invalid: list[dict[str, Any]] = [
        {"teams": {"Warehouse": roster}},
        {"teams": {"Warehouse": [roster[0], roster[0]]}},
        {"teams": {"Planning": []}},
        {"labDevices": [{**device, "labId": "Confidential"}]},
        {"labDevices": [device, {**device, "id": "d2", "name": "tester"}]},
        {"vehicles": [truck, {**truck, "name": "T2"}]},
        {"vehicles": [{**truck, "slots": True}]},
        {"vehicles": [{**truck, "slots": 201}]},
        {"vehicles": [{**truck, "status": "unknown"}]},
        {"vehicles": [{**truck, "type": "unknown"}]},
        {"vehicles": [{**truck, "speedKmh": 0}]},
        {"vehicles": [{**truck, "payloadKg": True}]},
        {"vehicles": [{**truck, "refrigerated": 1}]},
    ]
    for bad in invalid:
        with pytest.raises(ValueError):
            LeanDocument(site={**SITE, **bad})


def test_flow_reuse_never_discloses_message_recipients() -> None:
    site = {
        **SITE,
        "assets": [{"id": "mixer", "kind": "mixer"}],
        "products": [{"flows": [{"to": {"role": "Private recipient"}}]}],
        "workflows": [
            {"graph": {"blocks": [{"kind": "message", "from": "mixer", "to": "Private recipient"}]}}
        ],
    }
    projected = public_twin({"site": site})
    block = projected["site"]["workflows"][0]["graph"]["blocks"][0]
    assert block == {"kind": "message", "from": "mixer", "to": "Role 1"}
    assert "Private" not in str(block)
    assert public_twin(projected) == projected


def test_linked_components_keep_public_ids_and_reuse_anonymous_roles() -> None:
    private = {"notes": "Secret", "futureField": {"internal": "Secret"}}
    message = {"kind": "message", "from": "lab", "to": "Secret recipient", **private}
    shared = {
        "componentId": "receiving",
        "members": [{"key": "deliver", "id": "move", **private}],
        "bindings": [{"key": "deliver", "materialId": "paper", "to": "dock", **private}],
        **private,
    }
    component = {
        "id": "receiving",
        "name": "Receiving",
        "graph": {
            "groups": [{"id": "intake", "name": "Intake", "shared": shared, **private}],
            "blocks": [{"id": "notice", **message}, {"id": "deliver", "kind": "transport"}],
            **private,
        },
        **private,
    }
    graph = {
        "resources": [{"id": "dock", "name": "Dock", "capacity": 1}],
        "groups": [{"id": "entry", "shared": shared}],
        "blocks": [{"id": "request", **message}, {"id": "move", "kind": "transport"}],
    }
    site = {
        **SITE,
        "assets": [{"id": "lab"}],
        "materials": [{"id": "paper"}],
        "processComponents": [component],
        "workflows": [{"graph": graph}],
    }
    projected = public_twin({"site": site})
    assert "Secret" not in str(projected)
    definition = projected["site"]["processComponents"][0]["graph"]
    instance = projected["site"]["workflows"][0]["graph"]
    assert definition["groups"] == [{"id": "intake", "name": "Intake"}]
    assert instance["groups"][0]["shared"] == {
        "componentId": "receiving",
        "members": [{"key": "deliver", "id": "move"}],
        "bindings": [{"key": "deliver", "materialId": "paper", "to": "dock"}],
    }
    for model in (definition, instance):
        assert model["blocks"][0]["to"] == "Role 1"
        assert model["blocks"][0]["from"] == "lab"
    assert public_twin(projected) == projected


@pytest.mark.parametrize(
    "shared",
    [
        {"componentId": 3},
        {"members": [{"id": False}]},
        {"members": [{"key": {"private": "draft"}}]},
        {"bindings": [{"key": "move", "to": "Private recipient"}]},
        {"bindings": [{"key": "move", "materialId": "removed"}]},
    ],
)
def test_invalid_component_metadata_blocks_publication(shared: dict[str, Any]) -> None:
    graph = {"groups": [{"shared": shared}]}
    with pytest.raises(ValueError):
        public_twin({"site": {**SITE, "workflows": [{"graph": graph}]}})


def test_public_twin_preserves_decision_parameters_and_excludes_private_extensions() -> None:
    result = {"id": "pass", "name": "Approved", "probability": 97.5}
    rule = {"operator": "lt", "value": 2.5}
    measurement = {"value": 1.2, "name": "Thickness", "unit": "mm"}
    graph: dict[str, list[dict[str, object]]] = {
        "blocks": [
            {
                "id": "test",
                "outcomes": [{**result, "private": "secret"}],
                "inputRequired": True,
                "maxMinutes": 60,
                "owner": "Lab",
            },
            {"id": "measure", "measurement": {**measurement, "private": "secret"}},
            {"id": "gate", "compare": {**rule, "private": "secret"}},
        ],
        "edges": [
            {
                "from": "gate",
                "to": "test",
                "when": "pass",
                "owner": "Quality",
                "people": 1,
                "minutes": 2,
                "retryLimit": 1,
                "private": "secret",
            }
        ],
    }
    doc = {
        "site": {
            **SITE,
            "workflows": [{"graph": graph}],
            "processComponents": [{"id": "test", "name": "Test", "graph": graph}],
        }
    }
    projected = public_twin(doc)
    assert "secret" not in str(projected)
    for field in ("processComponents", "workflows"):
        public = projected["site"][field][0]["graph"]
        assert public["blocks"][0]["outcomes"] == [result]
        assert public["blocks"][0]["owner"] == "Lab"
        assert public["blocks"][1]["measurement"] == measurement
        assert public["blocks"][2]["compare"] == rule
        assert public["edges"][0]["retryLimit"] == 1
        assert public["edges"][0]["owner"] == "Quality"
    assert public_twin(projected) == projected
    graph["edges"][0]["owner"] = "private name"
    with pytest.raises(ValueError, match="process owner"):
        public_twin(doc)


def test_private_backlog_round_trip_limits_duplicates_and_public_projection() -> None:
    rows = [{**BACKLOG, "id": str(i)} for i in range(200)]
    raw = {**DOCUMENT, "backlog": rows}
    assert LeanDocument.model_validate(raw).model_dump(exclude_unset=True) == raw
    assert public_twin(raw) == DOCUMENT
    assert "Private transport note" not in repr(LeanDocument.model_validate(raw))
    for bad in [
        [*rows, BACKLOG],
        [BACKLOG, {**BACKLOG, "status": "dismissed"}],
        [{**BACKLOG, "id": "  "}],
        [{**BACKLOG, "id": "x" * 501}],
        [{**BACKLOG, "scope": "x" * 241}],
        [{**BACKLOG, "blockId": "x" * 181}],
        [{**BACKLOG, "rule": "x" * 151}],
        [{**BACKLOG, "rule": "\u202e"}],
        [{**BACKLOG, "source": "write"}],
        [{**BACKLOG, "status": "accepted"}],
        [{**BACKLOG, "person": "secret"}],
        [{k: v for k, v in BACKLOG.items() if k != "rule"}],
    ]:
        with pytest.raises(ValueError):
            LeanDocument.model_validate({**DOCUMENT, "backlog": bad})


@pytest.mark.integration
def test_linked_fleet_reopens_independently_of_the_comparison(owner: TestClient) -> None:
    vehicle = {"id": "v", "type": "truck", "name": "Truck", "status": "available", "slots": 4}
    site = {**SITE, "vehicles": [vehicle]}
    options = {"plantFleet": True, "vehicles": 1, "vehicleSlots": 4, "drivers": 1}
    baseline = {"site": site, "plan": {}, "options": options}
    study = {"plan": {}, "options": options, "pinned": baseline}
    original = {"site": site, "study": study}
    project = owner.post(PATH, json={**WORK, "document": original}).json()
    path = f"{PATH}/{project['id']}"
    checkpoint = {"revision": 1, "name": WORK["name"], "label": "Available", "document": original}
    assert owner.put(path, json=checkpoint).status_code == 200
    updated = {"site": {**site, "vehicles": [{**vehicle, "status": "maintenance"}]}, "study": study}
    save = {"revision": 2, "name": WORK["name"], "document": updated}
    assert owner.put(path, json=save).status_code == 200
    assert owner.get(path).json()["document"] == updated
    assert owner.get(path + "/versions/2").json()["document"] == original


def test_plant_capacity_sources_survive_storage_and_public_projection() -> None:
    options = {"plantFleet": True, "plantStations": True, "drivers": 2}
    study = {"plan": {"campaign": 2}, "options": options}
    draft = LeanDocument.model_validate({"site": SITE, "study": study})
    assert public_twin(draft.model_dump(exclude_unset=True))["study"] == study
    for key in ("plantFleet", "plantStations"):
        with pytest.raises(ValueError):
            public_twin({"site": SITE, "study": {**study, "options": {key: 1}}})


def test_private_period_and_baseline_survive_storage_but_never_publication() -> None:
    period = {"weeks": 6, "week": 4, "demand": "repeat"}
    ref = {"site": {**SITE, "name": "Private scenario"}, "plan": {}, "options": {}}
    study = {"plan": {"campaign": 2}, "options": {}, "period": period, "pinned": ref}
    raw = {"site": SITE, "study": study}
    draft = LeanDocument.model_validate(raw).model_dump(exclude_unset=True)
    assert draft == raw
    projected = public_twin(draft)
    assert projected["study"] == {"plan": {"campaign": 2}, "options": {}}
    assert "Private scenario" not in str(projected)
    invalid_periods: list[dict[str, object]] = [
        {"week": 7},
        {"weeks": 2, "week": 1},
        {"demand": "unknown"},
        {"weeks": 53},
    ]
    for invalid in invalid_periods:
        with pytest.raises(ValueError):
            LeanDocument.model_validate(
                {"site": SITE, "study": {**study, "period": {**period, **invalid}}}
            )
    unmasked = {**SITE, "people": [{**PERSON, "name": "Personal name"}]}
    with pytest.raises(ValueError):
        LeanDocument.model_validate(
            {"site": SITE, "study": {**study, "pinned": {**ref, "site": unmasked}}}
        )


def test_trainee_assignments_and_personal_overrides_have_separate_public_boundaries() -> None:
    absence = {"kind": "binomial", "origin": "assumption", "params": [7.5], "note": "private"}
    operator = {**PERSON, "training": ["mixer"], "skills": [], "assignment": "mixer"}
    trainee = {**operator, "id": "W001", "name": "W001", "training": ["lift"], "assignment": "lift"}
    team = {"Warehouse": [trainee]}
    vehicles = [
        {
            "id": "lift",
            "name": "Stacker",
            "status": "available",
            "type": "walkieStacker",
            "slots": 1,
        },
        {"id": "van", "name": "Van", "status": "available", "type": "van", "slots": 2},
    ]
    site = {
        **SITE,
        "assets": [{"id": "mixer", "kind": "mixer"}],
        "vehicles": vehicles,
        "people": [{**operator, "absence": absence}],
        "teams": {"Warehouse": [{**trainee, "absence": absence}]},
    }
    doc = LeanDocument(site=site).model_dump(exclude_unset=True)
    assert doc["site"] == site
    public = public_twin(doc)
    assert public["site"]["teams"] == team
    assert public["site"]["people"] == [operator]
    assert public["site"]["vehicles"] == vehicles
    assert public_twin(public) == public
    for changes in (
        {"training": ["mixer"], "skills": ["mixer"]},
        {"training": ["missing"]},
        {"absence": {**absence, "params": [101]}},
        {"absence": {**absence, "extra": True}},
    ):
        with pytest.raises(ValueError):
            LeanDocument(site={**site, "people": [{**operator, **changes}]})
    with pytest.raises(ValueError):
        LeanDocument(site={**site, "teams": {"Warehouse": [{**trainee, "training": ["van"]}]}})


def test_twin_projection_preserves_pack_sets_triggers_and_phase_requirements() -> None:
    carrier = {
        "kind": "euro-pallet",
        "widthMm": 1200,
        "depthMm": 800,
        "heightMm": 1100,
        "tareKg": 25,
        "grossKg": 205,
    }
    pack = {
        "container": "Roll",
        "quantity": 3600,
        "massKg": 180,
        "twoSigmaPct": 10,
        "carrier": carrier,
    }
    plan = {
        "triggers": ["receipt", "production", "dispatch", "age"],
        "shelfLifeDays": 60,
        "agePercent": 75,
    }
    material = {
        **pack,
        "id": "paper",
        "unit": "m",
        "minRestUnit": "kg",
        "inspection": plan,
        "packVariants": [
            {**pack, "quantity": 5200, "massKg": 260, "carrier": {**carrier, "grossKg": 285}}
        ],
    }
    phase = {"name": "Fill", "minutes": 10, "attendance": "manual", "people": 2}
    service = {
        "duration": 45,
        "elapsed": 20,
        "requiresStop": False,
        "requiresCleaning": True,
        "lastService": "2024-02-29",
        "staff": 3,
        "scheduled": False,
    }
    part = {"name": "Drive", "hours": 100, "maintenance": service}
    auto = {"name": "Wait", "minutes": 10, "people": 0}
    asset = {"recipes": [{"phases": [phase, auto]}], "parts": [part]}
    site = {**SITE, "assets": [asset], "materials": [material]}
    assert public_twin({"site": site}) == {"site": site}
    for invalid in (
        {"staff": 0},
        {"staff": True},
        {"scheduled": "no"},
        {"lastService": "2025-02-29"},
        {"lastService": "20251230"},
    ):
        bad_part = {**part, "maintenance": {**service, **invalid}}
        with pytest.raises(ValueError):
            public_twin({"site": {**site, "assets": [{**asset, "parts": [bad_part]}]}})
    for change in (
        {"carrier": {**carrier, "grossKg": 180}},
        {"minRestUnit": "l"},
        {"packVariants": [{**pack, "twoSigmaPct": -5}]},
        {"inspection": {**plan, "agePercent": 101}},
        {"inspection": {**plan, "triggers": ["dispatch", "dispatch"]}},
    ):
        with pytest.raises(ValueError):
            public_twin({"site": {**site, "materials": [{**material, **change}]}})


def test_shift_model_links_and_private_absence_round_trip() -> None:
    model = {
        "id": "workday",
        "name": "Weekday",
        "teams": 1,
        "offset": 0,
        "cadence": "fixed",
        "sundayNight": False,
        "reverse": False,
        "duties": [{"start": 540, "end": 1020, "days": "RRRRRO-"}],
        "absence": {
            "Production": {
                "kind": "binomial",
                "origin": "expert",
                "params": [7],
                "note": "private rate",
            }
        },
    }
    person = {**PERSON, "rotation": {"modelId": "workday", "team": 0}}
    site = {
        **SITE,
        "people": [person],
        "shiftModels": [model],
        "teams": {"Lab": [{**person, "name": "L001", "id": "L001", "skills": []}]},
    }
    doc = LeanDocument(site=site).model_dump(exclude_unset=True)
    assert doc["site"] == site
    public = public_twin(doc)
    assert public["site"]["people"] == [person]
    assert public["site"]["teams"] == site["teams"]
    assert "absence" not in public["site"]["shiftModels"][0]
    assert public_twin(public) == public
    invalid: list[dict[str, Any]] = [
        {"shiftModels": []},
        {"shiftModels": [model, model]},
        {"shiftModels": [{**model, "absence": {"Lab": {"kind": "private"}}}]},
        {"shiftModels": [{**model, "duties": [{"start": 540, "end": 540, "days": "-------"}]}]},
        {
            "shiftModels": [
                {
                    **model,
                    "teams": 2,
                    "duties": [
                        {"start": 1320, "end": 540, "days": "------R"},
                        {"start": 480, "end": 840, "days": "ORRRR--"},
                    ],
                }
            ]
        },
        {"people": [{**person, "rotation": {"modelId": "workday", "team": 1}}]},
        {"people": [{**person, "shift": "Spät"}]},
    ]
    for patch in invalid:
        with pytest.raises(ValueError):
            LeanDocument(site={**site, **patch})


LOOKUP = PREFIX + "/assistant/lookup"


def test_lookup_requires_owner_and_typed_filters(unavailable: TestClient) -> None:
    base = {"project_id": str(uuid4()), "revision": 1, "topic": "equipment"}
    assert unavailable.post(LOOKUP, json=base).status_code == 503
    for changes in (
        {"limit": 26},
        {"revision": True},
        {"query": "private SQL"},
        {"search": "private\u0000x"},
        {"topic": "people", "hazard": "any"},
        {"topic": "people", "search": "private name"},
        {"topic": "people", "search": "L001", "role": "warehouse"},
        {"topic": "people", "search": "P00", "exact": True},
        {"skills": ["M1"]},
        {"kind": "rack"},
        {"topic": "private"},
        {"topic": "vehicles", "kind": "mixer"},
        {"topic": "devices", "hazard": "any"},
        {"topic": "map", "kind": "available"},
        {"topic": "materials", "kind": "maintenance"},
        {"topic": "shiftModels", "shift": "early"},
        {"topic": "recipes", "kind": "tested"},
        {"exact": True},
    ):
        result = unavailable.post(LOOKUP, json={**base, **changes})
        assert result.status_code == 422
        assert "private" not in result.text
        assert result.headers["cache-control"] == "no-store"


@pytest.mark.integration
def test_saved_plant_lookup_projects_only_requested_revision(
    owner: TestClient, postgres_engine: Engine
) -> None:
    pattern = {
        "id": "model-1",
        "name": "Day shift",
        "teams": 1,
        "cadence": "fixed",
        "offset": 0,
        "reverse": False,
        "sundayNight": False,
        "duties": [{"start": 540, "end": 1020, "days": "RRRRR--"}],
    }
    roster = [
        {**PERSON, "skills": ["x", "y"]},
        {**PERSON, "id": "P002", "name": "P002", "skills": ["x"], "training": ["y"]},
        {**PERSON, "id": "P003", "name": "P003", "skills": ["x", "y"], "shift": "Spät"},
        {
            **PERSON,
            "id": "P004",
            "name": "P004",
            "skills": ["x", "y"],
            "rotation": {"modelId": "model-1", "team": 0},
        },
    ]
    plant = {
        **SITE,
        "people": roster,
        "shiftModels": [pattern],
        "assets": [
            {"id": "p", "kind": "mixer", "name": "M10", "capacity": 800},
            {
                "id": "q",
                "kind": "mixer",
                "name": "M1",
                "capacity": 280,
                "crew": 2,
                "notes": "private",
                "recipes": [
                    {
                        "name": "Blend",
                        "notes": "private",
                        "inputs": [{"name": "Base resin", "amount": 100, "unit": "kg"}],
                        "phases": [{"name": "Mix", "minutes": 120, "people": 2}],
                    },
                    {"name": "Alternative"},
                ],
                "changeovers": [{"from": "A", "to": "B", "people": 2, "setup": 0, "cleaning": 25}],
                "changeEvents": {
                    "resinCleaningCrew": 3,
                    "times": [
                        {"from": "B", "to": "A", "people": 3, "activity": "cleaning", "minutes": 30}
                    ],
                },
                "parts": [
                    {
                        "name": "Drive",
                        "hours": 300,
                        "maintenance": {
                            "duration": 45,
                            "staff": 3,
                            "lastService": "2026-03-19",
                            "scheduled": False,
                            "requiresCleaning": True,
                        },
                    }
                ],
            },
            {"id": "x", "kind": "film", "name": "F1", "recipes": [{"name": "Film A"}]},
            {"id": "lab", "kind": "lab", "name": "QA"},
            {"id": "pickup", "kind": "buffer", "name": "Bay", "storage": {"mode": "outbound"}},
            {"id": "older", "kind": "outbound", "name": "Dispatch"},
            {"id": "y", "kind": "film", "name": "F2"},
            {
                "id": "room",
                "kind": "cold",
                "name": "Cold room",
                "gates": [{"name": "Gate A", "widthM": 3}],
                "storage": {"temperatureC": 2, "allowed": ["Toxic"], "heightM": 2.5},
            },
            {
                "id": "s",
                "kind": "rack",
                "name": "R1",
                "capacity": 24,
                "storage": {
                    "mode": "kanban",
                    "parentId": "room",
                    "layout": {"bays": 2, "levels": 4, "slots": 3},
                },
            },
            {
                "id": "s2",
                "kind": "rack",
                "name": "R2",
                "capacity": 12,
                "storage": {"parentId": "room", "allowed": [], "heightM": 2},
            },
        ],
        "teams": {"Warehouse": [{"id": "W001", "name": "W001", "skills": ["v"], "shift": "Nacht"}]},
        "vehicles": [
            {"id": "v", "name": "Forklift", "status": "available", "type": "forklift", "slots": 1},
            {
                "id": "private",
                "name": "Van",
                "status": "maintenance",
                "type": "van",
                "slots": 2,
                "payloadKg": 750,
                "refrigerated": True,
            },
        ],
        "labDevices": [
            {"id": "private", "name": "DSC", "status": "available", "labId": "lab"},
            {"id": "d", "name": "Scale", "status": "unavailable"},
        ],
        "materials": [
            {
                "name": "Base resin",
                "quantity": 205,
                "unit": "kg",
                "storage": "private",
                "hazards": ["Toxic"],
                "resinSystem": "RX-1",
                "inspection": {
                    "trigger": "receipt",
                    "method": "DSC",
                    "sampling": 5,
                    "measurement": 20,
                    "quantity": 3,
                    "unit": "g",
                    "frequency": "lot",
                    "notes": "private",
                },
                "packVariants": [{"container": "Drum", "quantity": 165}],
            },
            {
                "name": "Fibre",
                "quantity": 100,
                "unit": "m",
                "hazards": [],
                "packVariants": [{"container": "Roll " * 25, "quantity": 500} for _ in range(10)],
            },
        ],
    }
    doc = {**DOCUMENT, "site": plant, "backlog": [BACKLOG]}
    first = owner.post(PATH, json={**WORK, "document": doc}).json()
    base = {"project_id": first["id"], "revision": 1}

    def query(topic: str, **filters: Any) -> dict[str, Any]:
        response = owner.post(LOOKUP, json={**base, "topic": topic, **filters})
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert "private" not in response.text.lower()
        result: dict[str, Any] = response.json()
        assert result["revision"] == 1 and result["topic"] == topic
        return result

    equipment = query("equipment", search="m1", limit=1)
    assert equipment["total"] == 2 and len(equipment["rows"]) == 1
    assert equipment["rows"][0].startswith("M1 · mixer · 280 kg")
    assert "45 min · 3 staff · 2026-03-19" in equipment["rows"][0]
    assert "unscheduled" in equipment["rows"][0] and "clean first" in equipment["rows"][0]
    machine = equipment["rows"][0]
    assert "A → B · 2 staff · 0 min setup · 25 min cleaning" in machine
    assert "B → A · 3 staff · 30 min cleaning" in machine
    assert query("equipment", search="M1", exact=True)["total"] == 1
    assert query("recipes", kind="film")["rows"] == ["F1 · Film A"]
    recipes = query("recipes", search="M1", exact=True, limit=1)
    assert recipes["total"] == 2
    assert recipes["rows"] == ["M1 · Blend · Base resin · 100 kg · Mix · 120 min · 2 staff"]
    assert query("devices", kind="available")["rows"] == ["DSC · available · QA"]
    assert query("devices", kind="unavailable")["rows"] == ["Scale · unavailable · No linked lab"]
    assert query("vehicles", kind="maintenance")["rows"] == [
        "Van · van · maintenance · 2 slots · 750 kg payload · refrigerated"
    ]
    assert query("vehicles", search="Van", kind="available")["total"] == 0
    assert "09:00–17:00 RRRRR--" in query("shiftModels")["rows"][0]
    plan = query("materials", kind="tested", hazard="Toxic")
    assert plan["total"] == 1 and "RX-1" in plan["rows"][0]
    assert "test receipt · DSC · 3 g · lot · 5 min sampling · 20 min measurement" in plan["rows"][0]
    assert query("materials", kind="untested")["total"] == 1
    assert query("materials", kind="untested", hazard="Toxic")["total"] == 0
    assert query("equipment", kind="film")["total"] == 2
    assert query("equipment", search="%_")["total"] == 0
    assert query("people", skills=["F1", "f2"], shift="early")["rows"] == [
        "P001 · Früh · skills F1, F2"
    ]
    assert query("people", search="P004")["rows"] == ["P004 · Day shift / Team A · skills F1, F2"]
    assert query("people", role="warehouse", skills=["Forklift"])["rows"] == [
        "W001 · Nacht · skills Forklift"
    ]
    assert (
        owner.post(LOOKUP, json={**base, "topic": "people", "skills": ["missing"]}).status_code
        == 422
    )
    rack = query("map", kind="rack")["rows"][0]
    assert "24 slots" in rack and "Cold room" in rack and "2 °C" in rack
    assert "base allows Toxic" in rack and "height 2.5 m" in rack
    custom = query("map", kind="rack", search="R2", exact=True)["rows"][0]
    assert "Toxic" not in custom and "height 2 m" in custom
    assert query("map", kind="room")["total"] == 1
    assert query("map", kind="kanban")["rows"] == [rack]
    assert query("map", kind="outbound")["total"] == 2
    assert "base use outbound" in query("map", kind="outbound")["rows"][0]
    assert query("map", kind="inbound")["total"] == 0
    assert "Gate A 3 m" in query("map", search="Cold room")["rows"][0]
    base_pack = query("materials", hazard="any")
    assert base_pack["total"] == 1 and "205 kg" in base_pack["rows"][0]
    assert "165 kg" in query("materials", hazard="Toxic")["rows"][0]
    assert query("materials", hazard="Corrosive")["total"] == 0
    long_pack = query("materials", search="Fibre")["rows"][0]
    assert len(long_pack) == 480 and long_pack.endswith("…")
    assert query("people", search="P002")["rows"] == ["P002 · Früh · skills F1 · training F2"]

    request = {**base, "topic": "people", "skills": ["F1"]}
    other = _client(postgres_engine, "user_other")
    assert other.post(LOOKUP, json=request).status_code == 401
    other.headers.update(session())
    assert other.post(LOOKUP, json=request).status_code == 403
    other.headers.update(session(sub="user_other"))
    assert other.post(LOOKUP, json=request).status_code == 404
    path = f"{PATH}/{first['id']}"
    assert owner.get(path).json() == first
    saved = owner.put(path, json={"revision": 1, "name": "revised", "document": doc})
    assert saved.status_code == 200
    assert owner.post(LOOKUP, json=request).status_code == 409
    assert owner.post(LOOKUP, json={**request, "revision": 2}).status_code == 200


def test_public_module_interface_and_visit_are_typed_and_operational_only() -> None:
    param = {"key": "check", "field": "minutes"}
    port = {"key": "check", "direction": "in", "kind": "control", "name": "Arrival"}
    definition = {
        "id": "yard",
        "name": "Access",
        "visit": "truck",
        "parameters": [{**param, "note": "Private"}],
        "ports": [{**port, "source": "Private"}],
        "graph": {"blocks": [{"id": "check", "kind": "activity"}]},
    }
    binding = {"key": "check", "assetId": "bay", "minutes": 0}
    graph = {
        "groups": [{"shared": {"componentId": "yard", "bindings": [binding]}}],
        "resources": [{"id": "bay", "name": "A", "capacity": 1}],
    }
    site = {**SITE, "processComponents": [definition], "workflows": [{"graph": graph}]}
    projected = public_twin({"site": site})
    assert "Private" not in str(projected["site"]["processComponents"])
    public = projected["site"]["processComponents"][0]
    assert public["parameters"] == [param] and public["ports"] == [port]
    assert public["visit"] == "truck"
    shared = projected["site"]["workflows"][0]["graph"]["groups"][0]["shared"]
    assert shared["bindings"] == [binding]
    assert public_twin(projected) == projected
    for invalid in (
        {"visit": "Private"},
        {"parameters": [{**param, "field": "Private"}]},
        {"ports": [{**port, "key": "missing"}]},
        {"ports": [{**port, "kind": "Private"}]},
    ):
        with pytest.raises(ValueError):
            public_twin({"site": {**site, "processComponents": [{**definition, **invalid}]}})
    for bad in ({"assetId": "absent"}, {"from": "absent"}, {"minutes": True}):
        with pytest.raises(ValueError):
            public_twin(
                {
                    "site": {
                        **site,
                        "workflows": [
                            {
                                "graph": {
                                    "groups": [{"shared": {"bindings": [{"key": "check", **bad}]}}]
                                }
                            }
                        ],
                    }
                }
            )


def test_public_reservations_preserve_scope_without_private_history() -> None:
    step: dict[str, Any] = {
        "id": "dock",
        "kind": "activity",
        "assetId": "A",
        "holdUntil": "unload",
        "alternatives": ["B"],
    }
    binding = {"key": "dock", "alternatives": []}
    graph: dict[str, Any] = {
        "resources": [{"id": "A", "capacity": 1}, {"id": "B", "capacity": 1}],
        "blocks": [
            {**step, "resourceId": "private", "releases": [{"comment": "private"}]},
            {"id": "unload", "kind": "activity"},
        ],
        "edges": [{"from": "dock", "to": "unload"}],
    }
    template = {
        "id": "receive",
        "graph": graph,
        "parameters": [{"key": "dock", "field": "alternatives"}],
    }
    shared = {"componentId": "receive", "bindings": [binding]}
    model = {"graph": {**graph, "groups": [{"id": "use", "shared": shared}]}}
    draft = {"site": {**SITE, "processComponents": [template], "workflows": [model]}}
    stable = public_twin(draft)
    assert public_twin(stable) == stable
    for key in ("workflows", "processComponents"):
        assert stable["site"][key][0]["graph"]["blocks"][0] == step
    assert stable["site"]["workflows"][0]["graph"]["groups"][0]["shared"]["bindings"] == [binding]
    invalid: dict[str, Any]
    for invalid in (
        {"holdUntil": "private"},
        {"holdUntil": "dock"},
        {"alternatives": ["A"]},
        {"alternatives": ["private"]},
        {"alternatives": ["B", "B"]},
        {"alternatives": [{}]},
        {"alternatives": "B"},
    ):
        graph["blocks"][0] = {**step, **invalid}
        with pytest.raises(ValueError):
            public_twin(draft)
    graph["blocks"][0] = step
    shared["bindings"] = [{**binding, "alternatives": ["Private destination"]}]
    with pytest.raises(ValueError):
        public_twin(draft)


def test_public_cargo_preserves_grouping_and_hides_private_shipping_references() -> None:
    material = {
        "id": "m",
        "name": "Liquid",
        "unit": "kg",
        "quantity": 200,
        "container": "Drum",
        "containersPerSlot": 2,
    }
    unit: dict[str, Any] = {
        "id": "private id",
        "materialId": "m",
        "carrierId": "private pallet",
        "lot": "private lot",
        "container": "Drum",
        "unit": "kg",
        "expected": 200,
        "actual": 190,
        "note": "private",
    }
    cargo = [unit, {**unit, "id": "private second", "damaged": True}]
    step = {"id": "unload", "kind": "activity", "minutes": 10, "cargo": cargo}
    template = {
        "id": "t",
        "graph": {"blocks": [step]},
        "parameters": [{"key": "unload", "field": "cargo"}],
    }
    shared = {"componentId": "t", "bindings": [{"key": "unload", "cargo": cargo}]}
    model = {
        "graph": {"blocks": [step], "groups": [{"id": "use", "shared": shared}]},
        "results": {"cargo": "private"},
    }
    draft = {
        "site": {
            **SITE,
            "materials": [material],
            "workflows": [model],
            "processComponents": [template],
        }
    }
    stable = public_twin(draft)
    assert public_twin(stable) == stable
    public = stable["site"]["workflows"][0]["graph"]
    first, second = public["blocks"][0]["cargo"]
    assert first["id"] != second["id"] and first["lot"] == second["lot"]
    assert first["carrierId"] == second["carrierId"] and first["actual"] == 190
    assert second["damaged"] is True
    assert public["groups"][0]["shared"]["bindings"][0]["cargo"] == [first, second]
    assert stable["site"]["processComponents"][0]["graph"]["blocks"][0]["cargo"] == [first, second]
    assert "private" not in str(public)
    assert unit["id"] == "private id"
    for key, value in (
        ("materialId", "unknown"),
        ("id", "private second"),
        ("expected", 100),
        ("actual", -1),
        ("damaged", "yes"),
        ("lot", {}),
        ("unit", "m"),
    ):
        old = unit.get(key)
        unit[key] = value
        with pytest.raises(ValueError):
            public_twin(draft)
        if old is None:
            del unit[key]
        else:
            unit[key] = old


def test_public_stock_actions_preserve_local_references_and_omit_trial_events() -> None:
    material = {"id": "m", "name": "Liquid", "unit": "kg", "quantity": 200, "container": "Drum"}
    manifest = {
        "id": "arrival",
        "kind": "activity",
        "minutes": 3,
        "cargo": [
            {
                "id": "private unit",
                "lot": "private lot",
                "carrierId": "private carrier",
                "materialId": "m",
                "expected": 200,
                "container": "Drum",
                "unit": "kg",
            }
        ],
    }
    store: dict[str, Any] = {
        "id": "storage",
        "kind": "activity",
        "minutes": 2,
        "cargoSource": "arrival",
        "cargoAction": "store",
        "carriersPerTrip": 1,
        "to": "warehouse",
    }
    lab = {
        "id": "lab",
        "kind": "activity",
        "minutes": 15,
        "cargoSource": "arrival",
        "cargoAction": "inspect",
        "outcomes": [
            {"id": "released", "name": "Pass", "probability": 90},
            {"id": "rejected", "name": "Fail", "probability": 10},
        ],
    }
    issue = {
        "id": "exit",
        "kind": "activity",
        "minutes": 2,
        "cargoAction": "issue",
        "cargoSource": "arrival",
        "materialId": "m",
    }
    graph: dict[str, Any] = {
        "blocks": [manifest, store, lab, issue],
        "resources": [{"id": "warehouse", "name": "Rack", "capacity": 1}],
        "edges": [
            {"from": "arrival", "to": "storage"},
            {"from": "arrival", "to": "lab"},
            {"from": "storage", "to": "exit"},
        ],
        "stock": [{"unitId": "private", "state": "stored"}],
    }
    draft = {
        "site": {
            **SITE,
            "materials": [material],
            "workflows": [{"graph": graph}],
            "processComponents": [
                {"id": "module", "graph": graph, "parameters": [{"key": "storage", "field": "to"}]}
            ],
        }
    }
    stable = public_twin(draft)
    assert public_twin(stable) == stable
    for collection in ("workflows", "processComponents"):
        public = stable["site"][collection][0]["graph"]
        assert public["blocks"][1:] == [store, lab, issue]
        assert "stock" not in public and "private" not in str(public)
    for value in (0, False, 65):
        graph["blocks"][1] = {**store, "carriersPerTrip": value}
        with pytest.raises(ValueError, match="repetition"):
            public_twin(draft)
    graph["blocks"][1] = {**store, "repeatCount": 3}
    with pytest.raises(ValueError, match="repetition"):
        public_twin(draft)
    for patch in (
        {"minutes": 0},
        {"cargoSource": "private reference"},
        {"cargoSource": "lab"},
        {"cargoAction": "private command"},
        {"to": "private store"},
        {"kind": "event"},
        {"assetId": "warehouse"},
    ):
        graph["blocks"][1] = {**store, **patch}
        with pytest.raises(ValueError, match="Invalid cargo stock|Invalid repeated activity"):
            public_twin(draft)
    graph["blocks"][1] = store
    edge = graph["edges"].pop(0)
    with pytest.raises(ValueError, match="Invalid cargo stock"):
        public_twin(draft)
    graph["edges"].insert(0, edge)
    graph["blocks"][2] = {**lab, "outcomes": [{"id": "approved"}, {"id": "rejected"}]}
    with pytest.raises(ValueError, match="Invalid cargo inspection"):
        public_twin(draft)


def test_public_repeated_activities_keep_settings_and_strip_cycle_history() -> None:
    work: dict[str, Any] = {
        "id": "cycle",
        "kind": "activity",
        "minutes": 4,
        "repeatCount": 3,
        "cycles": [{"crew": ["Private cycle crew"]}],
    }
    binding: dict[str, Any] = {"key": "cycle", "repeatCount": 1}
    template: dict[str, Any] = {
        "id": "mod",
        "name": "Pallets",
        "graph": {"blocks": [work]},
        "parameters": [{"key": "cycle", "field": "repeatCount"}],
    }
    projected = {"id": "occurrence", "kind": "activity", "minutes": 4}
    shared = {
        "componentId": "mod",
        "members": [{"key": "cycle", "id": "occurrence"}],
        "bindings": [binding],
    }
    graph = {
        "groups": [{"id": "use", "shared": shared}],
        "blocks": [projected],
        "cycles": [{"resourceId": "Private cycle crew"}],
    }
    draft = {"site": {**SITE, "processComponents": [template], "workflows": [{"graph": graph}]}}
    result = public_twin(draft)
    assert public_twin(result) == result
    assert "Private cycle crew" not in str(result)
    assert result["site"]["processComponents"][0]["graph"]["blocks"][0]["repeatCount"] == 3
    assert result["site"]["workflows"][0]["graph"]["groups"][0]["shared"]["bindings"] == [binding]
    for patch in (
        {"repeatCount": 1},
        {"repeatCount": 65},
        {"repeatCount": True},
        {"repeatCount": 2.5},
        {"kind": "message"},
        {"minutes": 0},
        {"carriersPerTrip": 1},
        {"holdUntil": "occurrence"},
    ):
        template["graph"]["blocks"][0] = {**work, **patch}
        with pytest.raises(ValueError, match="repeat|repetition"):
            public_twin(draft)
    template["graph"]["blocks"][0] = work
    for invalid in (0, -1, 65, False, "1"):
        binding["repeatCount"] = invalid
        with pytest.raises(ValueError, match="repetition"):
            public_twin(draft)


def test_public_supply_uses_local_manifests_and_keeps_only_configured_demand() -> None:
    material = {"id": "m", "name": "Resin", "unit": "kg", "quantity": 200, "container": "Drum"}
    manifest = {
        "id": "arrival",
        "kind": "activity",
        "minutes": 3,
        "cargo": [
            {
                "id": "PRIVATE unit",
                "lot": "PRIVATE lot",
                "carrierId": "PRIVATE carrier",
                "materialId": "m",
                "expected": 200,
                "container": "Drum",
                "unit": "kg",
            }
        ],
    }
    call: dict[str, Any] = {
        "id": "call",
        "kind": "activity",
        "minutes": 5,
        "owner": "Warehouse",
        "cargoAction": "supply",
        "materialId": "m",
        "demandQuantity": 1200,
        "carriersPerTrip": 1,
    }
    template: dict[str, Any] = {
        "id": "module",
        "graph": {"blocks": [manifest, call]},
        "parameters": [
            {"key": "call", "field": "demandQuantity"},
            {"key": "call", "field": "carriersPerTrip"},
        ],
    }
    binding = {"key": "call", "demandQuantity": 800.25, "carriersPerTrip": 2}
    projected = {**call, "id": "order", "demandQuantity": 800.25, "carriersPerTrip": 2}
    shared: dict[str, Any] = {
        "componentId": "module",
        "members": [{"key": "call", "id": "order"}, {"key": "arrival", "id": "arrival"}],
        "bindings": [{**binding, "issued": "PRIVATE history"}],
    }
    # The call can start before both arrivals on a separate schedule branch.
    graph: dict[str, Any] = {
        "groups": [{"id": "use", "shared": shared}],
        "blocks": [
            {**projected, "cycles": ["PRIVATE trip"]},
            manifest,
            {**manifest, "id": "second"},
        ],
        "stock": ["PRIVATE stock"],
        "demand": ["PRIVATE history"],
    }
    draft = {
        "site": {
            **SITE,
            "materials": [material, {**material, "id": "other"}],
            "processComponents": [template],
            "workflows": [{"graph": graph}],
        }
    }
    stable = public_twin(draft)
    assert public_twin(stable) == stable
    assert "PRIVATE" not in str(stable)
    component = stable["site"]["processComponents"][0]
    assert component["parameters"] == template["parameters"]
    assert component["graph"]["blocks"][1] == call
    public = stable["site"]["workflows"][0]["graph"]
    assert public["blocks"][0] == projected
    assert public["groups"][0]["shared"]["bindings"] == [binding]
    graph["resources"] = [{"id": "staging", "name": "Staging", "capacity": 2}]
    request = graph["blocks"][0]
    request.update(to="staging", reservedFor="PRIVATE order")
    staged = public_twin(draft)
    assert public_twin(staged) == staged
    assert "PRIVATE" not in str(staged)
    assert staged["site"]["workflows"][0]["graph"]["blocks"][0]["to"] == "staging"
    request["assetId"] = "staging"
    with pytest.raises(ValueError, match="Invalid production demand"):
        public_twin(draft)
    del request["assetId"], request["to"]

    for patch in (
        {"key": "arrival"},
        {"key": "missing"},
        {"materialId": "other"},
        {"carriersPerTrip": 0},
        {"demandQuantity": 0},
        {"demandQuantity": 801},
    ):
        shared["bindings"] = [{**binding, **patch}]
        with pytest.raises(ValueError):
            public_twin(draft)
    shared["bindings"] = [binding]
    for key in ("arrival", "missing"):
        template["parameters"][0]["key"] = key
        with pytest.raises(ValueError, match="parameter"):
            public_twin(draft)
    template["parameters"][0]["key"] = "call"
    template["parameters"].pop(0)
    with pytest.raises(ValueError, match="Invalid linked production demand"):
        public_twin(draft)
    shared["bindings"] = []
    # Matching cargo in the workflow cannot satisfy a standalone definition.
    template["graph"]["blocks"] = [call]
    with pytest.raises(ValueError, match="Invalid production demand"):
        public_twin(draft)
    for field in ("materialId", "demandQuantity", "carriersPerTrip"):
        template["graph"]["blocks"] = [manifest, {k: v for k, v in call.items() if k != field}]
        with pytest.raises(ValueError, match="Invalid production demand"):
            public_twin(draft)
    invalid_steps: list[dict[str, Any]] = [
        {"materialId": "other"},
        {"cargoSource": "arrival"},
        {"cargoAction": "issue"},
        {"minutes": 0},
        {"kind": "transport"},
        {"to": "warehouse"},
        {"repeatCount": 2},
        {"holdUntil": "arrival"},
        *({"carriersPerTrip": v} for v in (0, 65, False, 2.5)),
        *(
            {"demandQuantity": v}
            for v in (0, -1, True, 1_000_000_001, "3", float("nan"), float("inf"))
        ),
    ]
    for patch in invalid_steps:
        template["graph"]["blocks"] = [manifest, {**call, **patch}]
        with pytest.raises(ValueError):
            public_twin(draft)


def test_public_preparation_requires_one_physical_source_and_omits_execution_history() -> None:
    material = {"id": "m", "name": "Resin", "unit": "kg", "quantity": 300, "container": "Drum"}
    activity = {"kind": "activity", "minutes": 5}
    unit = {
        "id": "PRIVATE unit",
        "carrierId": "PRIVATE carrier",
        "lot": "PRIVATE lot",
        "materialId": "m",
        "expected": 300,
        "container": "Drum",
        "unit": "kg",
    }
    heat = {**activity, "id": "heat", "cargoAction": "preheat", "assetId": "oven", "minutes": 480}
    weigh = {**activity, "id": "scale", "cargoAction": "weigh", "materialId": "m"}
    put_back = {**activity, "id": "back", "cargoAction": "return", "to": "store"}
    graph: dict[str, Any] = {
        "blocks": [
            {**activity, "id": "arrival", "cargo": [unit]},
            {
                **activity,
                "id": "need",
                "cargoAction": "supply",
                "materialId": "m",
                "demandQuantity": 405,
                "carriersPerTrip": 1,
            },
            heat,
            {**weigh, "consumed": "PRIVATE weight"},
            {**put_back, "leftover": "PRIVATE remainder"},
        ],
        "edges": [
            {"from": "need", "to": "heat", "kind": "material"},
            {"from": "heat", "to": "scale", "kind": "material"},
            {"from": "scale", "to": "back", "kind": "material"},
        ],
        "resources": [{"id": name, "name": name, "capacity": 1} for name in ("oven", "store")],
    }
    draft = {"site": {**SITE, "materials": [material], "workflows": [{"graph": graph}]}}
    stable = public_twin(draft)
    assert public_twin(stable) == stable
    assert "PRIVATE" not in str(stable)
    assert stable["site"]["workflows"][0]["graph"]["blocks"][2:] == [heat, weigh, put_back]
    invalid_steps: list[tuple[int, dict[str, Any]]] = [
        (1, {"to": "oven"}),
        (2, {"assetId": "private name"}),
        (2, {"cargoSource": "arrival"}),
        (3, {"demandQuantity": 405}),
        (3, {"materialId": "another"}),
        (3, {"minutes": 0}),
        (4, {"to": "missing"}),
        (4, {"assetId": "store"}),
    ]
    for index, invalid in invalid_steps:
        original = graph["blocks"][index]
        graph["blocks"][index] = {**original, **invalid}
        with pytest.raises(ValueError):
            public_twin(draft)
        graph["blocks"][index] = original
    graph["blocks"].append({**put_back, "id": "duplicate"})
    graph["edges"].append({"from": "scale", "to": "duplicate", "kind": "material"})
    with pytest.raises(ValueError, match="Duplicate preparation"):
        public_twin(draft)
    graph["blocks"].pop()
    graph["edges"].pop()
    graph["blocks"].append({**activity, "id": "mix"})
    graph["edges"].append({"from": "scale", "to": "mix", "kind": "material"})
    public_twin(draft)
    for source in ("need", "heat"):
        graph["edges"][-1]["from"] = source
        with pytest.raises(ValueError, match="one material path"):
            public_twin(draft)
    graph["edges"][-1]["from"] = "scale"
    graph["edges"][1]["kind"] = "information"
    with pytest.raises(ValueError, match="material input"):
        public_twin(draft)
    # The same direct path remains legal for a material without warm time.
    graph["blocks"].remove(heat)
    graph["edges"][:2] = [{"from": "need", "to": "scale", "kind": "material"}]
    public_twin(draft)
    material["warm"] = 8
    with pytest.raises(ValueError, match="Preheat"):
        public_twin(draft)
