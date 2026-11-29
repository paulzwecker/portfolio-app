# SEC issuer mappings and quarterly analyst review

The quarterly analyst registers one source at a time. The existing Operating KPIs tab in Company Explorer is the decision inbox. Only a reviewer can accept a preview and publish observations.

## Record SEC identities

The [issuer catalog](../apps/api/src/portfolio_api/quarterly_sec_identities.json) records the canonical exchange and ticker, company name, ten-digit SEC CIK, SEC name and SEC ticker. Each entry was checked against SEC submissions and the three disclosures used for quarterly coverage. Novo Nordisk's Copenhagen B shares and the NVO ADR share an issuer. Adyen and Uber use issuer releases for this workflow. Booking already has a reviewed CIK. [Novo Nordisk share information](https://www.novonordisk.com/investors/stock-information.html)

Run the read-only preview against the configured target. The report contains private company identifiers and belongs outside Git.

```sh
python -m portfolio_api.quarterly_sec_mappings --target "$target" > "$preview"
```

At the authorized release, check the target, all 18 identities, the recovery point and expected inserts. Apply the exact fingerprint from that report. Rerun the preview and check that all 18 rows are existing. The command uses the app's database target, schema and production write guards. A changed target or preview requires a new comparison. Conflicts abort the whole transaction.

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

Invocation is on demand. The combined release and activation of an earnings-event trigger are separate operational steps.
