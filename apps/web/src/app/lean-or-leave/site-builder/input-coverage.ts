import {
  coverageBins,
  rangeBins,
  integerBins,
  type CoverageBins,
} from "./coverage-bins";
import { processKey } from "./distribution-keys";
import {
  axesFor,
  experimentRows,
  linkedProcesses,
  resolveDraws,
  settingLabel,
} from "./experiment-design";
import { comparisonOrders, type HorizonInput } from "./horizon";
import type { MonteForm } from "./monte-carlo";
import type { TrialPair } from "./monte-carlo-engine";
import { parseTarget } from "./monte-carlo-stats";

type Source = { key: string; label: string; buckets: CoverageBins };
type Entry = Source & { offset: number; side: string };
type Detail = {
  label: string;
  side: string;
  count: number;
  error: number;
  occupied: number;
  bins: number;
};
export type Coverage = {
  total: number;
  ready: number;
  missing: number;
  tolerance: number;
  complete: boolean;
  truncated: boolean;
  worst?: Detail;
  // A single compact copy for resuming a paused run, independent of trial count.
  counts: Float64Array;
};

const ranges = {
  receiptDelayHours: "Receipt delay",
  labPercent: "Lab time variation",
  changeoverPercent: "Changeover variation",
} as const;

// Resolve exactly the same choices as the engine, including asymmetric
// overrides, fixed branches and process distributions driven by binding seeds.
function sources(input: HorizonInput, form: MonteForm) {
  const rows = experimentRows(input),
    resolved = resolveDraws(rows, form.choices);
  function side(which: "a" | "b") {
    const sources = new Map<string, Source>();
    for (const row of rows) {
      const v = which === "a" ? row.reference : row;
      if (
        !v ||
        v.inactive ||
        (which === "b" && row.missing) ||
        form.choices[row.id] === "fixed"
      )
        continue;
      if (v.categories && !form.inputs.processDraws) continue;
      const distribution =
        resolved[which][v.id] ?? (v.categories ? v.value : undefined);
      const buckets = distribution && coverageBins(distribution);
      if (buckets)
        sources.set(v.id, {
          key: v.id,
          label: v.label + " · " + v.source,
          buckets,
        });
    }
    const study = which === "a" ? input.baseline : input.variant;
    if (form.inputs.processDraws) {
      const orders =
        which === "a" ? study.plan.orders : comparisonOrders(input).orders;
      for (const { graph, modelId } of linkedProcesses(study, orders))
        for (const block of graph.blocks) {
          if (block.maxMinutes === undefined) continue;
          const buckets = integerBins(block.minutes ?? 0, block.maxMinutes);
          const key = processKey(modelId, block.id);
          if (buckets)
            sources.set(key, {
              key,
              label: block.name + " · Process duration",
              buckets,
            });
        }
    }
    return [...sources.values()];
  }
  return { a: side("a"), b: side("b") };
}

