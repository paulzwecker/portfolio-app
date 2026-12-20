# Portfolio experience

The Portfolio route answers: **What do I own, what is it worth, and how is the
portfolio positioned?** It composes canonical API results; the browser does not
derive market value, portfolio weights, allocation gaps, Expected IRR, rankings
or Execution Pace.

The page structure and interaction rationale are recorded in
[Milestone 11D — Portfolio Experience](design/portfolio-experience-11d.md).

## Information architecture

The eight Portfolio tabs share a horizontally scrollable row on narrow screens.
Selecting a tab brings it into view. Chart selections, table filters and scroll
positions persist in the browser tab when returning from another Portfolio view
or a detail page.

1. **Overview** opens at `/portfolio/overview`. The app hub lives at `/` and
   the public product tour at `/portfolio`. Both forward existing links with
   an explicit portfolio selection to the protected overview. The allocation card shows
   the latest portfolio value, position count, three largest security exposures
   and total cash weight. Hover, focus or tap an allocation segment to see its
   name and value. The card shows valuation time and flags missing inputs.
   Valuation details retain snapshot, price and FX timestamps. The full
   allocation view shows accepted target gaps.
   On phones a count under the allocation chart links to open Agent Proposals.
   Desktop keeps the individual shortcuts. On phones the full excerpt and
   rationale scroll with the page above the chat input.
   All nine performance periods fit on one row, with 1W and 1M on phones.
   The revenue-by-country and primary-business charts use the marked value of positive
   holdings in the portfolio currency. Cash is excluded. Each country receives
   the holding value multiplied by its share of issuer-reported annual revenue.
   Billing, ship-to and other attribution bases appear with the filing and fiscal
   year-end in the slice detail. Regional totals, incomparable disclosures and
   securities without look-through contribute to **Country unallocated**.
   The primary-business chart assigns each company to one category.
   Selecting a slice shows its holdings, weights and sources. Coverage uses the
   full value of priced holdings, including unclassified positions. The page also
   identifies positions missing a valuation. The current-view API uses reviewed
   issuer profiles in `exposure_geographies.json` and `exposure_technologies.json`.
   New filings and new company classifications require a catalog review.
   The Revenue by product card marks planned coverage while the product and
   service disclosures are being sourced and reviewed.
2. **Holdings** presents every accepted snapshot position with exact listing ID,
   ticker, venue, listing currency, quantity, latest price, base-currency market
   value, current weight and company target/gap where the API supplies them.
   Column headers sort and filter the displayed listings. Numeric filters show
   the observed distribution, date filters accept calendar bounds, and text or
   category filters match names or selected values. Filters combine across
   columns and can include, hide or isolate missing values. The Columns button
   saves the visible columns in this browser. The mobile summary shows the
   security, market value and weight. **Full table** opens the selectable columns.
   Cash is shown by original currency.
   Held models and their types are included in this table. A model link opens
   the company's Valuation workspace with the exact listing and model selected.
   Available columns include modeled fair value, upside, enterprise and equity
   IRR, scenario probabilities, Year 1 revenue growth and terminal growth.
   Model-dependent cells come from accepted revision inputs and current API
   calculations. Where a listing has multiple models, choose one in its row
   to show its metrics. Missing or inapplicable assumptions stay unavailable.
   Older Portfolio Models links open Holdings.
3. **Allocation** uses the holdings table controls to sort and filter current
   weights, accepted targets, signed gaps, allocation signals and company
   scores. Search by company or ticker and open the company drawer for its
   evidence and held models. A positive gap means the current weight is below
   target. Select the gap to open the underlying decision context.
   A zero target remains distinct from an absent
   target. A higher Structural Risk score represents more risk. The second
   section shows standalone securities and a total cash row. Expand it to see
   currency balances and the gap to the total strategic cash target.
   **Opportunities** compares Portfolio and Watchlist rank cohorts by valuation
   method. **Execution** shows the agent's recommended pace against the
   calculator, the current and target weights, blockers and cited evidence.
   At narrow widths, the recommendation includes current and target weights.
   **Review now** starts the scoped review and enrolls the portfolio for input
   changes. Overview shows the five highest-urgency actionable equity
   recommendations when they are current. See [execution pace](execution-pace.md).
   `/decisions` and its Opportunity and Execution hashes open these
   views. The holding-level `/portfolio/{id}/decisions` evidence page remains
   available from Allocation and company links.
