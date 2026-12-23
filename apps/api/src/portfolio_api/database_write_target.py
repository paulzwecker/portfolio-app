"""Fail-closed verification for database connections that can write application state."""

from __future__ import annotations

import hashlib
import hmac
import ipaddress
import json
import logging
import re
import socket
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import uuid4

from sqlalchemy import event
from sqlalchemy.engine import URL, Connection, Engine

from portfolio_api.settings import Settings

logger = logging.getLogger("portfolio_api.database_write_target")

WriteOperationKind = Literal[
    "application", "import", "ingestion", "bootstrap", "seed", "schema_migration"
]
ConfirmationProvider = Callable[[str], str]
AuditSink = Callable[[Mapping[str, Any]], None]

_API_BASE = "https://console.neon.tech/api/v2"
_AUDIT_INFO_KEY = "portfolio_database_write_target_guard"
_OPERATION_PATTERN = re.compile(r"^[a-z][a-z0-9_.-]{1,79}$")
LEAN_WRITE_OPERATION = "lean_or_leave_owner"
_LEAN_PRIVILEGES = {
    "projects": frozenset({"SELECT", "INSERT", "UPDATE"}),
    "versions": frozenset({"SELECT", "INSERT"}),
}
MANDATE_WRITE_OPERATION = "reviewer_investment_mandate"
INVESTOR_AGENT_WRITE_OPERATION = "investor_agent_run"
EXECUTION_REVIEW_WRITE_OPERATION = "execution_review"
EXECUTION_CHALLENGE_WRITE_OPERATION = "execution_challenge"
EXECUTION_CHALLENGE_DECISION_WRITE_OPERATION = "execution_challenge_decision"
HOLDINGS_CONFIRMATION_WRITE_OPERATION = "reviewer_holdings_confirmation"
ACTIVITY_WRITE_OPERATION = "reviewer_portfolio_activity"
CLOUD_MARKET_WRITE_OPERATION = "cloud_tracked_market_ingestion"
BOOKING_MODEL_INPUT_WRITE_OPERATION = "native_model_input_import_bkng"
ACCEPTED_MODEL_PRICE_WRITE_OPERATION = "market_data_provider_accepted_model_price"
# One accepted native model, one exact listing, price only; no FX or corporate actions.
# The caller must enforce that exact scope before any data mutation.
_ACCEPTED_MODEL_PRICE_PRIVILEGES: dict[str, frozenset[str]] = {
    "companies": frozenset({"SELECT"}),
    "securities": frozenset({"SELECT"}),
    "listings": frozenset({"SELECT"}),
    "financial_models": frozenset({"SELECT"}),
    "financial_model_revisions": frozenset({"SELECT"}),
    "company_lifecycle_current": frozenset({"SELECT"}),
    "lifecycle_events": frozenset({"SELECT"}),
    "holding_snapshots": frozenset({"SELECT"}),
    "holding_positions": frozenset({"SELECT"}),
    "price_observations": frozenset({"SELECT", "INSERT"}),
    "market_data_batches": frozenset({"SELECT", "INSERT", "UPDATE"}),
    "external_raw_payloads": frozenset({"SELECT", "INSERT"}),
}
# Reviewed Booking-only initial UFCF model import. This is NOT a global
# relaxation: all other application writers and model imports require their
# existing full mapped-table DML checks.
#
# UPDATE on companies is required for SELECT ... FOR UPDATE in create_financial_model.
# UPDATE on financial_models is required for its row lock/current_revision pointer.
# Every inserted table needs SELECT for PostgreSQL RETURNING and ORM readback.
_BOOKING_MODEL_IMPORT_PRIVILEGES: dict[str, frozenset[str]] = {
    "companies": frozenset({"SELECT", "UPDATE"}),
    "securities": frozenset({"SELECT"}),
    "listings": frozenset({"SELECT"}),
    "price_observations": frozenset({"SELECT"}),
    "external_ingestion_runs": frozenset({"SELECT"}),
    "price_regime_snapshots": frozenset({"SELECT"}),
    "market_data_batches": frozenset({"SELECT"}),
    "return_methodology_definitions": frozenset({"SELECT"}),
    "financial_models": frozenset({"SELECT", "INSERT", "UPDATE"}),
    "financial_model_revisions": frozenset({"SELECT", "INSERT"}),
    "financial_model_migration_assessments": frozenset({"SELECT", "INSERT"}),
    "financial_model_outputs": frozenset({"SELECT", "INSERT"}),
    "dcf_model_assumptions": frozenset({"SELECT", "INSERT"}),
    "dcf_scenario_assumptions": frozenset({"SELECT", "INSERT"}),
    "dcf_year_assumptions": frozenset({"SELECT", "INSERT"}),
    "dcf_projections": frozenset({"SELECT", "INSERT"}),
}


