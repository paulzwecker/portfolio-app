# Maintaining held issuer research coverage

Run the [read-only inventory](../scripts/research/company-coverage.sql) against
the named portfolio and verified database target. Bind `:portfolio_id` as a
canonical UUID. If a connector has no parameter binding, validate the entire
string as a UUID and replace only that placeholder with the single quoted
UUID literal. The query returns the latest complete snapshot known at the
database clock and one row per positive listing. It returns no quantities,
prices, cash or valuation amounts. Keep the output private.

## Interpret the inventory

- A missing portfolio, no complete snapshot, no positive listings and a
  standalone security are separate scope statuses. For a standalone fund,
  keep its sponsor disclosures, benchmark and dated constituent coverage
  in their fund scope.
- Issuer totals are repeated across its held listings. Model, driver and
  provider consensus count only the exact listing. The same issuer's ADR
  and ordinary shares can share consolidated financial evidence while
  keeping EPS, price, currency and share basis separate.
- A zero means the query found no qualifying rows in that storage layer.
  Keep a separate source outcome for checked, not yet published, not
  disclosed, insufficient access and incomparable. A `RECORDED` SEC
  catalog entry indicates database presence. Use the
  [SEC coverage view](reported-fundamentals.md#api-and-company-explorer) to
  validate issuer attribution and reconcile scans and archive status. The
  inventory counts retained primary archive receipts. The archive workflow
  verifies checksums.
- Fundamentals count stored PASS observations, including comparative
  filings. Operating KPI and guidance counts include stored history. The
  application resolves conflicts, amendments, supersession, comparability
  and the selected provider before display. Check Financials and Operating
  KPIs or their read APIs to verify what is visible.
- Research evidence follows exact current model revisions. The evidence
  reader excludes earlier model revisions from its current view. When a
  revision changes, preserve previous citations and recheck the market
  basis, scope and dated fiscal identity before staging for the new model.
  The number of staged rows measures evidence volume.

## Source and coverage targets

| Area                                    | Source and maintained path                                                                                                                                         | Verification                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Annual and interim statements, filings  | [Reviewed SEC filings and Company Facts](reported-fundamentals.md), or issuer financial pages and published statements for issuers outside SEC scope               | Verify consolidated scope, duration and period end, taxonomy, unit, currency, filing and observation dates. Preserve missing tagged facts alongside the original source.                                                                                                                                                                                                                             |
| Operating KPIs and management guidance  | [Issuer KPI catalog](quarterly-kpi-coverage.md), [Booking and Uber pilot](quarterly-kpi-pilot.md) and [quarterly source registration](quarterly-analyst-review.md) | Confirm stable metric, fiscal cadence, basis, units and scope. Record changed definitions and unavailable periods. Use the [observation proposal workflow](company-observation-proposals.md) for canonical definitions, KPI actuals and guidance.                                                                                                                                                    |
| Analyst estimates and outlook revisions | Free original provider pages and issuer outlooks, using the [weekday evidence workflow](scheduled-model-input-evidence.md)                                         | Check publication or snapshot date, period, metric, consensus versus estimate, analyst count where published, units and accounting/share basis. Keep management ranges and provider snapshots separate. Check source access and [retention terms](consensus-estimates.md#free-source-feasibility-2026-10-11) before expanding a feed. Capture a genuine earlier snapshot only from its dated source. |
| Segment, product and geographic mix     | Issuer reporting notes, supplementary financial tables and relevant regulator filings                                                                              | Preserve the complete breakdown and denominator from one coherent disclosure. Document taxonomy changes, units, intersegment eliminations, undisclosed share and whether geography is based on customer location, shipment, billing or another measure.                                                                                                                                              |
| Model thesis and risks                  | Latest verified operating evidence, disclosure or estimate as linked in [Model narratives](model-narrative.md)                                                     | Compare the cited condition with the exact accepted revision, scenario, input, fiscal basis and unit. Retain the source date, contrary evidence and what would reopen the assessment. Record a proposal separately from any accepted decision.                                                                                                                                                       |

Use the same coverage questions across issuers. Three annual periods and
eight discrete quarters are a first-pass window for core reported financials
and model-relevant operating metrics. Extend to comparable earlier periods,
the forward periods covered by estimates or management guidance, and the
issuer's published segment, product and geography breakdowns. Use the issuer's
fiscal calendar and keep any coverage exceptions. Report counts and date
ranges by evidence class and input with source URLs and locators, the tested
financial basis, and the precise reason for each gap.

## Recurring ownership and evidence handoff

The SEC ingestion and archive jobs own mapped documents and canonical SEC
financials. The quarterly KPI worker follows the existing issuer earnings
workflow when enabled. It reuses the tracked catalog, verifies disclosure
bytes and period/source locators, and submits eligible proposals with their
original registration and SHA-256. A skipped job or empty registration
table does not establish a successful issuer check. Verify the actual job
result, registration and proposal receipt. The analyst records omissions
and the owner reviews definitions and observations through the existing
inbox.

The 07:15 Europe/Berlin weekday evidence collector uses the same held
universe and prioritizes the least recently covered sources and inputs.
On each run compare the coverage inventory with the latest disclosures,
sample original links, stage only source-verified rows using the
documented restricted role, and record independent readback and replay.
Keep reviewed canonical, staged on a current model revision, pending
proposal and report-only outcomes explicit. An agent's completion
receipt and a successful database insert are separate from accepted
model or thesis decisions.

The Data & Universe Steward maintains the source and omission inventory
through its [scoped context route](data-universe-read-access.md) and
existing proposal channel. The Thesis Sentinel reviews material changes
and the Model Allocation Steward reviews exposed assumptions, using the
[agent work and receipt workflow](research-agent-operations.md).

Company Explorer currently has an ASML-specific Business mix view. Its
annual geography series uses reviewed issuer data bundled with the web
view. Its quarterly series reads revision-bound evidence with explicit
ASML metrics and source bases. The portfolio exposure profile has a
separate reviewed geographic catalog. Adding issuer evidence does not
publish another issuer's Business mix tab. Use reviewed company-scoped
inputs and a source-aware presentation to extend the view, then verify
the actual app read for both a populated and an unavailable period.
