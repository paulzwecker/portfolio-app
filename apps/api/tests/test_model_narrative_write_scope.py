"""Production authorization and table grants for publishing a reviewed model condition."""

import pytest
from pydantic import SecretStr
from sqlalchemy.engine import make_url
from test_database_write_target import (
    REMOTE_URL,
    install_resolved_dns,
    neon_target,
    remote_identity,
    remote_settings,
)

from portfolio_api.database_write_target import (
    ACTIVITY_WRITE_OPERATION,
    HOLDINGS_CONFIRMATION_WRITE_OPERATION,
    INVESTOR_AGENT_WRITE_OPERATION,
    DatabaseWriteTargetError,
    WriteOperationKind,
    _write_permission_scope,
    validate_database_write_target,
)

OPERATION = "reviewer_model_narrative"


@pytest.mark.parametrize(
    "operation",
    [
        OPERATION,
        "reviewer_source_scenario",
        INVESTOR_AGENT_WRITE_OPERATION,
        HOLDINGS_CONFIRMATION_WRITE_OPERATION,
        ACTIVITY_WRITE_OPERATION,
    ],
)
def test_reviewed_operation_requires_exact_production_target_and_scope(
    monkeypatch: pytest.MonkeyPatch,
    operation: str,
) -> None:
    install_resolved_dns(monkeypatch)
    settings = remote_settings(production_authorized=False)
    settings.model_proposal_reviewer_id = "fixture-reviewer"
    settings.model_proposal_reviewer_token = SecretStr("fixture-reviewer-token")

    def verify(
        requested_operation: str = operation,
        kind: WriteOperationKind = "application",
        *,
        wrong_target: bool = False,
    ) -> None:
        validate_database_write_target(
            settings=settings,
            url=make_url(REMOTE_URL),
            identity=remote_identity(),
            neon_target=neon_target(host="incorrect.example") if wrong_target else neon_target(),
            operation=requested_operation,
            operation_kind=kind,
        )

    verify()
    assert not settings.database_production_writes_authorized
    with pytest.raises(DatabaseWriteTargetError, match="endpoint_host_mismatch"):
        verify(wrong_target=True)
    with pytest.raises(DatabaseWriteTargetError, match="production_write_not_authorized"):
        verify("application_write")
    with pytest.raises(DatabaseWriteTargetError, match="production_write_not_authorized"):
        verify(kind="ingestion")
    settings.model_proposal_reviewer_id = None
    with pytest.raises(DatabaseWriteTargetError, match="production_write_not_authorized"):
        verify()
    settings.model_proposal_reviewer_id = "fixture-reviewer"
    settings.model_proposal_reviewer_token = None
    settings.model_proposal_agent_token = SecretStr("fixture-agent-token")
    with pytest.raises(DatabaseWriteTargetError, match="production_write_not_authorized"):
        verify()


def test_narrative_scope_appends_only_reviewed_thesis_history() -> None:
    scope = _write_permission_scope(OPERATION, "application")
    assert scope is not None
    assert {table for table, grants in scope.items() if "INSERT" in grants} == {
        "investment_thesis_revisions",
        "investment_thesis_claims",
        "investment_thesis_evidence",
    }
    # The publisher locks the stable company and model identities during acceptance.
    assert {table for table, grants in scope.items() if "UPDATE" in grants} == {
        "companies",
        "financial_models",
    }
    assert not any("DELETE" in grants for grants in scope.values())
    assert scope["financial_model_revisions"] == {"SELECT"}
    assert scope["research_trigger_publication_links"] == {"SELECT"}
    assert scope["source_documents"] == {"SELECT"}
    with pytest.raises(DatabaseWriteTargetError, match="write_permission_scope_mismatch"):
        _write_permission_scope(OPERATION, "ingestion")
