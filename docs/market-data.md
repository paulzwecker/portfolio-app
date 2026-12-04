# Market data and current valuation

Status: workbook migration and provider-backed market facts are available. The
provider path covers exact, reviewed active listing identities, dated portfolio FX,
daily prices, current quotes and listing-specific dividends/splits. It does not
implement valuation models, Expected IRR, execution recommendations, or ranking
calculations.

## Ownership and schema

`PriceObservation` records one provider observation for an exact application
listing and market session. It keeps the provider close, split-adjusted close,
optional total-return close and volume as exact `NUMERIC` values, together with
currency, provider symbol, adjustment basis, source-quality state and a source-cell
reference. Workbook sessions are stored at UTC midnight; that encoding does not
claim an intraday quote time. Observations cannot be edited or deleted through the
ORM.

`MarketDataBatch` stores the workbook SHA-256, an idempotency digest, source as-of
date, source update text, provider counts and reconciliation report. Re-importing
identical workbook content returns `ALREADY_APPLIED`. New workbook snapshots append
new source rows; they do not rewrite earlier observations.

`CorporateAction` stores listing-specific dividends and splits with effective and
observed times, raw provider cash units/currency, normalized cash amount/currency,
and verification state. Yahoo's historical `close` series is already adjusted for
stock splits (but not dividend reinvestment), so canonical split-adjusted prices do
not have a split applied a second time. Yahoo `adjclose` is retained separately as
the total-return series. Dividend amounts remain explicit action facts; they are not
added to quoted prices or portfolio market value. These source events are all
marked unverified because Yahoo is not an issuer confirmation source. Exact event
replays are idempotent, but amended provider events do not yet have a canonical
supersession chain; review them before using the action history in downstream
cash-flow calculations.

`PriceRegimeSnapshot` stores the documented rolling price measures, computed trend
and correction states, the source's dated regime label, the source quality and the
history/methodology reference. Numeric metrics and trend/correction labels are
recomputed from exact mapped split-adjusted closes and reconciled to the legacy
cached outputs. The broader `Price Regime` classification is retained as an
observed source value because the workbook documentation does not fully specify
every branch. It is not independently recreated by an inferred rules engine.

`FxObservation` is an append-only, exact positive rate with base/quote currencies,
effective and recorded timestamps, provider, source, actor and reason. A rate is
quoted as units of quote currency for one unit of base currency. The portfolio
query may use a direct observation or invert an explicitly observed reverse pair;
it never supplies a default rate. Yahoo Finance supplies explicit EUR crosses for
the currencies in the active/held listing set: AUD, CAD, CHF, DKK, GBP, JPY, SEK,
TWD and USD. Each source symbol is checked for its returned currency and
instrument type. The legacy market-data workbook contains no FX history, so
provider FX cannot be reconciled to a workbook FX series that does not exist.

## Source and repeatable import

The importer reads cached OOXML values from the committed workbook snapshot; it
does not connect to Google Sheets, evaluate formulas or make network requests.
Provider names are retained as provenance. Google Finance and Yahoo Finance Japan
are source-provider labels, not application runtime integrations.

Run the dry-run and review its JSON reconciliation before applying:

```sh
npm run db:import-market-data -- --report market-data-report.json
npm run db:import-market-data -- --apply --report market-data-report.json
```

The importer resolves each workbook `Listings` row through the application's exact
venue, ticker and quote-currency identity, then validates the exact provider symbol
and quote currency on each daily row. It never maps by ticker alone. A blank daily
provider symbol may use the explicit provider-symbol mapping in that exact
`Listings` row; the report records each such fallback. Other symbol mismatches,
unsupported listings and non-ready source mappings remain reported and skipped.

The workbook importer remains a frozen migration adapter. Provider ingestion is a
separate adapter over the provider-neutral contracts in
`portfolio_api.external_data`. `YahooFinanceProvider` currently implements those
contracts using Yahoo chart v8. Its checked-in crosswalk binds each canonical venue,
ticker, currency and security type to an exact provider symbol and verified
exchange/currency/instrument metadata; ticker-only matching is rejected. Provider
requests preserve raw response bytes in compressed `external_raw_payloads` rows,
with provider/schema identity, URL, retrieval time and content hash.

