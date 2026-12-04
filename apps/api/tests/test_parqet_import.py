"""Private export import is append-only, revision-bound and precise at the source row."""

import csv
import hashlib
import io
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api.domain.models import (
    Listing,
    Portfolio,
    PortfolioActivityExport,
    PortfolioExportActivity,
    Security,
)
from portfolio_api.parqet_import import (
    COLUMNS,
    ExportError,
    ListingTarget,
    export_activities,
    import_export,
    latest_export,
    parse_export,
    parse_mapping,
)

AS_OF = date(2025, 6, 30)
ISIN = "XX0000000000"


def document(*rows: dict[str, str]) -> bytes:
    output = io.StringIO(newline="")
    writer = csv.DictWriter(output, fieldnames=sorted(COLUMNS), delimiter=";")
    writer.writeheader()
    for row in rows:
        writer.writerow(
            dict(
                {
                    "type": "Buy",
                    "assettype": "Security",
                    "amount": "100",
                    "tax": "0",
                    "fee": "0",
                    "currency": "EUR",
                    "identifier": ISIN,
                    "datetime": "2025-05-31T22:00:00.001Z",
                    "date": "01.06.2025",
                    "price": "250,13",
                    "shares": "0,399792",
                },
                **row,
            )
        )
    return output.getvalue().encode()


def test_amounts_are_reported_gross_not_fx_multiplied_and_identical_transfers_survive() -> None:
    cash = {
        "type": "TransferIn",
        "assettype": "Cash",
        "identifier": "",
        "holding": "cash-account",
        "shares": "120",
        "price": "0,83333",
        "originalcurrency": "USD",
        "fxrate": "1,2",
    }
    source = document(
        {},
        {"type": "Sell", "tax": "2", "fee": "0,12"},
        {"type": "Dividend", "tax": "1,035"},
        cash,
        cash,
        dict(cash, type="TransferOut"),
        dict(cash, type="Interest"),
    )
    activities = parse_export(source, AS_OF)
    assert [a.cash_effect for a in activities] == [
        Decimal("-100"),
        Decimal("97.88"),
        Decimal("98.965"),
        Decimal("100"),
        Decimal("100"),
        Decimal("-100"),
        Decimal("100"),
    ]
    assert [a.row_number for a in activities] == list(range(1, 8))
    assert activities[0].fee == 0 and activities[0].shares == Decimal("0.399792")
    assert activities[0].effective_at.date() == date(2025, 5, 31)
    assert activities[0].booking_date == date(2025, 6, 1)
    assert activities[3].fx_rate == Decimal("1.2")
    assert activities[3].original_currency == "USD"
    assert activities[3] == activities[4]


@pytest.mark.parametrize(
    "overrides",
    [
        {"amount": "NAN"},
        {"fee": ""},
        {"amount": "-1"},
        {"shares": "0"},
        {"currency": "USD"},
        {"assettype": "Cash"},
        {"type": "Split"},
        {"type": "Buy", "identifier": ""},
        {"fxrate": "0"},
        {"originalcurrency": "USD"},
        {"date": "01.07.2025"},
        {"datetime": "2025-06-01T10:00:00"},
        {"price": "1,0000000000000000001"},
    ],
)
def test_malformed_row_fails_entire_file(overrides: dict[str, str]) -> None:
    with pytest.raises(ExportError, match="record 2"):
        parse_export(document({}, overrides), AS_OF)


def test_mapping_preserves_explicitly_unidentified_listing() -> None:
    assert parse_mapping([{"isin": ISIN, "listing_id": None}]) == {ISIN: None}
    with pytest.raises(ExportError, match="repeated"):
        parse_mapping([{"isin": ISIN, "listing_id": None}] * 2)


