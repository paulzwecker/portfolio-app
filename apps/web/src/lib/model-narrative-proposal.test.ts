import { describe, expect, it } from "vitest";
import { inspectNarrativeProposal } from "./model-narrative-proposal";
import type { ModelNarrative } from "./model-narrative";

const modelId = "10000000-0000-4000-8000-000000000001";
const revision = "10000000-0000-4000-8000-000000000002";
const model: ModelNarrative = {
  model_id: modelId,
  company_id: modelId,
  listing_id: modelId,
  security_id: modelId,
  revision_id: revision,
  assumptions: [
    {
      field: "growth",
      scenario: "BASE",
      forecast_year: 1,
      label: "Growth",
      unit: "ratio",
      value: "0.1",
    },
  ],
  conditions: [],
};
const evidence = [
  {
    source_name: "Accepted assumption",
    relationship: "CONTEXT",
    external_identifier: `model-assumption:${revision}:BASE:1:growth`,
  },
  {
    source_name: "Issuer",
    relationship: "SUPPORTS",
    source_url: "https://issuer.example/report",
    note: "Renewals, page 6",
    published_at: "2020-01-03",
  },
];
const claim = {
  claim_key: "renewals",
  claim_type: "DURABILITY",
  statement: "Customers renew.",
  uncertainty: "Renewals decline.",
  evidence,
};
const draft = {
  contract_type: "InvestmentThesisContractV1",
  contract_version: "1.0.0",
  author_id: "agent",
  external_revision_id: "report-1",
  source_id: "morning-research",
  source_reference: "private-report",
  observed_at: "2020-01-05T00:00:00Z",
  thesis_statement: "Customers renew.",
  rationale: "Renewals drive growth.",
  company_id: modelId,
  security_id: modelId,
  stream_key: "model-narrative:" + modelId + ":renewals",
  claims: [claim],
};
const inspect = (v: unknown) =>
  inspectNarrativeProposal(JSON.stringify(v), model, []);
describe("agent model narrative proposals", () => {
  it("preserves the full portable contract from a report or Sheets preview", () => {
    for (const input of [
      draft,
      { preview_data: { narrative_review_contract: draft } },
    ]) {
      const preview = inspect(input);
      expect(preview.contract).toEqual(draft);
      if (preview.kind !== "condition") throw new Error("Expected condition");
      expect(preview.assumption).toEqual(model.assumptions[0]);
      expect(preview.sources[0].locator).toBe("Renewals, page 6");
    }
  });
  it("checks the selected revision, a thesis breaker and a source per section", () => {
    const section = { ...claim, evidence: [evidence[1]] };
    const proposal = {
      ...draft,
      stream_key: `model-brief:${modelId}:${revision}`,
      uncertainty: "Customers stop renewing.",
      claims: [section, { ...section, claim_key: "risk" }],
    };
    expect(inspect(proposal)).toMatchObject({
      kind: "case",
      sections: [
        { statement: claim.statement },
        { statement: claim.statement },
      ],
    });
    expect(() =>
      inspect({ ...proposal, stream_key: `model-brief:${modelId}:${modelId}` }),
    ).toThrow(/another model or revision/);
    expect(() => inspect({ ...proposal, uncertainty: "" })).toThrow(
      /thesis breaker/,
    );
    expect(() =>
      inspect({ ...proposal, claims: [section, { ...section, evidence: [] }] }),
    ).toThrow(/needs evidence/);
    expect(() => inspect({ ...proposal, claims: [claim] })).toThrow(
      /canonical citation/,
    );
  });
  it("rejects foreign identities, stale condition bases, forged receipts and unsourced assertions", () => {
    expect(() => inspect({ ...draft, company_id: revision })).toThrow(
      /another company/,
    );
    expect(() =>
      inspect({ ...draft, supersedes_revision_id: revision }),
    ).toThrow(/condition changed/);
    expect(() =>
      inspect({ ...draft, claims: [{ ...claim, evidence: [evidence[0]] }] }),
    ).toThrow(/independent evidence/);
    expect(() =>
      inspect({
        ...draft,
        claims: [
          {
            ...claim,
            evidence: [
              ...evidence,
              {
                ...evidence[1],
                external_identifier: "model-narrative-review:forged",
              },
            ],
          },
        ],
      }),
    ).toThrow(/reviewer receipt/);
    expect(() =>
      inspect({ ...draft, status: "WITHDRAWN", claims: [] }),
    ).toThrow(/condition/);
    expect(() =>
      inspectNarrativeProposal(
        JSON.stringify(draft),
        { ...model, revision_id: modelId },
        [],
      ),
    ).toThrow(/accepted assumption/);
  });
});