Run a preview, then apply the same repeatable import command:

```sh
npm run db:sync-market-data -- --lookback-days 3650 --report market-data-provider-report.json
npm run db:sync-market-data -- --lookback-days 3650 --apply --report market-data-provider-report.json
```

The default history window is ten years. Later runs begin after the latest accepted
provider daily observation and refresh the current quote; use `--start-date`
deliberately to request a known backfill window. Replaying an identical raw batch is
idempotent for a given normalizer version. The batch records that version
separately, so the same raw response can be deliberately re-normalized by a newer
version without changing the original receipt. Changed observations append
corrections linked by `supersedes` rather than rewriting accepted history. An
already-covered FX provider date is skipped on same-day reruns and will be requested
again on a later date.

An applied provider request with fetch failures, unresolved listing identities,
unmapped FX pairs or rejected normalized rows is reported as `PARTIAL` and exits
with code 2, even when unaffected batches were committed. Review the per-domain
failure lists and insertion counts before treating the run as complete.
Price and FX normalization warnings also produce `PARTIAL` provider outcomes and
are available in the Operations run details. A warning that the provider returned
a row with an invalid timestamp or no positive close does not establish an expected-session gap; it does
not replace the missing value with zero or trigger an unattended retry.

Yahoo's raw `close` field is preserved in `provider_close`; for canonical listing
prices it is a split-adjusted, non-dividend-reinvested series. This adapter does
not claim to provide an unadjusted pre-split exchange close because Yahoo's chart
response does not provide one. `split_adjusted_close` is Yahoo's close converted
into the listing's canonical currency/unit. The exact source currency and
multiplier are retained: for example, Yahoo returns Judges Scientific in GBp,
while the listing is GBP, so the provider value is multiplied by 0.01 and both
facts are recorded. `total_return_close` comes from Yahoo `adjclose` and is kept
separate. Yahoo can revise adjusted history after corporate actions; changed price
facts append a superseding observation, and `known_at` queries return the version
available at that time. Duplicate bars for one exchange session are collapsed when
their close and adjusted-close values agree. If volume values disagree, canonical
volume stays null rather than selecting one bar. Conflicting prices for the same
canonical listing/date are rejected and reported.
Current-session partial daily bars are excluded; the current quote is a
distinct observation with the provider's quote timestamp.

The provider series is now eligible for current-price selection under the explicit
query ordering; the source/provider remains on every observation. If two sources
share an effective date, both remain stored. New source corrections are linked by
supersession; query selection favors the reviewed provider tier and only clean
observations. See [external-data architecture](external-data-architecture.md).

Only rows with a positive split-adjusted close are stored. `PASS` and
`PASS - VERIFIED FALLBACK` remain distinct; a blank source quality is retained as
`UNSPECIFIED`. These rows remain visible in history but cannot be used as a current
valuation quote. The current quote is the most recently recorded observation for
the latest market date. A quote is fresh for five calendar days; stale, missing or
quality-check observations remain explicit states.

## Factual price measures

The API recomputes measures using split-adjusted daily closes and completed market
sessions:

- 20-, 50- and 200-session simple moving averages;
- highest close in the latest 252 observations and drawdown from that high;
- distance from each moving average;
- 1-, 3- and 6-month returns using the source's 22-, 64- and 127-observation
  offsets;
- annualized sample standard deviation of the latest 20 close-to-close returns,
  multiplied by `sqrt(252)`;
- trend state from the latest close, 50- and 200-session averages, and 3-month
  return;
- correction state using the documented -5%, -10% and -20% drawdown thresholds.

Insufficient history leaves the affected field null. It is never filled with zero.
The source's broader regime label is shown alongside its source data-quality state
and as-of date.