// A control is simulated once per seed. Each alternative must independently
// exercise its own active inputs. Run-wide draws really are shared by all.
export function coveragePlan(input: HorizonInput, form: MonteForm) {
  const gaps = axesFor(form, form.extra);
  const { a, b } = sources(input, form);
  let length = 0;
  const entries: Entry[] = [];
  function append(source: Source, side: string) {
    const entry = { ...source, side, offset: length };
    entries.push(entry);
    length += source.buckets.expected.length;
    return entry;
  }
  const streams = [a, ...gaps.map(() => b)].map((list, i) => {
    const label = i === 0 ? "Baseline" : settingLabel(gaps[i - 1], form);
    return new Map(list.map((source) => [source.key, append(source, label)]));
  });
  const shared = (Object.keys(ranges) as (keyof typeof ranges)[]).flatMap(
    (key) => {
      const buckets = rangeBins(key, form.inputs[key]);
      return buckets
        ? [
            {
              key,
              entry: append(
                { key, label: ranges[key], buckets },
                "All settings",
              ),
            },
          ]
        : [];
    },
  );
  // Bound even the largest pool message, including 16 speculative rows.
  if (length > 100_000)
    throw Error(
      "Too many active input ranges. Reduce the number of settings or inputs.",
    );

  function collect() {
    const counts = new Uint32Array(length);
    // Duplicate lookups of the same shift, lot or setup are one physical draw.
    // The engine streams a complete side at a time, so discard identities
    // when it switches sides rather than retaining the entire plant history.
    const seen = new Map<Entry, Set<string>>();
    let current = -1,
      events = 0,
      characters = 0,
      truncated = false;
    function add(entry: Entry, value: number) {
      const index = entry.buckets.bin(value);
      if (index < 0 || !Number.isFinite(value)) truncated = true;
      else counts[entry.offset + index]++;
    }
    function record(side: number, key: string, event: string, value: number) {
      if (truncated) return;
      if (side !== current) {
        seen.clear();
        current = side;
        events = characters = 0;
      }
      const entry = streams[side + 1].get(key);
      if (!entry) return;
      let ids = seen.get(entry);
      if (ids?.has(event)) return;
      characters += event.length;
      if (++events > 100_000 || characters > 4_000_000) {
        truncated = true;
        return;
      }
      if (!ids) {
        ids = new Set();
        seen.set(entry, ids);
      }
      ids.add(event);
      add(entry, value);
    }
    function finish(pairs: TrialPair[]) {
      for (const { key, entry } of shared) add(entry, pairs[0].draw[key]);
      for (const [j, pair] of pairs.entries()) {
        if (pair.a !== pair.b) continue;
        // An identical alternative deliberately reuses the control execution.
        for (const [key, dest] of streams[j + 1]) {
          const src = streams[0].get(key);
          if (!src) continue;
          counts.copyWithin(
            dest.offset,
            src.offset,
            src.offset + src.buckets.expected.length,
          );
        }
      }
      if (length) pairs[0].coverage = truncated ? new Uint32Array() : counts;
    }
    return { record, finish };
  }
  const tolerance = parseTarget("otif", form.monitor.inputPrecision ?? "5")!;
  function aggregate(prior?: Coverage) {
    const mismatch = !!prior && prior.counts.length !== length;
    const counts =
      prior && !mismatch ? prior.counts.slice() : new Float64Array(length);
    let truncated = !!prior?.truncated || mismatch;
    function ingest(pair: TrialPair) {
      if (!length) return;
      const row = pair.coverage;
      if (!row || row.length !== length) {
        truncated = true;
        return;
      }
      for (let i = 0; i < length; i++) counts[i] += row[i];
    }
    function snapshot(): Coverage {
      let missing = 0,
        ready = 0,
        weight = -1,
        worst: Detail | undefined;
      for (const {
        offset,
        buckets: { expected },
        side,
        label,
      } of entries) {
        let count = 0,
          error = 0,
          occupied = 0;
        for (let i = 0; i < expected.length; i++) {
          const n = counts[offset + i];
          count += n;
          if (n) occupied++;
        }
        if (!count) missing++;
        for (let i = 0; i < expected.length; i++) {
          const frequency = count ? counts[offset + i] / count : 0;
          error = Math.max(error, 100 * Math.abs(frequency - expected[i]));
        }
        const bins = expected.length;
        const pass =
          count >= 30 && occupied === bins && error <= tolerance + 1e-10;
        if (pass) ready++;
        const score = !count ? Infinity : (pass ? 0 : 101) + error;
        if (score > weight) {
          weight = score;
          worst = { label, side, count, error, occupied, bins };
        }
      }
      const total = entries.length;
      return {
        total,
        ready,
        missing,
        tolerance,
        complete: !truncated && ready === total,
        truncated,
        worst,
        counts: counts.slice(),
      };
    }
    return { ingest, snapshot };
  }
  return { collect, aggregate, settings: gaps.length };
}
