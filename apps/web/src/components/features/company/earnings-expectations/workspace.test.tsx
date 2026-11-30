import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  isCaptureRequest,
  isExpectationCapture,
  isExpectationDecision,
  isDecisionRequest,
  isExpectationComparison,
  isExpectationCrossChecks,
  type ExpectationComparison,
  type FrozenObservation,
} from "@/lib/earnings-expectations";
import { ComparisonCard } from "./workspace";
import { showAssumption } from "./decision-form";

const uuid = (n: number) =>
  `70707070-7070-4070-8070-${String(n).padStart(12, "0")}`;
const observation: FrozenObservation = {
  id: uuid(1),
  revision_id: uuid(2),
  kind: "ANALYST_CONSENSUS",
  metric: "processed volume",
  period_end: "2025-09-30",
  fiscal_period: "Q3 2025",
  as_of: "2025-09-15",
  retrieved_at: "2025-09-16T10:00:00Z",
  value: "4",
  unit: "USD billion",
  basis: "Consolidated",
  publisher: "Consensus publisher",
  locator: "Q3 forecast table",
  source_url: "https://research.example/forecast",
};
const comparison: ExpectationComparison = {
  expectation: observation,
  actual: {
    ...observation,
    id: uuid(3),
    kind: "REPORTED_ACTUAL",
    value: "4500",
    unit: "USD million",
    publisher: "Issuer",
    as_of: "2025-10-05",
    retrieved_at: "2025-10-05T12:00:00Z",
    source_url: "https://issuer.example/results",
  },
  status: "CONTEXT_ONLY",
  reason: "The volume is an operating indicator.",
  delta: "0.5",
  relative_delta: "0.125",
  field: null,
  published_at: "2025-10-05",
  event_key: "Q3",
  event_source_url: "https://issuer.example/results",
  comparison_digest: "e".repeat(64),
  decision_key: "a".repeat(64),
};
const capture = {
  model_id: uuid(6),
  listing_id: uuid(7),
  revision_id: observation.revision_id,
  reporting_period_end: "2025-09-30",
  expected_release_date: "2025-10-05",
  release_source_url: "https://issuer.example/calendar",
  evidence_ids: [observation.id],
  gaps: [],
};
const decision = {
  comparison_digest: comparison.comparison_digest,
  comparison: { actual_id: uuid(3), expectation_id: observation.id },
  outcome: "WAIT",
  rationale: "Payment volume moved.",
  reopen_trigger: "Reported net revenue",
  reopen_on: null,
  missing_evidence: "Volume-to-revenue bridge",
  replacement: null,
  previous_decision_id: null,
};
describe("earnings review workflow", () => {
  it("validates frozen figures, event timing and accepted revision identity", () => {
    expect(isCaptureRequest(capture)).toBe(true);
    expect(isCaptureRequest({ ...capture, release_source_url: null })).toBe(
      false,
    );
    expect(
      isCaptureRequest({
        ...capture,
        reporting_period_end: capture.expected_release_date,
      }),
    ).toBe(false);
    expect(isCaptureRequest({ ...capture, evidence_ids: [] })).toBe(false);
    const accepted = {
      ...capture,
      id: uuid(8),
      company_id: uuid(9),
      model_type: "UFCF_DCF_10Y_FADE",
      captured_at: "2025-09-16T11:00:00Z",
      release_source_url: null,
      year_one_anchor: null,
      assumptions: [{ field: "revenue_growth", unit: "ratio", value: "0.22" }],
      observations: [observation],
    };
    expect(isExpectationCapture(accepted)).toBe(true);
    expect(
      isExpectationCapture({ ...accepted, observations: [comparison.actual] }),
    ).toBe(false);
    expect(
      isExpectationCapture({
        ...accepted,
        observations: [{ ...observation, revision_id: uuid(4) }],
      }),
    ).toBe(false);
  });
  it("compares scaled figures in the unit of the frozen comparator with separate source links", () => {
    expect(isExpectationComparison(comparison)).toBe(true);
    const html = renderToStaticMarkup(
      <ComparisonCard row={comparison} assumptions={[]} />,
    );
    for (const text of [
      "Operating context",
      "4500 USD million",
      "4 USD billion",
      "0.5 USD billion",
      "12.5% relative",
      observation.source_url,
      comparison.actual.source_url,
    ])
      expect(html).toContain(text);
    expect(html).not.toContain("0.5 USD million");
  });
  it("requires an actual on the reported side of a comparison", () => {
    expect(
      isExpectationComparison({
        ...comparison,
        actual: { ...comparison.actual, kind: "MANAGEMENT_GUIDANCE" },
      }),
    ).toBe(false);
  });
  it("keeps uncomparable observations visible without inventing a surprise", () => {
    const html = renderToStaticMarkup(
      <ComparisonCard
        row={{
          ...comparison,
          status: "LATE_CAPTURE",
          delta: null,
          relative_delta: null,
          expectation: null,
        }}
        assumptions={[]}
      />,
    );
    expect(html).toContain("Captured after disclosure");
    expect(html).toContain("Captured comparator");
    expect(html).not.toContain("Before release");
    expect(html).toContain("No comparable figure captured.");
    expect(html).not.toContain("Difference from expectation");
  });
  it("shows ratios as percentages and diluted shares in billions", () => {
    expect(
      showAssumption({ field: "revenue_growth", value: "0.22", unit: "ratio" }),
    ).toBe("22%");
    expect(
      showAssumption({
        field: "diluted_shares",
        value: "0.305",
        unit: "billion shares",
      }),
    ).toBe("0.305 billion shares");
  });
  it("requires missing evidence for a wait and an explicit replacement for revise", () => {
    expect(isDecisionRequest(decision)).toBe(true);
    expect(isDecisionRequest({ ...decision, missing_evidence: null })).toBe(
      false,
    );
    expect(
      isDecisionRequest({
        ...decision,
        outcome: "REVISE",
        missing_evidence: null,
      }),
    ).toBe(false);
    expect(
      isDecisionRequest({
        ...decision,
        outcome: "REVISE",
        missing_evidence: null,
        replacement: "0.22",
      }),
    ).toBe(true);
  });
  it("verifies decision provenance and refuses unsafe evidence links", () => {
    const receipt = {
      ...decision,
      id: uuid(10),
      capture_id: uuid(8),
      decision_key: comparison.decision_key,
      company_id: uuid(9),
      listing_id: uuid(7),
      model_id: uuid(6),
      revision_id: uuid(2),
      actual_id: uuid(3),
      expectation_id: uuid(1),
      event_key: "Q3",
      metric: "processed volume",
      field: null,
      fiscal_period: "Q3 2025",
      period_end: "2025-09-30",
      unit: null,
      accepted_value: null,
      source_url: comparison.event_source_url,
      recorded_at: "2025-11-01T10:00:00Z",
      proposal_id: null,
    };
    expect(isExpectationDecision(receipt)).toBe(true);
    expect(isExpectationDecision({ ...receipt, proposal_id: uuid(11) })).toBe(
      false,
    );
    expect(
      isExpectationCrossChecks([
        {
          reason: "Reconcile quarters",
          source_urls: ["javascript:alert(1)"],
          expectation_ids: [uuid(3)],
        },
      ]),
    ).toBe(false);
    expect(
      isExpectationComparison({
        ...comparison,
        actual: {
          ...comparison.actual,
          source_url: "https://private@issuer.example",
        },
      }),
    ).toBe(false);
  });
});