def _write_permission_scope(
    operation: str, operation_kind: WriteOperationKind
) -> dict[str, frozenset[str]] | None:
    """Exact operation ID gates least-privilege checks; other writers remain unchanged."""
    if operation == LEAN_WRITE_OPERATION:
        if operation_kind != "application":
            raise DatabaseWriteTargetError(
                "write_permission_scope_mismatch", "Lean or Leave requires application scope."
            )
        return _LEAN_PRIVILEGES
    if operation == "issuer_reported_fundamentals":
        if operation_kind != "ingestion":
            raise DatabaseWriteTargetError("write_permission_scope_mismatch", "Expected ingestion.")
        return {
            "companies": frozenset({"SELECT"}),
            "securities": frozenset({"SELECT"}),
            "listings": frozenset({"SELECT"}),
            "reported_fundamental_observations": frozenset({"SELECT", "INSERT"}),
            "reported_fundamental_batches": frozenset({"SELECT", "INSERT"}),
            "external_raw_payloads": frozenset({"INSERT"}),
        }
    if operation == "parqet_activity_export_import":
        if operation_kind != "import":
            raise DatabaseWriteTargetError("write_permission_scope_mismatch", "Expected import.")
        return {
            "portfolios": frozenset({"SELECT", "UPDATE"}),  # FOR UPDATE serializes revisions
            "listings": frozenset({"SELECT"}),
            "portfolio_activity_exports": frozenset({"SELECT", "INSERT"}),
            "portfolio_export_activities": frozenset({"SELECT", "INSERT"}),
        }
    if operation == "historical_close_backfill":
        if operation_kind != "ingestion":
            raise DatabaseWriteTargetError("write_permission_scope_mismatch", "Expected ingestion.")
        return {
            "securities": frozenset({"SELECT", "INSERT"}),
            "listings": frozenset({"SELECT", "INSERT"}),
            "price_observations": frozenset({"SELECT", "INSERT"}),
            "market_data_batches": frozenset({"SELECT", "INSERT", "UPDATE"}),
            "external_raw_payloads": frozenset({"SELECT", "INSERT"}),
        }
    if operation == "portfolio_performance_publication":
        if operation_kind != "import":
            raise DatabaseWriteTargetError("write_permission_scope_mismatch", "Expected import.")
        return {"portfolio_gain_histories": frozenset({"SELECT", "INSERT"})}
    if operation in {HOLDINGS_CONFIRMATION_WRITE_OPERATION, ACTIVITY_WRITE_OPERATION}:
        if operation_kind != "application":
            raise DatabaseWriteTargetError(
                "write_permission_scope_mismatch",
                "Owner portfolio writes require application scope.",
            )
        # PostgreSQL requires UPDATE for the portfolio row lock, which serializes
        # owner edits. The reviewed operations append observations or receipts.
        permissions = {
            "portfolios": frozenset({"SELECT", "UPDATE"}),
            "listings": frozenset({"SELECT"}),
        }
        if operation == HOLDINGS_CONFIRMATION_WRITE_OPERATION:
            permissions["portfolio_ledger_publications"] = frozenset({"SELECT"})
            for name in ("holding_snapshots", "holding_positions", "holding_cash_positions"):
                permissions[name] = frozenset({"SELECT", "INSERT"})
        else:
            # Approval takes FOR SHARE on the submitted listing and security.
            for name in ("listings", "securities"):
                permissions[name] = frozenset({"SELECT", "UPDATE"})
            for name in (
                "holding_snapshots",
                "holding_cash_positions",
                "portfolio_activity_exports",
                "portfolio_export_activities",
                "holding_return_reviews",
                "portfolio_ledger_reviews",
                "portfolio_ledger_candidates",
            ):
                permissions[name] = frozenset({"SELECT"})
            for name in ("portfolio_activity_captures", "portfolio_transaction_corrections"):
                permissions[name] = frozenset({"SELECT", "INSERT"})
        return permissions
    if operation == MANDATE_WRITE_OPERATION:
        if operation_kind != "application":
            raise DatabaseWriteTargetError(
                "write_permission_scope_mismatch", "Expected application."
            )
        return {
            "portfolios": frozenset({"SELECT", "UPDATE"}),  # FOR UPDATE
            "investment_mandates": frozenset({"SELECT", "INSERT"}),
        }
    if operation == INVESTOR_AGENT_WRITE_OPERATION:
        if operation_kind != "application":
            raise DatabaseWriteTargetError(
                "write_permission_scope_mismatch", "Investor agent runs require application scope."
            )
        # The analyst reads on the app's private connection, and only appends run receipts.
        return {
            "financial_models": frozenset({"SELECT"}),
            "portfolios": frozenset({"SELECT"}),
            "investor_agent_runs": frozenset({"SELECT", "INSERT"}),
        }
    if operation == EXECUTION_REVIEW_WRITE_OPERATION:
        if operation_kind != "application":
            raise DatabaseWriteTargetError(
                "write_permission_scope_mismatch", "Execution reviews require application scope."
            )
        return {
            "portfolios": frozenset({"SELECT"}),
            "execution_review_runs": frozenset({"SELECT", "INSERT", "UPDATE"}),
        }
    if operation in {
        EXECUTION_CHALLENGE_WRITE_OPERATION,
        EXECUTION_CHALLENGE_DECISION_WRITE_OPERATION,
    }:
        if operation_kind != "application":
            raise DatabaseWriteTargetError(
                "write_permission_scope_mismatch", "Execution challenges require application scope."
            )
        permissions = {
            name: frozenset({"SELECT"})
            for name in (
                "portfolios",
                "companies",
                "company_provider_identifiers",
                "securities",
                "execution_review_runs",
                "investment_thesis_revisions",
                "investment_thesis_claims",
                "investment_thesis_evidence",
                "source_documents",
                "reported_fundamental_observations",
                "filing_inspections",
                "external_raw_payloads",
            )
        }
        permissions["execution_challenges"] = frozenset({"SELECT", "INSERT", "UPDATE"})
        if operation == EXECUTION_CHALLENGE_DECISION_WRITE_OPERATION:
            # The canonical thesis publisher locks the issuer and appends a revision.
            permissions["companies"] = frozenset({"SELECT", "UPDATE"})
            for table in (
                "investment_thesis_revisions",
                "investment_thesis_claims",
                "investment_thesis_evidence",
            ):
                permissions[table] = frozenset({"SELECT", "INSERT"})
        return permissions
    if operation == "reviewer_source_scenario":
        if operation_kind != "application":
            raise DatabaseWriteTargetError(
                "write_permission_scope_mismatch", "Source review requires application scope."
            )
        return {
            **{
                name: frozenset({"SELECT"})
                for name in (
                    "securities",
                    "listings",
                    "price_observations",
                    "market_data_batches",
                    "external_raw_payloads",
                    "return_methodology_definitions",
                )
            },
            "financial_models": frozenset({"SELECT", "UPDATE"}),
            **{
                name: frozenset({"SELECT", "INSERT"})
                for name in (
                    "financial_model_revisions",
                    "source_scenario_assumptions",
                    "financial_model_outputs",
                )
            },
        }
    if operation == "reviewer_model_narrative":
        if operation_kind != "application":
            raise DatabaseWriteTargetError(
                "write_permission_scope_mismatch",
                "Model narrative review requires application scope.",
            )
        # The publication locks the company stream and accepted model pointer. PostgreSQL
        # requires UPDATE for SELECT FOR UPDATE; the service only inserts thesis records.
        return {
            **{
                name: frozenset({"SELECT"})
                for name in (
                    "securities",
                    "listings",
                    "financial_model_revisions",
                    "source_documents",
                    "reported_fundamental_observations",
                    "dcf_scenario_assumptions",
                    "dcf_year_assumptions",
                    "dcf_tail_growth_assumptions",
                    "owner_cash_flow_scenarios",
                    "owner_cash_flow_year_assumptions",
                    "residual_income_scenarios",
                    "source_scenario_assumptions",
                    "company_metric_definitions",
                    "financial_model_driver_projections",
                    "research_trigger_publication_links",
                )
            },
            "companies": frozenset({"SELECT", "UPDATE"}),
            "financial_models": frozenset({"SELECT", "UPDATE"}),
            "investment_thesis_revisions": frozenset({"SELECT", "INSERT"}),
            "investment_thesis_claims": frozenset({"SELECT", "INSERT"}),
            "investment_thesis_evidence": frozenset({"SELECT", "INSERT"}),
        }
    if operation in {"scheduled_sec_ingestion", "scheduled_sec_archive"}:
        if operation_kind != "ingestion":
            raise DatabaseWriteTargetError("write_permission_scope_mismatch", "Expected ingestion.")
        permissions = {
            name: frozenset({"SELECT"})
            for name in (
                "companies",
                "company_provider_identifiers",
                "portfolios",
                "holding_snapshots",
                "holding_positions",
                "securities",
                "listings",
                "company_lifecycle_current",
                "lifecycle_events",
                "source_documents",
            )
        }
        permissions["external_raw_payloads"] = frozenset({"SELECT", "INSERT"})
        if operation == "scheduled_sec_ingestion":
            for name in (
                "source_documents",
                "reported_fundamental_observations",
                "external_ingestion_attempts",
            ):
                permissions[name] = frozenset({"SELECT", "INSERT"})
            for name in (
                "external_ingestion_runs",
                "reported_fundamental_batches",
                "source_document_batches",
                "recurring_operation_runs",
                "recurring_operations_worker_state",
                "operational_job_attempts",
                "operational_job_requests",
            ):
                permissions[name] = frozenset({"SELECT", "INSERT", "UPDATE"})
        return permissions
    if operation == "scheduled_earnings_expectations":
        if operation_kind != "ingestion":
            raise DatabaseWriteTargetError("write_permission_scope_mismatch", "Expected ingestion.")
        return {
            **{
                name: frozenset({"SELECT"})
                for name in (
                    "holding_snapshots",
                    "holding_positions",
                    "securities",
                    "listings",
                    "financial_models",
                    "financial_model_revisions",
                    "company_provider_identifiers",
                    "model_input_evidence",
                    "earnings_release_drafts",
                    "dcf_scenario_assumptions",
                    "dcf_year_assumptions",
                    "owner_cash_flow_scenarios",
                    "owner_cash_flow_year_assumptions",
                )
            },
            "earnings_expectation_captures": frozenset({"SELECT", "INSERT"}),
            "source_documents": frozenset({"SELECT", "INSERT"}),
        }
    if operation == "scheduled_quarterly_kpi":
        if operation_kind != "ingestion":
            raise DatabaseWriteTargetError("write_permission_scope_mismatch", "Expected ingestion.")
        return {
            **{
                name: frozenset({"SELECT"})
                for name in (
                    "holding_snapshots",
                    "holding_positions",
                    "companies",
                    "securities",
                    "listings",
                    "source_documents",
                    "earnings_release_drafts",
                    "company_observation_proposals",
                    "company_provider_identifiers",
                )
            },
            "quarterly_kpi_registrations": frozenset({"SELECT", "INSERT"}),
        }
    if operation == "scheduled_earnings_drafts":
        if operation_kind != "ingestion":
            raise DatabaseWriteTargetError("write_permission_scope_mismatch", "Expected ingestion.")
        return {
            **{
                name: frozenset({"SELECT"})
                for name in (
                    "portfolios",
                    "holding_snapshots",
                    "holding_positions",
                    "companies",
                    "securities",
                    "listings",
                    "company_provider_identifiers",
                    "financial_models",
                    "financial_model_revisions",
                    "source_documents",
                    "research_revisions",
                    "research_evidence",
                    "agent_model_revision_proposals",
                    "dcf_model_assumptions",
                    "dcf_scenario_assumptions",
                    "dcf_year_assumptions",
                    "dcf_tail_growth_assumptions",
                    "dcf_projections",
                    "financial_model_outputs",
                )
            },
            "earnings_release_drafts": frozenset({"SELECT", "INSERT"}),
        }
    if operation == CLOUD_MARKET_WRITE_OPERATION:
        if operation_kind != "ingestion":
            raise DatabaseWriteTargetError(
                "write_permission_scope_mismatch", "Market worker requires ingestion."
            )
        return {
            **{
                name: frozenset({"SELECT"})
                for name in (
                    "companies",
                    "securities",
                    "listings",
                    "financial_models",
                    "portfolios",
                    "company_lifecycle_current",
                    "lifecycle_events",
                    "holding_snapshots",
                    "holding_positions",
                    "holding_cash_positions",
                    "canonical_bootstrap_runs",
                    "legacy_import_batches",
                )
            },
            **{
                name: frozenset({"SELECT", "INSERT"})
                for name in (
                    "price_observations",
                    "external_raw_payloads",
                    "corporate_actions",
                    "fx_observations",
                    "external_ingestion_attempts",
                )
            },
            **{
                name: frozenset({"SELECT", "INSERT", "UPDATE"})
                for name in (
                    "market_data_batches",
                    "external_ingestion_runs",
                )
            },
        }
    if operation == ACCEPTED_MODEL_PRICE_WRITE_OPERATION:
        if operation_kind != "ingestion":
            raise DatabaseWriteTargetError(
                "write_permission_scope_mismatch",
                "Accepted-model price permissions apply only to provider ingestion.",
            )
        return _ACCEPTED_MODEL_PRICE_PRIVILEGES
    if operation != BOOKING_MODEL_INPUT_WRITE_OPERATION:
        return None
    if operation_kind != "import":
        raise DatabaseWriteTargetError(
            "write_permission_scope_mismatch",
            "Booking model privilege scope is restricted to its importer.",
        )
    return _BOOKING_MODEL_IMPORT_PRIVILEGES


