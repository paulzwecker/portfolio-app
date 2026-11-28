"""One-time historical replay on the designated isolated Booking database branch."""

import json
import os
import subprocess
from urllib.error import HTTPError
from unittest.mock import patch
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.engine import URL, make_url
from sqlalchemy.orm import Session

from portfolio_api import earnings_release_agent as agent
from portfolio_api import earnings_release_review as review
from portfolio_api import earnings_release_source as source
from portfolio_api.database import create_database_engine
from portfolio_api.domain import models as m
from portfolio_api.earnings_inbox import earnings_inbox
from portfolio_api.holding_earnings_publication import BatchInput, review_batch
from portfolio_api.settings import Settings

symbol = "NASDAQ:BKNG"
issuer = source.ISSUERS[symbol]
portfolio = UUID(os.environ["PORTFOLIO_ID"])
login = make_url(os.environ.pop("EARNINGS_DB_LOGIN"))
# Reuse the worker role. Construct the destination from the verified child
# endpoint alone. Never forward routing options from the original DSN.
url = URL.create("postgresql+psycopg", username=login.username, password=login.password,
                 host="ep-wandering-scene-ba4w4xtu.c-8.eu-central-1.aws.neon.tech",
                 database="neondb", query={"sslmode": "verify-full"})
settings = Settings(database_url=url.render_as_string(hide_password=False),
                    database_target_environment="rehearsal", database_target_database="neondb",
                    database_rehearsal_writes_authorized=True,
                    neon_project_id="blue-pond-96398788", neon_branch_id="br-lively-band-ba4999gb",
                    neon_endpoint_id="ep-wandering-scene-ba4w4xtu")
if not settings.earnings_agent_model or not settings.earnings_agent_api_key:
    raise RuntimeError("EARNINGS_AGENT_MODEL or EARNINGS_AGENT_API_KEY is missing")
engine = create_database_engine(settings, write_operation="scheduled_earnings_drafts",
                                write_operation_kind="ingestion")
assert engine is not None
with Session(engine) as db:
    inbox = earnings_inbox(db, portfolio)
    listing, = {row.listing_id for row in inbox.rows if row.listing == symbol}
    model = review.held_model(db, portfolio, listing)
    revision = model.current_revision_id
    assert inbox.snapshot_id
    snapshot = inbox.snapshot_id
filings = source.announcements(symbol, settings.sec_user_agent, baseline_reviewed=False)
filing, = [f for f in filings if f.accession == issuer.baseline and f.filed == issuer.baseline_date]
assess = agent.assess

def blind_assessment(settings, listing, body, assumptions, prior, filed):
    # Withhold all same-event commentary from the live model.
    return assess(settings, listing, body, assumptions, "Historical replay; prior assessment withheld.", filed)

with patch.object(source, "announcements", return_value=[filing]), patch.object(
    agent, "assess", side_effect=blind_assessment
) as calls:
    for attempt in range(2):
        try:
            with Session(engine) as db, db.begin():
                result = review.check_release(db, settings, portfolio, listing)
        except HTTPError as error:
            print("Remote request failed:", error.url.split("/")[2], error.code, flush=True)
            raise
        print("Check", attempt + 1, result.message, flush=True)
        if attempt == 1:
            assert result.message == "No unreviewed release found"
    with Session(engine) as db:
        stored, = db.scalars(select(m.EarningsReleaseDraft).where(
            m.EarningsReleaseDraft.listing_id == listing,
            m.EarningsReleaseDraft.accession == filing.accession,
            m.EarningsReleaseDraft.base_revision_id == revision))
        draft, = [d for d in review.pending(db, portfolio) if d.id == stored.id]
        preview = review_batch(db, portfolio, BatchInput(snapshot_id=snapshot, assessments=[draft.assessment]))
        assert len(preview.items) == 1 and draft.revision == model.current_revision.revision_number
        assert review.held_model(db, portfolio, listing).current_revision_id == revision
        assert stored.publication_id is None and stored.proposal_id is None
        assert calls.call_count in (0, 1)
        print("One source-linked draft visible and previewable; agent calls this run:", calls.call_count)

        # Only the operator can decrypt the front-end verification payload.
        from tempfile import NamedTemporaryFile
        cert = """-----BEGIN CERTIFICATE-----
MIIDFzCCAf+gAwIBAgIUVUvjyGN5LlOWMH6muVkmGRnkIbAwDQYJKoZIhvcNAQEL
BQAwGzEZMBcGA1UEAwwQQm9va2luZ1JlaGVhcnNhbDAeFw0yNjExMjgxODI0MDBa
Fw0yNjExMzAxODI0MDBaMBsxGTAXBgNVBAMMEEJvb2tpbmdSZWhlYXJzYWwwggEi
MA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQDHIlIyLmGM/uoDn0E8mqDUD6rO
xRAaMvJa0P0giCBr3z0vMWKuh/fZxWrVUlUnrEMZJK8ZJsZE6BCYSbW6Ypf5MWlc
e1nT89dqbzucYZZ4rSweNn+SyKw+rBrvkzIsl0dp2GHMserjiTmj/HFMdOWXXD2b
XDyX0/dGnE0lq9DdeZrAOKMVjWdmiaVnvNJ5ODkPrK6yzxhNMefaU9YfBLWmbfX0
1xAqZzFRtt4bLjdbmGrghl6IBHUj/3jsO9dzmoI4IT9EIPnyXO8I+4xnwuD8ONVs
nSysVPtL1SLgXKiYG6ZK1BWxgo+mLkob0GsXYLMHJxvTXFepygC8BzDg+Zn3AgMB
AAGjUzBRMB0GA1UdDgQWBBTzgowGMjMiLPCLQtPahtVFld9+dDAfBgNVHSMEGDAW
gBTzgowGMjMiLPCLQtPahtVFld9+dDAPBgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3
DQEBCwUAA4IBAQCW/9dSTh4vVUBCT/jfIYQZ8GS3wO+VWY35bAYwvkUESXNkXuE+
/BV9act9SG2Yf89hGYtXXON3oXwwTMqjbz50T5d/eBuRUm8uwTdIuLz5HQtx2a8P
n5dufkxPAmW1mLUwXfpKL/bGiyy0qD3I+Iwh9wq6YGTKZ/PdhHZLKWk07b4WU5aR
vrSyQZ84ayrWcNZWpM5RWc4miVdjdukHZjt/Btbpo0/LtcoYfrlNpXkOVmFxd2jz
SprIu3xTH8m4pB7zQLNT3DTTlDtv0y22NOw7VtwJudkDpQELuCTNdH19ADGcDjT5
hiUbX0FqVgiPLqF9xwrNKqsscvPy77V0QWSw
-----END CERTIFICATE-----
"""
        with NamedTemporaryFile() as certificate:
            certificate.write(cert.encode())
            certificate.flush()
            output = subprocess.run(
                ["openssl", "cms", "-encrypt", "-binary", "-aes256", "-outform", "DER", certificate.name],
                input=json.dumps({"draft": draft.model_dump(mode="json"),
                                  "preview": preview.model_dump(mode="json")}).encode(),
                capture_output=True, check=True,
            ).stdout
        from base64 import b64encode
        print("REPLAY_ENVELOPE=" + b64encode(output).decode("ascii"))
