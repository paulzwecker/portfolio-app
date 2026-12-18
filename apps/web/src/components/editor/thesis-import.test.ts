import { expect, it } from "vitest";
import { readThesisMarkdown } from "./thesis-import";
const fields = ["thesis", "claim/k", "risk/k"].map((key) => ({
  key,
  label: key,
  value: key === "risk/k" ? "" : "Existing",
  limit: 50,
}));
const source =
  "<!-- portfolio-thesis company stream 1 -->\n# Company\n\n## Thesis\n<!-- section thesis -->\n**Demand** rises.\n\n## Growth\n<!-- section claim/k -->\nRenewals support growth.";
const parse = (text: string) =>
  readThesisMarkdown(text, "company", "stream", 1, fields);
it("imports Markdown by section key and leaves empty optional sections alone", () => {
  expect(Object.fromEntries(parse(source.replaceAll("\n", "\r\n"))!)).toEqual({
    thesis: "**Demand** rises.",
    "claim/k": "Renewals support growth.",
  });
});
it("refuses other revisions, other issuers and incomplete, duplicated or unknown fields", () => {
  for (const bad of [
    source.replace("company", "other"),
    source.replace("stream", "other"),
    source.replace(" 1 ", " 2 "),
    source.replace("claim/k", "thesis"),
    source.replace("claim/k", "unknown"),
    source.split("## Growth")[0],
    source + "x".repeat(51),
  ])
    expect(parse(bad)).toBeNull();
});