The Company market view computes these measures directly from the latest clean,
exact-listing canonical daily observations; it does not depend on a legacy
`PriceRegimeSnapshot`. A 50- or 200-observation average and the 20-return volatility
are exposed as soon as their individual windows exist. The aggregate analytics
state is `AVAILABLE` with at least 252 eligible observations, `PARTIAL` with 2â€“251,
and `UNAVAILABLE` with fewer than two. These states describe calculation inputs,
not verified exchange-session completeness. The 52-week high and drawdown use the
last 252 observations and remain null until that many observations exist. The API
reports distinct market dates, earliest date and maximum calendar spacing for the
calculation inputs; weekends and holidays are included and no missing session count
is inferred. Older API responses may omit this date-span evidence. Price charts use the requested
recent observations while analytics retain enough history for the full window.
Analytics and the connected chart are unavailable when the selected inputs contain
duplicate market dates, differing provider/symbol/currency streams, a currency that
conflicts with the listing, an unverified listing currency, or different or empty
adjustment descriptions. The API reports the specific `input_issues`, affected
duplicate dates and provider/symbol/currency/adjustment-description stream spans
from the selected calculation inputs. The Company view exposes these
in a review disclosure; other provider records may exist. All returned observations
are searchable independently of the chart range, with exact stored close text and
source basis. This
Matching description text alone does not certify consistent corporate-action adjustments or prove
that all sessions are present. Old API responses without the field remain compatible.