_WRITE_KEYWORDS = frozenset(
    {
        "INSERT",
        "UPDATE",
        "DELETE",
        "MERGE",
        "CREATE",
        "ALTER",
        "DROP",
        "TRUNCATE",
        "COMMENT",
        "GRANT",
        "REVOKE",
        "CALL",
        "DO",
        "COPY",
        "VACUUM",
        "ANALYZE",
        "CHECKPOINT",
        "REFRESH",
        "REINDEX",
        "CLUSTER",
        "LOCK",
        "SET",
        "RESET",
    }
)
_MUTATING_FUNCTION_PATTERN = re.compile(
    r"\b(?:nextval|setval|set_config|pg_(?:try_)?advisory_(?:xact_)?(?:try_)?"
    r"(?:lock|unlock)(?:_shared)?|pg_advisory_unlock_all|pg_notify|"
    r"pg_(?:cancel_backend|terminate_backend|reload_conf)|"
    r"lo_(?:create|creat|put|unlink|import|export)|dblink_exec)\s*\(",
    re.IGNORECASE,
)


class _RejectRedirects(urllib.request.HTTPRedirectHandler):
    """Do not forward the Neon bearer token to a redirected host."""

    def redirect_request(
        self, request: Any, fp: Any, code: int, msg: str, headers: Any, new_url: str
    ) -> urllib.request.Request | None:
        return None


class DatabaseWriteTargetError(RuntimeError):
    """A sanitized, stable failure code for a rejected database write target."""

    def __init__(self, code: str, message: str) -> None:
        self.code = code
        super().__init__(f"[{code}] {message}")


class DatabaseReadOnlyError(DatabaseWriteTargetError):
    """A sanitized error for an attempted mutation on a read-only database engine."""


@dataclass(frozen=True)
class NeonTargetMetadata:
    project_id: str
    branch_id: str
    branch_project_id: str | None
    branch_is_primary: bool
    primary_branch_id: str
    branch_parent_id: str | None
    branch_state: str
    endpoint_id: str
    endpoint_project_id: str | None
    endpoint_branch_id: str
    endpoint_host: str
    endpoint_type: str
    endpoint_state: str


@dataclass(frozen=True)
class LiveDatabaseIdentity:
    url_host: str
    driver_host: str
    driver_hostaddr: str | None
    url_port: int
    driver_port: int
    url_database: str
    driver_database: str
    server_database: str
    server_user: str
    server_address: str | None
    server_port: int | None
    server_version_num: int
    current_schema: str | None
    role_is_superuser: bool
    can_connect: bool
    can_use_schema: bool
    can_create_schema: bool
    missing_tables: tuple[str, ...] = ()
    missing_privileges: tuple[str, ...] = ()
    missing_owned_objects: tuple[str, ...] = ()
    transaction_read_only: bool = False
    default_transaction_read_only: bool = False


class NeonControlPlaneClient:
    """Minimal read-only Neon control-plane client. API response bodies are never logged."""

    def __init__(self, api_key: str, *, timeout_seconds: float = 8.0) -> None:
        self._api_key = api_key
        self._timeout_seconds = timeout_seconds

    def _get_json(self, resource: str) -> Mapping[str, Any]:
        request = urllib.request.Request(
            f"{_API_BASE}{resource}",
            headers={
                "Authorization": f"Bearer {self._api_key}",
                "Accept": "application/json",
                "User-Agent": "portfolio-research-database-target-guard/1.0",
            },
            method="GET",
        )
        try:
            opener = urllib.request.build_opener(_RejectRedirects)
            with opener.open(request, timeout=self._timeout_seconds) as response:
                body = response.read(1_048_576)
            value = json.loads(body)
        except urllib.error.HTTPError as error:
            code = "neon_auth_rejected" if error.code in {401, 403} else "neon_api_rejected"
            raise DatabaseWriteTargetError(
                code, "The Neon control plane did not approve the configured target lookup."
            ) from None
        except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
            raise DatabaseWriteTargetError(
                "neon_api_unavailable", "The Neon control plane could not verify the target."
            ) from None
        if not isinstance(value, Mapping):
            raise DatabaseWriteTargetError(
                "neon_metadata_invalid", "The Neon control plane returned invalid metadata."
            )
        return value

    def read_target(self, project_id: str, branch_id: str, endpoint_id: str) -> NeonTargetMetadata:
        project_path = urllib.parse.quote(project_id, safe="")
        branch_path = urllib.parse.quote(branch_id, safe="")
        endpoint_path = urllib.parse.quote(endpoint_id, safe="")
        branches_body = self._get_json(f"/projects/{project_path}/branches")
        branch_body = self._get_json(f"/projects/{project_path}/branches/{branch_path}")
        endpoint_body = self._get_json(f"/projects/{project_path}/endpoints/{endpoint_path}")
        branches_raw = branches_body.get("branches")
        branch_raw = branch_body.get("branch", branch_body)
        endpoint_raw = endpoint_body.get("endpoint", endpoint_body)
        if not isinstance(branches_raw, list) or not isinstance(branch_raw, Mapping):
            raise DatabaseWriteTargetError(
                "neon_metadata_invalid", "The Neon branch metadata is incomplete."
            )
        if not isinstance(endpoint_raw, Mapping):
            raise DatabaseWriteTargetError(
                "neon_metadata_invalid", "The Neon endpoint metadata is incomplete."
            )
        branches = [item for item in branches_raw if isinstance(item, Mapping)]
        primary = [item for item in branches if item.get("primary") is True]
        if len(primary) != 1 or not isinstance(primary[0].get("id"), str):
            raise DatabaseWriteTargetError(
                "neon_primary_branch_ambiguous",
                "The Neon project does not expose exactly one primary branch.",
            )

        branch_values = (
            branch_raw.get("id"),
            branch_raw.get("primary"),
            branch_raw.get("current_state"),
        )
        endpoint_values = (
            endpoint_raw.get("id"),
            endpoint_raw.get("branch_id"),
            endpoint_raw.get("host"),
            endpoint_raw.get("type"),
            endpoint_raw.get("current_state"),
        )
        if not all(isinstance(value, str) and value for value in branch_values[::2]):
            raise DatabaseWriteTargetError(
                "neon_metadata_invalid", "The Neon branch metadata is incomplete."
            )
        if not isinstance(branch_values[1], bool) or not all(
            isinstance(value, str) and value for value in endpoint_values
        ):
            raise DatabaseWriteTargetError(
                "neon_metadata_invalid", "The Neon endpoint metadata is incomplete."
            )
        branch_id_value = str(branch_raw["id"])
        endpoint_id_value = str(endpoint_raw["id"])
        if branch_id_value != branch_id or endpoint_id_value != endpoint_id:
            raise DatabaseWriteTargetError(
                "neon_configured_identity_mismatch",
                "The configured Neon branch or endpoint ID did not resolve exactly.",
            )
        branch_project = branch_raw.get("project_id")
        endpoint_project = endpoint_raw.get("project_id")
        if branch_project is not None and branch_project != project_id:
            raise DatabaseWriteTargetError(
                "neon_project_mismatch", "The resolved branch belongs to another project."
            )
        if endpoint_project is not None and endpoint_project != project_id:
            raise DatabaseWriteTargetError(
                "neon_project_mismatch", "The resolved endpoint belongs to another project."
            )
        return NeonTargetMetadata(
            project_id=project_id,
            branch_id=branch_id_value,
            branch_project_id=str(branch_project) if branch_project is not None else None,
            branch_is_primary=bool(branch_values[1]),
            primary_branch_id=str(primary[0]["id"]),
            branch_parent_id=(
                str(branch_raw["parent_id"]) if branch_raw.get("parent_id") is not None else None
            ),
            branch_state=str(branch_raw["current_state"]),
            endpoint_id=endpoint_id_value,
            endpoint_project_id=str(endpoint_project) if endpoint_project is not None else None,
            endpoint_branch_id=str(endpoint_raw["branch_id"]),
            endpoint_host=str(endpoint_raw["host"]),
            endpoint_type=str(endpoint_raw["type"]),
            endpoint_state=str(endpoint_raw["current_state"]),
        )


def _normalize_host(value: str) -> str:
    return value.rstrip(".").casefold()


def _is_loopback(host: str) -> bool:
    normalized = _normalize_host(host)
    if normalized == "localhost" or normalized.endswith(".localhost"):
        return True
    try:
        return ipaddress.ip_address(normalized).is_loopback
    except ValueError:
        return False


def _is_pooler(host: str, port: int) -> bool:
    return "-pooler." in _normalize_host(host) or port in {6432, 6543}


