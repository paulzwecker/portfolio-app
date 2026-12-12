# Execution Pace

## After a model decision

Opening an accepted workspace proposal calls
`GET /v1/model-revision-proposals/{proposal_id}/allocation` with the reviewer
identity. The server derives the portfolio from the original workspace turn.
It checks the current portfolio and verified close, then computes the baseline
pace for the issuer using the same rules as **Allocation → Execution**.
The accepted revision must still be active and match the calculator's revision
and valuation listing. A blocker replaces an unavailable recommendation.

**Check again** refreshes this read independently of the saved decision.
Opening the receipt does not change holdings or targets, enroll the portfolio
or request an agent review. **Open execution** links to the portfolio where
the investor can inspect the date and state of the separate agent review.

## Portfolio execution reviews

**Allocation → Execution** shows the calculator's pace alongside a dated agent
recommendation, its rationale, the next condition to check and the available
evidence. **Review now** queues work against the selected portfolio. The first
manual request enrolls the portfolio for input-change reviews in the existing
investor analysis worker.

The worker checks the latest completed weekday's paired price and required ECB
FX receipt for the active holdings snapshot. The positions and cash must have
complete weights on those marks. Each eligible public equity needs an explicit
accepted target and a comparable current model return tied to the exact approved
closing observation. Missing targets, incomplete inputs and noncomparable model
quotes appear with a review reason. An explicit zero target retains its exit
semantics.

The deterministic rules set the available direction and maximum pace. The
analyst uses the same return and hurdle, weight gap, upside and scenario range,
price regime, fresh estimate direction, cash weight, scores, and applicable
accepted risk and published earnings evidence. It can keep or slow the
calculator's pace. Each returned company, pace and cited evidence key is
validated against the submitted case. The provider receives bounded metrics
and short evidence summaries. Broker bookings, cash balances and raw research
documents stay in the application. The investor makes trading decisions.

Overview shows up to five current actionable recommendations for held public
equities. Accelerated additions, faster trims and normal exits have high
urgency. Other actionable paces follow, ordered within each class by absolute
target gap and ticker. Hold and wait recommendations stay available in
Execution. Superseded inputs remove the recommendation from the Overview list.
The Execution view retains the earlier review and its recorded date.

### Release and operation

