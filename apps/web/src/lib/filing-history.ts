import type { components } from "@portfolio/contracts";

type Filing = components["schemas"]["FilingInspectionRead"];

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const filingLink = (value: unknown) =>
  typeof value === "string" &&
  (value.startsWith("https://www.sec.gov/Archives/edgar/data/") ||
    value.startsWith("https://www.adyen.com/press-and-media/") ||
    value.startsWith("https://brand.adyen.com/api/asset/"));

export function isFilingHistory(value: unknown): value is Filing[] {
  return (
    Array.isArray(value) &&
    value.every(
      (f: unknown) =>
        record(f) &&
        ["accession", "period", "filed"].every(
          (k) => typeof f[k] === "string",
        ) &&
        filingLink(f.source) &&
        (f.form === undefined || typeof f.form === "string") &&
        (f.materials === undefined ||
          (Array.isArray(f.materials) &&
            f.materials.every(
              (m: unknown) =>
                record(m) &&
                filingLink(m.source) &&
                typeof m.label === "string" &&
                typeof m.published === "string" &&
                typeof m.sha256 === "string" &&
                Array.isArray(m.sections) &&
                m.sections.every(
                  (section: unknown) => typeof section === "string",
                ),
            ))) &&
        Array.isArray(f.statements) &&
        f.statements.every(
          (s: unknown) =>
            record(s) &&
            (s.source == null || filingLink(s.source)) &&
            ["topic", "summary", "excerpt"].every(
              (k) => typeof s[k] === "string",
            ),
        ) &&
        Array.isArray(f.facts) &&
        f.facts.every(
          (r: unknown) =>
            record(r) &&
            filingLink(r.source) &&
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