def _target_environment(settings: Settings) -> str:
    configured = settings.database_target_environment
    if configured is not None:
        if configured not in {"development", "rehearsal", "production"}:
            raise DatabaseWriteTargetError(
                "target_environment_invalid", "DATABASE_TARGET_ENVIRONMENT is invalid."
            )
        return configured
    raise DatabaseWriteTargetError(
        "target_environment_required",
        "Set DATABASE_TARGET_ENVIRONMENT explicitly for database writes.",
    )


def _target_database(settings: Settings, url: URL, environment: str) -> str:
    configured = settings.database_target_database
    if configured:
        if configured != url.database:
            raise DatabaseWriteTargetError(
                "database_name_mismatch",
                "DATABASE_TARGET_DATABASE does not match DATABASE_URL.",
            )
        return configured
    raise DatabaseWriteTargetError(
        "target_database_required",
        "Set DATABASE_TARGET_DATABASE to the exact intended database name.",
    )


def _bootstrap_confirmation_text(
    project_id: str, branch_id: str, endpoint_id: str, database: str
) -> str:
    return f"BOOTSTRAP {project_id}/{branch_id}/{endpoint_id}/{database}"


def _interactive_confirmation(expected: str) -> str:
    if not sys.stdin.isatty():
        raise DatabaseWriteTargetError(
            "production_bootstrap_confirmation_required",
            "Production bootstrap requires an interactive operator terminal.",
        )
    try:
        return input(f"Type '{expected}' to authorize the production bootstrap: ")
    except (EOFError, OSError):
        raise DatabaseWriteTargetError(
            "production_bootstrap_confirmation_required",
            "Production bootstrap confirmation could not be read.",
        ) from None


def validate_database_write_target(
    *,
    settings: Settings,
    url: URL,
    identity: LiveDatabaseIdentity,
    operation: str,
    operation_kind: WriteOperationKind,
    neon_target: NeonTargetMetadata | None,
    confirmation_provider: ConfirmationProvider | None = None,
) -> dict[str, Any]:
    """Validate configuration and live identities without opening a connection."""

    if not _OPERATION_PATTERN.fullmatch(operation):
        raise DatabaseWriteTargetError(
            "operation_name_invalid", "The database write operation name is invalid."
        )
    if operation_kind not in {
        "application",
        "import",
        "ingestion",
        "bootstrap",
        "seed",
        "schema_migration",
    }:
        raise DatabaseWriteTargetError(
            "operation_kind_invalid", "The database write operation kind is invalid."
        )
    if settings.app_env not in {"development", "preview", "production"}:
        raise DatabaseWriteTargetError("application_environment_invalid", "APP_ENV is invalid.")
    if url.host is None or url.database is None:
        raise DatabaseWriteTargetError(
            "connection_target_incomplete", "DATABASE_URL must identify a host and database."
        )
    environment = _target_environment(settings)
    target_database = _target_database(settings, url, environment)
    if settings.app_env == "production" and environment != "production":
        raise DatabaseWriteTargetError(
            "application_target_environment_mismatch",
            "A production application must target the verified production branch.",
        )
    if settings.app_env == "preview" and environment != "rehearsal":
        raise DatabaseWriteTargetError(
            "application_target_environment_mismatch",
            "A preview application must target an explicitly designated rehearsal branch.",
        )

    expected_host = _normalize_host(url.host)
    if (
        _normalize_host(identity.url_host) != expected_host
        or _normalize_host(identity.driver_host) != expected_host
        or identity.url_port != identity.driver_port
        or identity.url_database != url.database
        or identity.driver_database != url.database
        or identity.server_database != target_database
    ):
        raise DatabaseWriteTargetError(
            "live_connection_target_mismatch",
            "The live PostgreSQL connection does not match DATABASE_URL and the expected database.",
        )
    if not identity.can_connect or not identity.can_use_schema:
        raise DatabaseWriteTargetError(
            "insufficient_database_privileges",
            "The connected role lacks database CONNECT or current-schema USAGE privilege.",
        )
    if operation_kind == "schema_migration":
        if not identity.can_create_schema:
            raise DatabaseWriteTargetError(
                "insufficient_database_privileges",
                "The connected role lacks current-schema CREATE privilege for migrations.",
            )
        if identity.missing_owned_objects:
            raise DatabaseWriteTargetError(
                "insufficient_schema_ownership",
                "The connected role does not own all existing objects that migrations may alter.",
            )
    else:
        if identity.missing_tables:
            raise DatabaseWriteTargetError(
                "application_schema_incomplete",
                "One or more mapped application tables are absent from the selected schema.",
            )
        if identity.missing_privileges:
            raise DatabaseWriteTargetError(
                "insufficient_table_privileges",
                "The connected role lacks required SELECT/INSERT/UPDATE/DELETE privileges.",
            )

    local_test = (
        environment == "development"
        and settings.app_env == "development"
        and _is_loopback(url.host)
        and target_database.endswith("_test")
    )
    if local_test:
        if not settings.database_local_test_writes_authorized:
            raise DatabaseWriteTargetError(
                "local_test_write_not_authorized",
                "Set DATABASE_LOCAL_TEST_WRITES_AUTHORIZED=true for the explicit disposable "
                "test target.",
            )
        return _audit_record(
            operation,
            operation_kind,
            environment,
            target_database,
            identity,
            provider="local_postgresql",
        )

    if _is_loopback(url.host):
        if environment != "development" or settings.app_env != "development":
            raise DatabaseWriteTargetError(
                "local_target_environment_mismatch",
                "Loopback PostgreSQL is only allowed for isolated development targets.",
            )
        if not settings.database_local_writes_authorized:
            raise DatabaseWriteTargetError(
                "local_development_write_not_authorized",
                "Set DATABASE_LOCAL_WRITES_AUTHORIZED=true for an explicitly named local database.",
            )
        if settings.database_target_database is None:
            raise DatabaseWriteTargetError(
                "target_database_required",
                "Non-test local writes require an explicit DATABASE_TARGET_DATABASE.",
            )
        if neon_target is not None:
            raise DatabaseWriteTargetError(
                "unexpected_neon_metadata", "A local database cannot use Neon target metadata."
            )
        return _audit_record(
            operation,
            operation_kind,
            environment,
            target_database,
            identity,
            provider="local_postgresql",
        )

    if _is_pooler(url.host, identity.url_port):
        raise DatabaseWriteTargetError(
            "pooled_endpoint_not_supported",
            "Write verification requires a direct PostgreSQL endpoint, not a pooler.",
        )
    sslmode = url.query.get("sslmode")
    if sslmode != "verify-full":
        raise DatabaseWriteTargetError(
            "tls_hostname_verification_required",
            "Neon writes require sslmode=verify-full to bind TLS identity to the endpoint host.",
        )
    if identity.role_is_superuser:
        raise DatabaseWriteTargetError(
            "superuser_write_role_rejected",
            "Remote application writes must use a non-superuser database role.",
        )
    if identity.driver_hostaddr is None:
        raise DatabaseWriteTargetError(
            "resolved_endpoint_unavailable",
            "The active PostgreSQL connection did not expose its resolved endpoint address.",
        )
    try:
        resolved_addresses = {
            str(item[4][0]).split("%", maxsplit=1)[0]
            for item in socket.getaddrinfo(url.host, identity.url_port, type=socket.SOCK_STREAM)
        }
    except OSError:
        raise DatabaseWriteTargetError(
            "endpoint_resolution_failed", "The configured database endpoint did not resolve."
        ) from None
    resolved_address = identity.driver_hostaddr.split("%", maxsplit=1)[0]
    if resolved_address not in resolved_addresses:
        raise DatabaseWriteTargetError(
            "resolved_endpoint_mismatch",
            "The active PostgreSQL connection address is not a current resolution of DATABASE_URL.",
        )
    if neon_target is None:
        raise DatabaseWriteTargetError(
            "neon_target_metadata_required",
            "Remote writes require Neon project, branch, and endpoint verification.",
        )
    if not all(
        (
            settings.neon_project_id,
            settings.neon_branch_id,
            settings.neon_endpoint_id,
        )
    ):
        raise DatabaseWriteTargetError(
            "neon_target_configuration_incomplete",
            "Set NEON_PROJECT_ID, NEON_BRANCH_ID, and NEON_ENDPOINT_ID explicitly.",
        )
    if (
        neon_target.project_id != settings.neon_project_id
        or neon_target.branch_id != settings.neon_branch_id
        or neon_target.endpoint_id != settings.neon_endpoint_id
    ):
        raise DatabaseWriteTargetError(
            "neon_configured_identity_mismatch",
            "Neon control-plane IDs do not match the configured project, branch, and endpoint.",
        )
    if neon_target.branch_project_id not in {
        None,
        neon_target.project_id,
    } or neon_target.endpoint_project_id not in {None, neon_target.project_id}:
        raise DatabaseWriteTargetError(
            "neon_project_mismatch", "The Neon branch or endpoint belongs to another project."
        )
    if _normalize_host(neon_target.endpoint_host) != expected_host:
        raise DatabaseWriteTargetError(
            "endpoint_host_mismatch",
            "DATABASE_URL host does not match the configured Neon endpoint metadata.",
        )
    if neon_target.endpoint_branch_id != neon_target.branch_id:
        raise DatabaseWriteTargetError(
            "endpoint_branch_mismatch", "The configured endpoint is attached to another branch."
        )
    if neon_target.endpoint_type != "read_write" or neon_target.endpoint_state not in {
        "active",
        "idle",
    }:
        raise DatabaseWriteTargetError(
            "endpoint_not_writable",
            "The verified Neon endpoint is not an active read-write endpoint.",
        )
    if neon_target.branch_state != "ready":
        raise DatabaseWriteTargetError(
            "branch_not_ready", "The verified Neon branch is not in the ready state."
        )
    primary_by_id = neon_target.branch_id == neon_target.primary_branch_id
    if neon_target.branch_is_primary != primary_by_id:
        raise DatabaseWriteTargetError(
            "neon_primary_branch_ambiguous",
            "Neon branch primary metadata is inconsistent with the project branch list.",
        )
    if environment == "production":
        if not primary_by_id:
            raise DatabaseWriteTargetError(
                "production_requires_primary_branch",
                "Production writes must target the Neon project primary branch.",
            )
        # Clerk owner verification and server-token authentication are performed
        # on each request. The matching writer only accepts the two site tables.
        scoped_lean_owner = (
            settings.app_env == "production"
            and operation_kind == "application"
            and operation == LEAN_WRITE_OPERATION
            and settings.api_access_token is not None
            and bool(settings.clerk_owner_user_id)
            and bool(settings.clerk_owner_portfolio_id)
            and bool(settings.clerk_issuer)
            and bool(settings.clerk_jwt_key)
            and bool(settings.clerk_allowed_origins)
        )
        scoped_review = (
            settings.app_env == "production"
            and operation_kind == "application"
            and settings.model_proposal_review_write_id is not None
            and operation == f"model_proposal_review.{settings.model_proposal_review_write_id}"
        )
        scoped_reviewer_publication = (
            settings.app_env == "production"
            and operation_kind == "application"
            and operation
            in {
                MANDATE_WRITE_OPERATION,
                "reviewer_earnings_publication",
                "reviewer_model_narrative",
                "reviewer_source_scenario",
                INVESTOR_AGENT_WRITE_OPERATION,
                HOLDINGS_CONFIRMATION_WRITE_OPERATION,
                ACTIVITY_WRITE_OPERATION,
            }
            and settings.model_proposal_reviewer_token is not None
            and bool(settings.model_proposal_reviewer_id)
        )
        scheduled_drafts = (
            settings.app_env == "production"
            and (
                (
                    operation == "scheduled_earnings_drafts"
                    and settings.earnings_release_checks_enabled
                )
                or (
                    operation == "scheduled_earnings_expectations"
                    and settings.earnings_expectation_captures_enabled
                )
                or (
                    operation == "scheduled_quarterly_kpi" and settings.quarterly_kpi_checks_enabled
                )
            )
            and operation_kind == "ingestion"
            and settings.recurring_operations_enabled
        )
        scoped_execution_review = (
            settings.app_env == "production"
            and operation_kind == "application"
            and operation == EXECUTION_REVIEW_WRITE_OPERATION
            and settings.execution_review_configured
        )
        scoped_execution_challenge = (
            settings.app_env == "production"
            and operation_kind == "application"
            and settings.execution_challenge_configured
            and (
                operation == EXECUTION_CHALLENGE_WRITE_OPERATION
                or (
                    operation == EXECUTION_CHALLENGE_DECISION_WRITE_OPERATION
                    and settings.execution_challenge_acceptance_enabled
                )
            )
        )
        if not (
            settings.database_production_writes_authorized
            or scoped_review
            or scoped_lean_owner
            or scoped_reviewer_publication
            or scheduled_drafts
            or scoped_execution_review
            or scoped_execution_challenge
        ):
            raise DatabaseWriteTargetError(
                "production_write_not_authorized",
                "Set DATABASE_PRODUCTION_WRITES_AUTHORIZED=true after operator authorization.",
            )
    else:
        if primary_by_id:
            raise DatabaseWriteTargetError(
                "nonproduction_primary_branch_rejected",
                "Development and rehearsal writes cannot target the Neon primary branch.",
            )
        if environment == "rehearsal":
            if neon_target.branch_parent_id != neon_target.primary_branch_id:
                raise DatabaseWriteTargetError(
                    "rehearsal_branch_not_isolated",
                    "A rehearsal branch must be a direct child of the verified primary branch.",
                )
            if not settings.database_rehearsal_writes_authorized:
                raise DatabaseWriteTargetError(
                    "rehearsal_write_not_authorized",
                    "Set DATABASE_REHEARSAL_WRITES_AUTHORIZED=true for the approved rehearsal.",
                )
    if operation_kind == "seed" and environment != "development":
        raise DatabaseWriteTargetError(
            "seed_environment_rejected", "Demonstration seed data is restricted to development."
        )
    if environment == "production" and operation_kind == "bootstrap":
        if confirmation_provider is None:
            raise DatabaseWriteTargetError(
                "production_bootstrap_confirmation_required",
                "Production bootstrap requires explicit interactive operator confirmation.",
            )
        expected_confirmation = _bootstrap_confirmation_text(
            neon_target.project_id,
            neon_target.branch_id,
            neon_target.endpoint_id,
            target_database,
        )
        supplied_confirmation = confirmation_provider(expected_confirmation)
        if not hmac.compare_digest(supplied_confirmation.strip(), expected_confirmation):
            raise DatabaseWriteTargetError(
                "production_bootstrap_confirmation_mismatch",
                "The production bootstrap confirmation did not match the exact target identity.",
            )
    return _audit_record(
        operation,
        operation_kind,
        environment,
        target_database,
        identity,
        provider="neon",
        project_id=neon_target.project_id,
        branch_id=neon_target.branch_id,
        endpoint_id=neon_target.endpoint_id,
    )


