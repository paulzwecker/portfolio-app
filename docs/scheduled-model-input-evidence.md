# Scheduled portfolio inputs

The existing holdings close workflow collects exact-listing closing prices and ECB FX each weekday at 17:30 New York time. The SEC workflow runs weekdays at 20:45 New York time. It imports submissions and Company Facts for reviewed held and watchlist CIKs, then archives retained primary HTML from October 1, 2026 onward. It attempts the archive even when Company Facts coverage is partial. Unmapped issuers require separate identity review. A green archive does not establish coverage for an unmapped company.

## Release and activation

Use the existing primary-branch migration and recovery runbook for revision `4c9adf7e1632`. Keep the production schema attestation at the last verified revision until the migration is verified. Disable the SEC workflow to suspend retrieval without removing historical observations.

In GitHub environment `scheduled-sec`, supply `SEC_DATABASE_URL`, the Neon verification secret `NEON_API_KEY`, the four existing Neon database target variables, and the public app/contact string `SEC_USER_AGENT`. Use a dedicated worker with schema USAGE, SELECT on alembic_version and the exact table privileges defined for scheduled_sec_ingestion and scheduled_sec_archive in database_write_target.py. Preview the reviewed SEC catalog with quarterly_sec_mappings, then use its target-bound fingerprint for the one-time mapping import through the release connection. Keep catalog mutation outside the recurring worker.

## Research agent

The weekday agent starts at 07:15 Europe/Berlin. Enumerate the current model revisions, their financial assumptions, and company-specific tracked KPIs. For each available observation preserve source, publication date, exact fiscal period, numeric unit (including scale and currency), accounting/share basis and a short locator. Identify analyst consensus, individual estimates, management guidance and reported actuals explicitly. Missing estimates appear as gaps in the private run report. An unavailable estimate has no numeric value. Use separate rows with explicit low/high basis if a source publishes a range.

After the migration, submit individual verified observations through [the staging query](../scripts/research/stage-model-input.sql), binding one JSON object. Use a dedicated role named `portfolio_evidence_worker` with schema USAGE, SELECT on financial_models and model_input_evidence, and INSERT on model_input_evidence. Verify the target and role before writing. Discovery can use the existing read-only access. If a connector cannot bind parameters, encode the JSON as UTF-8 hex locally and substitute only the value expression with PostgreSQL convert_from(decode('<validated hex>', 'hex'), 'UTF8'). Never interpolate source text into SQL. Query back the observation by revision and natural key, compare provenance, and rerun the same insert to confirm zero duplicates. A changed current revision requires fresh context. Escalate any conflicting provenance. Evidence insertion does not publish model assumptions.

After release, verify scheduled event IDs and actual production readback. For market data match the latest completed exchange session to held listings and ECB publication dates to required pairs. For SEC compare mapped issuers against filed accessions, count retained primary payloads, decompress and verify a sample checksum, and compare Company Facts coverage. For research compare each searched model metric with its dated observation or documented coverage gap.

For the next reporting event, use the [earnings review workflow](earnings-expectations.md) to freeze available evidence, record checked gaps, and revisit the model when a disclosure arrives.

## Check the investment case with the numbers

Once the model narrative is available on the production API, include linked investment conditions in the existing evidence run. Start with accepted revisions and the latest complete holdings snapshot. For a model without conditions, identify a material assumption and a primary source that could support or challenge it. Treat the first link as a proposal requiring review.

For an existing condition, compare the original and current values on the same measurement basis. Check recent source material for developments that affect the claim even when the model value is unchanged. Record what changed, the falsification test, which input is exposed and whether the evidence favors keeping it, revising it or waiting. Record a precise reason when the sources or periods cannot be compared. Retain the observation time separately from the publication date.

Reuse the [existing role-specific proposal channels](research-agent-operations.md) and check the existing work fingerprint and pending proposal before writing. Use the restricted evidence role only for its documented numerical observations. If an authorized proposal channel is unavailable, preserve the proposed condition and exact model/revision/source in the same private run report and mark it report-only. Distinguish application readback, pending review and accepted revision in that report. A newly detected filing or market price alone supplies no judgment about a claim.
