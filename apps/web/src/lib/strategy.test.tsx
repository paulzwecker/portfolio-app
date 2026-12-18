import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MarkdownDocument } from "@/components/editor/markdown-document";
import { applyEdits, isMandate, strategyMarkdown } from "./strategy";

const revision = {
  portfolio_id: "p",
  version: 1,
  recorded_at: "2026-01-01",
  reason: "First",
};
const params = { horizon_years: 10, annual_return_pct: "12.5" };
const markdown = "## Exit policy\n\n- **Debt**\n- Customer losses";
it("validates document mandates with an optional concentration limit", () => {
  for (const max_position_pct of [undefined, null, "8.25", "100"]) {
    expect(
      isMandate({
        ...revision,
        rules: { ...params, markdown, max_position_pct },
      }),
    ).toBe(true);
  }
  for (const max_position_pct of ["", "0", "100.1", "NaN", false, 9]) {
    expect(
      isMandate({
        ...revision,
        rules: { ...params, markdown, max_position_pct },
      }),
    ).toBe(false);
  }
  for (const bad of [
    { markdown: "  " },
    { markdown: "x".repeat(24001) },
    { markdown, quality: "mixed" },
  ]) {
    expect(isMandate({ ...revision, rules: { ...params, ...bad } })).toBe(
      false,
    );
  }
  expect(strategyMarkdown({ ...params, markdown })).toBe(markdown);
});
it("brings legacy text into an editable document without interpreting its punctuation", () => {
  const text = strategyMarkdown({
    ...params,
    screening: "Sales > 10%",
    quality: "*Cash* per share",
    durability: "Moat",
    valuation: "DCF",
    pipeline: "Assess",
    risk: "Debt",
    sizing: "Small",
  });
  const html = renderToStaticMarkup(<MarkdownDocument value={text} />);
  expect(html.match(/<h2>/g)).toHaveLength(7);
  expect(html).toContain("*Cash* per share");
  expect(html).toContain("Sales &gt; 10%");
});
it("renders tables and safe links without active HTML, remote images or script URLs", () => {
  const html = renderToStaticMarkup(
    <MarkdownDocument
      value={
        markdown +
        "\n\n|Factor|Weight|\n|---|---|\n|Growth|20%|\n\n[Report](https://example.org) ![image](https://example.org/x) [bad](javascript:alert)\n\n<script>alert(1)</script>"
      }
    />,
  );
  expect(html).toContain("<strong>Debt</strong>");
  expect(html).toContain("<table>");
  expect(html).toContain('href="https://example.org"');
  expect(html).not.toMatch(/<img|<script|javascript:/i);
});
it("applies independent exact excerpts once against the original text", () => {
  const edit = (before: string, after: string) => ({ before, after });
  expect(applyEdits("abc", [edit("a", "b"), edit("b", "d")])).toBe("bdc");
  expect(applyEdits("", [edit("", "first draft")])).toBe("first draft");
  expect(applyEdits("abc", [edit("ab", "b"), edit("bc", "c")])).toBeNull();
  expect(applyEdits("aaa", [edit("aa", "a")])).toBeNull();
  expect(applyEdits("abc", [edit("", "prefix")])).toBeNull();
  expect(applyEdits("abc", [edit("a", "d".repeat(24000))])).toBeNull();
});