def validate_database_read_target(
    *,
    settings: Settings,
    url: URL,
    identity: LiveDatabaseIdentity,
    neon_target: NeonTargetMetadata | None,
) -> None:
    """Verify an exact database target without authorizing or auditing writes."""
    if settings.app_env not in {"development", "preview", "production"}:
        raise DatabaseWriteTargetError("application_environment_invalid", "APP_ENV is invalid.")
    if url.host is None or url.database is None:
        raise DatabaseWriteTargetError(
            "connection_target_incomplete", "DATABASE_URL must identify a host and database."
        )
    environment = _target_environment(settings)
    target_database = _target_database(settings, url, environment)
    if settings.app_env == "production" and environment != "production":
        raise DatabaseWriteTargetError(
            "application_target_environment_mismatch",
            "A production application must target the verified production branch.",
        )
    if settings.app_env == "preview" and environment != "rehearsal":
        raise DatabaseWriteTargetError(
            "application_target_environment_mismatch",
            "A preview application must target an explicitly designated rehearsal branch.",
        )

    expected_host = _normalize_host(url.host)
    if (
        _normalize_host(identity.url_host) != expected_host
        or _normalize_host(identity.driver_host) != expected_host
        or identity.url_port != identity.driver_port
        or identity.url_database != url.database
        or identity.driver_database != url.database
        or identity.server_database != target_database
    ):
        raise DatabaseWriteTargetError(
            "live_connection_target_mismatch",
            "The live PostgreSQL connection does not match DATABASE_URL and the expected database.",
        )
    if not identity.can_connect or not identity.can_use_schema:
        raise DatabaseWriteTargetError(
            "insufficient_database_privileges",
            "The connected role lacks database CONNECT or current-schema USAGE privilege.",
        )
    if identity.missing_tables:
        raise DatabaseWriteTargetError(
            "application_schema_incomplete",
            "One or more mapped application tables are absent from the selected schema.",
        )
    if identity.missing_privileges:
        raise DatabaseWriteTargetError(
            "insufficient_read_privileges",
            "The connected role lacks SELECT privileges required for a read-only preview.",
        )
    if not identity.transaction_read_only or not identity.default_transaction_read_only:
        raise DatabaseWriteTargetError(
            "read_only_database_required",
            "Read-only verification requires a database session configured read-only by default.",
        )

    if _is_loopback(url.host):
        if environment != "development" or settings.app_env != "development":
            raise DatabaseWriteTargetError(
                "local_target_environment_mismatch",
                "Loopback PostgreSQL is only allowed for isolated development targets.",
            )
        if neon_target is not None:
            raise DatabaseWriteTargetError(
                "unexpected_neon_metadata", "A local database cannot use Neon target metadata."
            )
        return

    if _is_pooler(url.host, identity.url_port):
        raise DatabaseWriteTargetError(
            "pooled_endpoint_not_supported",
            "Read-only target verification requires a direct PostgreSQL endpoint, not a pooler.",
        )
    if url.query.get("sslmode") != "verify-full":
        raise DatabaseWriteTargetError(
            "tls_hostname_verification_required",
            "Remote target verification requires sslmode=verify-full.",
        )
    if identity.role_is_superuser:
        raise DatabaseWriteTargetError(
            "superuser_write_role_rejected",
            "Remote application connections must use a non-superuser database role.",
        )
    if identity.driver_hostaddr is None:
        raise DatabaseWriteTargetError(
            "resolved_endpoint_unavailable",
            "The active PostgreSQL connection did not expose its resolved endpoint address.",
        )
    try:
        resolved_addresses = {
            str(item[4][0]).split("%", maxsplit=1)[0]
            for item in socket.getaddrinfo(url.host, identity.url_port, type=socket.SOCK_STREAM)
        }
    except OSError:
        raise DatabaseWriteTargetError(
            "endpoint_resolution_failed", "The configured database endpoint did not resolve."
        ) from None
    resolved_address = identity.driver_hostaddr.split("%", maxsplit=1)[0]
    if resolved_address not in resolved_addresses:
        raise DatabaseWriteTargetError(
            "resolved_endpoint_mismatch",
            "The active PostgreSQL connection address is not a current resolution of DATABASE_URL.",
        )
    if neon_target is None:
        raise DatabaseWriteTargetError(
            "neon_target_metadata_required",
            "Remote target verification requires Neon project, branch, and endpoint metadata.",
        )
    if not all((settings.neon_project_id, settings.neon_branch_id, settings.neon_endpoint_id)):
        raise DatabaseWriteTargetError(
            "neon_target_configuration_incomplete",
            "Set NEON_PROJECT_ID, NEON_BRANCH_ID, and NEON_ENDPOINT_ID explicitly.",
        )
    if (
        neon_target.project_id != settings.neon_project_id
        or neon_target.branch_id != settings.neon_branch_id
        or neon_target.endpoint_id != settings.neon_endpoint_id
    ):
        raise DatabaseWriteTargetError(
            "neon_configured_identity_mismatch",
            "Neon control-plane IDs do not match the configured project, branch, and endpoint.",
        )
    if neon_target.branch_project_id not in {None, neon_target.project_id} or (
        neon_target.endpoint_project_id not in {None, neon_target.project_id}
    ):
        raise DatabaseWriteTargetError(
            "neon_project_mismatch", "The Neon branch or endpoint belongs to another project."
        )
    if _normalize_host(neon_target.endpoint_host) != expected_host:
        raise DatabaseWriteTargetError(
            "endpoint_host_mismatch",
            "DATABASE_URL host does not match the configured Neon endpoint metadata.",
        )
    if neon_target.endpoint_branch_id != neon_target.branch_id:
        raise DatabaseWriteTargetError(
            "endpoint_branch_mismatch", "The configured endpoint is attached to another branch."
        )
    if neon_target.endpoint_type not in {"read_only", "read_write"} or (
        neon_target.endpoint_state not in {"active", "idle"}
    ):
        raise DatabaseWriteTargetError(
            "endpoint_not_ready", "The verified Neon endpoint is not ready for reads."
        )
    if neon_target.branch_state != "ready":
        raise DatabaseWriteTargetError(
            "branch_not_ready", "The verified Neon branch is not in the ready state."
        )
    primary_by_id = neon_target.branch_id == neon_target.primary_branch_id
    if neon_target.branch_is_primary != primary_by_id:
        raise DatabaseWriteTargetError(
            "neon_primary_branch_ambiguous",
            "Neon branch primary metadata is inconsistent with the project branch list.",
        )
    if environment == "production":
        if not primary_by_id:
            raise DatabaseWriteTargetError(
                "production_requires_primary_branch",
                "Production reads must target the verified Neon primary branch.",
            )
    else:
        if primary_by_id:
            raise DatabaseWriteTargetError(
                "nonproduction_primary_branch_rejected",
                "Development and rehearsal reads cannot target the Neon primary branch.",
            )
        if environment == "rehearsal" and (
            neon_target.branch_parent_id != neon_target.primary_branch_id
        ):
            raise DatabaseWriteTargetError(
                "rehearsal_branch_not_isolated",
                "A rehearsal branch must be a direct child of the verified primary branch.",
            )


