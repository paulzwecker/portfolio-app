# Canonical investment thesis and evidence

## Ownership and boundaries

The thesis domain records source-linked investment opinions by company and
preserves the complete revision history. A thesis does not change lifecycle,
target weights, holdings, scores, model assumptions, Expected IRR, ranks or
execution decisions. It does not calculate an investment recommendation.

Thesis statements and claims are authored opinions. A linked filing or reported
financial observation remains a distinct canonical fact and is displayed with its
own publication/period, provider, currency, quality and recorded-time metadata.
Evidence can support a claim, contradict it, or provide context; the system does not
score evidence strength or resolve disagreements automatically.

## Relational model

- `InvestmentThesisRevision` is an immutable full snapshot for a company research
  stream. It records company/optional security identity, contract and external
  revision IDs, author/source, observation and application recorded times, thesis
  statement, confidence, rationale, uncertainty, status and a content fingerprint.
- `InvestmentThesisClaim` records keyed claims for competitive advantages,
  durability, growth drivers, principal risks, thesis breakers, catalysts,
  important developments and unresolved questions. Claim status and confidence
  are explicit, and a claim can carry its own uncertainty.
- `InvestmentThesisEvidence` relates a claim to a source document, an exact
  reported-fundamental observation, or a source URL/identifier. The relationship is
  `SUPPORTS`, `CONTRADICTS` or `CONTEXT`. Canonical document and observation rows
  remain linked by immutable foreign keys; their facts are not copied into thesis
  records.

Each publication is a complete snapshot of the current thesis stream. Claims
removed or changed in a later snapshot remain visible in prior revisions. A
withdrawal is a new empty `WITHDRAWN` revision; it never deletes the prior thesis.
Stable `claim_key` values help the external author keep a claim's identity across
snapshots. Claim keys are scoped to one revision, so changed statements remain
traceable through the revision that published them.

Canonical filing and reported-fundamental evidence must belong to the same company.
When a thesis is security-scoped, linked security-specific evidence must match that
security; company-level facts can still support the thesis. External URLs must use
HTTPS. Publication dates provided on a citation do not rewrite canonical source
dates.

## External publication contract

`InvestmentThesisContractV1` versions `1.0.0` and `1.1.0` are the portable
full-snapshot contracts for the Sheets research agent. Version `1.1.0` optionally
adds `trigger_references` containing canonical trigger IDs and the existing
`NOISE`, `INCREMENTAL`, or `MAJOR-STRUCTURAL` classification with rationale. A
linked trigger must belong to the company, the cited observation cannot predate
trigger detection, and trigger-linked publications require independent HTTPS
source evidence. Accepted links are immutable and appear with the revision history.
The contracts publish through `POST
/v1/investment-thesis-revisions`; `GET /v1/companies/{company_id}/thesis` returns
the current selected revision and descending history per stream. The caller uses
canonical company/security/source IDs and does not connect to PostgreSQL.

The first revision uses `supersedes_revision_id: null`. Each later revision names
the current canonical thesis revision. A stale base returns HTTP 409. An exact
external revision replay returns HTTP 200 `ALREADY_PUBLISHED`; reusing an external
revision ID with changed content returns HTTP 409. New publications return HTTP 201. The author must publish a complete reviewed snapshot; unfinished Sheets edits
remain outside the canonical domain.