@pytest.mark.integration
def test_atomic_versions_provenance_preview_lock_and_replay(postgres_engine: Engine) -> None:
    with Session(postgres_engine) as db, db.begin():
        portfolio = Portfolio(name="Example", base_currency="EUR")
        security = Security(name="Example ETF", security_type="ETF")
        db.add_all([portfolio, security])
        db.flush()
        listing = Listing(security_id=security.id, ticker="EX", venue="VENUE", currency="USD")
        db.add(listing)
        db.flush()
        portfolio_id, listing_id = portfolio.id, listing.id

    source = document({}, {"type": "Dividend", "amount": "12", "tax": "2"})
    updated = document({"fee": "0,99"}, {"type": "Dividend", "amount": "12", "tax": "2"})
    mapping: dict[str, ListingTarget | None] = {
        ISIN: ListingTarget(listing_id, "EX", "VENUE", "USD")
    }
    with Session(postgres_engine) as db, db.begin():
        first = import_export(db, portfolio_id, source, mapping, AS_OF)
        revised = import_export(db, portfolio_id, updated, mapping, AS_OF)
        assert first["rows"] == 2 and first["added"] == 2 and first["outcome"] == "ready"
        assert db.scalar(select(func.count()).select_from(PortfolioActivityExport)) == 0
        with pytest.raises(ExportError, match="differs"):
            import_export(
                db,
                portfolio_id,
                source,
                {ISIN: ListingTarget(listing_id, "XX", "VENUE", "USD")},
                AS_OF,
            )
        with pytest.raises(ExportError, match="precisely"):
            import_export(db, portfolio_id, source, {}, AS_OF)

    with Session(postgres_engine) as db, db.begin():
        for expected in [str(first["review_sha256"])] * 2:
            receipt = import_export(
                db, portfolio_id, source, mapping, AS_OF, expected_sha256=expected
            )
        assert receipt["outcome"] == "already_imported"
        original = latest_export(db, portfolio_id)
        assert original is not None
        original_id, original_time = original.id, original.recorded_at
        assert (
            original.raw_data == source
            and original.source_sha256 == hashlib.sha256(source).hexdigest()
        )
        assert latest_export(db, portfolio_id, original_time - timedelta(microseconds=1)) is None
        assert latest_export(db, uuid4(), datetime.now(UTC)) is None
        assert len(export_activities(db, original.id)) == 2
        with pytest.raises(ExportError, match="Preview changed"):
            import_export(
                db,
                portfolio_id,
                updated,
                mapping,
                AS_OF,
                expected_sha256=str(revised["review_sha256"]),
            )
        preview = import_export(db, portfolio_id, updated, mapping, AS_OF)
        assert preview["added"] == 1 and preview["removed"] == 1
        revised_receipt = import_export(
            db, portfolio_id, updated, mapping, AS_OF, expected_sha256=str(preview["review_sha256"])
        )
        assert revised_receipt["revision"] == 2
        assert db.scalar(select(func.count()).select_from(PortfolioExportActivity)) == 4

    with Session(postgres_engine) as db, db.begin():
        current = latest_export(db, portfolio_id)
        historical = latest_export(db, portfolio_id, original_time)
        assert current and historical and historical.id == original_id
        assert export_activities(db, current.id)[0].cash_effect == Decimal("-100.99")
        assert export_activities(db, historical.id)[0].cash_effect == Decimal("-100")
        assert export_activities(db, current.id)[0].listing_id == listing_id
        with pytest.raises(ExportError, match="predates"):
            import_export(db, portfolio_id, source, mapping, AS_OF - timedelta(days=1))


@pytest.mark.integration
def test_neon_packet_checks_physical_target_and_exact_stored_projection(
    postgres_engine: Engine,
) -> None:
    from sqlalchemy import text
    from sqlalchemy.exc import DBAPIError

    from portfolio_api.parqet_import_packet import PacketTarget, prepare_packet

    with Session(postgres_engine) as db, db.begin():
        portfolio = Portfolio(name="Example", base_currency="EUR")
        db.add(portfolio)
        db.flush()
        project, branch, endpoint = "project-test", "br-dryrun", "ep-dryrun"
        tenant, timeline = "a" * 32, "b" * 32
        database, schema, role = db.execute(
            text("SELECT current_database(),current_schema(),current_user")
        ).one()
        target = PacketTarget(
            project,
            branch,
            endpoint,
            tenant,
            timeline,
            str(database),
            str(schema),
            str(role),
            portfolio.id,
            0,
            None,
            None,
        )
        portfolio_id = portfolio.id
    source = document({}, {"type": "Dividend", "amount": "5", "tax": "1"})
    mapping = [{"isin": ISIN, "listing_id": None}]
    dry = prepare_packet(source, mapping, AS_OF, target)

    def execute(
        packet: dict[str, object], *, physical_timeline: str = timeline
    ) -> dict[str, object]:
        with postgres_engine.begin() as conn:
            for key, value in {
                "neon.project_id": project,
                "neon.branch_id": branch,
                "neon.endpoint_id": endpoint,
                "neon.tenant_id": tenant,
                "neon.timeline_id": physical_timeline,
            }.items():
                conn.execute(
                    text("SELECT set_config(:guc,:value,true)"), dict(guc=key, value=value)
                )
            script = packet["sql_statements"]
            assert isinstance(script, list) and len(script) == 2
            conn.exec_driver_sql(script[0])
            return dict(conn.exec_driver_sql(script[1]).scalar_one())

    live = execute(dry)
    assert live["outcome"] == "ready" and live["revision"] == 1
    apply = prepare_packet(
        source, mapping, AS_OF, target, expected_sha256=str(live["review_sha256"])
    )
    with pytest.raises(DBAPIError, match="Unexpected physical import target"):
        execute(apply, physical_timeline="c" * 32)
    assert execute(apply)["outcome"] == "imported"
    assert execute(apply)["outcome"] == "already_imported"
    with pytest.raises(DBAPIError, match="Previously reviewed revision"):
        execute(prepare_packet(document({"fee": "1"}), mapping, AS_OF, target))
    with Session(postgres_engine) as db:
        chosen = latest_export(db, portfolio_id)
        assert chosen and chosen.raw_data == source
        assert [a.cash_effect for a in export_activities(db, chosen.id)] == [
            Decimal("-100"),
            Decimal("4"),
        ]
    # Verify a partially retained projection cannot pass an idempotency check.
    with postgres_engine.begin() as conn:
        conn.execute(
            text("UPDATE portfolio_export_activities SET cash_effect=0 WHERE kind='DIVIDEND'")
        )
    with pytest.raises(DBAPIError, match="Stored activity readback"):
        execute(apply)
