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

type FilingPage = components["schemas"]["CompanyFilingPage"];

export function isFilingPage(value: unknown): value is FilingPage {
  const validRow = (r: unknown) =>
    record(r) &&
    typeof r.accession === "string" &&
    /^[0-9]{10}-[0-9]{2}-[0-9]{6}$/.test(r.accession) &&
    typeof r.form === "string" &&
    typeof r.filed === "string" &&
    (r.period_end === null || typeof r.period_end === "string") &&
    typeof r.review_required === "boolean" &&
    typeof r.source_url === "string" &&
    /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/[0-9]+\/[0-9]{18}\/[A-Za-z0-9_-]+\.html?$/.test(
      r.source_url,
    );
  return (
    record(value) &&
    Array.isArray(value.filings) &&
    value.filings.every(validRow) &&
    Array.isArray(value.latest_results) &&
    value.latest_results.every(validRow) &&
    (value.next_cursor === null ||
      (typeof value.next_cursor === "string" &&
        /^\d{4}-\d{2}-\d{2}\|[0-9]{10}-[0-9]{2}-[0-9]{6}$/.test(
          value.next_cursor,
        )))
  );
}