def _audit_record(
    operation: str,
    operation_kind: WriteOperationKind,
    environment: str,
    database: str,
    identity: LiveDatabaseIdentity,
    *,
    provider: str,
    project_id: str | None = None,
    branch_id: str | None = None,
    endpoint_id: str | None = None,
) -> dict[str, Any]:
    endpoint_fingerprint = hashlib.sha256(
        f"{identity.url_host}:{identity.url_port}".encode()
    ).hexdigest()
    principal_fingerprint = hashlib.sha256(identity.server_user.encode("utf-8")).hexdigest()
    resolved_fingerprint = (
        hashlib.sha256(identity.driver_hostaddr.encode("utf-8")).hexdigest()
        if identity.driver_hostaddr
        else None
    )
    return {
        "event": "database_write_target_approved",
        "event_id": str(uuid4()),
        "verified_at": datetime.now(UTC).isoformat(),
        "operation": operation,
        "operation_kind": operation_kind,
        "environment": environment,
        "provider": provider,
        "project_id": project_id,
        "branch_id": branch_id,
        "endpoint_id": endpoint_id,
        "database": database,
        "endpoint_sha256": endpoint_fingerprint,
        "resolved_address_sha256": resolved_fingerprint,
        "principal_sha256": principal_fingerprint,
        "server_version_num": identity.server_version_num,
    }


def _application_table_names(required_tables: tuple[str, ...] | None = None) -> tuple[str, ...]:
    # Late imports avoid a database.py -> guard -> database.py import cycle.
    from portfolio_api.database import Base
    from portfolio_api.domain import models as _models  # noqa: F401

    available = set(Base.metadata.tables)
    if required_tables is None:
        return tuple(sorted(available))
    requested = set(required_tables)
    if len(requested) != len(required_tables) or not requested <= available:
        raise DatabaseWriteTargetError(
            "read_table_scope_invalid",
            "The read-only target check requested an unsupported application table scope.",
        )
    return tuple(sorted(requested))