For an exact `NYSE` venue, the history view can compare selected dates within 2026
with the [published NYSE 2026 schedule](https://www.nyse.com/publicdocs/nyse/ICE_NYSE_2026_Yearly_Trading_Calendar.pdf).
The public source's SHA-256 is `70f5577eb43e60a9dbbecaae3cec23d0f02028c05c7f175013bb3e97816d394f`;
it says its dates were correct as of December 10, 2025, and was observed here on
November 8, 2026. Views with an earlier knowledge cutoff do not use this evidence.
The comparison is limited to the intersection of 2026 and the first-to-last selected
daily closes. It excludes weekends and published holidays, but includes early-close
sessions. Absent dates are review candidates, not proof of a missing trade: later
schedule changes, unplanned closures, suspensions and provider conventions are not
verified. For an exact `NASDAQ` venue, the same bounded comparison uses Nasdaq's
[U.S. equity holiday schedule](https://nasdaqtrader.com/Trader.aspx?id=Calendar),
independently observed November 8, 2026, with SHA-256
`33e2c294b3959430f9b4edbbbb0e6c5ed832ca6da30a3ea0de53748857e6698f`. The captured
Nasdaq source does not state an as-of date; none is inferred. Separate local
content-addressed source copies are retained outside Git in
`%LOCALAPPDATA%/PortfolioResearch/reference-calendars`; this local store is not a
durable backup. Exact `XETRA` or `XETR` listings use Deutsche BÃ¶rse's independently
captured [2026 Xetra schedule](https://www.cashmarket.deutsche-boerse.com/resource/blob/4481276/1b643791fcb4d60bdd7f25efad3f4626/data/deutsche-boerse-trading-calendar-2026.pdf)
(SHA-256 `1edfc7b737ae1f5fe93179bfa9af59223b3c9d11cc8deddd127b386fb87e44b6`;
observed November 8, 2026; no as-of date stated). Deutsche BÃ¶rse identifies XETR
as Xetra's MIC; it is distinct from XFRA. Other venues and years remain unassessed;
no FX schedule is inferred.

Schedule revisions are retained in the versioned application catalog. For a given
venue, a read uses the latest uniquely identified revision observed by `known_at`;
duplicate IDs, equal observation times or a mismatched/unreviewed normalized
fingerprint make that review unavailable. Each fingerprint binds the venue, schedule
ID, source URL and SHA-256, source as-of and observation times, year and ordered
holiday dates. The UI displays the schedule version and both hashes. Before adding a
correction, preserve earlier catalog entries and pins, retain the captured source
bytes outside Git, append a new ID/observation time and fingerprint, and review the
change with point-in-time tests. Catalog and pins are code-reviewed safeguards, not
an immutable database or proof that a market actually traded. The local source store
still needs an independently approved durable backup.
Quotes and historical closes remain separately identified. Returns are
split-adjusted price returns; Yahoo dividend-adjusted values are not used because
the stored dividend facts are not independently verified, so the figures are not
total returns. A current quote can have an exchange-local session-date label one
day ahead of the UTC date while its actual observation time is already known; in
that case freshness age uses the UTC date of the quote observation. The session
date remains unchanged for display and historical cutoff selection.

`GET /v1/market-data/status` reports the latest Yahoo market/FX refresh state and
the last successful update. Company and Universe market views poll their read APIs
every 30 seconds so a completed worker run appears without restarting the web
application. Individual listings report `AVAILABLE`, `STALE`, `REFRESHING`,
`PARTIAL` or `UNAVAILABLE`; older but clean history remains visible with its own
as-of date when the current quote is stale or absent.

For local development, `npm run dev` starts a separate market-data worker beside
the API and web servers. It waits until PostgreSQL and the Alembic schema are
ready, then checks exact active/held listing history, quote freshness, required
dated FX and corporate-action run age. It uses the existing Yahoo ingestion
worker and a PostgreSQL advisory lock, so concurrent API reloaders/development
launchers do not start overlapping refreshes. Mapped listings with missing or
stale history are backfilled through the existing bounded ten-year default; later
refreshes use the ingestion worker's incremental logic and 90-day correction
overlap. Market-data refreshes also check corporate actions. The long-running
worker retries a database/schema readiness block after one minute and otherwise
checks again after the next UTC day boundary. A provider failure is recorded and
does not stop the API or web server. Live operations remain `PARTIAL` while active
companies lack reviewed listing mappings or corporate actions remain unverified.

## Current portfolio valuation

The API distinguishes a current mark-to-market from an explicit historical as-of
reconstruction. The ordinary overview request uses the current valuation cutoff;
`GET /v1/portfolios/{id}/overview?as_of=<timezone-aware timestamp>` reconstructs
the view at the supplied valuation and knowledge cutoff. Both select the latest
holdings snapshot whose effective and recorded times are no later than that
cutoff. Price observations and FX observations are independently selected using
their own effective/market and recorded/observed times, also bounded by that same
cutoff. A market close may therefore be newer than the holdings confirmation and
still mark the last accepted quantities, without introducing future information
into an earlier as-of query.

For each exact held listing, the API multiplies the accepted quantity by its fresh
split-adjusted close to produce native-currency value. It then converts cross-
currency positions and cash using the latest clean dated FX observation effective
on one of the five preceding UTC calendar dates or the valuation date itself.
Its effective, recorded and observed timestamps must each be no later than the
cutoff when present. Direct or explicitly observed reverse-pair rates are supported;
no missing rate is supplied. FX and listing prices can be non-synchronous. For a
current quote with a provider price timestamp, the API calls inputs
`SYNCHRONOUS` only when the quote and FX effective timestamps match exactly;
otherwise it reports `NON_SYNCHRONOUS`. Daily close observations without an exact
price timestamp report `TIMING_UNKNOWN`, even if their calendar dates match. The
UI renders the stored market session date as a date, not as a fabricated midnight
close time. The overview returns each current quote observation time, applied FX
rate/effective time, and an explicit timing state; aggregate `market_data_through`
and `fx_data_through` identify the latest effective observations included.
Per-listing/per-currency timestamps remain authoritative.

Holdings confirmation age is reported independently from quote and FX freshness.
A complete but older accepted snapshot can still produce a mark-to-market of its
last observed quantities, but the response reports `holdings_freshness=STALE` and
the age; current prices do not refresh quantities. Partial/unavailable holdings,
missing quantities, stale or quality-checked prices, and missing dated FX keep the
aggregate value, weights and allocation gaps null. Freshness thresholds do not
invalidate a valid market observation merely because it is newer than the
holdings snapshot. The current rank and Execution Pace calculators separately
require a fresh holdings confirmation when using exposure weights for decisions.

Market values and current weights are factual context. The accepted target
architecture remains unchanged and separate. No price or currency operation owns
lifecycle, targets, scores, ranks, model inputs or execution decisions.

The Company view shows separate listing quotes, a responsive split-adjusted price
history chart, freshness and price-regime context. The Universe view shows each
supported listing and can filter companies with or without a fresh quote. The
Portfolio view shows listing-level values and only shows a base-currency total,
weights or target gaps when the coverage rules above are satisfied.

## Snapshot reconciliation and gaps

The imported Market Data workbook has SHA-256
`4880ef975d4b36288cede41c14e22d3a012b7dd0b877f2fd0cddc4bee06fc167`; its recorded
market as-of date is 2026-10-01 and its source update text is 2026-10-02 07:14
Europe/Berlin. The importer matched 88 exact application listings, inserted 65,535
daily price observations, 71 regime snapshots and two corporate actions. Price
quality counts are 65,473 `PASS`, one `PASS_VERIFIED_FALLBACK` and 61
`UNSPECIFIED`.

The numeric regime measures reconcile across 852 populated values with zero
differences at `1e-7` tolerance. Trend and correction states reconcile across 142
labels with zero differences. The one supported but short-history 6146 series has
only one accepted row because three Yahoo `6146.T` rows disagree with the explicit
`TYO:6146` history-provider symbol. The source's `DATA CHECK` regime remains marked
as such; source metrics that cannot be independently recomputed are retained only
with that quality flag.

Ten workbook listings with explicit `READY` identity mappings were added as
canonical security/listing records after checking the authoritative Listings rows
and provider exchange metadata. The ten active Watchlist companies still without a
canonical listing have unresolved identity or source mappings and remain excluded;
they are not assigned lookalike securities. The held NYSE TSM ADR uses its own
NYSE listing and Yahoo `TSM` series. The separate TPE ordinary share remains
distinct and is never substituted. The held standalone SPYY ETF uses its exact ETR
listing and Yahoo `SPYY.DE` series. No ADR ratio is inferred.

The provider load supplies fresh quotes and daily history beginning in October
2016 for all 84 reviewed active/held listing identities. The usable range starts
on the first provider observation for each listing; it is not backfilled across
market holidays or earlier gaps. The database contains about 2,600 dated records
per mapped EUR currency cross, beginning in October 2016 for AUD, CAD, CHF, DKK,
GBP, JPY, SEK and USD. The earlier direct `TWDEUR=X` history request returned only
one dated bar. In the Milestone 6.10 recovery, Yahoo's exact reciprocal
`EURTWD=X` series returned dated TWD-per-EUR source values from October 2016
through 2026-10-09. The adapter now inverts that series only for the reviewed
canonical `TWD/EUR` pair, after validating the provider's returned symbol, TWD
quote currency and `CURRENCY` instrument type. The source symbol, source
orientation, raw response and normalizer version remain recorded; no FX value is
inferred from a security price or assumed equal across currencies. The canonical
series has 2,607 current observations (2,611 including superseded values). An
unchanged replay of the ten-year reciprocal request inserted zero duplicates. A reconciliation snapshot is stored in
[`reconciliation/provider-market-data-2026-10-05.json`](reconciliation/provider-market-data-2026-10-05.json).
The accepted provider ingestion receipt, including exact symbols and row counts,
is stored in
[`reconciliation/provider-ingestion-2026-10-05.json`](reconciliation/provider-ingestion-2026-10-05.json).
At the report date, 21/21 Portfolio companies and 61/71 Watchlist companies have
an exact canonical listing and provider series (82/92 active companies overall).
All 22 held positions have fresh prices from their exact listing identities; the
84 selected active/held listings have provider quote and history coverage. Ten
Watchlist companies remain unresolved and are listed in the report rather than
assigned lookalike tickers. The 22 positions and EUR/USD cash are valued using
fresh exact-listing prices and dated FX: EUR 56,580.48 total, with no position or
cash gaps. The positions contribute EUR 52,226.81 and cash contributes EUR
4,353.67. The portfolio total equals the recomputed component sum exactly at
stored precision.

The provider snapshot retains 856 unverified dividend observations and 22
unverified split observations across the selected listings. Yahoo's price history
is already split-adjusted, so those split events are not applied to prices again.
The stored cash actions remain source facts, not issuer-confirmed corporate-action
records. On the 2026-10-01 workbook comparison date, 71 exact-listing closes
overlap: 67 match within 0.0001 native-currency units, 68 within 0.01 and all 71
within 0.10. The largest difference is 0.07001 (APPF); differences reflect
provider price precision/source variation and are reported rather than rounded
into parity. Workbook-cached FX has no effective timestamp and DKK conversion is
implicit, so there is no legacy FX series against which to claim historical FX
parity.

The full machine-readable workbook import/reconciliation result is stored in
[`reconciliation/market-data-2026-10-05.json`](reconciliation/market-data-2026-10-05.json).

## Listing identity update (2026-10-16)

The ten Watchlist listing gaps recorded in the October 5 market-data snapshot
were reconciled to primary issuer/regulatory evidence and imported as exact
security/listing identities. The active universe now has 92/92 canonical listings
(21 Portfolio and 71 Watchlist). Yahoo listing metadata was checked for matching
provider symbol, exchange, equity type and quote currency; the bounded identity
work did not import any prices, history, corporate actions or FX observations.
Medistim's NOK listing now has an explicit NOK/EUR provider series mapping, but
dated FX must still be ingested before its EUR portfolio valuation is available.
The per-listing sources and exact status are in the
[10F identity reconciliation](reconciliation/issuer-identity-international-filing-coverage-2026-10-16.md).

## Official FX and native-close evaluation (2026-11-15)

Optional `FX_PROVIDER=ECB_REFERENCE` supports exactly USD/EUR and DKK/EUR through
ECB's official daily EXR CSV API, at most 366 inclusive dates per request. Initial
coverage uses two requests; increments overlap three calendar days with stored ECB
history. Original currency-units-per-EUR responses are retained; canonical EUR per
foreign unit is the reciprocal rounded to 14 decimals. UTC midnight encodes a
reference date, not a publication instant; observation time is retrieval. Attribute
the ECB and disclose conversion under its [reuse terms](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html).
These informational reference rates are not execution quotes. Unsupported pairs
and failed responses never fall back to Yahoo.

Optional `MARKET_DATA_PROVIDER=EODHD_DEMO` verifies exact AMZN.US/NASDAQ/USD/common
stock metadata and CIK before bounded history access. It rejects production runtime
or target selection; all other listings remain uncovered. This documented free
test-drive uses no key/account/payment and is not production feed entitlement.
[EOD documentation](https://eodhd.com/financial-apis/api-for-historical-data-and-volumes)
and [private software terms](https://eodhd.com/help/ai-tools) require keeping real
responses, screenshots and derived outputs out of public Git.

Explicit `UNADJUSTED_NATIVE_CLOSE` can support current quantity × native quote ×
dated FX, with currency/unit, quality, freshness and knowledge-cutoff checks. Native
history is separate from split-adjusted analytics, models and IRR. Total-return
close is never substituted; corporate actions do not become transactions. Conflicting
native values remain unavailable. Later ingestion cannot become historical knowledge.
Both provider defaults remain unchanged. Production ECB source selection needs
separate exact scope/recovery approval and existing guards; never relabel a Yahoo
bootstrap checkpoint as ECB. No migration or accepted-data change is included.

### Scheduled portfolio closing prices

The **Holdings closing prices** workflow runs at 17:30 New York time on weekdays,
including US holidays when European holdings may still trade. At 08:17 UTC
Tuesday through Saturday a second run checks the preceding weekday. Both
timers use GitHub Actions. A push to `main` that changes the workflow also
checks the latest completed weekday. The run creation time fixes the target
date for both jobs and for retries.

Set the repository variable `HOLDINGS_CLOSE_ENABLED=true` and the
tracked-market environment variable `HOLDINGS_PORTFOLIO_ID` to the portfolio
UUID. The workflow uses the existing restricted market credentials. The price
job selects the effective holdings at the target close and asks Yahoo for the
positive held listings. A successful close requires a source-linked final
daily price in the listing currency for each expected exchange session. When
the correction-window response omits a final bar, the worker requests that
listing and session alone from the same provider. A quote or a missing daily
bar leaves the close incomplete. The corporate-action
review reports its own outcome. The separate ECB job checks the required
held and cash currency pairs for the target date.

For a missing or late close, open **Holdings closing prices → Run workflow** on
`main` and enter the closed weekday as `YYYY-MM-DD`. Leaving it blank selects
the latest completed New York weekday. The worker accepts dates within its
90-day recovery window. A later run can collect bars that were unavailable
on its first attempt. Previously verified inputs can be reused for the new
cycle without another provider fetch. Check the price and FX job summaries
separately. A paired valuation requires every domain needed by the snapshot.
Disable `HOLDINGS_CLOSE_ENABLED` to pause the workflow.

### Backfill dated exchange closes

Use the historical close importer for a single listing and an inclusive interval
that has already closed. It also works for sold holdings. Preview uses the reviewed
provider identity and the listing's exchange calendar. Every expected session must
have a positive daily close in the correct currency. A missing bar, existing
conflict, provider identity mismatch or split requiring review blocks application.
The import retains the original response and separately validated observations.
An identical replay recognizes the covered days. Existing coverage, current quotes,
dividends and holdings are outside the write set.

```sh
python -m portfolio_api.historical_close_backfill --listing "$venue_ticker" \
  --start-date "$first_session" --end-date "$last_session"
python -m portfolio_api.historical_close_backfill --listing "$venue_ticker" \
  --start-date "$first_session" --end-date "$last_session" --apply-reviewed "$review_sha256"
```

Set the listing and the exact missing interval from the private coverage report.
The digest binds the reviewed listing, interval and native closes. A changed close
requires a fresh preview. For a single missing Xetra SPYY session, use
`ETR:SPYY` and set both dates to that session. Run against the guarded database
target and independently verify the receipt and every session after application.

The reviewed historical ETF catalog includes Xetra `ETR:XEON` in EUR
(ISIN LU0290358497) and the historical NYSE Arca `ARCX:SGOV` in USD
(ISIN US46436E7186). Their security IDs derive from the ISIN, and their listing
IDs also include venue and ticker. The SGOV symbol continued trading on NYSE
from February 23, 2026. Yahoo reports the current venue in its metadata. This
historical Arca mapping ends with its last Arca session on February 20.
[Deutsche Börse fund identity](https://live.deutsche-boerse.com/en/etf/xtrackers-ii-eur-overnight-rate-swap-ucits-etf-1c?mic=XETR)
· [SEC fund identifier](https://www.sec.gov/Archives/edgar/data/1547950/000175272423286209/xslFormNPORT-P_X01/primary_doc.xml)
· [Issuer venue transfer notice](https://www.ishares.com/us/literature/press-release/blackrock-exchange-transition-pr-stamped.pdf).

To establish either fund identity before a transaction import, use the same
command with `--identity-only` and omit the dates. Review its listing ID against
the source mapping and apply using the returned digest.

When an existing private ZIP has the original Yahoo responses at
`source/<provider-symbol>.json`, pass `--source-archive "$archive"` to both
commands. Supply its private, durable HTTP(S) location with `--archive-origin`
when available. Preview and application use the same member and archive hashes,
daily metadata and session checks. The receipt records the time the app read the
archive. The original Yahoo retrieval instant and its full query URL can remain
unknown. Keep manifests, archives and portfolio-specific dates outside Git.

#### Run the historical ETF import on protected main

The **Reviewed historical ETF import** workflow runs the historical close importer
in the existing `production-migration` environment. It shares the production
market writer queue. Use a green `main` commit with a separately attested live
schema and record the recovery and writer status before dispatch.

1. Verify the original private ZIP, its two response members and the individual
   review digests from the original ZIP previews. Calculate `expected_source_review`
   as the hexadecimal SHA-256 of the two sorted lowercase review digests joined by
   one newline, without a trailing newline.
2. Dispatch on `main` with the reviewed commit, the rehearsal branch and direct
   compute IDs, the archive and member digests, and `expected_source_review`.
   Leave `apply_review_sha256` empty for the production preview. The runner reads
   the two retained provider responses through a read-only rehearsal connection.
   It revalidates their identities, native closes and trading sessions against
   the production catalog. Only counts and a review digest belong in the summary.
3. Check both intervals and the combined review against the private operator
   records. Repeat the dispatch with the same inputs and the returned
   `apply_review_sha256`. The historical importer recognizes previously covered
   sessions on a replay. Independently read the resulting listing identities,
   session coverage and source batches from the primary branch.
4. With all listing mappings verified, continue the [private Parqet import](portfolio-dashboard.md#updating-the-parqet-activity-source).
   Keep the CSV, mapping and generated SQL packets outside GitHub. Verify the
   resulting revision and activity rows through a separate read before checking
   the authenticated charts.
