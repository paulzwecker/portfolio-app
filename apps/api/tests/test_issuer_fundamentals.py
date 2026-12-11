from datetime import UTC, date, datetime
from decimal import Decimal
from hashlib import sha256
from io import BytesIO
from subprocess import CompletedProcess
from uuid import uuid4
from zipfile import ZipFile

import pytest
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api.domain.models import (
    Company,
    ExternalRawPayload,
    Listing,
    ReportedFundamentalObservation,
    Security,
)
from portfolio_api.domain.models import (
    FundamentalMetric as Metric,
)
from portfolio_api.domain.models import (
    FundamentalPeriodType as Period,
)
from portfolio_api.domain.schemas import FinancialStatementPeriodType
from portfolio_api.financial_statements import company_financial_statements
from portfolio_api.issuer_fundamentals import (
    ISSUERS,
    Filing,
    apply_plan,
    bind_plan,
    discover_index_filings,
    prepare_filing,
)
from portfolio_api.production_migration_preflight import (
    ISSUER_STATEMENT_RELEASE,
    _check_issuer_statement_periods,
    migration_required,
)

RETRIEVED = datetime(2026, 9, 1, tzinfo=UTC)
LEI = ISSUERS["ADYEN"].lei


def _annual_zip(lei: str = LEI, conflict: bool = False) -> bytes:
    extra = (
        '<ix:nonFraction name="ifrs:Revenue" contextRef="fy" unitRef="eur">9</ix:nonFraction>'
        if conflict
        else ""
    )
    doc = f"""<html xmlns:ifrs="https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full"
      xmlns:ix="http://www.xbrl.org/2013/inlineXBRL"
      xmlns:xbrli="http://www.xbrl.org/2003/instance"
      xmlns:iso="http://www.xbrl.org/2003/iso4217"
      xmlns:ixt="http://www.xbrl.org/inlineXBRL/transformation/2022-02-16">
      <ix:resources>
        <xbrli:context id="fy">
          <xbrli:entity><xbrli:identifier scheme="http://standards.iso.org/iso/17442">
            {lei}</xbrli:identifier></xbrli:entity>
          <xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate>
            <xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period>
        </xbrli:context>
        <xbrli:context id="end">
          <xbrli:entity><xbrli:identifier scheme="http://standards.iso.org/iso/17442">
            {lei}</xbrli:identifier></xbrli:entity>
          <xbrli:period><xbrli:instant>2025-12-31</xbrli:instant></xbrli:period>
        </xbrli:context>
        <xbrli:context id="segment">
          <xbrli:entity><xbrli:identifier scheme="http://standards.iso.org/iso/17442">
            {lei}</xbrli:identifier><xbrli:segment/></xbrli:entity>
          <xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate>
            <xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period>
        </xbrli:context>
        <xbrli:unit id="eur"><xbrli:measure>iso:EUR</xbrli:measure></xbrli:unit>
      </ix:resources>
      <ix:nonFraction name="ifrs:Revenue" id="revenue" contextRef="fy"
        unitRef="eur" format="ixt:num-dot-decimal" scale="3">1,234.5</ix:nonFraction>
      <ix:nonFraction name="ifrs:Revenue" contextRef="segment" unitRef="eur">99</ix:nonFraction>
      <ix:nonFraction name="ifrs:ProfitLossFromOperatingActivities"
        contextRef="fy" unitRef="eur" sign="-" scale="3">4</ix:nonFraction>
      <ix:nonFraction name="ifrs:CashFlowsFromUsedInOperatingActivities"
        contextRef="fy" unitRef="eur" scale="3">120</ix:nonFraction>
      <ix:nonFraction name="ifrs:CashAndCashEquivalents" contextRef="end" unitRef="eur">
        150</ix:nonFraction>{extra}
    </html>""".replace(f"\n            {lei}", lei)
    data = BytesIO()
    with ZipFile(data, "w") as archive:
        archive.writestr("a/reports/sample.xhtml", doc)
    return data.getvalue()


def _filing(
    payload: bytes,
    kind: str = "ESEF",
    period: str = "FY",
    publication: date = date(2026, 3, 5),
) -> Filing:
    return Filing.model_validate(
        {
            "ticker": "ADYEN",
            "year": 2025,
            "period": period,
            "kind": kind,
            "published_on": publication,
            "url": "https://brand.adyen.com/sample",
            "sha256": sha256(payload).hexdigest(),
        }
    )


def _mock_pdf(monkeypatch: pytest.MonkeyPatch) -> bytes:
    # Layout only. All amounts are invented and the note column is intentional.
    text = (
        "Consolidated statement of comprehensive income\n"
        "EUR thousands\nNOTE     H1 2025     H1 2024\n"
        "Non-interest revenue  123  100\n"
        "Income before net finance income and income taxes  56  50\n"
        "Net income for the period  47  45\f"
        "Consolidated balance sheet\n"
        "EUR thousands\nJune 30, 2025     December 31, 2024\n"
        "Cash and cash equivalents  9  321  300\f"
        "Consolidated statement of cash flows\n"
        "EUR thousands\nNOTE     H1 2025     H1 2024\n"
        "Net cash flows from operating activities  63  55\n"
        "Purchases of plant and equipment  11  (14)  (12)\f"
        "Adyen N.V. is registered under company number 34259528."
    )
    monkeypatch.setattr(
        "portfolio_api.issuer_interim_statements.subprocess.run",
        lambda *args, **kwargs: CompletedProcess(args, 0, stdout=text.encode()),
    )
    return b"%PDF-1.6 synthetic test payload"