4. **Performance** lives in Portfolio Overview. The `#portfolio-performance`
   link opens the chart in that tab. The interactive chart supports date inspection
   by touch, pointer and keyboard. Gain / loss, Return, Value and Drawdown have
   independent observation dates and units. Week and Month are trailing 7- and
   30-calendar-day windows. MTD and YTD start on the first day of the current
   month and year, and 1Y, 2Y, 3Y and 5Y use calendar-year lookbacks. All shows
   the available history. A selected window rebases linked returns to 0% on
   the verified day immediately before it. Missing opening values and
   unlinked estimates limit return coverage. A drawdown uses the prior historical
   peak even when that peak lies before the window. The headline identifies the
   deepest observed point inside the window.
   - Security gains in EUR include net buys, sales, dividends and trade costs.
     Closed positions retain realized gains. The chart discloses excluded
     securities and open dividend reviews. Security-gain drawdown is the fall in
     cumulative gains from their running peak in EUR. Reports with reconciled
     purchase costs can also show security gain divided by cumulative EUR
     purchases including fees. Reports with dated market marks can show the
     market value of covered securities, excluding cash and uncovered positions.
     Where consecutive values and dated trades reconcile, the covered securities
     also have a linked return and percentage drawdown. Their daily return uses
     the change in security gain divided by prior market value plus gross buys,
     with purchases at the start of the day and sales and dividends at the end.
   - Total account value includes securities and cash. Complete dated
     snapshots with eligible prices and FX can supply isolated marks. The
     separately dated current valuation is shown under Value when complete.
   - Account gain in EUR subtracts net external contributions since the opening
     value. Account return compounds daily returns with deposits and withdrawals
     treated as end-of-day flows. Percentage drawdown measures the linked return
     index against its running peak. These series require sourced cash-flow
     and valuation coverage. Missing marks appear as gaps.
   - The read-only endpoint is `GET /portfolios/{id}/gain-history`. It returns
     transaction-derived securities history when available, alongside historical
     account marks. Use `?securities_basis=published` to read the archive. Existing
     securities reports use a common split basis for trades and
     dividend-unadjusted closes and a seven-calendar-day carry for closes and FX.
     Publication retains the source identity, reconciled quantities and reviewed
     per-listing cutoff gains. Prior reports remain available for recovery.

