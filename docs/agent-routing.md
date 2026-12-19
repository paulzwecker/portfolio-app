# Investment research agents

[Task matrix and provider boundary](../apps/api/src/portfolio_api/agent_router.py) · [Investment papers](investment-thesis.md#investment-papers)

## Configure the API

Set all six variables together in each process that runs an agent. The initial values are:

```dotenv
MODEL_LIGHT=gpt-6-luna
MODEL_MEDIUM=gpt-6.2-sol
MODEL_HARD=gpt-6.3-astra
REASON_LIGHT=low
REASON_MEDIUM=medium
REASON_HARD=high
```

Keep the existing server credentials separate. Research uses `EARNINGS_AGENT_API_KEY`. Execution retains its own credential, feature switches, reviewer identity and publication controls. Changing a model never grants authority. Render applies saved values on the next deployment. An independent GitHub Actions job uses its own environment.

If all six variables are absent, Auto uses the former `EARNINGS_AGENT_MODEL` or `EXECUTION_REVIEW_MODEL` and the provider's default effort. Manual profiles and comparisons require the new configuration. A partial set is a configuration error. Check model availability and supported efforts before a release. No automatic retry or downgrade occurs after a provider failure.

## How routing works

The matrix assigns a model tier, an independent effort tier, timeout and completion budget to each task. Entries for planned capabilities do not activate jobs. Domain modules keep control of data access, evidence and output validation. The investor must review each proposed change.

| Action         | Model              | Effort               |
| -------------- | ------------------ | -------------------- |
| Auto           | Task policy        | Task policy          |
| Quick          | Light              | Light                |
| Standard       | Medium             | Medium               |
| Deep           | Hard               | Hard                 |
| Compare models | One call per model | Medium for all three |

Auto uses explicit workflow actions and deterministic English and German wording rules. It never uses the contents of a filing or paper as a routing instruction. Wording can be ambiguous. Check the returned model and effort and select a manual profile when needed. A manual selection applies to the next requests in the current editor. Retry preserves the original selection.

Examples include Light with Medium effort for KPI extraction, Medium with High effort for strategy fit, and Hard with High effort for model proposals and full rewrites. The provider has no tools to approve or publish changes.

## Compare a company paper

Open **Thesis & risks → Edit & discuss → Suggest edits**. Resolve pending suggestions, enter a prompt, select **Compare models**, then confirm three billable requests. All three receive the same evidence snapshot, source draft, conversation and instructions. They run in parallel. The comparison uses `REASON_MEDIUM` even for Quick and Deep. A provider error leaves the other results available. The API checks the base revision before and after generation. No new paper or model revision is published.

Switch between **Read papers** and **Show changes**. On a small screen select each model in turn. **Review this version** sends its suggestions to the usual diff. Dismiss them to revisit the comparison while the same draft is open. Comparison results are temporary. Editing the draft, closing the editor or reloading can clear the results.

### Microsoft acceptance exercise

Use the same company paper and listing for every result. Record the accepted model revision and data cutoff. Suggested prompt:

> Rewrite this investment paper in professional English for an investment committee. Reconcile the thesis with our latest accepted financial model. Challenge the assumptions behind AI infrastructure investments, explain the implications for incremental returns on capital and free cash flow per share, and include relevant charts from our database. Define measurable thesis breakers and identify evidence gaps. Preserve existing citations.

Score each paper from 1 to 5 on evidence fidelity, reconciliation to the accepted scenarios, capital economics, falsifiable breakers and readability. Check dates, currencies, cash versus lease commitments, and the per-share denominator. Verify every figure against its source. Flag invented observations or broken citations separately and exclude such results from acceptance. Record latency and estimated cost next to quality. One issuer provides a pilot, not a general model ranking.

## Observability and recovery

Expand the model line to inspect returned model ID, effort, duration, available token counts and estimated USD. Standard short-context [API prices](https://developers.openai.com/api/docs/models) are dated in the matrix module. Reasoning tokens are already included in output. Estimates exclude special billing terms and cache writes. Unknown rates or missing totals remain unavailable.

The API emits one structured `agent_usage` log per provider attempt, including a run ID and failure class. No prompts, text, holdings or credentials are logged by this handler. Provider success does not imply domain validation or acceptance. Document decisions are kept with the local draft. Review conversations store receipts with their turns. There is no aggregate analytics database or scheduled comparison.

Deploy the API before the web client. Verify readiness and one authenticated draft without publication. No SQL migration is required. To revert routing, restore the previous complete tier set or remove all six together with the legacy model IDs still set and redeploy. Keep the receipt-aware API when reading review turns written by this release.