def test_esef_checks_issuer_period_dimensions_and_signed_scale() -> None:
    payload = _annual_zip()
    prepared = prepare_filing(_filing(payload), payload, RETRIEVED)
    facts = {item.metric: item for item in prepared.facts}
    assert facts[Metric.REVENUE].value == Decimal(1234500)
    assert facts[Metric.OPERATING_INCOME].value == Decimal(-4000)
    assert facts[Metric.CASH_AND_CASH_EQUIVALENTS].period_type == Period.INSTANT
    assert facts[Metric.CASH_AND_CASH_EQUIVALENTS].period_start is None
    assert prepared.record.payload is not None
    assert _filing(payload).sha256.encode() in prepared.record.payload
    with pytest.raises(ValueError, match="hash changed"):
        prepare_filing(_filing(payload), payload + b".", RETRIEVED)
    wrong = _annual_zip(lei="549300060XNJ90PLNS10")
    with pytest.raises(ValueError, match="verified LEI"):
        prepare_filing(_filing(wrong), wrong, RETRIEVED)
    conflict = _annual_zip(conflict=True)
    with pytest.raises(ValueError, match="Conflicting consolidated values"):
        prepare_filing(_filing(conflict), conflict, RETRIEVED)


def test_esef_bulk_index_uses_published_english_lei_packages() -> None:
    import json

    index: dict[str, object] = {
        "included": [
            {"type": "entity", "id": "42", "attributes": {"identifier": LEI}},
            {"type": "entity", "id": "43", "attributes": {"identifier": "wrong"}},
        ],
        "data": [],
    }
    attrs = {
        "period_end": "2025-12-31",
        "published": "2026-03-05",
        "sha256": "a" * 64,
        "package_url": f"/{LEI}/2025-12-31/ESEF/NL/0/report.xbri",
        "report_url": f"/{LEI}/2025-12-31/ESEF/NL/0/reports/report-en.xhtml",
    }
    data = [
        {"relationships": {"entity": {"data": {"id": entity}}}, "attributes": attrs | overrides}
        for entity, overrides in (
            ("42", {}),
            ("43", {}),
            ("42", {"published": None}),
            ("42", {"report_url": "/reports/report-nl.xhtml"}),
        )
    ]
    index["data"] = data
    entries = discover_index_filings(json.dumps(index).encode(), 2025, {"ADYEN", "SYENS"})
    assert len(entries) == 1
    assert entries[0].issuer.lei == LEI
    assert entries[0].published_on == date(2026, 3, 5)


@pytest.mark.integration
def test_filing_import_is_idempotent_and_half_year_appears_in_financials(
    postgres_engine: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with postgres_engine.connect() as connection:
        _check_issuer_statement_periods(connection)
    assert migration_required({"cb219bd7a6e4"}, {"59a2c6e7d840"}, release=ISSUER_STATEMENT_RELEASE)
    company_id, security_id = uuid4(), uuid4()
    annual, interim = _annual_zip(), _mock_pdf(monkeypatch)
    prepared = [
        prepare_filing(_filing(annual), annual, RETRIEVED),
        prepare_filing(_filing(interim, "PDF", "H1", date(2025, 8, 14)), interim, RETRIEVED),
    ]
    with Session(postgres_engine) as session, session.begin():
        session.add(Company(id=company_id, name="Adyen"))
        session.flush()
        session.add(
            Security(
                id=security_id, company_id=company_id, name="Ordinary", security_type="COMMON_STOCK"
            )
        )
        session.flush()
        session.add(Listing(security_id=security_id, venue="AMS", ticker="ADYEN", currency="EUR"))

    with Session(postgres_engine) as session, session.begin():
        identities, _ = bind_plan(session, prepared)
        results = apply_plan(session, prepared, identities)
        assert [result["facts_inserted"] for result in results] == [4, 6]
    with Session(postgres_engine) as session, session.begin():
        replayed = apply_plan(session, prepared, identities)
        assert [result["status"] for result in replayed] == ["ALREADY_IMPORTED"] * 2
        assert session.scalar(select(func.count()).select_from(ExternalRawPayload)) == 2
        assert (
            session.scalar(select(func.count()).select_from(ReportedFundamentalObservation)) == 10
        )
        periods: tuple[FinancialStatementPeriodType, ...] = ("ANNUAL", "HALF_YEAR", "QUARTERLY")
        views = [
            company_financial_statements(session, company_id, period_type=period_type)
            for period_type in periods
        ]
        assert [len(view.periods) for view in views[:2]] == [1, 1]
        assert not any(row.metric == "REVENUE" and row.cells for row in views[2].rows)
        assert views[0].reported_period_types == ["ANNUAL", "HALF_YEAR"]
        assert views[0].periods[0].label == "FY2025"
        assert views[1].periods[0].label == "FY2025 · H1"
        half_year_revenue = next(
            row for row in views[1].rows if row.metric == "REVENUE" and row.cells
        )
        assert half_year_revenue.cells[0].value == Decimal(123000)
        assert (
            company_financial_statements(
                session, company_id, period_type="HALF_YEAR", as_of=date(2025, 8, 13)
            ).periods
            == []
        )