5. **Risk** shows portfolio and benchmark returns, optional holding points,
   current concentration, event exposure and the existing shared-exposure review. See the
   [risk measurement basis](#risk-and-return).
6. **Confirm holdings** starts from the latest complete snapshot and lets the
   investor verify or edit exact listing quantities and cash by currency.
   The form accepts a decimal point or comma, allows new listings and cash
   currencies, and treats zero as a closed position. Saving appends a dated
   confirmation to the reviewed snapshot. A concurrent change prompts a fresh
   review. An identical retry returns the saved confirmation. For individual
   purchases, sales, dividends and cash movements use [Transactions](portfolio-ledger.md#capture-a-broker-transaction).
7. **Review** brings together the earnings inbox and eligible drafts, open
   research work, recent evidence triggers and pending proposals for current
   holdings. **Needs review** surfaces documented decision impact first. An
   available comparable impact appears on the card. **Recent changes** shows
   completed reviews from the same sources. Filter both views by a current
   holding. Cards link to the specific listing, task or proposal in its existing
   reviewer. Portfolio risk proposals use the selected portfolio. Under **Run a
   check**, the holding
   selector can scan stored source changes for that company or check an eligible
   listing for a new earnings release. Earnings checks can save a draft for
   review. Analyze current price runs for a supported accepted model of the exact
   listing. Choose the model when more than one is eligible. The saved analysis
   opens in the model's Valuation workspace. SEC refresh actions appear when
   that company is eligible and the existing worker can execute requests.
   Review portfolio exposures runs for the selected portfolio and opens the
   saved analysis in Risk. Proposal decisions stay in their corresponding reviewer.

## Investment strategy

Open **Portfolio → Strategy** to start a blank document, review the growth
example or edit the current version. Set a horizon in years and a required
annual return in percentage points (15 means 15% p.a.). The optional maximum
position is a percentage of the portfolio, greater than zero and at most 100.
It is guidance for research and review. Leaving it blank sets no limit.

**Write** opens a block editor. Type `/` for headings, lists and tables.
**Markdown** edits the source directly. **Import** reads a UTF-8 Markdown
file locally and asks before replacing draft text. **Preview** shows the
published layout. The visual editor normalizes formatting when edited.
Use source mode for syntax outside the supported block set. The document
supports up to 24,000 characters. Raw HTML and embedded media are excluded
from the published view. Drafts are scoped to this portfolio in this browser
tab and can be resumed after reload while session storage is available.
Use **Discard draft** to remove a draft. Publishing requires a reason.

### Working with the strategy agent

Use **Discussion** beside the document, or switch between **Document**,
**Discussion** and **Versions** on mobile. **Ask** only discusses the text.
**Suggest edits** shows exact changes before you select and apply them.
A follow-up can refer to pending suggestions. A new set replaces pending
suggestions. Editing the text or parameters invalidates earlier suggestions.
Only the reviewer can change parameters or publish the strategy.

The tab keeps up to 20 draft snapshots and 20 exchanges per portfolio.
Typing creates a checkpoint after a pause. Applying edits creates an agent
checkpoint. Restoring text and parameters adds a checkpoint and leaves
the publication reason alone. Publish or discard clears this working history.
Publication includes accepted before and after excerpts, even for later
revisions or reversals. The version picker shows these separately from the
net text changes since the previous publication. Discussion messages and
rejected suggestions are excluded from published history.

The reviewer-only POST to `/v1/portfolios/{portfolio_id}/strategy/discuss`
sends the question, current Markdown and parameters, pending suggestions
and up to eight recent exchanges to the configured earnings agent provider.
There is no background request. The API checks the published base before
and after the call. The browser checks the draft version and exact excerpts.
When the agent is unavailable the document and local versions still work.

Accepted edits are reviewer-supplied annotations. The server does not attest to authorship.
The API stores them under `_agent_edits` in the revision JSON, removes them
from mandate rules in all responses and exposes them separately by version
in reviewer history. Once annotated revisions exist, keep a compatible
API reader for rollback. No database migration or historical backfill is required.

### Published versions

New revisions store `rules.markdown`, `horizon_years`, `annual_return_pct`
and optional `max_position_pct` in the existing rules JSON. Older versions
retain their seven fields. Editing one prefills an editable document from
those fields. Historical rows stay intact. The strategy document lives in
**Portfolio → Strategy**. Universe, Pipeline, Company, Allocation and Review
omit the repeated summary. Review history still links to the applicable version.
Use **Discussion → Translate to English** to propose a translation of the
active draft. Review each change before applying it. The same tools are
available for [company and assessment documents](investment-thesis.md#editing-research-documents).

Deploy the compatible API before the web editor and keep
both readers compatible with both formats once a document is published.
To correct a published document, publish a new revision.

Publication leaves model inputs, lifecycle, ranking, scores, targets and holdings
unchanged. Automated screening and capital prioritization remain separate work.

The reviewer reads and appends revisions at `/v1/portfolios/{portfolio_id}/strategy`.
Supply the last seen `base_version`, starting at zero. The server serializes
publication per portfolio. A stale write returns 409. CompanyAgentContextV1
includes only the strategy known at the requested cutoff for a resolved
portfolio. Data Universe credentials receive no mandate.

The workspace sends the active version and rules to the review agent, excluding
reviewer identity and publication reason. If the strategy changes during review,
reload before continuing. Proposals and retain decisions require an explanation
of how the rule applies. Change Feed links to that version. A proposal from the
workspace keeps the submission version in its detail even after later edits.
Earlier reviews and portfolio-independent release drafts carry no inferred rules.

Migration `8313a0c6d9e2` adds an empty `investment_mandates` table after
`72f08a4d39cb`. The manual migration uses the mandate preflight and checks the
prior inventory. Deployment requires separate authorization and verified schema
attestation. A downgrade refuses to drop recorded versions.

## Risk and return

`GET /v1/portfolios/{id}/risk?window=1Y` calculates historical statistics for a EUR
portfolio on read. It uses 26, 52 or 156 completed Friday-to-Friday intervals.
The portfolio series uses the linked cash-flow-adjusted account returns. **SPYY
fund** uses the canonical EUR Xetra ETF listing. The **SPYY shadow portfolio**
in Overview uses recorded cash flows and trades. Each other positive holding is eligible
by exact listing. Listing returns use clean, source-linked Yahoo total-return
closes and the same dated ECB EUR conversion policy as the account. At an exchange
holiday, the endpoint uses the last scheduled local session for that week.
Conflicting, missing or incompatible required closes leave gaps. If a recorded
corporate action makes different source batches incomparable, the interval is
omitted. A holding that is also the benchmark appears once in the comparison.

The chart compounds weekly returns to a 52-week annualized return and annualizes
sample volatility by the square root of 52. The account and SPYY use their common
weeks when both have enough coverage. Holdings compare with SPYY on the weeks
available for that listing. The comparison shows shared weeks when both series
are plotted on that basis. Each point reports its observed weeks and dates. A
point requires at least 80% of the requested intervals. Beta uses the covariance
of weekly returns divided by SPYY's variance on matched weeks. Annualized alpha
uses weekly excess return over €STR after subtracting beta times SPYY's weekly
excess return. Sharpe uses the mean and sample volatility of weekly excess returns.

Risk-sensitive metrics use the official [ECB compounded €STR index](https://data.ecb.europa.eu/data/datasets/EST/EST.B.EU000A2QQF08.CI)
at the TARGET dates applicable to the weekly anchors. The API caches a bounded
public index read for ten minutes. An unavailable index or incomplete index
coverage leaves Sharpe and alpha unavailable for affected series. This read uses
the existing portfolio, activity and market data. The figures refresh on read.

Concentration groups current company positions and includes standalone securities.
The largest five weights use total account value, including cash, as the denominator.
Shared exposures show source-backed common business dependencies separately.

Event exposure matches entered keywords, including regular singular and plural
forms, against current accepted risk findings and saved exposure theme names
for the selected portfolio. Suggested topics come from those sources. The
search stays in the browser. Company findings include the current held weight when available.
Saved themes include the recorded valuation date and theme weight. Weights
describe the linked holdings. Event-specific price impact remains unassessed,
and a search with no matching evidence leaves exposure unknown. New findings
can appear after acceptance through the existing risk review workflow.

## Performance publication and calculation

### Account history from a complete activity export

The latest accepted private Parqet export supplies all account activity through
its declared last complete booking day. The import retains the original bytes,
the listing-map digest and the source row number for each activity. A repeat
import of the same source, map and cutoff reuses the accepted version. Distinct
rows with identical amounts and dates remain distinct. A corrected export
creates a new version while retaining the previous one for inspection.

Transaction history shows the same effective rows as the charts and retains each
row's source reference. A reviewed correction preserves the original export row.
Approving a new booking after the import can correct an earlier date. The next
complete export can absorb that booking without counting it twice.

The dashboard reconstructs shares and cash from the original dated activities
and subsequent journal bookings. For EUR-reported exports, its opening cash
comes from the exported account history. Broker confirmations of individual
currency balances remain available for reconciliation. Source-backed splits
preserve the units held on each date. Valuations use the applicable exchange
close and the dated ECB rate for each listing currency.

| Chart       | Calculation                                                                                                                                                                                                                 |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Value       | Market value of the shares held that day plus cash. A second line tracks cumulative deposits less withdrawals.                                                                                                              |
| Gain / loss | Account value less net contributed capital. Sales, fees, taxes, income and interest affect the underlying cash balance.                                                                                                     |
| Return      | Since-inception time-weighted return. Each daily factor divides closing value plus external withdrawals by previous closing value plus external deposits. Trades within the account move value between securities and cash. |
| Drawdown    | The percentage decline of the time-weighted return index from its running peak.                                                                                                                                             |
| Dividends   | Net booked dividends grouped by the displayed period. Original booking precision is retained through aggregation.                                                                                                           |

An unpriced holding leaves a gap for the dates it was held. Cash flows that
occur across gaps can prevent a since-inception return from being established,
even on a later date with complete prices. The dashboard identifies gaps and
discloses quantity differences against a confirmed snapshot. A comparison with
Parqet uses the same date, quote cutoff, cash scope and **TTWROR** selection.
The performance cards summarize the selected period. Time-weighted return
shows the measured dates. The web display shows annualized internal rate of
return (IZF) once the available interval spans at least one year. It uses the
dated external cash flows and the ending account value.
Maximum drawdown captures the largest observed peak-to-trough decline in the
period. Total dividends sums net cash dividends in the selected period.

For EUR portfolios with recorded securities activity, Home and Portfolio reconstruct
the securities charts on each read. Buys, sales, net dividends and share splits come
from the current transaction journal, including corrections. Prices come from
source-linked daily closes in the listing currency. The calculation translates
settled cash and market values to EUR using dated ECB rates. It carries quantities
between bookings and keeps realized gains after exit. Missing session prices leave
gaps. A return can bridge a gap when the journal shows no intervening settlement.
The chart identifies quantity differences against the latest complete holdings
confirmation. Published history remains available for comparison and for portfolios
whose transactions have not been migrated.

Each append to `portfolio_gain_histories` carries the portfolio ID and the
original dated security gain series. Two optional private objects extend that
same report. The API computes returns on read. A publication should contain the
source inputs and should preserve the previous report for recovery.

- `security_capital_history` uses methodology `covered-securities-eur-purchases-v1`,
  a reviewed `source_ref`, `gain_points_sha256` from `gain_points_digest`, and dated
  `marks` with `day`, `covered_market_value` and `cumulative_purchases`. The two
  EUR amounts cover the same securities as the original gain series. Purchases
  include fees and accumulate across sales and reinvestment. Verify ending
  positions and replay the daily gains against the published series before
  attaching a capital history. `apply_security_capital` validates the binding.
- The covered-securities return index starts at the first positive reviewed
  closing value. For each succeeding day it divides the change in security gains
  by the previous covered market value plus that day's gross purchases. This
  approximates the timing of purchases at the opening and payouts at the close.
  Compounding those daily returns gives the cumulative return. Drawdown divides
  that index by its highest observed level and subtracts one. A sale transfers
  value out of the securities sleeve. Missing inputs or an unexplained negative
  payout beyond cent rounding break the chain. Gain divided by cumulative gross
  purchases is a separate, unannualized return on purchases.
- `account_history` uses methodology `whole-account-eur-eod-v1`, a reviewed
  `source_ref`, and dated `marks` with `day`, `closing_nav` (including cash) and
  `net_external_flow`. Enter a zero flow only after reconciling that day. Both
  fields accept a decimal string in EUR or null. The first closing NAV sets the
  opening baseline. A missing mark on a confirmed zero-flow day can be bridged at
  the next observed value. A missing date, unknown transfer amount or transfer at
  an unvalued boundary prevents calculation of the since-opening return.
  Independently valued holdings snapshots supply dated account values only.

### SPYY shadow benchmark

Choose **Compare with SPYY** in Portfolio performance. The same selection adds
the shadow portfolio to the four KPI cards and all five charts. The benchmark
replays the active EUR activity export and subsequent recorded bookings on each
read. Its external deposits and withdrawals use the same dated EUR cash flows
as the account. Both returns use the same time-weighted convention and opening
date for the selected period. SPYY accumulates income inside the fund, so it
contributes no separate cash dividends to the shadow account.

The simulation trades fractional SPYY shares at the verified Xetra EUR close.
Trades booked on exchange holidays and weekends move to the next Xetra session.
A purchase spends the smaller of the original EUR cash outlay and the shadow
cash available at execution. The original outlay includes booked transaction
costs. The simulation assumes no separate ETF commission. A cash cap leaves a
visible shortfall. Matching actual sales use FIFO lots. Each sale redeems the
same fraction of the remaining corresponding ETF lot, and its own proceeds
stay in the shadow cash balance.

Deposits enter before trading and withdrawals settle after trading. If cash is
insufficient for a withdrawal, the simulation reports a separate ETF sale for
the shortfall at that session's close. It reduces all open ETF lots by the same
proportion. An unfunded withdrawal, an unresolved lot or a required execution
with no verified close interrupts the comparison from that date. A missing
valuation alone leaves a chart gap. The benchmark is a read-only simulation.

### Rebuilding an extended securities history

Reconstruct the proposed series offline from one complete EUR-reporting broker
activity export, the reference market ZIP archive and the existing publication.
Use a broker statement through the new cutoff to independently reconcile the
per-listing closing shares and net EUR gains (including realized gains on exits).
The statement supplies the review cutoff even when the last trade was earlier.

From `apps/api` run:

```sh
uv run python -m portfolio_api.rebuild_securities_history \
  --broker "$BROKER_EXPORT" --archive "$MARKET_ZIP" --review "$STATEMENT_REVIEW" \
  --previous "$PRIOR_REPORT" --output "$PRIVATE_CANDIDATE"
```

The statement review is a private JSON object. The following example illustrates
its fields. Use the actual broker ISIN, exact provider listing and native quote
unit for each covered instrument. Include sold positions with zero ending shares.
For open positions specify the last verified closing session and the reference FX
date for each held foreign currency. The reviewed exclusion map associates broker
identifiers with the exclusions in the published history.

```json
{
  "portfolio_id": "00000000-0000-4000-8000-000000000001",
  "through": "2026-01-02",
  "statement_ref": "private:ending-statement-and-return-reconciliation",
  "positions": {
    "example-identifier": {
      "symbol": "EXAMPLE.L",
      "quote_unit": "GBp",
      "shares": "2",
      "gain_eur": "3.00",
      "last_close": "2026-01-02"
    }
  },
  "excluded": {},
  "provisional": [],
  "last_fx": { "GBP": "2026-01-02" },
  "supplemental_dividends": []
}
```

The broker CSV uses semicolon-separated `date` (DD.MM.YYYY), `time`, `identifier`,
`type`, `shares`, `amount`, `tax`, `fee` and reporting `currency`. The archive
uses `daily_prices.csv` (ISIN, symbol, quote unit and dividend-unadjusted
reference close), `daily_fx.csv` (foreign units per EUR) and `corporate_actions.csv`
(dated split ratios). Optional `supplemental_dividends` require an ISIN, day,
net EUR amount (`net_eur`) and an independently reviewed `source_ref`. The input
file hashes travel with the candidate. Deposits, withdrawals and cash interest
are outside this securities calculation. Source-free days can carry the last
eligible reference price and FX for up to seven calendar days under the
retrospective gain methodology. The original acquisition and split dates, trade
charges, pence conversion, terminal checks and full overlap are verified before
writing a candidate into a new private file. The next step previews that file
against the latest database publication.

### Publishing reconciled inputs

Use a private report containing the portfolio ID, original gain series and scope,
plus at least one of the source objects above. First reconcile quantities,
per-listing gains and external cash flows, as applicable, to the broker sources.
Preview the file on the target using the project's configured read-only connection.
From `apps/api` run:

```sh
uv run python -m portfolio_api.performance_publication --report "$PRIVATE_REPORT" --portfolio-id "$PORTFOLIO_ID"
```

The preview prints only hashes, dates and counts of usable chart points. With the
same verified target, apply the reviewed digest using the existing database write
target settings and the `portfolio_performance_publication` import operation:

```sh
uv run python -m portfolio_api.performance_publication --report "$PRIVATE_REPORT" --portfolio-id "$PORTFOLIO_ID" --apply --expected-sha256 "$REPORT_SHA256"
```

Apply checks the latest version under a portfolio-scoped transaction lock. A
matching replay returns `already_published`. A changed preview requires a fresh
review. Each append retains earlier versions, sibling histories and populated
source marks. An extension requires a dated covered market value and cumulative
purchases for each new non-null gain. Every overlapping day and gain must match. An old file can supply previously missing marks without
truncating subsequent gains. Review the four security metric counts and inspect
the gain-history endpoint after committing. Keep private source files outside Git.

### Closing values of the last confirmed holdings

The existing holdings-close workflow passes its GitHub run ID to the price and
FX jobs. A completed domain records the frozen snapshot, market date, knowledge
time and IDs of its qualifying public observations in the private ingestion
ledger. An independent corporate-action review can leave a price job partial
while its completed price domain supplies closes. Missing inputs retain a reason
in the worker summary. Replaying a ready receipt for the same run and snapshot
reuses it.

The private history response pairs the required domains from the same run, date
and snapshot. EUR-only holdings need only the price domain. The recorded
quantities and cash are repriced from the identified close and FX observations.
`confirmed_holdings_value` and `holdings_confirmed_day` expose this indicative
series in Value. Account gain, return and drawdown require reconciled account
inputs. The New York close determines the valuation day. Reviewed venue closures
can use the preceding session's mark. An intervening split requires a new
holdings confirmation. Operator logs show domain outcomes and omit the private
holdings and amounts.

### Estimated account performance

In Portfolio Overview, choose **Estimated account** in Gain / loss, Return, Value
or Drawdown to follow the account between statements. The estimate starts with
confirmed quantities and currency balances and applies the current version of
saved bookings on their booking dates. Days without entries carry balances
forward. Deposits and withdrawals change invested capital. Gains and percentage
returns exclude their external cash flows, while trades, dividends, fees and
taxes affect the account through their recorded quantities and cash amounts.
A corrected booking can therefore change an earlier estimate.

Each estimate shows its starting date. A later confirmation can continue the
series when the reconstructed balances match. An unexplained balance change
starts a new interval. Missing prices, exchange rates or an ambiguous booking
can leave a gap. The statement-reconciled account series remains available
under its own chart selection.

The scheduled collector prices the listings and currencies in the confirmed
holdings. If a booking introduces a new listing or currency, the estimate can
also use an eligible close or FX rate already collected for it. To include a
new holding in the regular collection, confirm the updated holdings and cash.

## Source and missing-data behavior

The dashboard consumes `GET /portfolios/{id}/overview`,
`GET /universe/ranking-summary`, `GET /universe/execution-pace-summary`,
`GET /universe/score-summary`, `GET /universe/estimate-momentum-summary`, and
`GET /universe/model-output-summary`. The API supplies portfolio valuation and
allocation values and retains point-in-time rank and Execution Pace inputs.
Current model outputs are shown separately from the historical rank snapshot.
When several model outputs exist, each is disclosed separately; the UI does not
choose or blend one.

Holdings rows start with accepted snapshot positions and join price and
valuation context by exact listing ID. If identity or valuation context is
missing, the recorded quantity/listing remains visible while price, value and
weight stay unavailable. The composition bars display API-provided weights as
received and are not normalized or summed in the browser. Currency exposure is
shown as the original cash balance and its API-provided base-currency mark.

Unavailable values remain text states such as `No run`, `No model`, `Not
assessed`, `No mapping`, `Review`, or `Unavailable`. Risk remains its own score
dimension, where a higher score means more risk. Estimate Momentum availability,
freshness and confidence remain distinct.

The Attention Center is a read-only query across immutable model, estimate,
price, filing, ranking and Execution Pace records. It uses conservative
domain-specific comparisons, preserves source and effective/recorded times, and
does not create a second event store. See [Attention Center](attention-center.md)
for thresholds and coverage limits.

## Current product limits

- Company concentration is shown through current company weights; sector,
  geography, factor and look-through exposure are not calculated because those
  canonical classifications are not complete.
- There is no order-sizing or trade recommendation. Execution Pace is shown with
  current/target context but never changes holdings or strategic targets.
- Current mark-to-market uses the latest accepted holdings quantities with fresh
  exact-listing prices and dated FX at the valuation cutoff. The dashboard shows
  positions-as-of, market-session dates, exact quote/FX timestamps, non-synchronous
  marks and holdings age separately. A complete accepted snapshot remains current
  until superseded, with eligible transactions applied at the cutoff. Age alone
  never requires reconfirmation. Missing or partial holdings still block decisions.
  Partial valuations keep aggregate totals, weights and gaps null.
- The overview flags one missing strategic target per company with a positive
  current position, regardless of research lifecycle. Use projected positions
  after bookings. An explicit zero is a decision. Standalone funds, cash and
  companies without a current holding do not require a company target here.
  The dashboard assigns no default weight. Query the current canonical target
  revision to identify gaps. Historical gap lists describe their dated population.
  Analytical runs remain append-only and are enabled only
  after the holdings baseline and current valuation pass structural checks.
- Portfolio Rank and Execution Pace run actions are explicitly gated while the
  holdings confirmation is not fresh or the valuation is incomplete. The UI
  explains the blocker; it does not silently create a run or modify holdings,
  target weights, lifecycle or model assumptions.
- Cash-flow-adjusted historical returns require a verified opening valuation,
  successive account marks and dated net external flows. When that history is
  incomplete, available security gains and individual account values can still
  be inspected in their own modes.
- The page shows the latest recorded runs and revisions supplied by the
  canonical domains; it does not infer missing historical state.

### Historical transaction chart inputs

The transaction view replays the effective journal on each read. A new or corrected
booking changes history from its effective day. Confirmed holdings are a separate
reconciliation point. Account value includes cash and requires dated account evidence.

For each nonzero position the replay uses its exact listing's expected closing
session from the pinned exchange-calendars package. A closed exchange can reuse
the preceding session's source-backed price while another venue trades. An unknown
venue requires a same-date observation. Missing expected closes, contradictory
closure bars and intervening splits leave gaps. FX independently uses the ECB
publication calendar (working days except TARGET closing days). Both calendars
apply to retrospective charts. Scheduled collection and its receipts use their
existing point-in-time rules. [Exchange calendars](https://pypi.org/project/exchange-calendars/) · [ECB reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html)

The return index can bridge an unvalued interval with unchanged holdings and no
cash settlements. A missing valuation at a cash settlement breaks the chain.
Dividends use net settled journal cash translated on its booking date, including
on days with a missing security valuation. The column chart groups the selected
observations monthly through YTD, quarterly for 1Y and annually for longer windows.
Open dividend reviews indicate incomplete income coverage.

The main Value chart uses a common date and EUR scale for covered securities and
the account including cash. A dated account valuation takes priority. Where only
an anchored account estimate exists, the chart labels it as estimated and breaks
the line when the anchor changes. A securities observation alone leaves the
account total unavailable. Linked securities returns use the selected window’s
opening baseline and show their full cumulative history under All.

### Updating the Parqet activity source

Run the importer from `apps/api` with the complete activity CSV and a private
JSON array of reviewed listing mappings. Each security entry has `isin`,
`listing_id`, `ticker`, `venue` and `currency`. An explicit null `listing_id`
retains the financial activity and leaves valuation open while the security is held.
Set `THROUGH` to the last complete local booking day covered by the file.

```bash
uv run python -m portfolio_api.parqet_import --csv "$CSV" --mapping "$MAPPING" \
  --portfolio-id "$PORTFOLIO_ID" --through "$THROUGH"
```

Check the source digest, activity counts, added and removed records and unresolved
listing count. Repeat the command with `--apply --expected-sha256 "$REVIEW_SHA256"`
using the preview's `review_sha256`. The guarded transaction appends one revision
with the original bytes and normalized rows. Repeating it returns `already_imported`.
Earlier revisions remain available for point-in-time queries.

For an authorized Neon SQL connector, prepare the same records in a private packet.

```bash
uv run python -m portfolio_api.parqet_import_packet --csv "$CSV" --mapping "$MAPPING" \
  --target "$TARGET_JSON" --through "$THROUGH" --private-output "$PREVIEW_PACKET"
```

The target JSON identifies the independently verified `project_id`, `branch_id`,
`compute_id`, `tenant_id`, `timeline_id`, `database_name`, `schema`, `role_name`
and `portfolio_id`. Include the current `previous_revision`, `previous_export_id`
and `previous_source_sha256`. For an empty import history these are 0, null and null.
Use the packet as the arguments to Neon's `run_sql_transaction`.
After reviewing its receipt, generate a fresh private output file with
`--expected-sha256 "$REVIEW_SHA256"` and submit it to the same target.
The transaction checks the target identity, schema, prior receipt, retained bytes
and every normalized record. The packet contains the owner's financial history.
Keep it alongside private operator inputs.
