import {
  distributionLabel,
  originLabels,
  type Distribution,
} from "./distribution";
import type { Variable } from "./distribution-catalog";
import { outcomeKey } from "./distribution-keys";
import { experimentRows, resolveDraws } from "./experiment-design";
import type { Site } from "./model";
import type { MonteRequest } from "./monte-carlo";
import type { Replay } from "./monte-carlo-engine";
import type { DrawSummary } from "./trial-draws";
import type { WeekLot, WeekResult } from "./week-model";

const formatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const fmt = (n: number) =>
  n > 0 && n < 0.001 ? n.toPrecision(3) : formatter.format(n);

export function describeSample(d: Distribution, unit: string, s: DrawSummary) {
  const { count, positive, min, max, total, examples } = s;
  if (d.kind === "binomial")
    return (
      positive +
      " absent in " +
      count +
      (count === 1 ? " person-shift" : " person-shifts")
    );
  if (d.kind === "bernoulli")
    return (
      positive +
      (positive === 1 ? " failure in " : " failures in ") +
      count +
      (count === 1 ? " dispatch draw" : " dispatch draws")
    );
  const values = examples.map(fmt).join(" / ") + " " + unit;
  if (count === 1) return values;
  return (
    count +
    " draws · Mean " +
    fmt(total / count) +
    " " +
    unit +
    (min === max
      ? " · All equal"
      : " · Range " +
        fmt(min) +
        " – " +
        fmt(max) +
        " " +
        unit +
        " · First " +
        examples.length +
        " draws · " +
        values)
  );
}

// Outcomes come from the process log. Count retries but skip downstream
// decisions that repeat a result, and followers of a shared receiving lot.
export function observedOutcomes(
  site: Pick<Site, "workflows">,
  lots: Pick<WeekLot, "processRuns" | "stockRuns">[],
  inventory?: WeekResult["inventory"],
) {
  const models = new Map(
    site.workflows?.map((m) => [
      m.id,
      new Map(
        m.graph.blocks
          .filter((b) => b.outcomes)
          .map((b) => [b.id, b.outcomes!]),
      ),
    ]),
  );
  const counts = new Map<string, number[]>();
  // Standalone inspections belong to the inbound delivery. A delivery can
  // have several consuming orders, or none at all.
  const visits = lots.flatMap((lot) => [
    ...(lot.processRuns ?? []),
    ...(lot.stockRuns ?? []),
  ]);
  for (const lot of inventory ?? []) {
    if (lot.approval) visits.push(lot.approval);
    if (lot.inspection) visits.push(lot.inspection);
  }
  for (const visit of visits) {
    if (visit.sharedWith !== undefined) continue;
    const blocks = models.get(visit.modelId);
    if (!blocks?.size) continue;
    for (const e of visit.result.events) {
      if (e.state !== "done" || e.outcome === undefined) continue;
      const outcomes = blocks.get(e.blockId);
      if (!outcomes) continue;
      const i = outcomes.findIndex((o) => o.id === e.outcome);
      if (i < 0) continue;
      const id = outcomeKey(visit.modelId, e.blockId, outcomes);
      const row = counts.get(id) ?? outcomes.map(() => 0);
      row[i]++;
      counts.set(id, row);
    }
  }
  return counts;
}

export function sampledRows({ input, form }: MonteRequest, replay: Replay) {
  const rows = experimentRows(input);
  const values = resolveDraws(rows, form.choices);
  const results = {
    a: observedOutcomes(
      input.baseline.site,
      replay.a.run.lots,
      replay.a.run.inventory,
    ),
    b: observedOutcomes(
      input.variant.site,
      replay.b.run.lots,
      replay.b.run.inventory,
    ),
  };
  function cell(side: "a" | "b", v?: Variable) {
    if (!v) return { actual: "No matching field" };
    if (v.inactive) return { actual: "Inactive", detail: v.inactive };
    const { id, categories, nominal, unit } = v;
    const source = v.source;
    const fixed = form.choices[id] === "fixed";
    const d = values[side][id] ?? (categories && v.value);
    if (!d) return { actual: "Fixed · " + nominal + " " + unit, source };
    const origin = side === "b" && form.choices[id] ? "Override" : "Model";
    const profile = categories
      ? categories.map((name, i) => name + " " + d.params[i] + "%").join(" · ")
      : distributionLabel(d) +
        (["bernoulli", "binomial", "empirical"].includes(d.kind)
          ? ""
          : " " + unit);
    const detail = fixed
      ? "Fixed · Most likely result"
      : [origin, profile, originLabels[d.origin], d.note]
          .filter(Boolean)
          .join(" · ");
    if (categories) {
      const row = results[side].get(id);
      const actual = row
        ? categories.map((name, i) => name + " " + row[i]).join(" · ")
        : "No completed attempts";
      return { source, actual, detail };
    }
    const { samples, truncated } = replay[side].draws;
    const sample = samples.get(id);
    const actual = sample
      ? describeSample(d, unit, sample)
      : truncated
        ? "No recorded draws"
        : "Not sampled";
    return { source, actual, detail };
  }
  return rows
    .filter(
      (r) =>
        form.choices[r.id] ||
        values.a[r.id] ||
        values.b[r.id] ||
        (r.categories &&
          ((!r.missing && !r.inactive) ||
            (r.reference && !r.reference.inactive))),
    )
    .map((r) => ({
      id: r.id,
      label: r.label,
      a: cell("a", r.reference),
      b: cell("b", r.missing ? undefined : r),
    }));
}
