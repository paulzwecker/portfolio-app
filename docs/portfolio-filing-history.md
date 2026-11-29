# Portfolio filing history

The November 2026 backfill covers three reporting periods per issuer across 21 companies. The broad-market ETF is outside company filing coverage. The [issuer manifests](../scripts/filings/issuers) identify each source, accession, reporting and publication dates, checksum and cited passages. Copart follows its January, April and July fiscal closes. Microsoft and Copart each have an annual filing in the selected periods. Adyen publishes quarterly business updates and a complete half-year report. Its June figures retain the January–June period.

In Company Explorer, open **Financials → Inspect filing history**. The metric selector compares reported occurrences, including comparatives, segment dimensions, units and scale. Select a report to search the original financial tables, notes or PDF pages. Some disclosures are available only as source text or tables. The issuer link opens the original document. Management commentary and risks carry verbatim evidence. For TSMC the earnings release and subsequently filed interim financial statements have separate publication dates.

## Reproduce the backfill

Use the API's locked Python environment. Install Poppler's `pdftotext` on the machine running the importer. The running API reads the saved PDF text. From the repository root, set `SEC_USER_AGENT` to the application's name and contact email and select a directory outside Git for the capture.

```sh
uv run --locked --project apps/api python scripts/filings/portfolio_history.py "$capture" --capture
```

The command downloads missing documents, verifies the pinned SHA-256 digests, checks issuer and filing identity against SEC submissions, verifies quoted passages, and prints counts. Preserve the capture to replay the identical SEC index and Company Facts feeds. Those feeds evolve as new reports arrive. Adyen's official downloadable reports provide stable source bytes. Every primary report is retained compressed in the inspection record. Supplemental tables and text are retained with their independent source URL, digest and publication date.

Use the app's database target configuration and Alembic migrations for the selected environment. Apply the [reviewed SEC mappings](quarterly-analyst-review.md) before importing. Booking uses its existing reviewed identity. All issuers share one database transaction. The default database run rolls back. At release, append `--apply` to the same command to commit.

```sh
uv run --locked --project apps/api python scripts/filings/portfolio_history.py "$capture" --database
```

SEC submissions and Company Facts flow through the existing domain writers. The Financials history retains numeric inline-XBRL occurrences, including issuer extensions, custom dimensions and comparative periods. International releases retain their source tables or pages, plus comparable numeric series for the reviewed operating metrics and any tagged supplemental statements. An identical replay reuses stored observations. Conflicting inspections abort the transaction.

The company endpoint is `GET /v1/companies/{company_id}/filing-history`. Pass `?accession=...` for an individual report and its searchable source sections.
