from datetime import date
from unittest.mock import Mock
from uuid import uuid4

from sqlalchemy import Column, MetaData, Table, create_engine, func, select
from sqlalchemy.orm import Session

from portfolio_api.booking_replay import (
    DATES,
    OUTLOOK,
    RELEASE,
    REPORT,
    booking_replay,
    room_nights_review,
)
from portfolio_api.company_observations import (
    CompanyGuidanceObservation as Guidance,
)
from portfolio_api.company_observations import (
    CompanyMetricObservation as Metric,
)
from portfolio_api.database import Base
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.operations_coverage import operations_coverage


def test_missing_then_recovered_then_corrected_release() -> None:
    engine = create_engine("sqlite://")
    Base.metadata.tables["source_documents"].create(engine)
    company = uuid4()

    def document(key: str, form: str) -> m.SourceDocument:
        return m.SourceDocument(
            company_id=company,
            provider_id="sec_edgar",
            source_name="SEC",
            title=form,
            external_identifier=key,
            canonical_url=f"https://example.org/{key}",
            filed_at=DATES.get(key),
            period_end=date(2026, 9, 30),
            source_form=form,
            document_type=form,
        )

    with Session(engine) as db:
        report = document(REPORT, "10-Q")
        db.add_all([report, document(OUTLOOK, "8-K")])
        db.flush()
        assert booking_replay(db, []) is None
        missing = booking_replay(db, [report])
        assert missing and missing.state == "MISSING" and missing.actual_tenths is None
        release = document(RELEASE, "8-K")
        db.add(release)
        review = booking_replay(db, [report])
        assert review and review.state == "REVIEW" and review.gap_tenths == 17
        assert review == booking_replay(db, [report, report])
        assert db.scalar(select(func.count()).select_from(m.SourceDocument)) == 3
        amendment = document("correction", "8-K")
        amendment.amends_document_id = release.id
        db.add(amendment)
        corrected = booking_replay(db, [report])
        assert corrected and corrected.correction_ids == [amendment.id]
        assert corrected.state == "CORRECTION" and corrected.gap_tenths is None
        for actual in [30, 40, 50]:
            assert room_nights_review(company, report.id, actual, []).state == "IN_RANGE"
        assert room_nights_review(company, report.id, 25, []).gap_tenths == -5


def test_listing_scope_and_standalone_are_preserved() -> None:
    engine = create_engine("sqlite://")
    for model in (
        m.PriceObservation,
        m.PortfolioActivityExport,
        m.PortfolioExportActivity,
        m.CompanyProviderIdentifier,
        m.ReportedFundamentalObservation,
        Metric,
        Guidance,
        m.ConsensusEstimateObservation,
        m.ResearchRevision,
        m.FinancialModel,
        m.FinancialModelRevision,
    ):
        # Copy only columns, as production check constraints use Postgres regexes.
        table = Base.metadata.tables[model.__tablename__]
        Table(table.name, MetaData(), *(Column(c.name, c.type) for c in table.columns)).create(
            engine
        )
    company, listing, etf = uuid4(), uuid4(), uuid4()
    overview = Mock(
        spec=s.PortfolioOverview,
        applied_transaction_count=0,
        portfolio=Mock(id=uuid4()),
        snapshot=Mock(
            id=uuid4(),
            positions=[s.PositionInput(listing_id=i, quantity=None) for i in [listing, etf]],
        ),
        companies=[
            Mock(
                company=Mock(id=company),
                positions=[Mock(listing_id=listing)],
            )
        ],
        standalone_positions=[],
    )
    with Session(engine) as db:
        from datetime import datetime

        for kind, day in [("DAILY_CLOSE", 10), ("CURRENT_QUOTE", 11)]:
            db.add(
                m.PriceObservation(
                    id=uuid4(),
                    listing_id=listing,
                    price_kind=kind,
                    market_date=datetime(2025, 12, day),
                    recorded_at=datetime(2025, 12, day, 22),
                    provider="test",
                    provider_close=10,
                    data_quality="PASS",
                )
            )
        rows = operations_coverage(db, overview).rows
        assert rows[0].daily_close and rows[0].daily_close.as_of == date(2025, 12, 10)
        assert not rows[1].daily_close
        assert [(row.listing_id, row.company_id) for row in rows] == [
            (listing, company),
            (etf, None),
        ]
        assert all(not row.models and not row.sec_mapped and not row.financials for row in rows)
        overview.applied_transaction_count = 1
        assert [row.listing_id for row in operations_coverage(db, overview).rows] == [listing]