def _read_live_identity(
    connection: Connection,
    operation_kind: WriteOperationKind,
    *,
    read_only: bool = False,
    required_application_tables: tuple[str, ...] | None = None,
    required_write_privileges: Mapping[str, frozenset[str]] | None = None,
) -> LiveDatabaseIdentity:
    url = connection.engine.url
    if url.host is None or url.database is None:
        raise DatabaseWriteTargetError(
            "connection_target_incomplete", "DATABASE_URL must identify a host and database."
        )
    try:
        driver_connection = connection.connection.driver_connection
        if driver_connection is None:
            raise AttributeError("driver connection is unavailable")
        info = driver_connection.info
        driver_host = str(info.host or "")
        driver_hostaddr_raw = getattr(info, "hostaddr", None)
        driver_hostaddr = str(driver_hostaddr_raw) if driver_hostaddr_raw else None
        driver_port = int(info.port)
        driver_database = str(info.dbname or "")
        cursor = driver_connection.cursor()
    except (AttributeError, TypeError, ValueError):
        raise DatabaseWriteTargetError(
            "live_connection_identity_unavailable",
            "The active PostgreSQL driver did not expose its resolved connection identity.",
        ) from None
    try:
        cursor.execute(
            """SELECT current_database(), current_user, inet_server_addr()::text,
                      inet_server_port(), current_setting('server_version_num')::integer,
                      current_schema(),
                      (SELECT rolsuper FROM pg_roles WHERE rolname = current_user),
                      has_database_privilege(current_user, current_database(), 'CONNECT'),
                      has_schema_privilege(current_user, current_schema(), 'USAGE'),
                      has_schema_privilege(current_user, current_schema(), 'CREATE'),
                      current_setting('transaction_read_only')::boolean,
                      current_setting('default_transaction_read_only')::boolean"""
        )
        row = cursor.fetchone()
        if row is None or len(row) != 12:
            raise DatabaseWriteTargetError(
                "live_connection_identity_unavailable",
                "PostgreSQL did not return complete live database identity metadata.",
            )
        (
            server_database,
            server_user,
            server_address,
            server_port,
            server_version_num,
            current_schema,
            role_is_superuser,
            can_connect,
            can_use_schema,
            can_create_schema,
            transaction_read_only,
            default_transaction_read_only,
        ) = row
        missing_tables: tuple[str, ...] = ()
        missing_privileges: tuple[str, ...] = ()
        missing_owned_objects: tuple[str, ...] = ()
        if operation_kind == "schema_migration":
            cursor.execute(
                """SELECT c.relname
                   FROM pg_class AS c
                   JOIN pg_namespace AS n ON n.oid = c.relnamespace
                   WHERE n.nspname = current_schema()
                     AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
                     AND NOT pg_has_role(current_user, c.relowner, 'USAGE')
                   ORDER BY c.relname"""
            )
            missing_owned_objects = tuple(str(row[0]) for row in cursor.fetchall())
        else:
            table_schema: str | None = None
            if required_write_privileges is not None:
                if read_only or required_application_tables is not None:
                    raise DatabaseWriteTargetError(
                        "write_permission_scope_mismatch",
                        "Write privilege policy cannot replace read-only or explicit table checks.",
                    )
                if not required_write_privileges:
                    raise DatabaseWriteTargetError(
                        "write_permission_scope_invalid",
                        "A scoped writer must require at least one table.",
                    )
                if required_write_privileges is _LEAN_PRIVILEGES:
                    from portfolio_api.lean_schema import SCHEMA, projects

                    table_names = tuple(_LEAN_PRIVILEGES)
                    table_schema = connection.schema_for_object(projects)
                    if table_schema != SCHEMA and not (
                        str(server_database).endswith("_test")
                        and table_schema == f"{current_schema}_lean"
                    ):
                        raise DatabaseWriteTargetError(
                            "write_permission_scope_mismatch", "Unexpected site schema."
                        )
                else:
                    table_names = _application_table_names(tuple(required_write_privileges))
                allowed_permissions = {"SELECT", "INSERT", "UPDATE", "DELETE"}
                if any(
                    not required or not required <= allowed_permissions
                    for required in required_write_privileges.values()
                ):
                    raise DatabaseWriteTargetError(
                        "write_permission_scope_invalid",
                        "A scoped writer requested invalid table privileges.",
                    )
            else:
                table_names = _application_table_names(required_application_tables)
            cursor.execute(
                """WITH expected(table_name) AS (
                       SELECT unnest(%s::text[])
                   ), resolved AS (
                       SELECT table_name,
                              to_regclass(
                                  quote_ident(coalesce(%s::text, current_schema()::text))
                                  || '.' || quote_ident(table_name)
                              ) AS relation
                       FROM expected
                   )
                   SELECT table_name,
                          relation IS NOT NULL,
                          CASE WHEN relation IS NULL THEN false
                               ELSE has_table_privilege(current_user, relation, 'SELECT') END,
                          CASE WHEN relation IS NULL THEN false
                               ELSE has_table_privilege(current_user, relation, 'INSERT') END,
                          CASE WHEN relation IS NULL THEN false
                               ELSE has_table_privilege(current_user, relation, 'UPDATE') END,
                          CASE WHEN relation IS NULL THEN false
                               ELSE has_table_privilege(current_user, relation, 'DELETE') END
                   FROM resolved
                   ORDER BY table_name""",
                (list(table_names), table_schema),
            )
            absent: list[str] = []
            denied: list[str] = []
            for (
                table_name,
                exists,
                can_select,
                can_insert,
                can_update,
                can_delete,
            ) in cursor.fetchall():
                if not exists:
                    absent.append(str(table_name))
                    continue
                granted = {
                    "SELECT": can_select,
                    "INSERT": can_insert,
                    "UPDATE": can_update,
                    "DELETE": can_delete,
                }
                if required_write_privileges is not None:
                    required = required_write_privileges[table_name]
                elif read_only:
                    required = frozenset({"SELECT"})
                elif table_name in {
                    "portfolio_activity_captures",
                    "portfolio_transaction_corrections",
                    "portfolio_activity_exports",
                    "portfolio_export_activities",
                }:
                    required = frozenset({"SELECT", "INSERT"})
                else:
                    required = frozenset(granted)
                for privilege in sorted(required):
                    if not granted[privilege]:
                        denied.append(f"{table_name}:{privilege}")
            missing_tables = tuple(absent)
            missing_privileges = tuple(denied)
    except DatabaseWriteTargetError:
        raise
    except Exception:
        raise DatabaseWriteTargetError(
            "live_connection_identity_unavailable",
            "The active PostgreSQL connection could not be independently verified.",
        ) from None
    finally:
        cursor.close()
    return LiveDatabaseIdentity(
        url_host=str(url.host),
        driver_host=driver_host,
        driver_hostaddr=driver_hostaddr,
        url_port=int(url.port or 5432),
        driver_port=driver_port,
        url_database=str(url.database),
        driver_database=driver_database,
        server_database=str(server_database),
        server_user=str(server_user),
        server_address=str(server_address) if server_address is not None else None,
        server_port=int(server_port) if server_port is not None else None,
        server_version_num=int(server_version_num),
        current_schema=str(current_schema) if current_schema is not None else None,
        role_is_superuser=bool(role_is_superuser),
        can_connect=bool(can_connect),
        can_use_schema=bool(can_use_schema),
        can_create_schema=bool(can_create_schema),
        missing_tables=missing_tables,
        missing_privileges=missing_privileges,
        missing_owned_objects=missing_owned_objects,
        transaction_read_only=bool(transaction_read_only),
        default_transaction_read_only=bool(default_transaction_read_only),
    )


class DatabaseWriteTargetGuard:
    """SQLAlchemy engine hook that checks the exact connection before its first write."""

    def __init__(
        self,
        settings: Settings,
        *,
        operation: str,
        operation_kind: WriteOperationKind,
        audit_sink: AuditSink | None = None,
    ) -> None:
        if not _OPERATION_PATTERN.fullmatch(operation):
            raise DatabaseWriteTargetError(
                "operation_name_invalid", "The database write operation name is invalid."
            )
        self.settings = settings
        self.operation = operation
        self.operation_kind = operation_kind
        self._guard_operation = operation
        self._guard_operation_kind = operation_kind
        self.neon_client: NeonControlPlaneClient | None = None
        self.audit_sink = audit_sink
        self._bootstrap_confirmation: tuple[str, str] | None = None
        self._bootstrap_production_seen = False
        self._lock = threading.Lock()
        self._guard_id = str(uuid4())

    def verify_connection(self, connection: Connection, *, phase: str = "before_write") -> None:
        if (self.operation, self.operation_kind) != (
            self._guard_operation,
            self._guard_operation_kind,
        ):
            with self._lock:
                self._bootstrap_confirmation = None
            raise DatabaseWriteTargetError(
                "database_guard_operation_changed",
                "A database guard cannot be reused for a different operation.",
            )
        if connection.info.get(_AUDIT_INFO_KEY) == self._guard_id:
            if self.operation_kind != "bootstrap" or (
                self.settings.database_target_environment != "production"
                and not self._bootstrap_production_seen
            ):
                return
            project = self.settings.neon_project_id
            branch = self.settings.neon_branch_id
            endpoint = self.settings.neon_endpoint_id
            database = self.settings.database_target_database
            if all((project, branch, endpoint, database)):
                expected = _bootstrap_confirmation_text(
                    str(project), str(branch), str(endpoint), str(database)
                )
                if (
                    self.settings.database_target_environment == "production"
                    and self.settings.database_production_writes_authorized
                    and self._bootstrap_confirmation == (self.operation, expected)
                ):
                    return
            connection.info.pop(_AUDIT_INFO_KEY, None)
        try:
            privilege_scope = _write_permission_scope(self.operation, self.operation_kind)
            identity = (
                _read_live_identity(
                    connection, self.operation_kind, required_write_privileges=privilege_scope
                )
                if privilege_scope is not None
                else _read_live_identity(connection, self.operation_kind)
            )
            url = connection.engine.url
            neon_target: NeonTargetMetadata | None = None
            if url.host is not None and not _is_loopback(url.host):
                if self.neon_client is None:
                    api_key = self.settings.neon_api_key
                    project_id = self.settings.neon_project_id
                    branch_id = self.settings.neon_branch_id
                    endpoint_id = self.settings.neon_endpoint_id
                    if api_key is None or not all((project_id, branch_id, endpoint_id)):
                        raise DatabaseWriteTargetError(
                            "neon_target_configuration_incomplete",
                            "Remote writes require NEON_API_KEY and explicit project, branch, "
                            "and endpoint IDs.",
                        )
                    self.neon_client = NeonControlPlaneClient(api_key.get_secret_value())
                project_id = self.settings.neon_project_id
                branch_id = self.settings.neon_branch_id
                endpoint_id = self.settings.neon_endpoint_id
                if not all((project_id, branch_id, endpoint_id)):
                    raise DatabaseWriteTargetError(
                        "neon_target_configuration_incomplete",
                        "Set NEON_PROJECT_ID, NEON_BRANCH_ID, and NEON_ENDPOINT_ID explicitly.",
                    )
                neon_target = self.neon_client.read_target(
                    str(project_id), str(branch_id), str(endpoint_id)
                )
            with self._lock:
                confirmed_phrase: str | None = None

                def confirm(expected: str) -> str:
                    nonlocal confirmed_phrase
                    if self._bootstrap_confirmation is not None:
                        operation, phrase = self._bootstrap_confirmation
                        if operation != self.operation or not hmac.compare_digest(phrase, expected):
                            raise DatabaseWriteTargetError(
                                "production_bootstrap_confirmation_mismatch",
                                "The verified bootstrap target changed after confirmation.",
                            )
                        return phrase
                    confirmed_phrase = _interactive_confirmation(expected)
                    return confirmed_phrase

                audit = validate_database_write_target(
                    settings=self.settings,
                    url=connection.engine.url,
                    identity=identity,
                    operation=self.operation,
                    operation_kind=self.operation_kind,
                    neon_target=neon_target,
                    confirmation_provider=confirm if self.operation_kind == "bootstrap" else None,
                )
                audit["phase"] = phase
                self._emit_audit(audit)
                if confirmed_phrase is not None and audit["environment"] == "production":
                    self._bootstrap_confirmation = (self.operation, confirmed_phrase.strip())
                    self._bootstrap_production_seen = True
            if phase == "before_write":
                connection.info[_AUDIT_INFO_KEY] = self._guard_id
        except DatabaseWriteTargetError as error:
            with self._lock:
                self._bootstrap_confirmation = None
            logger.warning(
                "database_write_target_rejected %s",
                json.dumps(
                    {
                        "event": "database_write_target_rejected",
                        "operation": self.operation,
                        "operation_kind": self.operation_kind,
                        "reason_code": error.code,
                    },
                    sort_keys=True,
                ),
            )
            raise
        except Exception:
            with self._lock:
                self._bootstrap_confirmation = None
            raise

    def _emit_audit(self, record: Mapping[str, Any]) -> None:
        try:
            if self.audit_sink is not None:
                self.audit_sink(record)
            else:
                logger.info("database_write_target_approved %s", json.dumps(record, sort_keys=True))
        except Exception:
            raise DatabaseWriteTargetError(
                "write_audit_record_failed",
                "The approved database operation could not be written to the redacted audit log.",
            ) from None

    def before_cursor_execute(
        self,
        connection: Connection,
        _cursor: Any,
        statement: str,
        _parameters: Any,
        context: Any,
        _executemany: bool,
    ) -> None:
        if _statement_may_write(statement, context):
            if self._guard_operation == LEAN_WRITE_OPERATION:
                from portfolio_api.lean_schema import projects, versions

                # Even a verified pooled connection cannot issue raw SQL,
                # deletes, edits to versions or mutations in another schema.
                compiled = getattr(context, "compiled", None)
                table = getattr(getattr(compiled, "statement", None), "table", None)
                if not (
                    table is projects
                    and (context.isinsert or context.isupdate)
                    or table is versions
                    and context.isinsert
                ):
                    raise DatabaseWriteTargetError(
                        "write_permission_scope_mismatch", "Unexpected site mutation."
                    )
            self.verify_connection(connection)


