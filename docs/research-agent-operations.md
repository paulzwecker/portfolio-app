# Research Agent Operations Contract

Version `1.0.0` defines role-specific work delivery and append-only receipts for the three
external research automations. The API schema is the contract authority; its generated form is
`packages/contracts/openapi.json` and the interactive schema is available at `/docs`.

## Role boundaries

| Role                        | Owns                                                                                             | Does not own                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `DATA_UNIVERSE_STEWARD`     | Provider freshness, identity/mapping issues, factual ingestion status and explicit data blockers | Thesis judgments, model assumptions, lifecycle, holdings or targets       |
| `PORTFOLIO_THESIS_SENTINEL` | New research triggers, evidence review, thesis/research proposals and review completion          | Automatic model acceptance, scores, lifecycle, holdings or targets        |
| `MODEL_ALLOCATION_STEWARD`  | Model integrity/re-underwriting, current portfolio context and reviewed allocation questions     | Automatic assumption acceptance, target changes, holdings or transactions |

## Work retrieval and transport

Call `POST /v1/research-agent-operations/{agent_role}/work` with a
`ResearchAgentWorkRequest` (`as_of`, `limit`, `offset`, and optional `portfolio_id`). The response
is `ResearchAgentWorkContractV1` version `1.0.0`. It contains bounded canonical work payloads,
stable work keys and fingerprints, a delivery ID, and status from the latest receipt. A successful
API response is recorded as delivery. Repeated retrieval of unchanged work reuses its delivery
receipt; completed unchanged work is omitted. Refresh triggers first with
`POST /v1/research-triggers/refresh` when the Sentinel needs newly detected source events.

The direct work/research/status/acknowledgment APIs use the trusted local boundary
in development and require the server proxy token outside development. Model revision
proposal routes instead require their dedicated agent/reviewer credentials, including
in development. These role credentials are scoped to model proposals. Broader hosted
agent work/research access needs its own reviewed authorization design. Keep the broad
proxy credential out of agent prompts and workbook cells. For the three
off-host automations, an operator manually publishes bounded work from `/model-sync` to the fixed
`Application Agent Work Feed` tab. `POST
/v1/google-sheets-agent-operations/{agent_role}/work/publish` accepts only the three role
constants, at most ten items, and no caller-supplied tab or range. It appends a version `1.0.0`
manifest and immutable work rows, then records a `GOOGLE_SHEETS` delivery receipt only after
read-back verification. Exact replays add no rows. This operation is manual and does not create
or change an agent schedule.

Each work row contains a complete `ResearchAgentWorkItemRead` JSON object in `work_item_json`.
Use `payload.work_identity` and `payload.acknowledgment_contract` verbatim when reporting
progress. The feed is append-only and pages are bounded; a later page is requested by the
operator with an offset. `current_status` is the state captured at feed publication time; later
acknowledgments are separate append-only contracts in the acknowledgment inbox. Before repeating
unchanged work, check for a matching receipt by role, work type, key, fingerprint and channel. Skip
`COMPLETED`; if a receipt references a proposal, do not republish the same proposal while it awaits
review. A published feed is a delivery, not proof the automation read or processed it.

Use `GET /v1/research-agent-operations/events` to inspect delivery, failure and receipt history.
The query accepts `agent_role`, `work_key`, and `limit`.
Check a proposal's current review state at
`GET /v1/research-agent-operations/proposals/{proposal_domain}/{candidate_id}` where the domain is
`MODEL`, `RESEARCH`, `THESIS`, or `RISK`. This returns current status, conflict/check reason,
reviewer decision and any accepted revision reference.

## Acknowledgment and completion

Publish a `ResearchAgentAcknowledgmentContractV1` version `1.0.0` to
`POST /v1/research-agent-operations/acknowledgments`, or publish it through the fixed Google
Sheets inbox `Application Agent Work Acknowledgment Inbox` and run
`POST /v1/google-sheets-agent-operations/check`. The Sheet publisher appends the contract in the
same five-column chunked format as the other application inboxes. It never edits older receipts.

Every receipt identifies the role, work type/key/fingerprint, delivery channel, external update
ID, agent run, actor, status and observed time. `BLOCKED`, `SOURCE_UNAVAILABLE`, `STALE_SOURCE`,
and `UNRESOLVED_REVIEW` require a reason. Proposal references may identify a model, research,
thesis or risk candidate. Exact replay of an `external_update_id` is idempotent; reusing it with
changed content conflicts. A receipt based on an older delivery is recorded as `STALE_SOURCE`
when a newer work fingerprint has already been delivered.

Acknowledgment is not Research Queue completion and does not accept a proposal. `COMPLETED` records
that the agent finished its assigned review; an analyst still closes a Research Queue task through
the local `/v1/research-queue/{task_id}/complete` route/UI. Use the existing Google Sheets candidate
preview/accept/reject endpoints for human proposal decisions. Proposal state is returned as context
when an acknowledgment references a known candidate.

Delivery failures are recorded with `POST /v1/research-agent-operations/delivery-failures` and a
unique `attempt_id`; retry success is a separate delivery event. Google Sheets publishers record
success only after write/read-back verification and persist failed publication attempts without
turning those failures into successful delivery receipts.

## Existing source and proposal interfaces

- Trigger list and context: `GET /v1/research-triggers`,
  `GET /v1/research-triggers/{trigger_id}/context`.
