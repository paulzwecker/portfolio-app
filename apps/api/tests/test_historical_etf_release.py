import hashlib
import subprocess
from pathlib import Path
from unittest.mock import Mock

import pytest
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session

from portfolio_api import historical_etf_release as etf
from portfolio_api.historical_etf_release import review_digest
from portfolio_api.production_migration_preflight import PRIMARY_BRANCH_ID
from portfolio_api.settings import Settings


def test_review_changes_with_the_release_target_or_either_preview() -> None:
    checkout = "1" * 40
    target = {"branch": "example-primary", "endpoint": "example-compute"}
    previews = ["2" * 64, "3" * 64]
    reviewed = review_digest(checkout, target, previews)

    assert review_digest(checkout, target, list(reversed(previews))) == reviewed
    assert review_digest("4" * 40, target, previews) != reviewed
    assert review_digest(checkout, {**target, "branch": "other"}, previews) != reviewed
    assert review_digest(checkout, {**target, "endpoint": "other"}, previews) != reviewed
    assert review_digest(checkout, target, ["5" * 64, previews[1]]) != reviewed
    assert review_digest(checkout, target, [previews[0], "5" * 64]) != reviewed


def test_etf_import_is_a_manual_protected_writer_without_public_artifacts() -> None:
    root = Path(__file__).resolve().parents[3]
    workflow = (root / ".github/workflows/historical-etf-import.yml").read_text()
    assert "workflow_dispatch:" in workflow
    for automatic_trigger in ("push:", "schedule:", "pull_request:", "pull_request_target:"):
        assert automatic_trigger not in workflow
    for guard in (
        "refs/heads/main",
        "environment: production-migration",
        "group: production-tracked-market",
        "cancel-in-progress: false",
        "contents: read",
        "expected_checkout_sha",
        "expected_source_review",
        "apply_review_sha256",
        "persist-credentials: false",
    ):
        assert guard in workflow
    assert "actions/upload-artifact" not in workflow
    assert "parqet_import" not in workflow


def test_release_only_writes_after_both_previews_and_rolls_back_a_failed_readback(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    checkout = "1" * 40
    hashes = ["2" * 64, "3" * 64]
    target = {"branch": PRIMARY_BRANCH_ID}
    for variable, value in {
        "SOURCE_BRANCH": "br-rehearsal",
        "SOURCE_ENDPOINT": "ep-rehearsal",
        "ARCHIVE_SHA256": "a" * 64,
        "EXPECTED_SOURCE_REVIEW": "0" * 64,
        "GITHUB_REPOSITORY": "example/repository",
    }.items():
        monkeypatch.setenv(variable, value)
    monkeypatch.delenv("APPLY_REVIEW_SHA256", raising=False)

    # Separate engines retain separate pools while both production connections
    # see the same SQLite file. The writer transaction and rollback are real.
    database = f"sqlite:///{tmp_path / 'production.db'}"
    reader = create_engine(database)
    writer = create_engine(database)
    source = create_engine("sqlite://")
    with writer.begin() as conn:
        conn.execute(text("create table marks(fund text primary key)"))

    def open_engine(settings: Settings, *, read_only: bool = False, **kwargs: str) -> Engine:
        if read_only:
            assert not settings.database_production_writes_authorized
            return reader
        assert settings.database_production_writes_authorized
        assert kwargs == {
            "write_operation": "historical_close_backfill",
            "write_operation_kind": "ingestion",
        }
        return writer

    monkeypatch.setattr(etf, "validate_read_settings", Mock())
    monkeypatch.setattr(etf, "_checkout_sha", lambda: checkout)
    monkeypatch.setattr(etf, "_source_engine", Mock(return_value=source))
    monkeypatch.setattr(etf, "_identity", Mock(return_value=target))
    monkeypatch.setattr(etf, "create_database_engine", open_engine)
    monkeypatch.setattr(etf, "verify_database_read_target", Mock())
    writer_guard = Mock()
    monkeypatch.setattr(etf, "verify_database_write_target", writer_guard)
    main_ref = Mock(return_value=checkout)
    monkeypatch.setattr(subprocess, "check_output", main_ref)
    histories = []
    events: list[str] = []
    for key, digest in zip(etf._KEYS, hashes, strict=True):
        history = Mock(spec=etf.History)
        history.key = key

        def run(
            db: Session,
            reviewed: str | None = None,
            *,
            symbol: str = key[1],
            fingerprint: str = digest,
        ) -> dict[str, str | int]:
            if reviewed is None:
                events.append(f"preview {symbol}")
                return {"review_sha256": fingerprint, "expected": 1}
            assert reviewed == fingerprint
            events.append(f"apply {symbol}")
            db.execute(text("insert or ignore into marks values (:symbol)"), {"symbol": symbol})
            return {}

        history.run.side_effect = run
        histories.append(history)
    monkeypatch.setattr(
        etf, "_read_source", lambda db, key, directory, archive: histories[etf._KEYS.index(key)]
    )
    readback = Mock()
    monkeypatch.setattr(etf, "_readback", readback)
    settings = Settings(_env_file=None)
    with pytest.raises(ValueError, match="independently reviewed"):
        etf.release(settings, tmp_path)
    writer_guard.assert_not_called()
    monkeypatch.setenv(
        "EXPECTED_SOURCE_REVIEW", hashlib.sha256("\n".join(hashes).encode()).hexdigest()
    )
    preview = etf.release(settings, tmp_path)
    assert preview["status"] == "preview"
    assert preview["sessions"] == 2
    writer_guard.assert_not_called()

    monkeypatch.setenv("APPLY_REVIEW_SHA256", "9" * 64)
    with pytest.raises(ValueError, match="production preview changed"):
        etf.release(settings, tmp_path)
    writer_guard.assert_not_called()
    monkeypatch.setenv("APPLY_REVIEW_SHA256", preview["review_sha256"])
    main_ref.return_value = "8" * 40
    with pytest.raises(ValueError, match="main advanced"):
        etf.release(settings, tmp_path)
    assert all(event.startswith("preview") for event in events)

    main_ref.return_value = checkout
    readback.side_effect = [None, ValueError("Second fund mismatch")]
    events.clear()
    with pytest.raises(ValueError, match="Second fund mismatch"):
        etf.release(settings, tmp_path)
    assert events == ["preview SGOV", "preview XEON", "apply SGOV", "apply XEON"]
    with reader.connect() as conn:
        assert conn.scalar(text("select count(*) from marks")) == 0
    readback.reset_mock(side_effect=True)
    for _ in range(2):
        assert etf.release(settings, tmp_path)["status"] == "verified"
        assert all(
            call.args[0].bind is expected_engine
            for call, expected_engine in zip(
                readback.call_args_list, (writer, writer, reader, reader), strict=True
            )
        )
        readback.reset_mock()
    with reader.connect() as conn:
        assert conn.scalar(text("select count(*) from marks")) == 2
