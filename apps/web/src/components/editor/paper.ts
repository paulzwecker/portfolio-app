import type { components } from "@portfolio/contracts";
import type { Section } from "./research-editor";
export type PaperData = components["schemas"]["PaperData"];
export type PaperModel = components["schemas"]["PaperModel"];
export const chartKinds = ["line", "area", "bar"] as const;
export type ChartKind = (typeof chartKinds)[number];
export type Figure = {
  kind: "chart";
  keys: string[];
  title: string;
  type?: ChartKind;
  from?: string;
  to?: string;
  limit?: number;
  bars?: boolean;
};
export function frequency(key: string) {
  const [group, period] = key.split(":");
  return group === "price" || group === "fair"
    ? "price"
    : group === "segment"
      ? "segment"
      : group === "annual" || group === "quarterly"
        ? group
        : period;
}
function date(value: unknown) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function parseFigure(raw: string): Figure | null {
  try {
    const f = JSON.parse(raw);
    if (
      f?.kind === "chart" &&
      typeof f.title === "string" &&
      f.title.trim() &&
      f.title.length <= 160 &&
      Array.isArray(f.keys) &&
      f.keys.length > 0 &&
      f.keys.length <= 10 &&
      new Set(f.keys).size === f.keys.length &&
      f.keys.every(
        (key: unknown) =>
          typeof key === "string" &&
          key.length &&
          key.length <= 200 &&
          frequency(key) === frequency(f.keys[0]),
      ) &&
      (!("type" in f) || chartKinds.includes(f.type)) &&
      (!("from" in f) || date(f.from)) &&
      (!("to" in f) || date(f.to)) &&
      !(f.from && f.to && f.from > f.to) &&
      (!("limit" in f) ||
        (Number.isInteger(f.limit) && f.limit > 0 && f.limit <= 1300)) &&
      (!("bars" in f) || typeof f.bars === "boolean") &&
      Object.keys(f).every((k) =>
        [
          "kind",
          "title",
          "keys",
          "limit",
          "bars",
          "type",
          "from",
          "to",
        ].includes(k),
      )
    )
      return f;
  } catch {
    return null;
  }
  return null;
}
export function inRange(day: string, f: Pick<Figure, "from" | "to">) {
  return (!f.from || day >= f.from) && (!f.to || day <= f.to);
}
export function figureCode(f: Figure) {
  return JSON.stringify(f)
    .replaceAll("<", "\\u003c")
    .replaceAll("&", "\\u0026");
}
export function figureIssues(doc: string, data?: PaperData) {
  const issues = new Set<string>();
  for (const match of doc.matchAll(
    /^```portfolio[ \t]*\n([\s\S]*?)(?:\n```[ \t]*$|$(?![\s\S]))/gm,
  )) {
    const f = parseFigure(match[1]);
    if (!f) {
      issues.add("Check the component configuration.");
      continue;
    }
    if (f.kind === "chart") {
      const series = f.keys.map((key) =>
        data?.series.find((s) => s.key === key),
      );
      if (series.some((s) => !s))
        issues.add("A chart references an unavailable data series.");
      else if (series.some((s) => s?.unit !== series[0]?.unit))
        issues.add("Compare series in the same unit.");
    }
  }
  return [...issues];
}
export function headings(text: string) {
  const rows: { start: number; end: number; name: string; level: number }[] =
    [];
  let fence = "";
  for (const m of text.matchAll(/^.*$/gm)) {
    const line = m[0],
      mark = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (mark) {
      if (!fence) fence = mark;
      else if (mark.startsWith(fence) && line.trim() === mark) fence = "";
      continue;
    }
    const h = line.match(/^(#{1,6})[ \t]+(.+)/);
    if (h && !fence)
      rows.push({
        start: m.index,
        end: m.index + line.length,
        name: h[2].trim().replaceAll("&amp;", "&"),
        level: h[1].length,
      });
  }
  return rows;
}
export function combine(name: string, sections: Section[]) {
  const [lead, ...rest] = sections;
  const start = lead.value.startsWith("# ")
    ? lead.value
    : "# " + name + "\n\n" + lead.value;
  return [
    start,
    ...rest
      .filter(
        (s) =>
          s.value ||
          s.key === "reason" ||
          s.key === "breaker" ||
          s.key.startsWith("claim/"),
      )
      .map((s) => "## " + s.label + "\n\n" + s.value),
  ]
    .map((s) => s.trimEnd())
    .join("\n\n");
}
// Linked headings keep evidence and claim identifiers outside the editable document.
export function splitPaper(text: string, fields: Section[]) {
  const rows = headings(text),
    map = new Map(fields.slice(1).map((f) => [f.label, f]));
  const linked = rows.filter((h) => h.level === 2 && map.has(h.name));
  const result: Record<string, string> = {
    thesis: text.slice(0, linked[0]?.start ?? text.length).trim(),
  };
  if (
    !/^# [^\n]+/.test(result.thesis) ||
    !result.thesis.replace(/^# [^\n]+/, "").trim()
  )
    throw Error("Keep a title and an opening investment thesis.");
  for (const [i, h] of linked.entries()) {
    const key = map.get(h.name)!.key;
    if (Object.hasOwn(result, key))
      throw Error("Duplicate source-linked heading · " + h.name);
    result[key] = text.slice(h.end, linked[i + 1]?.start ?? text.length).trim();
  }
  for (const field of fields) {
    const v = result[field.key] ?? "";
    if (
      (field.value.trim() && !v) ||
      v.length < (field.min ?? 0) ||
      v.length > field.limit
    )
      throw Error(
        "Check the linked section “" +
          field.label +
          "” and its length (up to " +
          field.limit +
          " characters).",
      );
  }
  return result;
}
export function updatePassage(model: PaperModel) {
  return [
    "### Model review · r" + model.number + " · " + model.recorded.slice(0, 10),
    model.rationale,
    model.source?.startsWith("https://") ? model.source : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
export function paperChecks(text: string) {
  const clean = text.replace(/```[\s\S]*?```/g, "").replace(/^#+ .+$/gm, "");
  return [
    [
      /\b(?:because|drives?|creates?|return|cash|margin|earnings)\b/i,
      "Explain the economic mechanism.",
    ],
    [
      /\b(?:bear|base|bull|scenario|assumption|valuation)\b/i,
      "Connect evidence to the model.",
    ],
    [
      /(?:https?:\/\/|\bFY ?\d{2,4}\b|\b20\d\d-\d\d-\d\d\b|\[\d+\])/i,
      "Add a dated source or reporting period.",
    ],
    [
      /\b(?:unless|if|invalidate|contradict|breaks?|falsif\w*)\b/i,
      "State an observable thesis breaker.",
    ],
    [
      /\b(?:monitor|next|revisit|reassess|watch|check)\b/i,
      "Specify the next check.",
    ],
  ]
    .filter(([pattern]) => !(pattern as RegExp).test(clean))
    .map(([, label]) => String(label));
}