Execution review and challenges share one coordinated production release from
`b6392c0f1a74` through `2a7f4e91c6d3` to `cb219bd7a6e4`. The two Alembic
upgrades create `execution_review_runs` and `execution_challenges` in order.
Use the production identity, owner approvals, deployment and writer freezes,
fresh recovery point and process-scoped write authorization in the coordinated
[migration procedure](deployment-and-migrations.md#existing-data-bearing-database-coordinated-schema-migration).

For a remote release, use **Reviewed Execution schema migration** in GitHub
Actions after confirming the maintenance window and drain. Dispatch
`holding-return-migration.yml` on `main` with the full reviewed main SHA and
the fresh populated recovery branch and direct compute IDs. The job uses the
protected `production-migration` environment and logs the pre-migration
inventory digest before applying the migration. If the applying job stops
after DDL commits, verify the live revision and use the applying run's digest
as `prior_inventory` for a read-only check.

For a local release, run the read-only and migration preflights from the
clean, reviewed merged `main` checkout with `EXPECTED_CHECKOUT_SHA` set to that
commit. Use the exact confirmation below.

```text
MIGRATE blue-pond-96398788/br-square-butterfly-bacw0rn5/ep-floral-cake-bae16liy/neondb/b6392c0f1a74->cb219bd7a6e4
```

After the owner-authorized `npm run db:migrate`, remove write authorization
and run `npm run db:production-preflight -- schema-check --prior-inventory <fingerprint>`
with the preflight inventory fingerprint. Require the exact final revision, no
metadata drift, intact earnings immutability triggers, both new tables empty,
and the original table inventory preserved. Confirm accepted portfolio data
during the readback. Any failure or intermediate revision requires a new
review while the freezes stay in effect. Promote the independently verified
`cb219bd7a6e4` attestation before deploying the exact CI-passing main commit.

The API writer needs the app's normal source reads and `SELECT, INSERT, UPDATE`
on `execution_review_runs`. The table retains completed results and run
history. The queue is scoped to one active request per portfolio.

For an approved server-side activation, configure `EXECUTION_REVIEW_ENABLED=true`,
`EXECUTION_REVIEW_MODEL` for the reviewed JSON-capable model, and
`EXECUTION_REVIEW_API_KEY` through the secret store. The existing model proposal
reviewer credentials authorize the manual action. Review requests use the same
close and evidence workflow after each input change. The existing optional
post-collection API wake also starts execution review checks on sleeping hosts.
A restart can release an interrupted request after its lease expires.
Transient provider failures allow up to three attempts for one unchanged
input basis, with a 15-minute delay between attempts. A reviewer can request
a new attempt. [Investor agent updates](investor-agents.md#how-updates-run)

After deployment and activation, record the first authenticated **Review now**
run. Compare an eligible row and a blocked row with their inputs, confirm
Overview shows the same priorities, and replay the unchanged case. After the
next verified close or relevant revision, confirm an automatic input-change run
and inspect the preserved result. Check that the selected model accepts the
[JSON mode contract](https://developers.openai.com/api/docs/guides/structured-outputs#json-mode).

## Challenge an execution recommendation

Open **Why?** on a saved company recommendation in **Allocation → Execution**.
The panel shows the calculator's pace, the agent's judgment and the applicable
close. Choose **Challenge this rationale** to ask about a specific assumption
or source. The question is saved against that exact company and review.
**Portfolio → Review** shows its progress and opens the same result.

The existing investor worker investigates one holding using its approved thesis,
available stored sources and the original recommendation. The finding records
the evidence and gives an outcome. It can confirm the view, identify an open
question, or propose a revised thesis statement. Review the current and proposed
statements and the cited sources before accepting or declining. Acceptance
creates a reviewed thesis revision and prompts the execution worker to assess
the new inputs under the existing calculator policy.

The [coordinated release above](#release-and-operation) includes the
`execution_challenges` table. Activate the pilot after the final schema
attestation and matching API and frontend are deployed.
Enable **Challenge this rationale** using `EXECUTION_CHALLENGE_ENABLED=true`
with the existing execution provider and reviewer settings. Enable production
thesis acceptance separately with `EXECUTION_CHALLENGE_ACCEPTANCE_ENABLED=true`
and the guarded publication permissions. A release readback should open a
completed recommendation, submit one question, check the exact saved source
references and reopen it from Review. For an authorized thesis publication,
read back the new thesis revision, preserved originals, and the next completed
execution review.

## Calculator

Execution Pace is the portfolio timing decision downstream of the accepted
strategic target architecture. It answers how quickly to move toward that
target under current, comparable investment conditions. It is separate from
the company-level 1–5 **Execution** score, and it is not an order or automatic
allocation instruction.

The initial implementation is `legacy-execution-pace-v1`, based on the
`Portfolio` sheet's `Execution Pace` / `Pace Rationale` formulas in
`Portfolio_Watchlist.xlsx` (artifact SHA-256 in
[`workbook-map.md`](workbook-map.md)). It deliberately has a small explicit
domain function rather than a configurable rules engine.

## States

An available decision has one of these legacy-derived pace states:

| State          | Meaning                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------- |
| `ACCELERATE`   | Accelerate additions toward an underweight positive target.                                        |
| `BUILD`        | Add at a supported building pace under discount and correction/recovery context.                   |
| `NORMAL_BUILD` | Add at the normal pace where documented discount or near-fair branches support it.                 |
| `SMALL_LADDER` | Continue only with small staged additions while estimate revisions are negative.                   |
| `LADDER`       | Use staged additions when no documented faster/slower branch applies.                              |
| `HOLD`         | Allocation gap is inside the legacy 0.3 percentage-point band.                                     |
| `SLOW_LIMIT`   | Limit or slow additions due to rich valuation context, negative estimates, or price extension.     |
| `WAIT_LIMIT`   | Wait for a limit because return is below hurdle or price/estimate context is weak.                 |
| `PATIENT_TRIM` | Reduce an above-target positive position patiently under discount and correction/recovery context. |
| `TRIM_FASTER`  | Trim faster under a zero target plus rich/negative context, or rich valuation with extension.      |
| `NORMAL_TRIM`  | Reduce an above-target positive position at the normal pace.                                       |
| `PATIENT_EXIT` | Move patiently toward a zero target when discount and correction/recovery argue against haste.     |
| `NORMAL_EXIT`  | Move toward a zero target at the normal pace.                                                      |

Decision status is distinct from pace:

- `AVAILABLE` means a supported pace and rationale were calculated.
- `REVIEW` means one or more critical current inputs are missing, stale,
  incomparable, ambiguous, or outside the migrated semantics. `pace` remains
  null.
- `UNAVAILABLE` is reserved for an explicit unavailable decision state; it is
  not used as a neutral value.
- `NOT_APPLICABLE` means the company has neither a current holding nor an
  explicit target in the snapshot.
- A company without a recorded run has no state. The UI says so explicitly.

## Inputs and rule order

The API selects a point-in-time portfolio context and snapshots:

- accepted target revision, target weight, current holding snapshot, current
  weight, allocation gap and valued-allocation state;
- one unambiguous current model output/revision for the exact valuation listing,
  including Expected IRR, hurdle, currency, Weighted Fair Value, output status,
  and the source price used by that output;
- the latest known exact-listing split-adjusted price and its source, quality,
  currency and market/recorded timestamps;
- fresh price-regime facts and the source regime label;
- Estimate Momentum availability, direction, provider, freshness, quality and
  latest observation date;
- lifecycle as known at the run's `as_of` cutoff for traceability.

The rule first rejects incomplete critical data for review. A stale holdings
confirmation is an independent critical-data issue even when current quotes and FX
can mark that snapshot: current weights and target gaps may no longer describe the
positions actually held. It then checks
model reassessment/data-invalid flags and the legacy 0.3% absolute allocation
hold band. For an underweight company, below-hurdle Expected IRR and rich value
cap additions; negative revisions limit the pace; discount, at least 15%
Expected IRR or positive revisions combined with correction/recovery context
can support faster building. At/above target, the legacy zero-target exit and
positive-target trim branches apply. Weighted-upside zones use the workbook
thresholds: 25%, 10%, -10% and -25%. Price-regime labels are mapped only from
the documented source vocabulary; an unknown label requires review.

For the market-regime input, a fresh, passing, mapped legacy source label remains
preferred. When that label is missing, stale or unmapped, Execution Pace may use
the exact valuation listing's fresh canonical `trend_state` from
`split-adjusted-price-history-v1`. This is the existing documented trend measure
computed from clean split-adjusted closes with at least 252 sessions; it is
not an inferred broad regime or an `EXTENDED` label. The snapshot records the
canonical analytics method/date as its source and states that the trend fallback
was used. Analytics older than five days, partial windows or missing trend values
remain `REVIEW`. This fallback only supplies the rule's existing trend vocabulary;
it does not alter thresholds or create a pace where another critical input is
unavailable.

The application does not carry forward the workbook's hidden/fallback 9%
hurdle when a canonical hurdle is missing. It returns `REVIEW`, because a
missing required return is not an authored input. `DIRECTION_ONLY` is accepted
only when the canonical Estimate Momentum record has an observed usable
direction, fresh timestamp and `PASS` quality; it maps to the workbook's
explicit `COLLECTING` branch. When a legacy branch consumes estimate
direction, no history, insufficient history, a stale signal, or a quality
check remains `REVIEW`, never neutral momentum. Branches that do not consume
estimate direction (for example, a positive-target trim determined by target
gap, valuation and price regime) do not require an irrelevant estimate signal.

The current valuation zone is calculated using Weighted Fair Value against the
fresh exact-listing quote. The quote must share the model currency. The
Expected-IRR source price may not predate a later exact-listing quote. Price
regime/trend and market quote must be fresh within five calendar days. Incomplete
portfolio market/FX valuation, multiple model/listing candidates, model output
quality issues, and an unavailable trend/regime input (including an unmapped
source label without a fresh canonical trend fallback) prevent an available pace.

## History and ownership

`execution_pace_runs` and `execution_pace_decisions` are append-only. Every
company decision stores its complete versioned input snapshot, source record
IDs, effective/observed dates, and rationale. API queries expose the latest
decision and history; historical runs are never recomputed from current state.

The backend `preview_execution_pace` builder returns the same point-in-time
decisions without inserting a run or decision row. `create_execution_pace_run`
persists that builder's result only when an explicit run is requested, so
eligibility audits and previews do not need a write-and-rollback transaction.

The calculation writes only these execution-decision records. It cannot alter
holdings, target revisions, lifecycle, model assumptions, scores, risk, quality,
or thesis. The UI keeps target and current weights visible alongside the pace,
but does not combine them into a new target or recommend an order quantity.

## Legacy comparison and limits

A read-only rehearsal against the current canonical database on 2026-10-06 found
219 tracked companies: 21 with a current Portfolio context, of which 2 could
receive an available pace (ASML Holding and Intuitive Surgical) and 19 require
review. The other 198 have no current holding or target and are
`NOT_APPLICABLE`. The main review blockers were 12 imported model outputs
without effective timestamps, 5 Portfolio lifecycle companies without an
explicit target, one Expected IRR with a non-current/non-comparable source
price, and one branch requiring unavailable Estimate Momentum history. This
rehearsal ran inside a transaction that was rolled back; it did not create
historical decisions. Exact counts are in the reconciliation JSON.

Representative cached formula results are pinned as deterministic regression
cases: DLO `Portfolio!K6` → `ACCELERATE`, SPGI `K11` → `SMALL / LADDER`, TSM
`K14` → `NORMAL BUILD`, MA `K15` → `WAIT / LIMIT`, and NVO `K21` →
`PATIENT EXIT`. These establish branch/threshold parity for the documented
examples; they do not certify all workbook rows or the current portfolio
population. See
[`reconciliation/execution-pace-legacy-2026-10-06.json`](reconciliation/execution-pace-legacy-2026-10-06.json).

The workbook's `Decision Signal History` contains a handful of previous
decisions, but its observation/recorded-time provenance is not sufficient to
import those rows as canonical historical runs. They remain reference evidence.
The first implementation also does not use business Execution score, thesis
state, or any undocumented qualitative judgment. Historical coverage starts
when a canonical run is recorded; it is not backfilled from current values.
