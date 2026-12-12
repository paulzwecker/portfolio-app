# Recurring Data & Research Operations

## Worker boundary

`npm run dev` starts the existing bounded market-data worker and a separate
`portfolio_api.recurring_operations` process beside FastAPI and Next.js. The
operations worker performs no network work during API import or request
startup. Recurring execution is fail-closed by default; the process waits until
PostgreSQL and all Alembic heads are ready, then checks the explicit enable flag,
due times and a PostgreSQL advisory lock before running a cycle. Repeated
development-server starts and multiple worker processes cannot run the same
cycle concurrently.

The worker checks due jobs every 60 seconds. It records attempts, completion,
failure, retry time and result summaries in `recurring_operation_runs`; the
singleton worker heartbeat is in `recurring_operations_worker_state`. Existing
provider ingestion runs, Sheets poll records and agent delivery receipts remain
the detailed domain histories.

User-initiated refreshes can use this worker when recurring operations are
enabled. With recurring operations disabled, use the separate exact-request
one-shot runner described in [Workbook Sync Operations](workbook-sync-operations.md).
The API stores an allowlisted
request in `operational_job_requests`; the worker claims at most one queued
request per cycle and records each dependency step in
`operational_job_attempts`. HTTP requests only enqueue or inspect work; they do
not wait for provider or Google API calls to finish. Requests survive worker
restarts. A request stuck running for more than two hours is marked interrupted
and replayed through existing idempotent services.

When the worker detects the known development proxy at loopback port 9, it adds
only the SEC and Google API hosts it uses to its own `NO_PROXY` variables. Other
proxy configurations are untouched. This keeps worker routing local to its
process and avoids changing machine-wide proxy settings.

## Cloud cycle scopes

The one-cycle `python -m portfolio_api.cloud_cron` entrypoint defaults to
`--scope market-data` for market/FX only. `--scope provider-data` adds due SEC
facts/filings and separately enabled FMP consensus. It preserves provider cadence,
locks and run receipts while leaving manual requests, Sheets, research feeds and
decision jobs outside that cycle. `--scope all-operations` explicitly selects the
legacy full cycle and requires its separately reviewed source/write authority.

`--scope sec-data` selects only SEC facts and filings. It claims at most one queued
`SEC_FILINGS` or `SEC_FUNDAMENTALS` request, then executes due daily SEC work through
the same ingestion services. It excludes market/FX, FMP, Sheets, research feeds and
decision jobs even when their unrelated flags are enabled. Company Explorer queues
its eligible company request; Operations can request both SEC domains for the
bounded eligible issuer set. Existing eligibility, frozen scope, locks, attempt
limits, request history and exact production guards still apply. This is the
zero-cost refresh slice; broader `REFRESH_ALL` still includes Sheets discovery and
must not be used as its substitute.

A maximum-size SEC cycle can request up to **100 logical resources**: one queued
all-issuer filings request (30 recent responses plus five historical files), then
due scheduled facts (30) and filings (35). Existing transport retries allow at most
three tries per resource, for a worst-case 300 transport attempts. Idempotent reuse,
scope rejection, retained history and domains not due reduce that ceiling. Manual
and scheduled work have separate frozen run identities; do not describe this as
only 30 requests per invocation or as one provider call per company per day.

All scopes retain the cloud/recurring enable flags and production target guards.
The market/FX portion uses a frozen exact-listing/FX scope and reviewed crosswalk
hash over 90 inclusive calendar dates, capped at 30 listing/pair subjects. A cloud
invocation performs at most one persisted attempt per domain and four transport
tries per subject. Retryable failed/partial domains become eligible after 15 minutes,
up to three attempts for the same daily frozen scope. Successful domains and
nonretryable/exhausted failures are reused. A restart preserves the attempt budget;
an abandoned running claim is recorded as interrupted before cooldown/recovery.
Broader historical backfills use their separately reviewed guarded workflow. Other
providers retain their own reviewed scope and limits.
Cloud execution preserves configured proxy routing. Terminal output contains
operational statuses and exception classes, with detailed results in existing
private database ledgers. Partial, blocked, failed and malformed outcomes return a
nonzero process exit, including failed nested jobs. Overlapping cycles preserve
the active worker's heartbeat.

