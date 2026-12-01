# Portfolio experience

The Portfolio route answers: **What do I own, what is it worth, and how is the
portfolio positioned?** It composes canonical API results; the browser does not
derive market value, portfolio weights, allocation gaps, Expected IRR, rankings
or Execution Pace.

The page structure and interaction rationale are recorded in
[Milestone 11D — Portfolio Experience](design/portfolio-experience-11d.md).

## Information architecture

1. **Overview** leads with the canonical current portfolio value, position
   count, cash currencies, largest company exposure, valuation cutoff, holdings
   confirmation age, market/FX dates and important valuation or target gaps.
   The revenue-by-country and technology charts use the marked value of positive
   holdings in the portfolio currency. Cash is excluded. Each country receives
   the holding value multiplied by its share of issuer-reported annual revenue.
   Billing, ship-to and other attribution bases appear with the filing and fiscal
   year-end in the slice detail. Regional totals, incomparable disclosures and
   securities without look-through contribute to **Country unallocated**.
   The technology chart assigns each company to one primary business category.
   Selecting a slice shows its holdings, weights and sources. Coverage uses the
   full value of priced holdings, including unclassified positions. The page also
   identifies positions missing a valuation. The current-view API uses reviewed
   issuer profiles in `exposure_geographies.json` and `exposure_technologies.json`.
   New filings and new company classifications require a catalog review.
2. **Holdings** presents every accepted snapshot position with exact listing ID,
   ticker, venue, listing currency, quantity, latest price, base-currency market
   value, current weight and company target/gap where the API supplies them. The
   table sorts display rows only. Cash remains shown by original currency.
3. **Allocation and exposure** shows API-provided company, standalone-listing
   and cash weights in one composition view, the largest accepted target gaps,
   and source target revision. Portfolio Overview provides the country and
   primary-business breakdowns for invested securities.
4. **Performance** is available on Home Overview, Portfolio Overview and the
   Portfolio Performance tab. The same interactive chart supports date inspection
   by touch, pointer and keyboard. Gain / loss, Return, Value and Drawdown have
   independent observation dates and units. Window controls select dates to
   display. A drawdown uses the prior historical peak even when that peak lies
   before the window, and the headline identifies the deepest observed point
   inside the window.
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
   - The read-only endpoint is `GET /portfolios/{id}/gain-history`. It serves
     the latest private report and historical account marks. Existing
     securities reports use a common split basis for trades and
     dividend-unadjusted closes and a seven-calendar-day carry for closes and FX.
     Publication retains the source identity, reconciled quantities and reviewed
     per-listing cutoff gains. Prior reports remain available for recovery.

5. **Decision context** is provided in the dedicated `/decisions` workspace,
   which compares allocation and targets, separates return comparability
   cohorts, explains recorded Execution Pace, and shows API-supplied cash and
   issuer concentration context. Portfolio continues to own holdings
   confirmation and does not duplicate the comparison workspace.
6. **Confirm holdings** starts from the latest complete snapshot and lets the
   investor verify or edit exact listing quantities and cash by currency.
   The form accepts a decimal point or comma, allows new listings and cash
   currencies, and treats zero as a closed position. Saving appends a dated
   confirmation to the reviewed snapshot. A concurrent change prompts a fresh
   review. An identical retry returns the saved confirmation. For individual
   purchases, sales, dividends and cash movements use [Transactions](portfolio-ledger.md#capture-a-broker-transaction).

## Performance publication and calculation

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
  marks and holdings confirmation age separately. A stale holdings snapshot can be marked for context,
  but Portfolio Rank and Execution Pace remain in data-check/review until holdings
  are reconfirmed. Partial valuations keep aggregate totals, weights and gaps null.
- Missing targets for held Portfolio companies are surfaced as investor decisions.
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
