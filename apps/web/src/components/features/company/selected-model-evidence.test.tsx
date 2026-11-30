import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isCompanyResearch,
  type CompanyResearch,
  type ModelInputEvidence,
  type ModelRevisionProposalRead,
  type ResearchRevision,
} from "@/lib/domain-contracts";
import {
  SelectedModelEvidence,
  type EvidenceModel,
  selectedAssessments,
  selectedReviewProposals,
} from "./selected-model-evidence";

const api = vi.hoisted(() => ({
  research: undefined as CompanyResearch | undefined,
  proposals: [] as ModelRevisionProposalRead[],
  observations: [] as ModelInputEvidence[],
  query: "",
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(api.query),
}));
vi.mock("@/hooks/use-research", () => ({
  useResearch: (path: string, _v: unknown, _t: number, enabled: boolean) => ({
    data: !enabled
      ? undefined
      : path.endsWith("/research")
        ? api.research
        : path.endsWith("model-input-evidence")
          ? api.observations
          : api.proposals,
    retry: () => {},
  }),
}));
function id(i: number) {
  return `e0000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
}
const companyId = id(1),
  url = "https://example.org/publication";
const selected: EvidenceModel = {
  native: true,
  method: "UFCF_DCF_10Y_FADE",
  modelId: id(2),
  listingId: id(3),
  revisionId: id(4),
  revisionNumber: 2,
  name: "Selected model",
};
const packet: ResearchRevision = {
  id: id(5),
  company_id: companyId,
  security_id: null,
  stream_key: "earnings",
  revision_number: 1,
  contract_version: "1.2.0",
  external_revision_id: "earnings-2026",
  supersedes_revision_id: null,
  author_id: "Reviewer",
  source_id: "release",
  source_reference: url,
  observed_at: "2026-10-21T13:00:00Z",
  recorded_at: "2026-10-21T15:00:00Z",
  status: "PUBLISHED",
  rationale: "Reported margin changed after a contract renewal.",
  uncertainty: null,
  content_fingerprint: "a".repeat(64),
  forecasts: [],
  assessments: [
    {
      id: id(6),
      assessment_type: "BUSINESS_OUTLOOK",
      status: "AVAILABLE",
      narrative: "Issuer update",
      status_reason: null,
      confidence: "UNASSESSED",
      uncertainty: null,
    },
  ],
  earnings_review: {
    base_revision_id: id(4),
    listing_id: id(3),
    driver: "ebit_margin",
    conclusion: "CHANGE",
    period: "Q3 FY2026",
    period_end: "2026-09-30",
    comparable_period: "Base FY2026 operating margin",
    accepted_base_year_one: "0.1025",
  },
  evidence: [
    {
      id: id(7),
      source_url: url,
      source_name: "Issuer quarterly release",
      published_at: "2026-10-18",
      excerpt: "Operating margin increased.",
      source_document_id: null,
      source_document_title: null,
      external_identifier: null,
      note: null,
    },
  ],
};
const research = (current = packet, history = [current]): CompanyResearch => ({
  company_id: companyId,
  as_of: null,
  known_at: null,
  streams: [{ stream_key: "earnings", current_revision: current, history }],
});
const proposal = {
  id: id(8),
  producer_id: "Reviewer",
  status: "PENDING",
  submitted_at: "2026-10-22T10:00:00Z",
  proposal: {
    company_id: companyId,
    model_id: id(2),
    valuation_listing_id: id(3),
    base_revision_id: id(4),
    source_reference: url,
    authored_at: "2026-10-21T15:00:00Z",
    rationale: "New terms reported.",
    method: {
      methodology: "UFCF_DCF_10Y_FADE",
      inputs: {
        scenarios: [
          {
            scenario: "BASE",
            years: [{ forecast_year: 1, ebit_margin: "0.1255" }],
          },
        ],
      },
    },
    supporting_evidence: [
      {
        evidence_type: "RESEARCH_REVISION",
        reference_id: id(5),
        relationship: "SUPPORTS",
      },
    ],
  },
} as unknown as ModelRevisionProposalRead;
const observation: ModelInputEvidence = {
  id: id(9),
  revision_id: id(4),
  metric: "net_revenue",
  unit: "EUR million",
  value: "0",
  fiscal_period: "Q3 FY2026",
  period_end: "2026-09-30",
  basis: "Group reported currency",
  kind: "REPORTED_ACTUAL",
  as_of: "2026-10-21",
  source_url: url,
  locator: "Table 2",
  publisher: "Synthetic issuer",
};
const render = (model = selected) =>
  renderToStaticMarkup(
    <SelectedModelEvidence companyId={companyId} model={model} />,
  );
beforeEach(() => {
  api.research = research();
  api.proposals = [proposal];
  api.query = "";
  api.observations = [];
});
describe("selected model evidence", () => {
  it("ties the published conclusion, accepted/proposed input, source date and review destination to the exact model", () => {
    const view = render();
    for (const label of [
      "Review a change",
      "Accepted base year 1 · EBIT margin",
      "10.25%",
      "Proposed · EBIT margin",
      "12.55%",
      "Issuer quarterly release",
      "Oct 18, 2026",
      url,
      `model=${id(2)}`,
      `listing=${id(3)}`,
      `proposal=${id(8)}`,
    ])
      expect(view).toContain(label);
  });
  it.each([
    ["RETAIN", "Keep the assumption"],
    ["INSUFFICIENT_EVIDENCE", "Wait for evidence"],
  ] as const)(
    "presents the published %s decision without projecting a change",
    (conclusion, wording) => {
      api.research = research({
        ...packet,
        earnings_review: { ...packet.earnings_review!, conclusion },
      });
      const view = render();
      expect(view).toContain(wording);
      expect(view).not.toContain("Proposed · EBIT margin");
    },
  );
  it.each([
    { method: "OWNER_CASH_FLOW_10Y" },
    { method: "RESIDUAL_INCOME_10Y_FADE" },
    { method: "SOURCE_SCENARIO" },
    { revisionId: id(99) },
    { listingId: id(99) },
    { modelId: null },
    { native: false },
  ])(
    "keeps unrelated or incomplete model identities outside the DCF assessment (%s)",
    (patch) => {
      const model = { ...selected, ...patch };
      const view = render(model);
      expect(selectedAssessments(companyId, model, research())).toEqual([]);
      expect(view).not.toContain("contract renewal");
      expect(view).not.toContain("12.55%");
    },
  );
  it("suppresses withdrawn, superseded and unsourced passages and foreign company packets", () => {
    for (const changed of [
      { ...packet, status: "WITHDRAWN" as const },
      { ...packet, evidence: [] },
      { ...packet, company_id: id(99) },
      { ...packet, source_reference: "https://example.org/unrelated" },
      { ...packet, evidence: [{ ...packet.evidence[0], excerpt: " " }] },
    ]) {
      expect(
        selectedAssessments(
          companyId,
          selected,
          research(changed, [packet, changed]),
        ),
      ).toEqual([]);
    }
    expect(selectedAssessments(id(88), selected, research())).toEqual([]);
  });
  it.each([
    { company_id: id(99) },
    { model_id: id(99) },
    { base_revision_id: id(99) },
    { valuation_listing_id: id(99) },
    { method: { methodology: "OWNER_CASH_FLOW_10Y" } },
  ])("rejects a proposal with another selection (%s)", (change) => {
    const row = {
      ...proposal,
      proposal: { ...proposal.proposal, ...change },
    } as ModelRevisionProposalRead;
    expect(selectedReviewProposals(companyId, selected, [row])).toEqual([]);
  });
  it("requires a matching research revision and distinct open proposal before showing a replacement value", () => {
    for (const proposals of [
      [{ ...proposal, status: "REJECTED" as const }],
      [
        {
          ...proposal,
          proposal: { ...proposal.proposal, supporting_evidence: [] },
        },
      ],
      [proposal, { ...proposal, id: id(10) }],
    ]) {
      api.proposals = proposals;
      const view = render();
      expect(view).toContain("Review a change");
      expect(view).not.toContain("Proposed · EBIT margin");
    }
  });
  it("shows source-matched owner method proposal as a proposal with its issuer source, separate from a DCF conclusion", () => {
    const model = { ...selected, method: "OWNER_CASH_FLOW_10Y" };
    api.proposals = [
      {
        ...proposal,
        proposal: {
          ...proposal.proposal,
          method: { methodology: model.method },
        },
      } as ModelRevisionProposalRead,
    ];
    const view = render(model);
    expect(view).toContain("Proposed model revision");
    expect(view).toContain("New terms reported.");
    expect(view).toContain(
      "Published earnings assessments cover year-one enterprise DCF assumptions",
    );
    expect(view).not.toContain("12.55%");
  });
  it("links only evidence tagged with the selected revision and keeps guidance, analyst consensus and reported actuals distinct", () => {
    api.observations = [
      observation,
      { ...observation, id: id(30), kind: "ANALYST_CONSENSUS" },
      { ...observation, id: id(31), kind: "MANAGEMENT_GUIDANCE" },
      {
        ...observation,
        id: id(32),
        revision_id: id(99),
        metric: "foreign_metric",
      },
    ];
    const view = render();
    for (const label of [
      "Reported actual",
      "Analyst consensus",
      "Management guidance",
      "Synthetic issuer",
      "0 EUR million",
      "Group reported currency",
      "metric=net_revenue",
      `evidenceRevision=${id(4)}`,
      "#consensus-estimates",
    ])
      expect(view).toContain(label);
    expect(view).not.toContain("foreign_metric");
    expect(render({ ...selected, revisionId: id(90) })).toContain(
      "No analyst estimate, guidance or reported observation is linked",
    );
  });
  it("preserves the portfolio model return path for issuer and proposal drill-downs", () => {
    api.query = "from=portfolio&back=models";
    const view = render();
    expect(view).toContain("from=portfolio&amp;back=models");
    expect(view).toContain("#model-proposals-title");
  });
  it("validates the optional release assessment before rendering an investor conclusion", () => {
    expect(isCompanyResearch(research())).toBe(true);
    for (const change of [
      { conclusion: "BUY" },
      { driver: "unmapped_driver" },
      { accepted_base_year_one: null },
      { base_revision_id: "broken" },
      { listing_id: null },
      { period_end: "not-a-date" },
      { comparable_period: " " },
    ]) {
      const invalid = {
        ...packet,
        earnings_review: { ...packet.earnings_review, ...change },
      } as unknown as ResearchRevision;
      expect(isCompanyResearch(research(invalid))).toBe(false);
    }
    expect(
      isCompanyResearch(research({ ...packet, earnings_review: null })),
    ).toBe(true);
  });
});