After schema readiness, cloud scope/source blockers are stored in existing
`external_ingestion_runs` and append-only attempts under the market lock and
write-target guard. Operations exposes the failure while retaining the last
successful data update. A later valid scope records `preflight_resolved_at` on
those diagnostic reports, leaving their original failures/attempts intact. Resolved
checks leave the current status selection. Reusing facts never advances data
freshness. Retry a preflight diagnostic by rerunning the cloud scope check; it
cannot be replayed as a provider ingestion scope. Status follows the latest attempt,
including retries of older runs. Database readiness/authorization failures that
prevent safe diagnostic persistence remain sanitized command failures. The investor
journey is locally verified through the real importer, PostgreSQL, API, web proxy
and desktop/mobile browser with synthetic payloads. Hosted activation remains
pending in [the active C2.2 build](ACTIVE_WORKSTREAM.md). Reproduce the isolated
rehearsal with [the development runbook](codex-cloud-development.md#portfolio-data-rehearsal).

## Jobs and cadence

### Held-issuer SEC refresh

With one canonical portfolio, scheduled SEC domains and all-scope manual SEC
requests select positive positions in its current complete snapshot, then explicit
Watchlist companies. They reuse the bootstrap's reviewed CIK validation. Multiple
listings deduplicate to one issuer. Held companies need no lifecycle assignment.
Unmapped issuers, zero positions and companyless ETF listings remain disclosed in
the saved selection. Multiple portfolios or an incomplete snapshot block this
automatic scope. Before any portfolio exists, lifecycle-only scheduling is retained.
Company-scoped SEC Fundamentals and SEC Filings requests also accept a verified
positive held issuer without an assigned lifecycle. Admission records the exact
portfolio and holdings snapshot. An explicit retry rechecks current eligibility;
an interrupted request retains its frozen provider scope. Other company jobs keep
their explicit Portfolio/Watchlist lifecycle requirement. Zero positions,
companyless ETFs, incomplete or unverified snapshots and ambiguous portfolios
cannot supply this exception. Reviewed CIK/contact and provider guards still apply
at execution; an unmapped held issuer produces an explicit blocked result.

`GET /v1/companies/{company_id}/refresh-options` reports backend eligibility,
holding evidence and disabled/operator/worker execution mode without queuing work.
Company Explorer and company-focused Operations consume this read contract and
reuse the existing job request/status controls. Queuing still requires the manual
or recurring flag and the normal database write authorization. Terminal outcomes
refresh open coverage views, including blocked/failed attempts. UI cooldowns follow
the returned request timestamp; the server remains authoritative for deduplication.

Each domain's first scheduled run freezes its UTC-day selection and mapping hash
in `external_ingestion_runs.request_scope`. Later scheduled invocations reuse that
scope. Manual SEC steps share a frozen selection under their operational request
ID, including restart across midnight. A newly requested retry has its own request
ID. Captured identity changes block provider access, while later mapping additions
remain outside the old scope. Lifecycle changes never rewrite the captured scope
or assign investment status. Legacy direct ingestion callers retain their scope.

The incremental scope permits at most 30 mapped issuers. Each provider attempt
fetches at most 30 Company Facts responses or 30 recent submissions responses plus
five new historical submissions files across the whole batch. Existing sequential
throttling and up to three transport attempts remain. Scheduled transient failures
have a 15-minute cooldown and at most two additional runs per UTC day/domain.
Terminal and exhausted outcomes remain reused even if mappings or holdings change.
Abandoned claims use the existing interruption ledger. Completed historical raw IDs
are retained; deferred files keep coverage partial and continue on a later cycle.
Use the [guarded SEC bootstrap](fundamentals-source-bootstrap.md) for a reviewed
broader backfill. Its filing-before-facts checkpoints remain independent.

Existing Operations request/attempt histories expose these outcomes. Company
coverage also shows the latest relevant incremental run, attempt, trigger and
frozen scope counts beside retained evidence and bootstrap history. The compact
summary follows the newer bootstrap/refresh activity. Retrieval dates remain
attached to retained data; execution times describe the operational run.

Issuer outcomes use per-company Company Facts evidence and the
[versioned filing reconciliation](source-documents.md#issuer-reconciliation-contract).
Legacy aggregate filing results remain attributable only for a sole mapped
provider subject. Other legacy batches retain their original attribution limits.
History-file deferrals live in execution results, with strict per-issuer counts
reconciled to the exact mapped scope and batch total. They preserve immutable raw
receipt identity and bounded page continuation.
Batch COMPLETE/PARTIAL never supplies missing issuer evidence. Integrity conflicts
with zero accepted rows show DATA_CHECK. A clean empty response remains unavailable.
Last-attempt retryability is separate from execution eligibility and remaining
budget, which stay in Operations. Older API responses retain an explicit history
availability message.
Synthetic local PostgreSQL tests establish these controls. Reviewed real mappings,
hosted refresh and production activation still require their separate approvals.

Operations places its summary and market diagnostics before manual controls.
Portfolio's **Review prices and FX** link opens that panel directly. The existing
status API includes per-domain frozen scope, attempt history and retry eligibility
through an additive `market_data.runs` field. The detail drawer keeps original
failures inspectable. Eligibility follows the worker's persisted budget and cooldown
for the current daily scope. Manual replays require operator review. An authorized
worker invocation executes eligible retries. The summary's latest price/FX success
and each domain's last success retain their separate meanings.

The table lists cadences used when recurring operations are explicitly enabled.
The default configuration sets `RECURRING_OPERATIONS_ENABLED=false` and does not
poll Sheets (`GOOGLE_SHEETS_POLL_SECONDS=0`).

| Job                         | Default cadence  | Behavior                                                                                                                                                                                        |
| --------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC reported fundamentals   | 24 hours         | Uses exact reviewed CIK mappings and the existing Company Facts adapter.                                                                                                                        |
| SEC filings                 | 24 hours         | Uses exact reviewed CIK mappings and existing EDGAR submissions metadata; source bodies remain at SEC.                                                                                          |
| FMP consensus               | 24 hours, opt-in | Runs only when `FMP_CONSENSUS_INGESTION_ENABLED=true` and a key is configured. Keep disabled until raw storage and display rights are confirmed.                                                |
| Sheets discovery            | 1 hour           | Reads only the configured model, research, risk and acknowledgment inboxes. Set `GOOGLE_SHEETS_POLL_SECONDS=0` to disable polling; nonzero values must be at least 60 seconds.                  |
| Research triggers and queue | 1 hour           | Reuses the deterministic 30-day trigger scan and current research-queue derivation. Identical source events remain idempotent.                                                                  |
| Agent work feed             | 1 hour           | Publishes up to ten current work items per role into the fixed application-owned work-feed tab. Exact replays add no rows; each write is read-back verified.                                    |
| Decision snapshots          | 1 hour           | Reuses canonical Portfolio/Watchlist/Research Rank and Execution Pace services. It appends a run only when its complete status, reason, position and input snapshot differ from the latest run. |

The existing `market_data_startup` worker continues to own market prices and
FX. It retains its exact-listing refresh checks, correction overlap, bounded
backfill and separate advisory lock. The recurring scheduler does not duplicate
its regular fetch. Explicit market refresh requests use the same adapter while
acquiring the same advisory lock first.

The recurring worker claims at most one eligible manual request before its
scheduled work, so user-initiated jobs do not wait behind a full scheduled
cycle. It then runs SEC facts and filing metadata, optional licensed consensus,
Sheets discovery, trigger/queue refresh, agent work-feed publication, and
decision recomputation. A portfolio `WORKBOOK_SYNC` is never part of scheduled
work or `REFRESH_ALL`; it requires a separately queued operator request and
explicit schema, preview, and apply review. Sheets proposal discovery captures
and validates candidate revisions only. No proposal is accepted automatically;
no target, holding, lifecycle, model assumption or trade is changed by the
worker.

## Manual refresh interface

The Operations workspace queues fixed operations through
`POST /v1/operations/job-requests` and reads them from
`GET /v1/operations/job-requests` or
`GET /v1/operations/job-requests/{request_id}`. A safe retry is an explicit
`POST /v1/operations/job-requests/{request_id}/retry`; it creates a linked
request and preserves the first attempt.

| Request              | Scope                                                      | Existing service                                                                                                      |
| -------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `MARKET_DATA`        | Active universe or one current Portfolio/Watchlist company | Yahoo market ingestion and corporate actions from the same chart response                                             |
| `FX`                 | Active universe or one current Portfolio/Watchlist company | Existing Yahoo FX ingestion and required canonical currency pairs                                                     |
| `MARKET_AND_FX`      | Active universe or one current Portfolio/Watchlist company | Market and FX ingestion under the startup market worker's advisory lock                                               |
| `SEC_FUNDAMENTALS`   | Active universe or one current Portfolio/Watchlist company | Reviewed SEC CIK mappings and Company Facts normalization                                                             |
| `SEC_FILINGS`        | Active universe or one current Portfolio/Watchlist company | Reviewed SEC CIK mappings and EDGAR filing metadata                                                                   |
| `SHEETS_DISCOVERY`   | Active universe only                                       | Model, research and risk inbox checks plus acknowledgment reconciliation                                              |
| `WORKBOOK_SYNC`      | Active universe only                                       | Freeze and preview one exact portfolio workbook revision; apply is a separately reviewed command                      |
| `RESEARCH_REFRESH`   | Active universe or one current Portfolio/Watchlist company | Deterministic trigger scan and current queue derivation                                                               |
| `DECISION_RECOMPUTE` | Active universe only                                       | Append current Portfolio/Watchlist/Research Rank and Execution Pace snapshots through existing deterministic services |
| `AGENT_WORK_FEED`    | Active universe only                                       | Existing fixed-tab work-feed publication with read-back verification                                                  |
| `COMPANY_REFRESH`    | One current Portfolio/Watchlist company                    | Market/FX, SEC facts/filings and company-scoped research refresh                                                      |
| `REFRESH_ALL`        | Active universe only                                       | Market/FX, SEC facts/filings, Sheets discovery and research refresh                                                   |

Company scope resolves through canonical company identity and its active exact
listings; the provider still validates its reviewed venue, ticker and currency
mapping. SEC work remains limited to reviewed CIKs. Candidate, dropped and
unassigned companies are rejected. Sheets discovery and agent-feed publication
remain universe-wide because their workbook interfaces are shared.
Company-scoped market diagnostics include only the requested company's listing
coverage; an unrelated active company with an unresolved listing does not make a
single-company refresh appear partial.

`REFRESH_ALL` follows the dependency order and excludes licensed FMP consensus,
ranking/execution recomputation, proposal acceptance, portfolio workbook sync,
work-feed publication and all portfolio-state actions. It checks proposal and
acknowledgment inboxes. Company refresh does not write to Sheets. Refreshed facts become
available to normal analytics. Decision snapshots are never part of Refresh All;
an operator can request `DECISION_RECOMPUTE` as a distinct, explicit operation.
It reuses the existing services, appends new run history when inputs changed, and
does not update targets, holdings, models or accept proposals. The recurring
decision snapshot job remains disabled with recurring operations.

Requests use per-operation cooldowns of three to fifteen minutes and a
transaction-scoped PostgreSQL lock for identical scopes. Repeated clicks return
the existing request during cooldown. Manual market refresh uses a 90-calendar-
day correction overlap after the exact listings have at least 252 daily
observations. When an included listing lacks initial history, the existing
bounded ten-year backfill is used. Market refreshes share the dedicated market
worker's advisory lock and defer safely while it is active. Provider retry,
idempotence, identity checks and partial-success reporting remain owned by the
existing adapters.

Only terminal `FAILED`, `PARTIAL` and `BLOCKED` requests can be retried. No
command, provider URL, arbitrary date range or provider option is accepted.
Manual Sheets discovery is available when scheduled polling is disabled, but
still requires the configured workbook and credentials. Configuration blockers
remain visible in the request result and can be retried after correction.

## Retry, interruption and missing configuration

Provider adapters retain their existing bounded per-run retry policy. Retryable
SEC failures may be replayed at most twice per UTC day, using the stored source
scope. The recurring job schedules a retryable partial result after 15 minutes
while replay capacity remains; once a same-day completed/partial external run is
available, the next operation pass reuses its stored report without refetching.
Scheduled job failures use 15-minute exponential backoff capped at six hours. Missing credentials or disabled policy are recorded as blockers and
rechecked after six hours, or immediately when the relevant missing setting is
added. Successful and partial jobs use their configured cadence.

Transient provider or Google API failures do not prevent the other jobs from
running. A stopped process marks its heartbeat on SIGINT/SIGTERM. If a process
crashes during a job, a `RUNNING` record older than two hours is marked
`WORKER_INTERRUPTED` and retried after backoff. Database advisory locks are
released automatically if a process or connection exits unexpectedly.

Unavailable identities are not inferred. SEC ingestion requires
`SEC_USER_AGENT`; filings and facts remain partial when authoritative issuer
mappings are absent. FMP estimates remain disabled by default due to provider
terms. Google Sheets polling and work-feed publication require the explicit
workbook ID and external service-account credential file. Polling does not
accept proposals, and external ChatGPT automation schedules remain managed
outside the application.

## Operations and review

The live status endpoint is `GET /v1/recurring-operations/status`. The Sheets
Model Sync page displays worker heartbeat, market-data state, per-job cadence,
last attempt, last success, next attempt, failures and blockers. Existing
`/model-sync`, Research Queue, provider-run and agent-event views remain the
domain-specific review surfaces.

Manual request records and step outcomes appear on the Operations page. The
Company Explorer offers only its relevant company-scoped refresh. Terminal
company outcomes signal open frontend data hooks to refetch; provider
outages do not erase previously stored observations.
When `RECURRING_OPERATIONS_ENABLED=false`, Operations displays the disabled
recurring-worker state. New requests remain disabled unless
`MANUAL_OPERATIONS_ENABLED=true` is explicitly configured; then they are
visibly queued for an operator-invoked one-shot process rather than a schedule.
`WORKBOOK_SYNC_ENABLED=true` is an additional independent gate for the portfolio
workbook stage job. These flags now default to false and
`GOOGLE_SHEETS_POLL_SECONDS` defaults to 0.

The development API and web server bind to loopback by default. Operational
request endpoints follow the application's local-only trust boundary and do
not authenticate individual users. Before binding beyond localhost or putting
the app behind a shared reverse proxy, add authentication, authorization for
provider/workbook operations and CSRF protections; do not expose this API
directly to a network.

Local development starts the workers with:

```sh
npm run db:migrate
npm run dev
```

To inspect status or run one bounded diagnostic cycle without leaving a worker
process running:

```sh
npm run db:ingest-external-data -- status
node scripts/uv.mjs run --locked --project apps/api python -m portfolio_api.recurring_operations --once
node scripts/uv.mjs run --locked --project apps/api python -m portfolio_api.market_data_startup --once
```

Where an already-authorized supervised host is available, the legacy full workers
can run as separate processes against the same migrated database and secret-backed
environment. They are broader than the selected SEC slice. Do not also install an
overlapping cron for the same domains or provision paid workers for this task.
The external-data one-shot CLI remains available for operator-requested runs
and replay; its provider/domain idempotency and run ledger are unchanged. The
separate `portfolio_api.manual_job_runner <request-id> --confirm-run` processes
only one previously queued allowlisted request and exits. It shares the recurring
worker lock; when busy it leaves the request queued and exits nonzero as `DEFERRED`.
It does not poll or schedule future work. See [Workbook Sync Operations](workbook-sync-operations.md)
for its environment gates and Render one-off execution guidance.

The user-managed ChatGPT schedules are not created, edited or activated by the
application. Feed publication is a delivery receipt, not proof an agent
processed its work. A reviewer still explicitly accepts or rejects proposals
and completes research-queue items.

## Zero-cost SEC scheduling proposal

This is an **operator proposal, not an activated schedule**. Use the existing
Windows host and Task Scheduler to invoke one bounded cycle every 15 minutes:

```sh
node scripts/uv.mjs run --locked --project apps/api python -m portfolio_api.cloud_cron --scope sec-data
```

Use a reviewed checkout as the working directory and an owner-controlled process
environment; do not put credentials in command arguments or task XML. Configure
the task not to start a second instance. The database advisory lock is authoritative
across machines. One invocation drains at most one SEC manual request, so two queued
domain requests may require two invocations; this is not an immediate-execution SLA.
The 15-minute trigger checks eligibility, not a 15-minute provider-fetch cadence:
successful SEC domains retain their existing 24-hour cadence and persisted retries.

Set [StartWhenAvailable](https://learn.microsoft.com/en-us/windows/win32/taskschd/tasksettings-startwhenavailable)
for missed time-based triggers; optionally review
[WakeToRun](https://learn.microsoft.com/en-us/windows/win32/taskschd/tasksettings-waketorun)
for sleep. On recovery, run one current due cycle, not one provider call for every
missed interval. Stored next-attempt times, frozen scopes and provider replay budgets
remain authoritative. An offline or powered-off host cannot meet a wall-clock SLA;
Operations must retain the missed/stale state until a successful run and readback.
Test missed-run and duplicate-trigger behavior in the isolated fixture before
proposing production activation.

The checked-in Render service starts only the API. [Render Free](https://render.com/docs/free)
spins down after 15 minutes without inbound traffic; API startup or a UI request
must not be treated as proof that a worker ran. Render has no free background-worker
instance and [Render cron](https://render.com/docs/cronjobs) has a minimum monthly
charge, so neither is the zero-cost scheduler. Do not add keepalive traffic or cloud
configuration to conceal this limitation. Database-backed jobs survive sleeping
Render; the independent host runs their guarded ingestion and the awakened API reads
the resulting observations.

For future permitted market access, schedule bounded price/FX updates after the
relevant exchange closes and provider publication lag, with explicit timezones and
correction overlap. ECB reference FX publishes on working days, not weekends.
Do not enable Yahoo or analyst refresh until the
[provider decision](financial-data-provider-decision.md) prerequisites pass.
Production destination/recovery verification, source contact/mappings, exact write
guards and separately approved recurring activation remain required. Do not register
the task or globally enable production writes as part of local verification.

## Bounded live verification (2026-10-16)

The local worker completed real cycles against PostgreSQL, SEC EDGAR and the configured Google
workbook. A first sandboxed attempt inherited the known loopback port-9 proxy and recorded
SEC/Google network failures. A bounded retry with process-local `NO_PROXY` exclusions reached
both services. The recurring worker now applies those same narrow exclusions when its runtime
detects that exact proxy; the authorized live recheck ran in a direct-network environment, so the
branch itself is covered by deterministic tests.

SEC EDGAR submissions imported 3,122 filing records and reused 2,599 existing records. The result
was `PARTIAL`: 14 documents were marked `DATA_CHECK`, 12 CIK responses did not match the reviewed
issuer mapping, and 14 amendment relationships remain unlinked. SEC Company Facts normalized
13,382 supported facts on replay; 408 retain data-check status, and 12 issuer-name mapping failures
remain explicit. A single mismatched issuer no longer rolls back valid facts for other mapped
companies. Missing identities, unsupported forms/concepts and quality checks remain visible in
the run report.

Google Sheets model inbox discovery was `PARTIAL`: two model contracts were unchanged, with one
existing `CONFLICT`; the research, risk and acknowledgment checks succeeded or replayed without
new submissions. The three role work feeds were published and read-back verified (6, 10 and 10
items). An idempotent later check added one new Data & Universe Steward row after factual state
changed; the other two role feeds were unchanged. Research trigger scanning created 4 records and
replayed 15 unchanged events. Ranking and Execution Pace services ran through existing domain
operations, but inputs still yielded zero Portfolio/Watchlist ranked entries and zero available
Execution Pace decisions. FMP remained disabled because provider storage/display rights and
credentials are not configured. No model revision was added and no model, research, risk or
portfolio proposal was accepted by the worker.

The `--once` process exited cleanly and recorded its stopped heartbeat. A subsequent same-day run
uses the persisted due times and the advisory lock to avoid duplicate provider calls and work-feed
rows. For continuous local operation, `npm run dev` starts the supervised worker process alongside
the existing market-data worker.

## Bounded public-market trigger

`python -m portfolio_api.cloud_cron --scope public-market-data` reuses existing
manual requests, advisory locks and daily external-ingestion identities. It requires
explicit `FX_PROVIDER=ECB_REFERENCE`, existing cloud/recurring flags and writer guards.
With unchanged Yahoo market selection it performs FX only; isolated
`MARKET_DATA_PROVIDER=EODHD_DEMO` adds the fixed AMZN example. It drains at most one
eligible queued request and excludes SEC/FMP/Sheets/model/research work. There is no
new recurring-job table/type. Same-day scopes reuse receipts; missed triggers perform
one bounded current pass. Nonretryable failures stop after one attempt; retryable
failures retain the three-attempt maximum. Durable receipts expose progress/failures.

Proposed existing-host timing: weekdays after 22:30 America/New_York for market+FX,
or after 17:00 Europe/Berlin for ECB-only, with named-timezone DST handling. The host
must be awake; sleeping Render Free is not a scheduler. No timer was registered.
Recovery, source permission, initial reconciliation and a controlled increment precede
separately approved unattended activation.

## Intraday market refresh

The Tracked market refresh workflow uses US equity sessions for its clock.
On regular sessions it targets 09:45, 11:15, 12:45, 14:15 and 15:45 New York time.
On half-days it targets 09:45, 10:30, 11:15, 12:00 and 12:45. The XNYS calendar
filters holidays and early closes before the database job. Each slot has a separate
durable run identity. Rerunning the same slot reuses a successful result.
Manual workflow dispatch gets its own identity. The company **Refresh price**
button submits a durable request, independent of the schedule. With
`MANUAL_OPERATIONS_ENABLED=true`, the API kicks off price-only and market/FX
requests after committing the receipt. The existing market lock and five-minute
cooldown apply. Polling the receipt updates the company's valuation on completion.

**Portfolio → Overview → Refresh prices & FX** queues one request for the
selected portfolio. It pins the completed New York close date when requested and
uses the scheduled held-close collector for exact positive listings and ECB FX
for their currencies and cash. Both steps share a close cycle and the same
market lock as the scheduled workflow. The button follows the stored receipt
and reloads the portfolio after completion. If a scheduled refresh is holding
the lock, the existing request can be resumed once it becomes eligible. The
dashboard uses the API's existing manual runner and requires
`MANUAL_OPERATIONS_ENABLED=true` with an explicit database target.
Other exchanges use the same US reference clock. A single
company UUID limits selection to its Portfolio/Watchlist listings, exact holdings
and accepted valuation listings. An accepted model alone includes only its
valuation listing. The worker freezes the selected listing IDs and venue/ticker
pairs, verifies provider mappings, and uses the existing 90-day correction,
corporate-action and required FX paths. The existing 30-subject limit includes FX.
The run ledger deduplicates successful same-slot reruns and retains failed attempts.

Configure the GitHub environment `tracked-market` with a dedicated direct,
verify-full SQLAlchemy URL in `MARKET_DATABASE_URL` and a project metadata key
in `MARKET_NEON_API_KEY`. Set environment variables `NEON_PROJECT_ID`,
`NEON_BRANCH_ID`, `NEON_ENDPOINT_ID`, and `DATABASE_TARGET_DATABASE`.
Set `TRACKED_MARKET_SCOPE` to the reviewed company UUID for a pilot or explicitly
to `all` for the reviewed universe. Set the repository variable
`TRACKED_MARKET_REFRESH_ENABLED=true` to enable the job on main. Set it to false
to stop future jobs. The web service uses its own credentials.

The worker role needs CONNECT, schema USAGE, SELECT on alembic_version for
readiness and the table privileges in the cloud market policy in
`database_write_target.py`. Its writes cover market observations, FX, corporate
actions, raw evidence, batches and run/attempt receipts. Provision only those
grants. On the first new session compare the latest quote observation ID and
observed time with the company's valuation page. Re-run the same scheduled slot and check the run and observation counts before widening scope.

## Operations dashboard

The four views at `/operations` use the shared responsive table for job and
coverage data. Schedules appear next to each workflow. External times denote
planned checks. Render runs market data on weekdays at 22:40 UTC. The SEC
workflow targets 20:45 New York time on weekdays. Keep these display labels
aligned with the deployed cron and `scheduled-sec.yml`. The labels cannot
verify activation or success. Worker intervals and receipts come from the API.

- **Pipelines** covers deterministic updates. Guidance links to recorded
  issuer outlooks in Holdings and has no scheduled collector. Consensus
  shows the FMP opt-in state. Market diagnostics and historical imports
  remain accessible here.
- **Agents** lists language model tasks by trigger. The weekday 18:15 New York
  window comes from `earnings-releases.yml`. A draft count describes the inbox.
  Quarterly KPI run status remains unavailable without a receipt. Execution
  reviews and investor challenges use the selected portfolio. The separate
  delivery rows cover workbook staging, proposal discovery and research events.
  Delivery alone does not establish that a language model ran.
- **Holdings** shows prices, FX and source evidence by listing. Select a field
  to inspect its provenance or a missing record.
- **Service Connection** shows API connectivity and worker configuration.

The Pipelines view reads `recurring-operations/status`. Its optional
`observed_at` and `recent_runs` cover today and six previous UTC dates,
up to 50 records per pipeline. A market run uses its latest attempt time.
The history omits raw reports and skips resolved market preflights. Older
servers still supply the latest state. An empty cell has no returned record
and gives no assurance that an update succeeded.

The row shows the latest pipeline state, including configuration blocks and
overdue successful jobs based on their next scheduled attempt. A dated cell
shows the most severe outcome. Select it to see each run and its diagnostic.
Started single-job requests for the active universe from the last 30 receipts
also appear as requests. A request and its provider run can describe the same
work. Recent requests in Pipelines and Agents retain scope, retry controls
and receipts. Combined refreshes stay in Pipelines. Workbook staging, sheet
discovery and agent feed requests appear in Agents.

Run uses the existing active-universe endpoint, cooldown and execution gates.
An operator-only queue may wait for an operator. Queuing is not completion.
Holdings uses the selected portfolio's separate close and FX action. Its
price coverage comes from the portfolio valuation response, independently
of job status. The recurring worker indicator excludes external cron services.
