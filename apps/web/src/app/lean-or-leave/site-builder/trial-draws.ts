// A replay can ask for the same setup or shift more than once. Keep identities
// in the worker only, and count a physical sample once per input.
export type DrawSummary = {
  count: number;
  positive: number;
  min: number;
  max: number;
  total: number;
  examples: number[];
};
export type DrawLog = {
  samples: Map<string, DrawSummary>;
  truncated: boolean;
};

export function createDrawLog() {
  const samples = new Map<string, DrawSummary>();
  const seen = new Map<string, Set<string>>();
  let count = 0,
    characters = 0,
    truncated = false,
    closed = false;
  function record(key: string, event: string, value: number) {
    if (closed || truncated) return;
    let events = seen.get(key);
    if (events?.has(event)) return;
    // Bound temporary strings as well as the structured-cloned report. Stop
    // the log only, never the simulation, and flag partial statistics.
    characters += event.length + (events ? 0 : key.length);
    if (
      ++count > 100_000 ||
      characters > 4_000_000 ||
      (!events && seen.size >= 2048) ||
      !Number.isFinite(value)
    ) {
      truncated = true;
      return;
    }
    if (!events) {
      events = new Set();
      seen.set(key, events);
    }
    events.add(event);
    const s: DrawSummary = samples.get(key) ?? {
      count: 0,
      positive: 0,
      min: value,
      max: value,
      total: 0,
      examples: [],
    };
    s.count++;
    if (value > 0) s.positive++;
    s.min = Math.min(s.min, value);
    s.max = Math.max(s.max, value);
    s.total += value;
    if (s.examples.length < 4) s.examples.push(value);
    samples.set(key, s);
  }
  function finish(): DrawLog {
    closed = true;
    seen.clear();
    return { samples, truncated };
  }
  return { record, finish };
}