- Research queue and history: `GET /v1/research-queue`,
  `GET /v1/research-queue/history`.
- Current portfolio state: `GET /v1/portfolios/{portfolio_id}/overview`.
- Ingestion freshness: included in Data & Universe Steward work items and available in the
  operational ingestion status report.
- Model proposals: `POST /v1/google-sheets-sync/check`, then candidate list, preview and explicit
  accept/reject routes.
- Research/thesis proposals: `POST /v1/google-sheets-research-sync/check`, then candidate list,
  preview and explicit accept/reject routes.
- Risk proposals: `POST /v1/google-sheets-risk-sync/check`, then candidate list, preview and
  explicit accept/reject routes.
- Unified proposal status: `GET /v1/research-agent-operations/proposals/{domain}/{candidate_id}`.
- Existing authoring contracts remain `FinancialModelContractV1` / portable model v2,
  `ResearchRevisionContractV1` 1.0.0 or 1.1.0, `InvestmentThesisContractV1` 1.0.0 or 1.1.0, and
  `RiskAssessmentContractV1` 1.0.0. Their domain validators remain authoritative.

## Reviewing the investment case alongside the model

Each published condition links an investor's statement, review trigger and independent source to one accepted model revision, scenario, year and assumption. The model workspace shows the value at review and the current value. The research queue tests the same link as of the requested cutoff.

| Event | Agent work | Investor decision |
| --- | --- | --- |
| A linked input changes or becomes unavailable | The Thesis Sentinel reviews the original condition and current model revision. | Confirm, revise or withdraw the condition with a source. |
| A new filing, relevant operating report, guidance update or staged estimate arrives | The Sentinel checks whether the disclosure supports or challenges the condition. An unmatched staged metric enters one separate review for the model. | Keep the existing condition, publish a sourced revision or record the unresolved question. |
| An investor publishes, revises or withdraws a linked condition | The Model Allocation Steward reviews the affected assumption, its prior binding and the valuation listing. | Retain the current number or review a proposed model revision. |

For a driver, the task matches metric identity, fiscal period type and end date. A native first-year assumption needs an explicit sourced fiscal anchor. Review currency, scale, accounting basis, scope and source quality before comparing values. A whole-company filing is a prompt to inspect its relevance. The work feed includes source record IDs and available public links. A role-scoped portfolio request uses the positive listings in its point-in-time holdings overview for condition tasks.

For a proposed narrative change, attach a full portable `InvestmentThesisContractV1` JSON draft to the private research report. The draft identifies the company, security, model and current accepted revision. Preserve its actual author, source, observation time and stable external revision ID on replay. An update carries the existing stream and claim keys plus the current `supersedes_revision_id`. Include the exact scenario, year and assumption field in the model context evidence. A published condition also needs independently sourced evidence with a locator and the claim's review trigger. A withdrawal identifies the prior accepted revision and gives its rationale.

The investor opens the model's **Narrative → Review agent proposal**, inspects the full draft and explicitly approves it. A pending workbook preview may supply the same portable contract. Preserve the draft for later review if the source, scope or accepted revision has changed. Only a readback from the narrative endpoint establishes acceptance.

Use the existing model inbox for a proposed numerical change. Check the work fingerprint and pending candidates before submitting. Read back the candidate status, then publish the agent acknowledgment if its transport is available. Distinguish the dated private draft, agent acknowledgment, analyst queue completion and accepted revision in the report. The weekday evidence collector can follow the same steps on its existing schedule.

## Cadence and operation

Data checks follow source publication and the documented ingestion cadence; thesis work is
triggered by new material evidence; model and allocation reviews use the existing research queue
and routine review cadence; strategic architecture remains a longer-interval investor review.
The application does not create, edit or activate ChatGPT schedules. Worker and
polling behavior is available behind explicit activation flags. Production rollout
keeps recurring operations disabled and `GOOGLE_SHEETS_POLL_SECONDS=0` until separately
authorized. External ChatGPT runs follow their own schedules. Delivery, acknowledgment,
research completion and acceptance retain separate states. See
[recurring operations](recurring-operations.md) for supported cadence and failure behavior.

Off-host agents use the workbook as transport: read the app-owned work feed and its
`work_item_json.payload.context`; use Application Portfolio State for the separately published
snapshot; publish complete research, thesis, model or risk contracts only through their matching
versioned inbox and bound Apps Script menu; publish acknowledgments through the acknowledgment
inbox. In the currently connected workbook, the separate Thesis Watch Feed tab is not provisioned;
trigger and context are included in Sentinel work items. Keep application credentials outside the
workbook and repository. Data Steward findings can be reported as acknowledgments with source URL
and reason, but canonical factual observations still require a supported provider/import pipeline;
typed company observation proposal batches are implemented with separate, disabled-by-default
agent/reviewer roles. A `DATA_UNIVERSE_STEWARD` can also use an opt-in, allowlisted
company-context read credential, without the general server proxy token. Its
rights do not include model or observation proposals, portfolio information,
or other API routes. All hosted configuration and producer access require separate
operator review/authorization. Workbook transport remains independent.
See [company observation proposals](company-observation-proposals.md),
[Data Universe read access](data-universe-read-access.md), and
[model proposal roles](agent-model-revision-proposals.md).
