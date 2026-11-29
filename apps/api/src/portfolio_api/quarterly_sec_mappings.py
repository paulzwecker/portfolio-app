"""Preview or atomically record the source-verified quarterly issuer mappings."""

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.bootstrap_preflight import (
    verify_database_preflight,
    verify_database_read_only_preflight,
)
from portfolio_api.database import create_database_engine
from portfolio_api.domain.models import Company, Listing, Security
from portfolio_api.reported_fundamentals import preview_cik_mapping, record_cik_mapping
from portfolio_api.sec_identity import lock_sec_mapping_writes
from portfolio_api.settings import Settings

CATALOG: list[dict[str, str]] = json.loads(
    Path(__file__).with_name("quarterly_sec_identities.json").read_text(encoding="utf-8")
)


def reconcile(
    session: Session,
    target: dict[str, str | None],
    apply_fingerprint: str | None = None,
) -> dict[str, Any]:
    if apply_fingerprint is not None:
        lock_sec_mapping_writes(session)
    rows = []
    for item in CATALOG:
        listing = select(Company).join(Security).join(Listing, Listing.security_id == Security.id)
        listing = listing.where(Listing.venue == item["venue"], Listing.ticker == item["ticker"])
        if apply_fingerprint is not None:
            listing = listing.with_for_update()
        company = session.scalars(listing).one_or_none()
        if company is None or company.name != item["name"]:
            raise ValueError(f"Canonical identity changed for {item['venue']}:{item['ticker']}")
        cik = item["cik"]
        evidence = f"https://data.sec.gov/submissions/CIK{cik}.json"
        row = preview_cik_mapping(session, company.id, cik, item["sec_name"], evidence)
        rows.append({**row, "venue": item["venue"], "ticker": item["ticker"]})
    digest = hashlib.sha256(json.dumps([target, rows], sort_keys=True).encode()).hexdigest()
    written = 0
    if apply_fingerprint is not None:
        if digest != apply_fingerprint:
            raise ValueError("SEC mapping preview changed; generate a fresh preview")
        for row in rows:
            if row["status"] == "PROPOSED":
                record_cik_mapping(
                    session,
                    UUID(row["company_id"]),
                    row["cik"],
                    row["provider_company_name"],
                    row["evidence_source"],
                )
                written += 1
    return {"target": target, "fingerprint": digest, "preview_rows": rows, "inserted": written}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--target", choices=["development", "rehearsal", "production"], required=True
    )
    parser.add_argument("--apply-fingerprint", help="Apply the exact target-bound preview")
    args = parser.parse_args()
    settings = Settings()
    applying = args.apply_fingerprint is not None
    engine = create_database_engine(
        settings,
        write_operation="quarterly_sec_mappings",
        write_operation_kind="import",
        read_only=not applying,
    )
    if engine is None:
        parser.error("Configure DATABASE_URL for the selected target")
    verify = verify_database_preflight if applying else verify_database_read_only_preflight
    try:
        verify(
            engine,
            configured_target_environment=settings.database_target_environment,
            requested_target_environment=args.target,
        )
        target = {
            "environment": args.target,
            "project": settings.neon_project_id,
            "branch": settings.neon_branch_id,
            "database": engine.url.database,
            "host": engine.url.host,
        }
        with Session(engine) as session, session.begin():
            report = reconcile(session, target, args.apply_fingerprint)
        print(json.dumps(report, indent=2))
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
