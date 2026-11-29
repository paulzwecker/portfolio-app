# SEC issuer mappings and quarterly analyst review

The quarterly analyst registers one source at a time. The existing Operating KPIs tab in Company Explorer is the decision inbox. Only a reviewer can accept a preview and publish observations.

## Record SEC identities

The [issuer catalog](../apps/api/src/portfolio_api/quarterly_sec_identities.json) records the canonical exchange and ticker, company name, ten-digit SEC CIK, SEC name and SEC ticker. Each entry was checked against SEC submissions and the three disclosures used for quarterly coverage. Novo Nordisk's Copenhagen B shares and the NVO ADR share an issuer. Adyen and Uber use issuer releases for the KPI workflow. Uber’s reviewed EDGAR identity also links its primary financial filings. Booking already has a reviewed CIK. [Novo Nordisk share information](https://www.novonordisk.com/investors/stock-information.html)

Run the read-only preview against the configured target. The report contains private company identifiers and belongs outside Git.

```sh
python -m portfolio_api.quarterly_sec_mappings --target "$target" > "$preview"
```

At the authorized release, check the target, all 19 identities, the recovery point and expected inserts. Apply the exact fingerprint from that report. Rerun the preview and check that all 19 rows are existing. The command uses the app's database target, schema and production write guards. A changed target or preview requires a new comparison. Conflicts abort the whole transaction.

```sh
python -m portfolio_api.quarterly_sec_mappings --target "$target" \
  --apply-fingerprint "$(jq -r .fingerprint "$preview")"
```

## Register a new quarter

Use the [existing metric definitions](quarterly-kpi-coverage.md) and the issuer’s new quarterly release or filing. Write a JSON registration outside Git. Include the issuer ticker, HTTPS URL, SHA-256 of the original HTML bytes, period start/end, fiscal year/quarter, publication date, source type and an exact visible heading containing the period end or quarter. Use the SEC filing date for SEC documents. Dates use ISO format. Source types are `SEC_10Q`, `SEC_10K`, `SEC_EARNINGS_RELEASE` and `EARNINGS_RELEASE`.

For every tracked key, provide a locator and the separately transcribed numeric value in `expected_values`, or an explanation in `omissions`. For tables use zero-based `[table, row, cell]` coordinates. The reader removes blank cells and standalone dollar/euro signs before counting cells. The first cell must match the existing metric label or the explicit per-key alias in `labels`. A unique literal phrase containing `{value}` can locate prose. Check the duration, units, scope and column headings in the document. Changed definitions go through separate metric review. Missing metrics produce a review note and no value.

Retain the original analysis timestamp across retries so a repeated submission uses the same batch identity. Generate a proposal pack, then preview it against the scoped company context. The registration is a private run input. Each new quarter can use the same deployed code. SEC verification checks issuer, accession, form and filing date against EDGAR and checks the primary document and period end for 10-Q and 10-K filings.

```sh
python -m portfolio_api.quarterly_kpi_registration \
  --registration "$registration" --authored-at "$authored_at" --output "$pack"
python -m portfolio_api.data_universe_proposal_handoff \
  --api-base-url "$api" --company-id "$company_id" --registration "$registration" \
  --source-pack "$pack" --output "$review"
```

Where submission is enabled, rerun the handoff with the same inputs, a fresh output path and `--submit --batch-id "$batch_id" --source-sha256 "$source_hash"` from the preview. It refetches the official document, replays the registration, and checks the latest scoped context. The analyst credential can submit a candidate. In Company Explorer → Operating KPIs, inspect the source, values, period and omissions, then preview and accept or reject. Definitions are reviewed first when needed. Re-run the handoff after that decision to produce the observations. Keep the registration with its handoff receipt for replay.

## Automatic disclosure checks

The quarterly KPI job follows the weekday earnings check at 6:15 p.m. New York time and also runs on manual dispatch. It selects positive positions from the latest complete holdings snapshot for the configured portfolio. For SEC-backed profiles, it checks the reviewed issuer’s EDGAR submissions for new 10-Q and 10-K filings, Item 2.02 releases and recognizable quarterly 6-K results. For Uber it checks the investor news RSS feed. For Adyen it checks standalone quarterly business updates linked from its investor financials page. It also picks up supported earnings releases already recorded in the app. The original on-demand registration remains available for unusual or amended disclosures.

The model sees the issuer’s tracked definitions, prior quarter and excerpts of the public disclosure. The worker checks the primary bytes, period, row or phrase, and each proposed value. PostgreSQL retains the verified registration so retries and subsequent review stages reuse the original analysis. The candidate API submits the batch under its agent role. A pending definition advances to observations on a later check after human acceptance. An overlapping release and filing wait for the existing review. Empty verified registrations retain their omission reasons. Failed verification is reported in the workflow and retried. The worker never calls acceptance.

### Combined release activation

1. Apply the milestone migration (head `b19d372ad8f4`) and the reviewed SEC mappings. Configure the API to allow scoped context reads for the target companies and observation-agent submissions. Company Explorer uses its existing reviewer configuration.
2. Configure the worker connection in `QUARTERLY_KPI_DATABASE_URL`. Its role needs SELECT on holdings snapshots and positions, companies, securities, listings, source documents, earnings drafts, provider identifiers, observation proposals and quarterly KPI registrations. Grant INSERT only on `quarterly_kpi_registrations`. The API owns candidate writes.
3. The workflow reads `AGENT_API_KEY`, `NEON_API_KEY`, the existing earnings model and SEC contact, the Neon target settings, and `HOLDINGS_PORTFOLIO_ID`. Set `PORTFOLIO_API_BASE_URL` to the API origin, and supply `DATA_UNIVERSE_READ_TOKEN`, `OBSERVATION_PROPOSAL_AGENT_TOKEN` and the matching `OBSERVATION_PROPOSAL_AGENT_ID`.
4. After release approval, set `QUARTERLY_KPI_CHECKS_ENABLED=true` on main and dispatch **Held issuer earnings releases** for the first check. Inspect the quarterly job and the Operating KPIs inbox. Clearing the variable pauses future checks. The earnings workflow has its own activation flag.
