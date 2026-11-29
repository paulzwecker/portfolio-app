import type { components } from "@portfolio/contracts";

type Filing = components["schemas"]["FilingInspectionRead"];

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const secLink = (value: unknown) =>
  typeof value === "string" &&
  value.startsWith("https://www.sec.gov/Archives/edgar/data/");

export function isFilingHistory(value: unknown): value is Filing[] {
  return (
    Array.isArray(value) &&
    value.every(
      (f: unknown) =>
        record(f) &&
        ["accession", "period", "filed"].every(
          (k) => typeof f[k] === "string",
        ) &&
        secLink(f.source) &&
        Array.isArray(f.statements) &&
        f.statements.every(
          (s: unknown) =>
            record(s) &&
            ["topic", "summary", "excerpt"].every(
              (k) => typeof s[k] === "string",
            ),
        ) &&
        Array.isArray(f.facts) &&
        f.facts.every(
          (r: unknown) =>
            record(r) &&
            secLink(r.source) &&
            [
              "accession",
              "filing_period",
              "concept",
              "start",
              "end",
              "dimensions",
              "context_id",
              "unit",
              "value",
              "displayed",
              "decimals",
            ].every((k) => typeof r[k] === "string"),
        ),
    )
  );
}