```json
{
  "contract_type": "InvestmentThesisContractV1",
  "contract_version": "1.0.0",
  "company_id": "<canonical-company-uuid>",
  "security_id": null,
  "stream_key": "investment-thesis",
  "external_revision_id": "thesis-2026-10-15-r1",
  "supersedes_revision_id": null,
  "author_id": "research-agent",
  "source_id": "google-sheets",
  "source_reference": "https://docs.google.com/spreadsheets/d/<id>/edit#gid=<tab>",
  "observed_at": "2026-10-15T09:00:00Z",
  "status": "PUBLISHED",
  "thesis_statement": "Recurring customer demand may support long-duration compounding.",
  "confidence": "MEDIUM",
  "rationale": "Why the current evidence supports this view.",
  "uncertainty": "What remains unresolved.",
  "claims": [
    {
      "claim_key": "renewal-economics",
      "claim_type": "COMPETITIVE_ADVANTAGE",
      "status": "UNDER_REVIEW",
      "statement": "Renewals may reinforce customer switching costs.",
      "confidence": "MEDIUM",
      "uncertainty": "Cohort data is incomplete.",
      "evidence": [
        {
          "relationship": "SUPPORTS",
          "source_document_id": "<canonical-source-document-uuid>",
          "reported_fundamental_observation_id": null,
          "source_name": "Issuer annual report",
          "external_identifier": "annual-report-2025",
          "source_url": null,
          "published_at": "2026-02-20",
          "excerpt": "Short supporting passage.",
          "note": "Relevant section or context."
        }
      ]
    }
  ]
}
```

## Historical reads

The read API accepts optional `as_of=YYYY-MM-DD` and timezone-aware `known_at`
cutoffs. The former selects thesis revisions authored by the requested date; the
latter limits the result to revisions recorded by the application at that time.
When both are supplied, `known_at` cannot exceed the end of the `as_of` date.
Reads select from stored revisions and never rebuild old opinions from current
claims or evidence. The agent-supplied `observed_at` is provenance rather than a
cryptographically verified timestamp; `recorded_at` is assigned by the
application.

Evidence response data exposes the linked source document and, for reported facts,
the exact observation ID, metric, reporting period, value, currency, unit, filing,
provider, quality, source URL and recorded time. This makes late or uncertain source
coverage visible during historical review.

## Company Explorer and integration limits

The Company Explorer presents the current thesis, keyed claims, confidence,
uncertainty, supporting/contradicting/contextual evidence and source facts. Prior
snapshots appear in **Thesis record** with a comparison to the current text.
Use the editor or the external research workflow for company-wide revisions. For a condition
bound to a specific accepted model input, use the [model Narrative tab](model-narrative.md)
or submit a sourced proposal through the same review inbox.

The API follows the existing private-service trust boundary and adds no new
authentication or authorization system. Expose it to a Sheets research agent only
through the trusted application boundary. This contract is separate from
`ResearchRevisionContractV1`: thesis opinions do not become forecasts, analyst
consensus, model inputs or score assessments automatically. No real thesis data is
seeded or fabricated by this milestone.

## Editing research documents

In **Thesis & risks**, start a thesis for a company with no accepted case or
choose **Edit & discuss** on an existing one. **Edit breakers** opens the
falsifiers directly. Switch sections to work on individual claims and risks.
In **Assessment review**, edit the rationale, counterargument, falsifier,
next check and any applicable strategy explanation before recording an
unchanged assessment or creating a proposal. Decision notes and model
conditions return to the original form for separate confirmation.
The same applies to score assessments, earnings comparisons, queue reviews,
candidate research and lifecycle notes. Only prose returns to those forms.
Scores, dispositions, lifecycle transitions and decisions remain manual.

The document, discussion and versions share the strategy editor. On mobile,
switch views using the three buttons. Draft history and applied changes
stay in the current browser tab. Review the diff before publishing. Only
the reviewed text goes into the company revision or assessment record.
Publishing or discarding clears the local draft. Closing keeps it for later.

Import a single Markdown section from the editor toolbar, or use a structured
translation file for an existing revision. Its first line must be
`<!-- portfolio-thesis COMPANY_UUID STREAM_KEY REVISION_NUMBER -->`.
Each section starts with a level-two heading, followed on the next line by
`<!-- section KEY -->` and then the prose. Keys are `thesis`, `reason`,
`breaker`, `claim/CLAIM_KEY` and `risk/CLAIM_KEY`. Include every nonempty
section once. Import goes to review and never replaces sources or publishes.

The reviewer endpoint `POST /v1/companies/{company_id}/documents/discuss`
sends the active Markdown and supporting context to the configured agent on
request. Replies and suggested edits use English. **Translate to English**
requests a proposal for the active section. Original evidence and previous
revisions stay in their source language. Discussion never publishes changes.

