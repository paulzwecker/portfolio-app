import json
from pathlib import Path
from typing import Any
from uuid import uuid4
from zipfile import ZipFile

import pytest

from portfolio_api.performance_publication import PublicationError
from portfolio_api.rebuild_securities_history import main, rebuild


def source_files(folder: Path) -> tuple[Path, Path, Path, dict[str, Any]]:
    pid = str(uuid4())
    broker, archive, review = (
        folder / "broker.csv",
        folder / "market.zip",
        folder / "statement.json",
    )
    broker.write_text(
        "type;date;time;identifier;shares;amount;fee;tax;currency\n"
        "Buy;01.01.2026;09:00:00;ID-A;1;10;0;0;EUR\n"
        "TransferIn;01.01.2026;08:00:00;;;200;0;0;EUR\n"
    )
    with ZipFile(archive, "w") as data:
        data.writestr(
            "daily_prices.csv",
            "isin,provider_symbol,quote_unit,session_date,close,adjusted_close\n"
            "ID-A,A.L,GBp,2026-01-01,600,550\nID-A,A.L,GBp,2026-01-02,720,690\n",
        )
        data.writestr(
            "daily_fx.csv",
            "base_currency,quote_currency,date,units_per_euro\n"
            "EUR,GBP,2026-01-01,1.2\nEUR,GBP,2026-01-02,1.2\n",
        )
        data.writestr(
            "corporate_actions.csv",
            "isin,symbol,event,date,amount_or_split_ratio\nID-A,A.L,splits,2026-01-02,2:1\n"
            "ID-A,A.L,dividends,2026-01-02,9999\n",
        )
    review.write_text(
        json.dumps(
            {
                "portfolio_id": pid,
                "through": "2026-01-02",
                "statement_ref": "test:closing-statement",
                "excluded": {},
                "provisional": [],
                "positions": {
                    "ID-A": {
                        "symbol": "A.L",
                        "quote_unit": "GBp",
                        "shares": "2",
                        "gain_eur": "3.00",
                        "last_close": "2026-01-02",
                    }
                },
                "last_fx": {"GBP": "2026-01-02"},
                "supplemental_dividends": [
                    {
                        "isin": "ID-A",
                        "day": "2026-01-02",
                        "net_eur": "1",
                        "source_ref": "test:receipt",
                    }
                ],
            }
        )
    )
    previous = {
        "portfolio_id": pid,
        "open_positions": 1,
        "closed_positions": 0,
        "provisional": [],
        "excluded": [],
        "points": [{"day": "2026-01-01", "gain": "0.00"}],
    }
    return broker, archive, review, previous


def test_rebuild_uses_split_basis_native_pence_fx_and_only_settled_income(tmp_path: Path) -> None:
    paths = source_files(tmp_path)
    result, receipt = rebuild(*paths)
    assert receipt["gain_days"] == receipt["securities_return_days"] == 2
    assert receipt["account_value_days"] == 0
    assert result["points"][-1] == {"day": "2026-01-02", "gain": "3.00"}
    assert result["security_capital_history"]["marks"][-1] == {
        "day": "2026-01-02",
        "covered_market_value": "12.00",
        "cumulative_purchases": "10",
    }
    assert rebuild(*paths[:3], result) == (result, receipt)


@pytest.mark.parametrize(
    ("change", "error"),
    [
        ({"last_close": "2026-01-01"}, "terminal close"),
        ({"shares": "4"}, "Ending shares"),
        ({"gain_eur": "3.01"}, "Ending shares"),
        ({"symbol": "wrong"}, "Reference listing"),
    ],
)
def test_statement_and_listing_must_reconcile(
    tmp_path: Path, change: dict[str, str], error: str
) -> None:
    broker, archive, review, previous = source_files(tmp_path)
    document = json.loads(review.read_text())
    document["positions"]["ID-A"].update(change)
    review.write_text(json.dumps(document))
    with pytest.raises(PublicationError, match=error):
        rebuild(broker, archive, review, previous)


def test_late_missing_fx_and_duplicate_supplement_are_rejected(tmp_path: Path) -> None:
    broker, archive, review, previous = source_files(tmp_path)
    document = json.loads(review.read_text())
    document["through"] = "2026-01-13"
    review.write_text(json.dumps(document))
    with pytest.raises(PublicationError, match="eligible daily"):
        rebuild(broker, archive, review, previous)
    document["supplemental_dividends"] *= 2
    review.write_text(json.dumps(document))
    with pytest.raises(PublicationError, match="Duplicate supplemental"):
        rebuild(broker, archive, review, previous)


def test_private_candidate_is_exclusive_and_never_partially_overwrites(tmp_path: Path) -> None:
    broker, archive, review, previous = source_files(tmp_path)
    prior = tmp_path / "previous.json"
    prior.write_text(json.dumps(previous))
    dest = tmp_path / "candidate.json"
    args = [
        "--broker",
        str(broker),
        "--archive",
        str(archive),
        "--review",
        str(review),
        "--previous",
        str(prior),
        "--output",
        str(dest),
    ]
    assert main(args) == 0
    assert dest.stat().st_mode & 0o077 == 0
    original = dest.read_bytes()
    with pytest.raises(SystemExit) as exited:
        main(args)
    assert exited.value.code == 1 and dest.read_bytes() == original
