from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from typing import Any
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api.database_write_target import DatabaseWriteTargetError, _write_permission_scope
from portfolio_api.domain.models import Portfolio, PortfolioGainHistory
from portfolio_api.domain.schemas import GainHistory
from portfolio_api.performance_publication import PublicationError, prepare_publication, publish
from portfolio_api.portfolio_performance import gain_points_digest, performance_history


def baseline(portfolio_id: UUID) -> dict[str, Any]:
    return {
        "portfolio_id": str(portfolio_id),
        "open_positions": 1,
        "closed_positions": 0,
        "excluded": ["test:out-of-scope"],
        "provisional": ["test:dividend"],
        "points": [{"day": "2026-01-01", "gain": "0.00"}, {"day": "2026-01-02", "gain": "5.00"}],
    }


def with_capital(report: dict[str, Any]) -> dict[str, Any]:
    return {
        **report,
        "security_capital_history": {
            "methodology": "covered-securities-eur-purchases-v1",
            "source_ref": "test:broker",
            "gain_points_sha256": gain_points_digest(GainHistory.model_validate(report).points),
            "marks": [
                {"day": "2026-01-01", "covered_market_value": "100", "cumulative_purchases": "100"},
                {"day": "2026-01-02", "covered_market_value": "115", "cumulative_purchases": "110"},
            ],
        },
    }


def with_account(report: dict[str, Any]) -> dict[str, Any]:
    return {
        **report,
        "account_history": {
            "methodology": "whole-account-eur-eod-v1",
            "source_ref": "test:statement",
            "marks": [{"day": "2026-01-03", "closing_nav": "200", "net_external_flow": None}],
        },
    }


def test_private_enrichment_preserves_sibling_and_validates_actual_chart_outputs() -> None:
    pid = uuid4()
    base = baseline(pid)
    current = with_account(base)
    published, receipt = prepare_publication(current, with_capital(base), pid)
    assert (
        published["points"] == base["points"]
        and published["account_history"] == current["account_history"]
    )
    assert receipt["capital_days"] == receipt["purchase_return_days"] == 2
    assert receipt["securities_return_days"] == receipt["securities_drawdown_days"] == 2
    assert receipt["account_value_days"] == 1
    assert prepare_publication(published, with_capital(base), pid) == (published, receipt)
    assert "security_capital_history" not in current


def test_rejects_rewritten_gains_changed_scope_and_computed_fields() -> None:
    pid = uuid4()
    base = baseline(pid)
    modified = with_capital(base)
    modified["points"] = [{"day": "2026-01-02", "gain": "999"}]
    with pytest.raises(ValueError):
        prepare_publication(base, modified, pid)
    modified = with_capital(base)
    modified["provisional"] = []
    with pytest.raises(PublicationError, match="scope"):
        prepare_publication(base, modified, pid)
    modified = with_capital(base)
    modified["points"] = [{"day": "2026-01-01", "gain": "0.00", "return_on_purchases": "1"}]
    with pytest.raises(PublicationError, match="computed"):
        prepare_publication(base, modified, pid)


def test_impossible_proceeds_rejected_and_explicit_gaps_still_supported() -> None:
    pid = uuid4()
    source = baseline(pid)
    incoming = with_capital(source)
    mark = incoming["security_capital_history"]["marks"][1]
    mark["covered_market_value"] = "120.00"
    with pytest.raises(PublicationError, match="proceeds"):
        prepare_publication(source, incoming, pid)
    mark["covered_market_value"] = None
    _, receipt = prepare_publication(source, incoming, pid)
    assert receipt["capital_days"] == receipt["securities_return_days"] == 1


def test_publication_operation_verifies_only_append_and_read_access() -> None:
    assert _write_permission_scope("portfolio_performance_publication", "import") == {
        "portfolio_gain_histories": frozenset({"SELECT", "INSERT"})
    }
    with pytest.raises(DatabaseWriteTargetError, match="write_permission_scope_mismatch"):
        _write_permission_scope("portfolio_performance_publication", "application")


