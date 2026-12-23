# Canonical financial models

Milestone 3A began application-owned inputs and revision history with the 10-year
secular-growth-fade unlevered free-cash-flow DCF. Milestone 3D adds two materially
different workbook-proven methodologies: 10-year owner cash flow and 10-year
residual income. Each has its own relational inputs, projections and calculation
engine; the shared model/revision envelope and normalized output contract provide
the common interface. Google Sheets remains an optional authoring environment via
portable versioned contracts. An opt-in, read-only Sheets inbox discovers those
contracts; PostgreSQL remains canonical for accepted state, and normal application
use does not require Google connectivity.

## Working with a holding’s model

Open **Portfolio → Holdings** to compare held companies and select a specific model.
The company’s **Valuation** view keeps that model and its listing selected across
five sections.

| Section     | Investor task                                                                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Overview    | Compare Bear, Base and Bull fair values on one per-share axis. The dashed marker identifies the dated reference price captured at acceptance when available.                   |
| Assumptions | Inspect the accepted inputs and projection. For editable methods, start a draft, change an input, then preview the valuation before deciding whether to accept a new revision. |
| What-if     | Inspect the sensitivity analysis supported by the selected method.                                                                                                             |
| Reviews     | Inspect dated evidence and any associated proposal for this model and revision.                                                                                                |
| History     | Revisit the accepted revisions for this model.                                                                                                                                 |

