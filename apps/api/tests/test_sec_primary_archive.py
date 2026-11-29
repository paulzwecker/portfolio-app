import gzip
import hashlib
import json
from datetime import date

import pytest
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session
from test_fundamentals_bootstrap import COMPANY_ID, MAIN_SUBMISSIONS
from test_fundamentals_portfolio_scope import _source
from test_sec_incremental_refresh import FILINGS, _refresh

from portfolio_api.domain.models import ExternalRawPayload
from portfolio_api.sec_primary_archive import archive, primary_url


def test_primary_document_uses_retained_identity() -> None:
    accession = "0001075531-26-000044"
    recent = {
        "accessionNumber": [accession],
        "form": ["10-Q"],
        "filingDate": ["2026-11-03"],
        "primaryDocument": ["bkng.htm"],
    }

    def resolve() -> str:
        return primary_url(
            json.dumps({"cik": 1075531, "filings": {"recent": recent}}).encode(),
            "0001075531",
            accession,
            "10-Q",
            date(2026, 11, 3),
        )

    assert resolve().endswith("/1075531/000107553126000044/bkng.htm")
    for invalid in ["../other.htm", "//other.com/file.htm", "wrong.pdf"]:
        recent["primaryDocument"] = [invalid]
        with pytest.raises(ValueError):
            resolve()
    recent["primaryDocument"] = ["bkng.htm"]
    recent["form"] = ["8-K"]
    with pytest.raises(ValueError):
        resolve()


@pytest.mark.integration
def test_archive_replays_without_downloading_again(
    postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    _source(postgres_engine)
    assert MAIN_SUBMISSIONS.payload
    data = json.loads(MAIN_SUBMISSIONS.payload)
    data["filings"]["recent"]["primaryDocument"] = ["annual.htm", "quarter.htm"]
    monkeypatch.setattr(
        "portfolio_api.source_documents._download_sec_json", lambda *args: json.dumps(data).encode()
    )
    _refresh(postgres_engine, domains=[FILINGS], company_ids={COMPANY_ID})
    raw = b"<html>synthetic primary document</html>"
    monkeypatch.setattr("portfolio_api.sec_primary_archive.fetch", lambda *args, **kwargs: raw)
    since = date(2024, 1, 1)
    first = archive(postgres_engine, "unit@example.invalid", since)
    assert first["stored"] == 2 and first["failed"] == 0
    monkeypatch.setattr(
        "portfolio_api.sec_primary_archive.fetch",
        lambda *args, **kwargs: pytest.fail("duplicate fetch"),
    )
    assert archive(postgres_engine, "unit@example.invalid", since)["stored"] == 0
    with Session(postgres_engine) as db:
        rows = db.scalars(
            select(ExternalRawPayload).where(ExternalRawPayload.source_record_id.like("primary:%"))
        ).all()
        assert len(rows) == 2
        assert all(
            gzip.decompress(r.payload_bytes) == raw
            and r.payload_sha256 == hashlib.sha256(raw).hexdigest()
            for r in rows
        )