def test_backfill_only_adds_evidence_and_preserves_known_fields_and_sources() -> None:
    pid = uuid4()
    base = baseline(pid)
    prior = with_account(base)
    incoming = deepcopy(prior)
    account = incoming["account_history"]
    account["source_ref"] = "test:reconciled-flow"
    account["marks"][0].update(closing_nav=None, net_external_flow="0.00")
    after, receipt = prepare_publication(prior, incoming, pid)
    new_account = after["account_history"]
    assert new_account["marks"][0] == {
        "day": "2026-01-03",
        "closing_nav": "200",
        "net_external_flow": "0.00",
    }
    assert new_account["source_ref"] == "test:statement\ntest:reconciled-flow"
    assert prepare_publication(after, incoming, pid) == (after, receipt)
    account["marks"][0]["closing_nav"] = "199"
    with pytest.raises(PublicationError, match="source mark"):
        prepare_publication(prior, incoming, pid)


@pytest.mark.parametrize(
    "extra_marks",
    [
        [],
        [{"day": "2026-01-03", "covered_market_value": None, "cumulative_purchases": "110"}],
        [{"day": "2026-01-03", "covered_market_value": "118", "cumulative_purchases": None}],
    ],
)
def test_new_gains_require_same_day_evidence(extra_marks: list[dict[str, Any]]) -> None:
    pid = uuid4()
    previous = baseline(pid)
    extended = deepcopy(previous)
    extended["points"].append({"day": "2026-01-03", "gain": "8.00"})
    incoming = with_capital(extended)
    incoming["security_capital_history"]["marks"].extend(extra_marks)
    with pytest.raises(PublicationError, match="Each new gain"):
        prepare_publication(previous, incoming, pid)


def test_extension_can_record_an_explicit_unavailable_day() -> None:
    pid = uuid4()
    previous = baseline(pid)
    extended = deepcopy(previous)
    extended["points"].append({"day": "2026-01-03", "gain": None})
    result, receipt = prepare_publication(previous, with_capital(extended), pid)
    assert result["points"][-1]["gain"] is None
    assert receipt["capital_days"] == receipt["securities_return_days"] == 2


def test_later_gains_survive_replay_of_a_shorter_reviewed_report() -> None:
    pid = uuid4()
    original = baseline(pid)
    longer = deepcopy(original)
    longer["points"].append({"day": "2026-01-03", "gain": "8.00"})
    extension = with_capital(longer)
    extension["security_capital_history"]["marks"].append(
        {"day": "2026-01-03", "covered_market_value": "118", "cumulative_purchases": "110"}
    )
    previous, _ = prepare_publication(original, with_capital(original), pid)
    extension["security_capital_history"]["source_ref"] = "test:next-statement"
    updated, receipt = prepare_publication(previous, extension, pid)
    assert updated["security_capital_history"]["source_ref"] == "test:broker\ntest:next-statement"
    assert prepare_publication(previous, updated, pid) == (updated, receipt)
    assert receipt["securities_return_days"] == 3
    assert prepare_publication(updated, with_capital(original), pid) == (updated, receipt)


@pytest.mark.integration
def test_append_preview_concurrent_retry_and_production_read_path(postgres_engine: Engine) -> None:
    with Session(postgres_engine) as db, db.begin():
        portfolio = Portfolio(name="History publication test", base_currency="EUR")
        db.add(portfolio)
        db.flush()
        pid = portfolio.id
        source = baseline(pid)
        db.add(PortfolioGainHistory(portfolio_id=pid, report=source))
    incoming = with_capital(source)
    with Session(postgres_engine) as db:
        preview = publish(db, pid, incoming)
        assert preview["outcome"] == "ready"
    with (
        Session(postgres_engine) as db,
        pytest.raises(PublicationError, match="digest"),
        db.begin(),
    ):
        publish(db, pid, incoming, expected_sha256="wrong")

    def apply() -> str:
        with Session(postgres_engine) as db, db.begin():
            return str(
                publish(db, pid, incoming, expected_sha256=preview["report_sha256"])["outcome"]
            )

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = [pool.submit(apply) for _ in range(2)]
        assert sorted(f.result() for f in results) == ["already_published", "published"]
    with Session(postgres_engine) as db:
        count = db.scalar(
            select(func.count())
            .select_from(PortfolioGainHistory)
            .where(PortfolioGainHistory.portfolio_id == pid)
        )
        assert count == 2
        history = performance_history(db, pid, "EUR")
        assert history is not None
        assert all(p.covered_cumulative_return is not None for p in history.points)