`POST /v1/companies/{company_id}/thesis/edit` checks the current base and
claim keys, restores citations from the database, and appends a complete
revision under the authenticated reviewer's identity. A stale base returns 409. New standalone breakers are allowed on company theses. Model briefs
require sourced claims and retain the accepted model binding. Use the
model condition form for assumption-specific changes. Deploy the API
before the web app. No database migration or backfill is needed.

## Google Sheets transport

The bridge reads the fixed `Application Thesis Inbox` tab and queues complete
`InvestmentThesisContractV1` snapshots for explicit review in `/model-sync`.
Preview and acceptance reuse the canonical thesis publisher, including company and
security validation, evidence ownership, optimistic supersession and exact replay
behavior. At least one claim must carry source evidence for a Sheets publication.
Captured contracts and reviewer decisions remain separate from consensus and model
history. The copy-ready workbook instructions are in
[`ResearchThesisAgentInstructions.md`](../tools/google-sheets/ResearchThesisAgentInstructions.md).

## Investment papers

Open **Thesis & risks**, **Valuation → Narrative** or **Reasoning** in an assumptions review (**Thesis** on mobile). Choose **Edit & discuss** to open the full-screen editor. For the same company, paper and base revision, you can resume your draft from any of these views in the same browser tab. A review uses its accepted model paper when available. Check the revision label before carrying an earlier paper forward. Proposed assumptions provide context for the paper agent. Publishing the paper leaves the model decision open.

In **Write**, collapse **Contents** to see a short line for each chapter. Longer lines mark headings in view. Select a line to reveal its chapter. Collapse the discussion from its right edge. The agent icon reopens the conversation and indicates work in progress, replies and suggestions.

Use **Contents** to jump to a chapter, including inside a folded section. The first Markdown heading is the title. Choose an optional industry template when starting a paper. Replace the questions with your analysis. Use ordinary headings for chapters. Keep the linked Rationale, Thesis breakers and unnumbered claim headings intact. They map back to the original evidence records. Review the diff before publishing.

A useful paper explains why the business earns its returns, compares the thesis with disconfirming evidence and ties a dated observation to cash generation and the model. Include a falsifiable condition and the next check. Editorial prompts are heuristics. The reviewer verifies the facts and sources. Agent changes are suggestions.

**Suggest edits** opens by default for a company paper. Sent messages appear immediately. For a full rewrite the agent returns replacement bodies indexed by section. The server rebuilds the exact Markdown changes, checks anchors and source links and groups longer responses into up to eight review controls. The paper request allows 140 seconds for generation. A timeout leaves the draft unchanged. **Retry** resubmits the same question and mode against the current draft. Check that the selected passages and evidence are still relevant before accepting.

**Insert chart** offers Financials, Business units and Price & value. In Financials select Annual or Quarterly, then choose up to ten series with matching units. Reported figures, estimates, guidance and accepted projections stay separate. Use the date fields to limit the period and choose Line, Area or Bar. Check **Values & sources** for the period, basis and provenance. A missing observation does not mean zero. Estimates and guidance reflect available coverage. Relative DCF years use an explicitly labeled fiscal calendar assumption based on the last annual reporting date available at the model cutoff. They are omitted without a consistent month-end calendar.

Charts use fenced portfolio JSON with series keys resolved against the company's listing. The chart builder no longer offers decision flows. Components never execute code or supply financial values. The current view refreshes on load. Archived model papers request data known when recorded. Fair value points represent recorded model revisions in the listing currency.

The review note accompanies the proposed model as rationale. When the accepted revision changes, open the older paper and inspect the proposed passage. Edit it or ask the assistant to reconcile the whole paper. Publishing a reviewed model brief starts revision one for that model revision, retains the previous paper and copies the evidence relationships after validation. A company-wide paper remains independent and uses a date comparison when one model is available. Model acceptance never publishes prose. No database migration or backfill is required.