A holding can have multiple models with different return definitions. In particular,
Morningstar’s dated reviewed return and its operating DCF are separate choices.
Source-backed methods expose the accepted inputs by source cell. Four operating
profiles support [assumption revisions](#source-aligned-scenario-revisions).
Native editors keep draft changes separate from accepted values.

## Relational model

`financial_models` identifies the company, supported model type, name, model
currency and exact valuation listing. Its `current_revision_id` is a pointer to the
latest accepted revision, not the only stored state.

Each `financial_model_revisions` row stores sequence number, parent/base revision,
optional external revision identity, actor, source, rationale, effective and
recorded timestamps. Portable imports also store a SHA-256 contract digest for safe
exact retries. Revision inputs and their calculated state are separate:

- `dcf_model_assumptions`: base-year operating values, net cash/debt and diluted
  shares;
- `dcf_scenario_assumptions`: exactly Bear, Base and Bull probabilities, terminal
  assumptions and scenario rationale;
- `dcf_year_assumptions`: editable operating drivers and discount rates for years
  1–5 of each scenario;
- `owner_cash_flow_assumptions`, `owner_cash_flow_scenarios`,
  `owner_cash_flow_year_assumptions` and `owner_cash_flow_projections`: separate
  base, scenario, ten-year annual drivers and method-derived projections;
- `residual_income_assumptions`, `residual_income_scenarios` and
  `residual_income_projections`: separate opening book-value/payout inputs,
  scenario return assumptions and the derived ten-year book-value/residual-income
  path;
- `dcf_projections`: deterministic derived rows for years 1–10, with detailed
  operating lines only for years 1–5;
- `financial_model_outputs`: normalized scenario fair values, weighted value,
  price-dependent return outputs, currency and availability/freshness state.

Amounts and ratios use exact decimal database/API values. The API accepts decimal
strings and rejects binary floating-point inputs. A revision request names the
current base revision. The transaction locks the model, rejects stale bases with
HTTP 409, calculates all projections and outputs, persists the entire accepted
revision and advances the current pointer atomically. The database/service layer
rejects updates or deletes to accepted revisions and their children. Corrections
are new revisions; previous values remain inspectable.

## Independent models per company

A company can own DCF, owner-cash-flow and residual-income models simultaneously.
Canonical model identity includes company, exact valuation listing and model type.
Each model owns its revision ancestry, typed assumptions, source evidence, native
outputs and return definition. Company Valuation selects the exact model/listing
for its summary, history and editor. Overview requires an unambiguous output.

Published source revision IDs are scoped to the canonical model. Distinct methods
can share an agent revision label while changed content within one model conflicts.
Company-level valuation synthesis or decision-model selection requires an explicit
versioned economic contract and owner review. Existing ranking and execution
ambiguity checks remain in force. See [decision 002](architecture/decisions/002-independent-company-models.md).

## Supported method and workbook reference

The currently implemented archetypes and representative workbook references are:

| Model type                 | Representative tab | Methodology                                                  | Fixture currency |
| -------------------------- | ------------------ | ------------------------------------------------------------ | ---------------- |
| `UFCF_DCF_10Y_FADE`        | `P-GOOGL`          | Unlevered free-cash-flow DCF with secular growth fade        | USD              |
| `OWNER_CASH_FLOW_10Y`      | `W-TOST`           | Owner cash flow, ten-year forecast and Gordon terminal value | USD              |
| `RESIDUAL_INCOME_10Y_FADE` | `W-HDFC`           | Book value plus residual income with mature-ROE fade         | INR              |

The following population describes historical local-database imports. Current
production coverage is recorded in [the canonical baseline](production-canonical-baseline.md)
and [the roadmap](../ROADMAP.md). Native-input coverage remains smaller than the set of
supported methods. `P-GOOGL` and `W-TOST` were accepted first; the reviewed Portfolio
DCF sub-batch then accepted `P-ASML`, `P-ISRG`, and `P-MA`. Their listing identities,
source mappings, revision provenance, idempotent import behavior and detailed
comparison results are in the [native model-input migration report](native-model-input-migration.md).
Other active workbook tabs remain output-only or blocked until their own input
mapping and parity review passes.

The DCF method is represented by the `P-GOOGL` tab in
`reference/workbook/Portfolio_Watchlist.xlsx`. Its published methodology is
"10-Year Secular Growth Fade UFCF DCF". CI uses fictional inputs from
[`synthetic_financial_fixtures.py`](../apps/api/tests/synthetic_financial_fixtures.py);
the source workbook and its cached values are excluded from CI. Accepted native
model state is created through the versioned importer documented in
[native-model-input-migration.md](native-model-input-migration.md).

Revenue, D&A, capex, NWC and diluted shares follow the source model's billion-unit
inputs; fair values and market price are per share in the explicit model/listing
currency. For detailed years 1–5:

```text
revenue[t] = revenue[t-1] * (1 + scenario revenue growth[t])
EBIT[t] = revenue[t] * EBIT margin[t]
NOPAT[t] = EBIT[t] * (1 - tax rate[t])
change in NWC[t] = NWC[t] - NWC[t-1]
UFCF[t] = NOPAT[t] + D&A[t] - capex[t] - change in NWC[t]
```

Years 6–10 contain only UFCF values. Their growth linearly fades from the implied
Year 5 UFCF growth rate to each scenario's Year 10 UFCF growth assumption. The Year
5 discount rate is held for years 6–10. The source terminal-value formula, including
its explicit 2.5 terminal-growth premium factor, is retained:

```text
spread = Year 5 discount rate - terminal growth
terminal value = Y10 UFCF * (1 + terminal growth) / spread
                 + Y10 UFCF * 2.5 * (Y10 UFCF growth - terminal growth) / spread
scenario FV/share = (PV of Y1–Y10 UFCF + PV of terminal value
                     + net cash/debt) / diluted shares
weighted FV = sum(scenario FV/share * scenario probability)
```

Bear/Base/Bull probabilities must sum exactly to 1; each terminal growth must be
below the Year 5 discount rate. `Hurdle` preserves this source model's probability-
weighted Year 5 discount rates. With a fresh positive price observation for the
exact valuation listing and a matching currency, `Weighted Upside` is weighted fair
value divided by price minus one. The API obtains the quote under the existing
listing-specific freshness and data-quality policy; an absent, stale, rejected or
currency-mismatched quote leaves upside, expected IRR and expected excess null with
an explicit reason. It never converts currencies or assumes an ADR ratio.

For this source model, `Expected Cash-Flow IRR` is calculated from the
probability-weighted annual UFCF series, its probability-weighted terminal value in
year 10 and current implied enterprise cost (price times diluted shares less
net cash/debt). It is solved deterministically by bounded bisection after checking
for one conventional cash-flow sign change. It does not average scenario IRRs.
The output is explicitly `UFCF_ENTERPRISE_IRR` v1: an enterprise-perspective
return, not a shareholder-distribution IRR. Dividend treatment and a future
financing/payout schedule are not modeled by this DCF type. Other supported model
types have separate versioned equity return definitions; no enterprise-to-equity
bridge is applied. `Forward Fundamental CAGR` remains null because this method
does not produce it. See [return-semantics.md](return-semantics.md).

## Accepted reference price and current quote

An accepted `financial_model_outputs` row is the immutable calculation snapshot
for that accepted revision. Its price, observation ID, effective time, and output
values remain the revision's historical reference basis. A newer quote does not
edit assumptions, projections, accepted outputs, or revision history.

For a current view, the API can deterministically recalculate an accepted native
revision's inputs against the exact `FinancialModel.valuation_listing_id` using
the market observation selected under the `as_of` and `known_at` cutoffs. This is
a read-only derived result: it is not persisted as an accepted output or new model
revision. It returns the accepted reference price beside the current quote and
current outputs so consumers can distinguish the two. Stale, missing, rejected,
wrong-listing, or non-matching-currency quotes leave price-dependent return fields
null. There is no FX conversion or listing substitution in this calculation.

Portfolio Rank, Watchlist Rank, and Execution Pace use this current calculation
for native models. Their immutable runs retain the exact current output and quote
observation used, plus the accepted reference price and observation. Imported
workbook output snapshots have no comparable input state to recalculate and remain
historical output evidence; missing legacy quote basis is not repaired from a
cached sheet value.

## Parity results and limits

The test fixture pins the source inputs and cached outputs; tolerance is `1e-7`.
The deterministic implementation reconciles:

| Output                    | Workbook cached value | Application |
| ------------------------- | --------------------: | ----------: |
| Bear fair value/share     |           226.8117028 |  reconciled |
| Base fair value/share     |           443.5224326 |  reconciled |
| Bull fair value/share     |           633.5590147 |  reconciled |
| Weighted fair value/share |           462.6722601 |  reconciled |
| Weighted upside           |          0.3469352549 |  reconciled |
| Expected Cash-Flow IRR    |          0.1268953551 |  reconciled |
| Hurdle                    |         0.09024514219 |  reconciled |
| Expected excess           |         0.03665021294 |  reconciled |

Representative Bear Year 1, Base Year 5 and Bull Year 10 UFCF projections also
reconcile at the same tolerance. The end-to-end persistence test creates the initial
model, appends an assumption revision, reads the prior revision unchanged, verifies
all 30 scenario/year projections per revision and rejects a stale replay.

The CI owner-cash-flow regression input is generated by
`owner_cash_flow_fixture()` in
[`synthetic_financial_fixtures.py`](../apps/api/tests/synthetic_financial_fixtures.py).
It grows revenue using ten scenario-specific annual growth assumptions. Annual
owner cash flow is revenue times the provided owner-cash-flow margin, which carries
the source methodology's owner-cash-flow treatment after its operating and
stock-compensation assumptions. Per-share cash flow is discounted at the scenario
required return. Terminal value uses Year 10 per-share owner cash flow and Gordon
growth; net cash per share is added separately. Expected IRR uses probability-
weighted annual per-share owner cash flows, weighted terminal value and net cash as
Year 10 proceeds. It does not average scenario IRRs.

The CI residual-income regression input is generated by
`residual_income_fixture()` in
[`synthetic_financial_fixtures.py`](../apps/api/tests/synthetic_financial_fixtures.py).
Opening book value per share is the equity base. ROE holds at starting ROE through
Year 5 and fades linearly to mature ROE by Year 10. Dividends equal net income times
the explicit payout ratio; retained earnings roll into ending book value. Residual
income is `(ROE - cost of equity) × beginning book value`. Scenario fair value is
opening book value plus discounted annual residual income plus discounted terminal
residual income. Residual-income equity IRR includes scenario dividends and Year
10 ending book value plus terminal residual income. Hurdle is the probability-
weighted cost of equity.

Both methods have isolated workbook parity fixtures covering all three scenario
values, Weighted Fair Value/Upside, Expected Cash-Flow IRR, Hurdle, Expected Excess
and a representative projection. Each reconciles against workbook cached published
outputs to `1e-7`. Persistence tests store 30 projections per revision, preserve
prior revisions and reject stale revision bases. These are representative parity
references, not production model imports. Other company tabs, SOTP, additional
financial-company variants and bespoke models remain unsupported; imported workbook
snapshots stay in the separate `model_output_snapshots` domain. No real model was
seeded from a fixture.

## Legacy population and expected-return semantics

The per-tab population, identity/lifecycle checks, currency evidence, output
contract state and migration batches are maintained in the
[model migration inventory](model-migration-inventory.md) and its checked-in
[JSON artifact](reconciliation/model-migration-inventory-2026-10-05.json). The
workbook's normalized output label `Expected Cash-Flow IRR` does not by itself
identify the underlying economic return. Native outputs and verified imported
snapshots carry one of the versioned return definitions documented in
[return-semantics.md](return-semantics.md). Historical legacy values are preserved
as reported; no workbook value is recomputed or relabeled as a different
cash-flow basis.

The inventory distinguishes published outputs from safe assumption mapping.
Ninety-six normalized contracts are publishable after source identity/layout checks.
Five active tabs have tab-specific parity evidence: four Portfolio DCFs (`P-GOOGL`,
`P-ASML`, `P-ISRG`, `P-MA`) and Watchlist owner-cash model `W-TOST`. Those five
company input sets are accepted as native revisions at the inventory checkpoint.
`W-HDFC` has residual-income parity but is currently Drop and remains outside
active migration priority. Subsequent accepted coverage is recorded in the batch-3
reconciliation linked below.

## API and Company flow

- `GET /v1/companies/{company_id}/financial-models` lists the company's accepted
  canonical models.
- `POST /v1/companies/{company_id}/financial-models` creates a supported model and
  its first complete revision.
- `POST /v1/companies/{company_id}/financial-models/preview` calculates the first
  revision draft without storing it.
- `GET /v1/financial-models/{model_id}` reads current model state and history.
- `GET /v1/financial-models/{model_id}/revisions` lists immutable revision
  summaries; `GET .../revisions/{revision_id}` returns that revision's full inputs,
  projections and outputs.
- `POST /v1/financial-models/{model_id}/revisions` appends a recalculated revision
  against its current base.
- `POST /v1/financial-models/{model_id}/revisions/preview` recalculates a draft
  against the named current revision without creating history. A stale base returns
  HTTP 409, and the response includes all scenario projections plus normalized
  outputs and explicit price/IRR availability state.
- `GET /v1/companies/{company_id}/canonical-financial-models` lists accepted
  owner-cash-flow and residual-income models; method-specific `POST` operations
  create their initial revision, with sibling `/preview` operations for drafts.
- `GET /v1/canonical-financial-models/{model_id}` and
  `/revisions/{revision_id}` read current or historical method-specific state.
  `POST /{method}/revisions` appends against the current base and the matching
  `/preview` route calculates without storing.
- `GET /v1/canonical-financial-models/{model_id}/contract` exports v2 state;
  `POST .../contract/preview` validates and compares a candidate, and
  `POST .../contract/import` appends it through the same revision operation.

The Company Explorer's canonical-model sections display accepted assumptions,
scenarios, method-specific projections, normalized outputs, quote freshness,
source, rationale and revision history. The DCF editor previews all scenarios and
its selectable forecast. Owner-cash-flow and residual-income forms expose their
own editable assumptions and a base-case projection preview. The API owns all
deterministic calculations. Acceptance is enabled only after a valid preview;
source references and rationale are recorded with each new revision.

Acceptance still uses the same atomic append operation as portable-contract imports:
the editor supplies the revision it was based on, and a base that changed while the
draft was open is rejected. The user can reload the latest revision and begin again;
the editor does not silently merge concurrent Sheets and web edits. Preview is
read-only and returns decimals rounded to the database's 18 fractional-place model
precision so the displayed accepted-versus-draft values reconcile with persistence.
Revision history can expand into an assumption and normalized-output comparison
against the current revision. Imported legacy output snapshots remain in their
separate read-only history section.

## DCF valuation sensitivity

`GET /v1/financial-models/{model_id}/sensitivity?base_revision_id={revision_id}`
calculates a fixed nine-cell fair-value grid from an exact current accepted UFCF
DCF revision. A stale revision returns 409. Other model types return 404. The
versioned calculation contract is `ufcf-dcf-sensitivity-v1`.

Rows shift all scenario discount rates by −1, 0 or +1 percentage point. Each annual
rate in years 1–5 shifts in parallel; the native engine retains its year-5 rate
for years 6–10. Columns shift each scenario's terminal growth by −0.5, 0 or +0.5
percentage point. Scenario probabilities, operating assumptions, year-10 UFCF
growth and any explicit annual tail remain fixed. The center recomputes the
accepted assumptions. Every cell uses the existing validated input contract and
native engine. Invalid rate bounds or terminal spreads produce explicit
unavailable cells with null values.

Outputs are Bear/Base/Bull and probability-weighted fair values per share in
model currency, rounded to the existing 18-place model precision. Fair values
are calculated solely from accepted inputs through a read-only endpoint.
Discount-rate sensitivity retains the source DCF methodology. Investor hurdle and
enterprise/shareholder return definitions remain governed by their own contracts.

In Company Valuation select an accepted native DCF and open **Explore sensitivity**.
Switch between probability-weighted, Bear, Base and Bull fair values. The panel
fetches on demand, pins the displayed model/revision and explains unavailable
combinations. A changed accepted revision requires reloading the company.

### Integration status

The read-only sensitivity/proxy implementation and its authenticated browser fixtures
are included in [PR #26](https://github.com/paulzwecker/portfolio-app/pull/26).
The [active workstream](ACTIVE_WORKSTREAM.md) owns combined verification and release
status. Its [dated evidence](history/data-ledger-build-through-2026-11-08.md) retains
native parity, scoped PostgreSQL checks, the proxy defect/correction and real
Next.js → synthetic HTTPS → UI verification. Hosted model readback and financial
acceptance retain their separate gates.

## Hypothetical return hurdle explorer

The read-only Company Valuation workflow asks: **what entry price satisfies an
explicit required annual return if this accepted model's assumptions hold?** It
does not choose a return target, propose a trade, change assumptions or accept a
revision. Imported output-only models cannot supply the underlying cash flows and
do not expose this analytical control.

The user supplies a Decimal required return from zero to below 100%, and optionally
a positive hypothetical entry price. The selected exact native model/revision,
listing, currency, methodology and effective/recorded source evidence bind the
response. A changed accepted revision requires reloading. Analysis uses current
eligible knowledge; it is not a reconstructed historical decision or a claim that
ordinal forecast years identify issuer fiscal periods.

Let `r` be the user's hypothetical annual required return. Discount the existing
native return stream with `PV = sum(CF[t] / (1+r)^t), t=1..10`. IRR is the rate
that makes the full cash-flow stream's NPV zero; see the
[primary numerical reference](https://numpy.org/numpy-financial/latest/_api_stubs/numpy_financial.irr.html).
Implementation reuses this application's Decimal engines, not a new dependency.

| Native method               | Frozen return cash flows and entry-price conversion                                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UFCF DCF, including H-model | Annual UFCF plus the **return** terminal value in year 10. `price = (PV + opening net cash/debt) / diluted shares`. The H-model return terminal deliberately differs from its Fair Value terminal. |
| Owner cash flow             | Annual owner cash flow per share plus terminal owner cash flow and net cash per share in year 10. Entry price equals PV; opening cash is not added a second time.                                  |
| Residual income             | Annual dividends per share plus ending book value and terminal residual income per share in year 10. Entry price equals PV.                                                                        |

Bear/Base/Bull probabilities weight the cash flows before the aggregate return is
solved. Scenario prices answer the same target-rate question conditional on each
case; they do not imply confidence bounds or guarantees. Expected IRR is never the
arithmetic average of scenario IRRs. Each aggregate target price is reconciled
through the unchanged native engine. Unsupported/nonconventional streams, invalid
positive entry cost or failed reconciliation remain unavailable with reasons.

The user's return target does **not** replace WACC, required-return assumptions,
cost of equity, terminal growth, terminal valuation, operating projections,
probabilities or the accepted share basis. Thus this derived entry price is not a
replacement for Fair Value. Enterprise UFCF remains an enterprise return, not a
shareholder-distribution return; equity methods retain their distinct conventions.
No tax, transaction-cost, inflation or FX-return assumption is added.

Current market comparisons require the model's exact listing and a fresh,
same-currency quote with retained observation provenance. Missing, stale, rejected
or conflicting market evidence leaves the current comparison unavailable; it does
not suppress a valid hypothetical result or cause listing/currency substitution.
An optional hypothetical entry price is always labeled separately from observed
market data. Accepted reference outputs and all portfolio/model state remain intact.

The API must be released before a matching frontend; no migration is required.
Local fixture evidence and hosted availability are tracked in the
[active handoff](ACTIVE_WORKSTREAM.md).

## Google Sheets interoperability

The portable boundaries are `FinancialModelContractV1` (`1.0.0`–`1.2.0`) for DCF and
`AdditionalModelPortableContractV2` (`2.0.0`–`2.1.0`) for owner cash flow and residual
income. Versions `1.2.0` and `2.1.0` add explicit proposal authorship and accepted
research/thesis references; they require at least one valid canonical reference
before a Sheets proposal can preview as ready. Older versions remain readable for
previously published inbox entries. `GET /v1/financial-models/{model_id}/contract` exports model identity,
listing/currency, base revision identity, methodology, editable candidate
assumptions and provenance. The v1 DCF contract also includes a read-only snapshot
of stored outputs and projections so the API can detect an altered export; that
snapshot is never an import source for calculated values.

The Company Explorer can download this JSON contract, preview an edited JSON file,
show assumption and recalculation differences, and accept a ready candidate as a
new revision. For a Sheets authoring pass, use
[`tools/google-sheets/README.md`](../tools/google-sheets/README.md) and the Apps
Script adapter in the same directory. The adapter creates editable method-specific
base, scenario, year-input (owner cash flow only) and revision tabs, then writes
edits back into contract JSON for review and upload. It does not call the API or
calculate model outputs. Exact decimal strings are kept as text; the application
validates ranges, probabilities, scenario structure and terminal-spread constraints,
then recalculates with the selected canonical implementation. The optional live
integration reads only the fixed `Application Model Sync Inbox` described in
[`google-sheets-sync.md`](google-sheets-sync.md); it does not inspect legacy model
tabs or calculate spreadsheet formulas.

For the auditable research-to-model sequence, publish the supporting research or
thesis revision first, then cite its canonical UUID in the model contract. The model
proposal keeps its own author, authored time, source reference and rationale;
references are stored separately from proposed assumptions and linked to the
accepted model revision only after human review. See
[`research-to-model.md`](research-to-model.md).

The v1 DCF API operations are:

- `GET /v1/financial-models/{model_id}/contract` exports a v1.0.0 contract with a
  fresh external revision identifier.
- `POST /v1/financial-models/{model_id}/contract/preview` validates identity and the
  saved base snapshot, then returns a non-mutating status and field/output diff.
- `POST /v1/financial-models/{model_id}/contract/import` repeats those checks while
  locking the model and appends through the same immutable revision operation used by
  native edits. It records actor `IMPORT`, source, rationale, effective time, base
  revision and external revision identity.

A candidate based on an older revision returns preview status `CONFLICT`; import
returns HTTP 409 and preserves current state. A contract with an invalid base
calculation is marked `INVALID_BASE_SNAPSHOT`. Changing model inputs without changing
the revision rationale returns `RATIONALE_REQUIRED`; unchanged assumptions and
rationale return `NO_CHANGES`. A duplicate external revision identity with changed
content is a conflict. The exact accepted contract can be retried safely: a canonical
SHA-256 digest stored on the accepted revision returns `ALREADY_IMPORTED` without
adding a duplicate. Export again before making a subsequent external edit so the
candidate gets a new identity and current base.

Owner-cash-flow and residual-income v2 contracts use the parallel endpoints under
`/v1/canonical-financial-models/{model_id}/contract` for export, preview and import.
Their envelope carries model type, base revision identity/number and exactly one
method-specific input block. External acceptance uses the same immutable revision
history and optimistic base check as an application edit. Integration tests verify
a v2 round trip, idempotent exact retry and stale-base conflict.

The live inbox endpoints are `GET /v1/google-sheets-sync/status`, `POST
/v1/google-sheets-sync/connection-test`, and `POST /v1/google-sheets-sync/check`.
Captured contract candidates are listed through `GET
/v1/google-sheets-sync/candidates`; each supports a domain preview and explicit
reviewer `/accept` or `/reject`. Sync run attempts are visible through
`GET /v1/google-sheets-sync/runs`. The accepted model revision carries the source
workbook URL and external revision identity; the sync inbox separately retains the
observed contract fingerprint, retrieval time, preview, and review decision.

Preview recalculation is advisory. Import recalculates at acceptance and captures the
then-current listing quote under the existing freshness/currency rules. Outputs in
the portable base snapshot cannot overwrite calculations, market observations,
assumptions, model identity, or revision history. Unknown contract versions are
rejected by validation. The file handoff remains available alongside the read-only
service-account sync. Concurrent cell-level merge, further model methodologies,
OAuth-based user authentication and multi-user authorization are not included.

The API integration test demonstrates the full round trip: export revision 2, change
Base-case Year 1 revenue growth from `0.21` to `0.22` in the portable candidate,
preview the changed assumptions and recalculated outputs, accept it as revision 3,
and verify the original history is unchanged. A retry is idempotent; a second
contract authored from the older base is rejected after a later in-app revision is
accepted.

## Lessons for more model types

The migration inventory lists 116 model tabs and the workbook registry contains
219 companies. At the earlier checkpoint, six tabs had native formula parity
fixtures: `P-GOOGL`, `P-ASML`, `P-ISRG`, `P-MA`, `W-TOST`, and dropped
`W-HDFC`. The October 9 coverage batch added `P-AMZN`, `P-HIMS`, and `P-MSFT`.
The local application now has nine native Portfolio models and one Watchlist
model among 92 active model tabs. This remains a controlled input migration, not
workbook-wide issuer coverage.

Keep the shared envelope small: company/model identity, methodology discriminator,
currency/listing, revision chain, rationale/provenance, timestamps and a normalized
output interface. Add inputs and derived projections in methodology-specific tables
and calculation modules only when a supported source methodology and fixture exist.
Do not turn assumptions into arbitrary JSON or build a formula/rules engine merely
to make unlike models look uniform. Define the return/currency semantics and
availability rules for each method, then test the adapter to the normalized output
contract. In particular, reconcile per-share basis, security conversion and
shareholder-versus-enterprise cash flows before claiming cross-method comparability.

The shared envelope held up for model/listing identity, revision ancestry,
provenance, currency and normalized scenario outputs. It did not justify a shared
formula or projection schema: the owner-cash-flow method needs explicit annual
revenue/margin drivers and per-share cash flows, while residual income needs a book
value roll-forward, dividends and annual residual income. The web forms and Sheets
v2 contract preserve those differences while sharing the revision workflow.

The inventory recommends accepting only the parity-backed active pair first,
validating the active Portfolio DCF cohort in small batches, then handling active
Portfolio owner-cash variants and the exact-identity `P-SPGI` SOTP before bulk
Watchlist work. Financial, acquisition-reinvestment and other bespoke methods need
their own representative designs. Resolve exact component identity for
`P-MELI-SOTP` and `P-SPGI-CIQ`; do not migrate the remaining universe in bulk.

### Annual diluted shares for owner cash flow

The owner-cash-flow editor accepts a diluted share count in billions for each scenario year. An omitted count uses the base share count. The annual shareholder-return stream divides owner cash flow by that year's shares. Fair value allocates the discounted operating flows, terminal value and net cash across final-year shares. Terminal proceeds in the IRR stream also use final-year shares.

The dLocal and Reddit migrations read the frozen November 28 onboarding archive. They retain each workbook's forecast revenue and owner cash flow through implied annual growth and margin assumptions, plus the original annual share counts. The source-price parity check covers the three scenario valuations and probabilities, weighted fair value, upside, hurdle, shareholder IRR, excess return, ten annual return flows and thirty scenario-year projections per company. The database check compares accepted outputs with the analyst context and calculates the return at the selected listing price. An identical replay reuses the same revision.

From the repository root, run the following with the private source archive. Append `--database` to rehearse both models against the configured database after migration. The database run rolls back by default. At the combined release, append `--database --apply` to commit both revisions in one transaction.

```sh
uv run --locked --project apps/api python scripts/models/import_owner_share_paths.py "$onboarding_archive"
```

### Source-aligned scenario revisions

The five additional profiles store the exact numeric source assumptions and source reference on an immutable canonical revision. Company Explorer and CompanyAgentContextV1 expose the same revision. The expected-return history recalculates against the exact valuation listing with its usual currency, quality and freshness checks.

| Profile      | Calculation                                                                                                                                                                                                                                          |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AMD          | Operating DCF uses anticipated diluted shares for fair value and current diluted shares for the enterprise entry cost. The return stream uses a Gordon terminal.                                                                                     |
| S&P Global   | RemainCo and Capital IQ Pro have independently discounted cash flows and terminal rates. The return stream follows the consolidated source schedule.                                                                                                 |
| MercadoLibre | Owner cash funds operating working capital and the required equity on incremental lending before the terminal fade. The separate segment cross-check has its own source tab.                                                                         |
| TSMC         | The operating model runs in TWD per ordinary share. The revision fixes the ADR ratio and dated TWD per USD rate. The USD ADR quote supplies the return entry price.                                                                                  |
| Morningstar  | The reviewed scenario marks determine weighted fair value. The dated source return remains available alongside the assumptions. The separate operating DCF retains its own scenarios, projections, editable inputs and current-price enterprise IRR. |

In **Valuation → Assumptions**, open **Edit accepted assumptions** for AMD, S&P Global, MercadoLibre or TSMC. Select a scenario and a driver. The inputs are percentages. The comparison lists all edits, including other scenarios. **Preview changes** runs both cases at one listing quote. An unavailable or stale quote cannot supply a current IRR. Review the three scenario values, weighted fair value and expected IRR, then enter an HTTPS evidence URL and rationale. **Accept revision** appends an immutable revision. Closing the editor discards the draft after confirmation.

The API first reproduces the accepted outputs at the original price to within 0.000000000001 in output units. It then maps named changes to the existing operating method. AMD and RemainCo have five explicit years. Capital IQ has separate growth and margin paths. MercadoLibre and TSMC have ten explicit years. Changing TSMC's first growth rate updates its dependent revenue seed to preserve the starting revenue. The ADR ratio, FX basis, probability weights, share counts and terminal assumptions stay fixed. A separate imported forward CAGR has no verified recalculation rule and remains on the original revision.

A reviewer must preview again after an input, price or accepted revision changes. Acceptance locks the model, checks the preview against the recalculation and saves inputs, outputs and the new revision pointer atomically. The scoped operation `reviewer_source_scenario` requires the existing reviewer identity and target checks. Morningstar's dated marks remain read-only. This direct investor path is separate from earnings proposals. It does not publish an investment paper or change the valuation method.

Extract the private five-company source archive. Run `python scripts/models/reconcile_held_models.py DIRECTORY` from the repository with the API environment loaded. Add `--database` for the rollback rehearsal. The guarded `--database --apply` mode writes the six initial revisions for five companies in one transaction after release authorization. Replay checks the existing revision digest and captured inputs. A conflicting accepted revision stops the batch. The standard interactive assumption editor continues to support the original three archetypes.