def _statement_may_write(statement: str, context: Any) -> bool:
    if any(
        bool(getattr(context, attribute, False))
        for attribute in ("isinsert", "isupdate", "isdelete", "isddl")
    ):
        return True
    sanitized = re.sub(r"/\*.*?\*/|--[^\n]*", " ", statement, flags=re.DOTALL).lstrip()
    if ";" in sanitized:
        # Multiple raw statements must not hide a later mutation behind a read-only prefix.
        return True
    keyword_match = re.match(r"([A-Za-z]+)", sanitized)
    if keyword_match is None:
        return False
    keyword = keyword_match.group(1).upper()
    if keyword in _WRITE_KEYWORDS:
        return True
    if _MUTATING_FUNCTION_PATTERN.search(sanitized):
        return True
    if keyword == "WITH" and re.search(
        r"\b(?:INSERT|UPDATE|DELETE|MERGE|CALL|DO)\b", sanitized, re.IGNORECASE
    ):
        return True
    if keyword == "EXPLAIN" and re.search(r"\bANALYZE\b", sanitized, re.IGNORECASE):
        return bool(
            re.search(r"\b(?:INSERT|UPDATE|DELETE|MERGE|CALL|DO)\b", sanitized, re.IGNORECASE)
        )
    return False


class DatabaseReadOnlyGuard:
    """Reject mutating SQL before it can reach a preview database connection."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def before_cursor_execute(
        self,
        _connection: Connection,
        _cursor: Any,
        statement: str,
        _parameters: Any,
        context: Any,
        _executemany: bool,
    ) -> None:
        if _statement_may_write(statement, context):
            raise DatabaseReadOnlyError(
                "read_only_database_mutation_rejected",
                "A read-only operation attempted a database mutation.",
            )


def install_database_read_only_guard(engine: Engine, settings: Settings) -> DatabaseReadOnlyGuard:
    """Install a mutation-rejecting guard with no write authorization or audit path."""
    existing = getattr(engine, "_portfolio_database_read_only_guard", None)
    if existing is not None:
        if not isinstance(existing, DatabaseReadOnlyGuard):
            raise DatabaseReadOnlyError(
                "read_only_guard_already_configured",
                "The SQLAlchemy engine already has an incompatible read-only guard.",
            )
        return existing
    if getattr(engine, "_portfolio_database_write_target_guard", None) is not None:
        raise DatabaseReadOnlyError(
            "read_only_guard_already_configured",
            "A database engine cannot combine read-only and write-target guards.",
        )
    guard = DatabaseReadOnlyGuard(settings)
    event.listen(engine, "before_cursor_execute", guard.before_cursor_execute)
    engine._portfolio_database_read_only_guard = guard  # type: ignore[attr-defined]
    return guard


def install_database_write_target_guard(
    engine: Engine,
    settings: Settings,
    *,
    operation: str,
    operation_kind: WriteOperationKind = "application",
    audit_sink: AuditSink | None = None,
) -> DatabaseWriteTargetGuard:
    """Protect one SQLAlchemy engine, checking the same DBAPI connection that writes."""

    existing = getattr(engine, "_portfolio_database_write_target_guard", None)
    if existing is not None:
        if not isinstance(existing, DatabaseWriteTargetGuard):
            raise DatabaseWriteTargetError(
                "write_guard_already_configured",
                "The SQLAlchemy engine already has an incompatible write guard.",
            )
        if existing.operation != operation or existing.operation_kind != operation_kind:
            raise DatabaseWriteTargetError(
                "write_guard_already_configured",
                "A SQLAlchemy engine cannot be reused for a different write operation.",
            )
        return existing
    if getattr(engine, "_portfolio_database_read_only_guard", None) is not None:
        raise DatabaseWriteTargetError(
            "write_guard_already_configured",
            "A database engine cannot combine read-only and write-target guards.",
        )
    guard = DatabaseWriteTargetGuard(
        settings,
        operation=operation,
        operation_kind=operation_kind,
        audit_sink=audit_sink,
    )
    event.listen(engine, "before_cursor_execute", guard.before_cursor_execute)
    engine._portfolio_database_write_target_guard = guard  # type: ignore[attr-defined]
    return guard


def verify_database_write_target(engine: Engine) -> None:
    """Preflight a configured engine before expensive imports or provider calls.

    The engine hook verifies each later physical writer connection again, so this
    early check is not used as a substitute for binding to the actual writer.
    """

    guard = getattr(engine, "_portfolio_database_write_target_guard", None)
    if not isinstance(guard, DatabaseWriteTargetGuard):
        raise DatabaseWriteTargetError(
            "write_guard_not_installed", "Install the database write-target guard first."
        )
    try:
        with engine.connect() as connection:
            guard.verify_connection(connection, phase="preflight")
            connection.rollback()
    except DatabaseWriteTargetError:
        raise
    except Exception:
        raise DatabaseWriteTargetError(
            "target_preflight_failed", "The database write-target preflight failed."
        ) from None


def verify_database_read_target(
    engine: Engine, *, required_tables: tuple[str, ...] | None = None
) -> None:
    """Verify exact read target identity, optionally scoping checks to required app tables.

    The default checks the complete mapped schema. Narrow scopes are intended only
    for documented read-only previews that query a strict subset of domain tables.
    An explicit empty tuple verifies connection/target identity without requiring
    application tables; use it only to prove a new database is empty before its
    first migration. It does not authorize writes.
    """
    guard = getattr(engine, "_portfolio_database_read_only_guard", None)
    if not isinstance(guard, DatabaseReadOnlyGuard):
        raise DatabaseWriteTargetError(
            "read_only_guard_not_installed", "Install the read-only database guard first."
        )
    try:
        with engine.connect() as connection:
            identity = _read_live_identity(
                connection,
                "application",
                read_only=True,
                required_application_tables=required_tables,
            )
            url = connection.engine.url
            neon_target: NeonTargetMetadata | None = None
            if url.host is not None and not _is_loopback(url.host):
                api_key = guard.settings.neon_api_key
                project_id = guard.settings.neon_project_id
                branch_id = guard.settings.neon_branch_id
                endpoint_id = guard.settings.neon_endpoint_id
                if api_key is None or not all((project_id, branch_id, endpoint_id)):
                    raise DatabaseWriteTargetError(
                        "neon_target_configuration_incomplete",
                        "Read-only remote verification requires the Neon API key and exact IDs.",
                    )
                neon_target = NeonControlPlaneClient(api_key.get_secret_value()).read_target(
                    str(project_id), str(branch_id), str(endpoint_id)
                )
            validate_database_read_target(
                settings=guard.settings,
                url=url,
                identity=identity,
                neon_target=neon_target,
            )
            connection.rollback()
    except DatabaseWriteTargetError:
        raise
    except Exception:
        raise DatabaseWriteTargetError(
            "read_target_preflight_failed", "The read-only database target could not be verified."
        ) from None
