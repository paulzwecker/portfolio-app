import { expect, it } from "vitest";
import {
  combine,
  splitPaper,
  headings,
  paperChecks,
  figureIssues,
  parseFigure,
  figureCode,
} from "./paper";
const fields = [
  "Investment thesis",
  "Rationale",
  "Thesis breakers",
  "Quality · 1",
].map((label, i) => ({
  label,
  key: ["thesis", "reason", "breaker", "claim/quality"][i],
  value: ["A durable franchise.", "Evidence.", "Watch churn.", "Renewals."][i],
  limit: 200,
  min: 1,
}));
it("keeps a renamed paper, free chapters and the evidence identity across a round trip", () => {
  const next = combine("Issuer", fields)
    .replace("# Issuer", "# Pricing power")
    .replace("Evidence.", "Evidence.\n\n## Growth\n\nWatch volumes.");
  const values = splitPaper(next, fields);
  expect(values["claim/quality"]).toBe("Renewals.");
  expect(
    combine(
      "Issuer",
      fields.map((f) => ({ ...f, value: values[f.key] })),
    ),
  ).toBe(next);
  expect(() =>
    splitPaper(next.replace("## Quality", "## New"), fields),
  ).toThrow();
  expect(() => splitPaper(next + "\n## Rationale", fields)).toThrow();
});
it("does not interpret headings or made-up numbers inside a chart as research", () => {
  const spec = figureCode({
    kind: "chart",
    keys: ["price:missing"],
    title: "Latest price",
  });
  const text =
    "## Sales\n\n```portfolio\n" + spec + "\n```\n\n```\n## FY2025\n```";
  expect(headings(text)).toHaveLength(1);
  expect(figureIssues(text)).toEqual([
    "A chart references an unavailable data series.",
  ]);
  expect(paperChecks(text)).toHaveLength(5);
  expect(
    parseFigure(JSON.stringify({ ...JSON.parse(spec), values: [9] })),
  ).toBeNull();
  expect(
    parseFigure(
      figureCode({
        kind: "flow",
        title: "Renewals",
        steps: ["Check", "Risk?", "Review", "Monitor"],
      }),
    )?.kind,
  ).toBe("flow");
});
