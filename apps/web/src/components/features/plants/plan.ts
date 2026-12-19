import type { Analysis, CareEvent, Kind, Plant } from "./types";

export const kinds = ["water", "feed"] as const;
export const task = { water: "Gießen", feed: "Düngen" };
export const results = {
  water: "Gegossen",
  feed: "Gedüngt",
  moist: "Noch feucht",
  defer: "Düngen verschoben",
};
export const label = (event: CareEvent) =>
  results[event.result === "done" ? event.kind : event.result];

// Keep calendar arithmetic on civil days, even across daylight-saving changes.
export function localDay(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}
const asUTC = (day: string) => new Date(day + "T00:00:00Z");
export function add(day: string, days: number) {
  const date = asUTC(day);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function daysBetween(from: string, to: string) {
  return (asUTC(to).getTime() - asUTC(from).getTime()) / 86400000;
}
export function format(
  day: string,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
) {
  return asUTC(day).toLocaleDateString("de-DE", {
    ...options,
    timeZone: "UTC",
  });
}
export function relative(date: string, today: string) {
  const delta = daysBetween(today, date);
  return delta === 0
    ? "Heute"
    : delta === 1
      ? "Morgen"
      : delta === -1
        ? "Gestern"
        : format(date, {
            day: "numeric",
            month: "short",
            ...(date.slice(0, 4) !== today.slice(0, 4)
              ? { year: "numeric" }
              : {}),
          });
}
export function monthGrid(selected: string) {
  const first = selected.slice(0, 8) + "01";
  const start = add(first, -((asUTC(first).getUTCDay() + 6) % 7));
  const following = shiftMonth(first, 1);
  const count = 7 * Math.ceil(daysBetween(start, following) / 7);
  return Array.from({ length: count }, (_, i) => add(start, i));
}
export function shiftMonth(day: string, step: number) {
  const d = asUTC(day);
  d.setUTCMonth(d.getUTCMonth() + step, 1);
  return d.toISOString().slice(0, 10);
}
export const due = (p: Plant, k: Kind) =>
  k === "water" ? p.waterDue : p.feedDue;
export const period = (p: Plant, k: Kind) =>
  k === "water" ? p.waterDays : p.feedDays;
export function last(p: Plant, k: Kind, doneOnly = false) {
  return p.events.findLast(
    (e) => e.kind === k && (!doneOnly || e.result === "done"),
  );
}
export function latestFinding(p: Plant) {
  return p.photos.findLast(
    (f) => f.analysis && f.analysis.concern !== "unclear",
  );
}
export function status(p: Plant) {
  return latestFinding(p)?.analysis?.concern;
}
export function upcoming(p: Plant) {
  return p.feedPaused || p.waterDue <= p.feedDue ? p.waterDue : p.feedDue;
}

export type Entry = {
  plant: Plant;
  kind: Kind;
  date: string;
  event?: CareEvent;
};
export function calendar(
  plants: Plant[],
  today: string,
  start: string,
  end: string,
) {
  const entries = new Map<string, Entry[]>();
  function put(day: string, item: Entry) {
    const list = entries.get(day) ?? [];
    list.push(item);
    entries.set(day, list);
  }
  for (const plant of plants) {
    for (const event of plant.events) {
      if (event.date >= start && event.date <= end)
        put(event.date, { plant, kind: event.kind, date: event.date, event });
    }
    for (const kind of kinds) {
      if (kind === "feed" && plant.feedPaused) continue;
      const date = due(plant, kind);
      if (date < today) {
        // One missed check stays actionable today. Don't accumulate fictional missed doses.
        put(date, { plant, kind, date });
        put(today, { plant, kind, date });
      } else if (date >= start && date <= end) put(date, { plant, kind, date });
      const interval = period(plant, kind);
      const base = date < today ? today : date;
      const skip = Math.max(1, Math.ceil(daysBetween(base, start) / interval));
      for (let d = add(base, skip * interval); d <= end; d = add(d, interval))
        put(d, { plant, kind, date: d });
    }
  }
  return entries;
}

export function record(
  plant: Plant,
  kind: Kind,
  date: string,
  result: CareEvent["result"],
): Plant {
  const prior = last(plant, kind);
  const fed = last(plant, "feed", true);
  if (
    (prior && prior.date >= date) ||
    (kind === "feed" &&
      (plant.feedPaused ||
        (result === "done" && fed && add(fed.date, plant.feedDays) > date) ||
        (result === "defer" && plant.feedDue > date))) ||
    (kind === "water" ? result === "defer" : result === "moist") ||
    (plant.events.at(-1)?.date ?? "") > date
  )
    return plant;
  const next = add(
    date,
    result === "done" ? period(plant, kind) : result === "moist" ? 1 : 7,
  );
  return {
    ...plant,
    [kind === "water" ? "waterDue" : "feedDue"]: next,
    events: [
      ...plant.events,
      { kind, date, due: due(plant, kind), next, result },
    ],
  };
}

export function undo(plant: Plant, event: CareEvent): Plant {
  if (last(plant, event.kind) !== event) return plant;
  // Preserve any explicit rescheduling after the recorded action.
  return {
    ...plant,
    [event.kind === "water" ? "waterDue" : "feedDue"]:
      due(plant, event.kind) === event.next
        ? event.due
        : due(plant, event.kind),
    events: plant.events.filter((e) => e !== event),
  };
}

export function suggestedPlan(plant: Plant, analysis: Analysis, today: string) {
  const next = { ...plant };
  if (
    !analysis.species.trim() ||
    analysis.confidence === "low" ||
    analysis.concern === "unclear" ||
    !analysis.reason.trim()
  )
    return next;
  for (const kind of kinds) {
    const value = kind === "water" ? analysis.water_days : analysis.feed_days;
    if (
      !value ||
      value === period(plant, kind) ||
      (kind === "feed" && (plant.feedPaused || value < plant.feedDays))
    )
      continue;
    const previous = last(plant, kind);
    const anchor = previous?.date ?? today;
    const proposed = add(anchor, value);
    const current = due(plant, kind);
    // Keep an outstanding or explicitly deferred inspection. Never bring a feed forward.
    const date =
      current <= today ||
      (previous && previous.result !== "done") ||
      (kind === "feed" && proposed < current)
        ? current
        : proposed < today
          ? today
          : proposed;
    if (kind === "water") {
      next.waterDays = value;
      next.waterDue = date;
    } else {
      next.feedDays = value;
      next.feedDue = date;
    }
  }
  return next;
}

export function progress(plants: Plant[], today: string) {
  const since = add(today, -29);
  let onTime = 0,
    late = 0,
    open = 0;
  for (const p of plants) {
    if (p.waterDue < today) open++;
    for (const e of p.events)
      if (e.kind === "water" && e.date >= since && e.date <= today) {
        if (e.date <= e.due) onTime++;
        else late++;
      }
  }
  return { onTime, late, open, total: onTime + late + open };
}
