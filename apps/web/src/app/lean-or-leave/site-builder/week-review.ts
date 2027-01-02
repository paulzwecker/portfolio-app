import { carries } from "./week-cargo";
import { usesRollingPreparation } from "./week-process";
import { inTolerance } from "./commitment";
import { simulateWeek } from "./week-engine";
import {
  WEEK,
  type WeekEvent,
  type WeekLot,
  type WeekItem,
  type FilmUse,
  type WeekOrder,
  type WeekPlan,
  type WeekResult,
  type WeekOptions,
} from "./week-model";
import type { Site } from "./model";

export function statusOf(order: WeekOrder, lots: WeekLot[]) {
  if (!lots.length) return "No lots";
  if (lots.some((l) => l.status === "blocked")) return "Held";
  if (lots.some((l) => l.status === "expired")) return "Expired";
  if (lots.some((l) => l.status === "partial")) return "Partial";
  if (
    lots.length !== order.batches ||
    lots.some((l) => l.status !== "complete" || l.end === undefined)
  )
    return "Open";
  if (
    !inTolerance(
      order,
      lots.reduce((n, l) => n + (l.saleKg ?? l.lengthM ?? 0), 0),
    )
  )
    return "Outside tolerance";
  return lots.some((l) => l.end! > order.due) ? "Late" : "On time";
}

// Keep the entire demand and staffing fixed, including stand-alone deliveries.
// A second control isolates a change of preparation policy from the checks.
export function standardChecks(
  site: Site,
  plan: WeekPlan,
  options: WeekOptions,
) {
  const modified = plan.orders.filter((o) => o.routeId && o.process);
  if (!modified.length) return;
  const control = {
    ...plan,
    orders: plan.orders.map((o) =>
      o.routeId && o.process
        ? { ...o, process: undefined, additionalProcesses: undefined }
        : o,
    ),
  };
  const normal = simulateWeek(site, control, options);
  const rolling = usesRollingPreparation(site, plan);
  const sameBooking = rolling
    ? simulateWeek(site, control, options, undefined, true)
    : normal;
  return { normal, sameBooking, rolling };
}

export function reviewOrders(
  plan: WeekPlan,
  run: WeekResult,
  control?: WeekResult,
) {
  const before = new Map(control?.lots.map((l) => [l.id, l]));
  return plan.orders
    .map((order) => {
      const lots = run.lots.filter((l) => l.orderId === order.id);
      const previous = control?.lots.filter((l) => l.orderId === order.id);
      const status = statusOf(order, lots);
      const prior = previous && statusOf(order, previous);
      const entries = lots.map((lot) => {
        const baseline = before.get(lot.id);
        const area = baseline ? lot.area - baseline.area : 0;
        const kg = baseline ? (lot.saleKg ?? 0) - (baseline.saleKg ?? 0) : 0;
        const changed =
          !!baseline &&
          !!(
            area ||
            kg ||
            lot.status !== baseline.status ||
            lot.end !== baseline.end ||
            lot.start !== baseline.start
          );
        return { lot, baseline, area, kg, changed };
      });
      const output = entries.some((e) => e.area || e.kg);
      const changed = entries.some((e) => e.changed);
      const impact =
        output || (!!prior && (status === "On time") !== (prior === "On time"));
      const rank = impact ? 0 : status !== "On time" ? 1 : changed ? 2 : 3;
      return { order, entries, status, prior, rank, impact, changed };
    })
    .sort((a, b) => a.rank - b.rank);
}

export const delay = (e: WeekEvent) =>
  ["wait", "closed", "staff", "blocked"].includes(e.kind);

// Only follow a real handoff. A concurrent task at the same plant or an
// unrelated task ending at that instant is not evidence of a dependency.
export function precedingUse(wait: WeekEvent, events: WeekEvent[], site: Site) {
  if (
    wait.kind !== "wait" ||
    wait.plannedAt !== undefined ||
    (!wait.service && !wait.label.includes("occupied"))
  )
    return;
  const next = events.find(
    (e) =>
      e.lotId === wait.lotId &&
      e.start === wait.end &&
      (e.assetId === wait.assetId ||
        (wait.service === "logistics" &&
          (e.to === wait.assetId || e.from === wait.assetId))) &&
      (wait.itemId ? carries(e, wait.itemId) : !e.itemId) &&
      e.kind !== "loss" &&
      e.processStage === wait.processStage &&
      e.blockId === wait.blockId &&
      (wait.service !== "logistics" || (e.kind === "move" && !!e.resource)) &&
      !delay(e),
  );
  if (!next) return;
  const machine = site.assets.find((a) => a.id === wait.assetId);
  const queue =
    machine &&
    ["mixer", "film", "tape", "slitter"].includes(machine.kind) &&
    (wait.label.startsWith(machine.name + " occupied · ") ||
      wait.label.endsWith(" · " + machine.name + " occupied")) &&
    ["work", "setup"].includes(next.kind);
  if (!(wait.service && next.resource) && !queue) return;
  const matches = events.filter(
    (e) =>
      e.end === wait.end &&
      e.start < wait.end &&
      e.lotId !== wait.lotId &&
      (wait.service
        ? !delay(e) &&
          (wait.label === "Driver busy"
            ? !!next.driverId && e.driverId === next.driverId
            : e.resource === next.resource)
        : e.assetId === wait.assetId && ["work", "setup"].includes(e.kind)),
  );
  if (matches.length === 1) return matches[0];
}

export type TimingStep = {
  title: string;
  item?: string;
  at?: number;
  events: WeekEvent[];
  shared?: string;
  note?: string;
};

export function pendingItem(lot: WeekLot, id: string) {
  if (lot.processRuns?.some((v) => v.itemId === id && v.released === false))
    return "Held";
  return lot.status === "open" ? "Awaiting release" : "Interrupted";
}

// Include only the film IDs used by the tape runs. A donor lot may
// contain unrelated rolls and its own tape jobs.
export function traceSources(lot: WeekLot, lots: WeekLot[]) {
  const items = new Map<string, WeekItem>(lot.items.map((i) => [i.id, i]));
  const donors = new Map<string, WeekLot>();
  const remnants = new Map<string, { use: FilmUse; sourceItem: string }>();
  const missing = new Set(
    (lot.tapeRuns ?? [])
      .flatMap((t) => t.parents)
      .concat(
        lot.items.flatMap((row) => (row.kind === "tape" ? row.parents : [])),
      )
      .filter((id) => !items.has(id)),
  );
  if (
    !missing.size &&
    !lot.filmRuns?.some((f) => f.reuse?.reserved !== undefined)
  )
    return { items, donors, remnants };

  // A returned length is a physical link between two films, even after the
  // first order was shipped. Trace every reservation back to its source.
  const sourceLots = new Map(lots.map((l) => [l.id, l]));
  const include = (owner: WeekLot, row: WeekItem) => {
    if (owner !== lot) {
      items.set(row.id, row);
      donors.set(row.id, owner);
    }
    const use = owner.filmRuns?.find(
      (f) =>
        f.reuse?.reserved !== undefined &&
        row.parents.includes(f.reuse.sourceId),
    )?.reuse;
    if (!use || remnants.has(use.sourceId)) return;
    const origin = sourceLots.get(use.sourceLot);
    // A partially used remnant and a fresh roll can return separately
    // from one film run. Follow the exact piece, not the shared run ID.
    const source = origin?.items.find((i) => i.id + "-rest" === use.sourceId);
    if (origin && source) {
      remnants.set(use.sourceId, { use, sourceItem: source.id });
      include(origin, source);
    }
  };
  for (const row of lot.items)
    if (row.kind === "upper" || row.kind === "lower") include(lot, row);
  for (const source of lots) {
    if (!missing.size) break;
    if (source === lot) continue;
    for (const row of source.items) {
      if (
        (row.kind === "upper" || row.kind === "lower") &&
        missing.delete(row.id)
      )
        include(source, row);
    }
  }
  return { items, donors, remnants };
}

// Trace a single real output backwards through its actual parents. Both
// films belong to a tape roll. Parallel waits must never be added together.
export function timingSteps(lot: WeekLot, run: WeekResult, outputId?: string) {
  const rows: TimingStep[] = [];
  const events = run.events.filter((e) => e.lotId === lot.id);
  const { items: byId, donors, remnants } = traceSources(lot, run.lots);
  const visits = lot.processRuns ?? (lot.process ? [lot.process] : []);
  const held = visits.find((v) => v.released === false);
  const output =
    byId.get(outputId ?? "") ??
    byId.get(lot.expiredItemId ?? "") ??
    byId.get(held?.itemId ?? "") ??
    lot.items.reduce<(typeof lot.items)[number] | undefined>(
      (last, item) =>
        !last || (item.release ?? item.at) >= (last.release ?? last.at)
          ? item
          : last,
      undefined,
    );
  const add = (
    title: string,
    steps: WeekEvent[],
    at?: number,
    item?: string,
    note?: string,
    shared?: string,
  ) => {
    if (steps.length || at !== undefined || note || shared)
      rows.push({ title, events: steps, at, item, note, shared });
  };
  const gates = (stages: string[]) => {
    for (const visit of visits
      .filter((v) => stages.includes(v.stage))
      .reverse()) {
      const { stage, sharedWith } = visit;
      add(
        stage,
        sharedWith ? [] : events.filter((e) => e.processStage === stage),
        visit.released === undefined || visit.preparedInAdvance
          ? undefined
          : (visit.releasedAt ?? visit.started + visit.result.duration),
        undefined,
        visit.preparedInAdvance
          ? "Prepared before the week"
          : visit.released === false
            ? "Held"
            : visit.released
              ? "Released"
              : lot.status === "open"
                ? "Open"
                : "Interrupted",
        sharedWith,
      );
    }
  };
  if (lot.status === "expired" || lot.rollLosses?.length) {
    add(
      "Outtime",
      events.filter((e) => e.kind === "loss" && e.scrapKg === undefined),
      lot.rollLosses?.[0]?.at ?? lot.end,
      undefined,
      lot.reason,
    );
  }
  if (lot.filling?.heldAt !== undefined) {
    add(
      "Resin quality hold",
      events.filter((e) => e.scrapKg !== undefined),
      lot.filling.heldAt,
      undefined,
      "Held",
    );
  }
  add(
    "Customer pickup",
    events.filter((e) => e.label === "Customer pickup window"),
    lot.pickupAt,
    undefined,
    lot.pickupAt === undefined
      ? undefined
      : lot.status === "partial"
        ? "Partial handover"
        : lot.status === "complete"
          ? "Collected"
          : "Scheduled",
  );
  gates(["shipping"]);
  // Queued or interrupted operations have an item ID before they produce
  // a roll. Keep them separate from a selected finished roll's genealogy.
  if (!outputId && lot.status !== "complete") {
    const made = new Set(lot.items.flatMap((i) => [i.id, i.workId]));
    for (const id of remnants.keys()) made.add(id);
    const pending = new Map<string, WeekEvent[]>();
    for (const e of events) {
      if (e.kind === "loss" || !e.itemId || made.has(e.itemId)) continue;
      if (!pending.has(e.itemId)) pending.set(e.itemId, []);
      pending.get(e.itemId)!.push(e);
    }
    for (const [id, steps] of pending)
      add(
        "Unfinished operation",
        steps,
        undefined,
        id,
        lot.status === "open" ? "Open at week end" : "Interrupted",
      );
  }
  const seen = new Set<string>();
  const parents = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const remnant = remnants.get(id);
    if (remnant) {
      const { use, sourceItem } = remnant;
      add(
        "Returned film",
        run.events.filter((e) => carries(e, id)),
        use.expired ?? use.arrived ?? use.picked ?? use.reserved,
        id,
        use.expired !== undefined
          ? "Outtime exceeded"
          : use.arrived !== undefined
            ? "At tape line"
            : use.picked !== undefined
              ? "Withdrawn"
              : "Reserved",
      );
      parents(sourceItem);
      return;
    }
    const item = byId.get(id);
    if (!item) return;
    const owner = donors.get(id) ?? lot;
    const checks =
      owner === lot
        ? visits
        : (owner.processRuns ?? (owner.process ? [owner.process] : []));
    const rejected = checks.find(
      (v) => v.itemId === id && v.released === false,
    );
    const sourceEvents =
      owner === lot ? events : run.events.filter((e) => e.lotId === owner.id);
    // In a physical tape run the next roll may still be winding when this
    // one is released. Later cuts cannot account for this roll's start.
    const physical =
      item.workId && lot.tapeRuns?.some((t) => t.id === item.workId);
    const matching = sourceEvents.filter(
      (e) =>
        e.kind !== "loss" &&
        (carries(e, id) ||
          (!!item.workId &&
            carries(e, item.workId) &&
            (!physical || e.start < item.at))),
    );
    add(
      {
        slit: "Slitting",
        tape: "Tape line",
        upper: "Top film",
        lower: "Bottom film",
      }[item.kind],
      matching,
      rejected ? rejected.started + rejected.result.duration : item.release,
      id,
      item.removedAt !== undefined
        ? "Excluded"
        : item.release !== undefined
          ? item.parents.some((p) => remnants.has(p))
            ? "Original release"
            : "Released"
          : pendingItem(owner, id),
    );
    for (const p of item.parents
      .slice()
      .sort(
        (a, b) => (byId.get(b)?.release ?? 0) - (byId.get(a)?.release ?? 0),
      ))
      parents(p);
  };
  if (output) parents(output.id);
  const batch = events.filter((e) => !e.itemId && !e.processStage);
  add(
    lot.saleKg !== undefined ? "Shipping route" : "Material supply",
    batch.filter(
      (e) =>
        e.kind === "move" ||
        e.kind === "thaw" ||
        e.kind === "storage" ||
        e.kind === "blocked" ||
        e.service === "logistics" ||
        (e.kind === "wait" &&
          e.plannedAt === undefined &&
          /space|awaiting lab|delayed resin pickup/i.test(e.label)),
    ),
    lot.ready,
  );
  gates(["resin"]);
  if (
    (lot.labEnd !== undefined && !visits.some((v) => v.stage === "resin")) ||
    batch.some(
      (e) => e.kind === "sample" || e.kind === "lab" || e.service === "lab",
    )
  ) {
    add(
      "Resin inspection",
      batch.filter(
        (e) => e.kind === "sample" || e.kind === "lab" || e.service === "lab",
      ),
      lot.filling?.heldAt ?? lot.labEnd,
      undefined,
      lot.filling?.heldAt !== undefined ? "Held" : undefined,
    );
  }
  add(
    "Mixer",
    batch.filter(
      (e) =>
        (!e.service && ["setup", "work", "staff", "closed"].includes(e.kind)) ||
        (e.kind === "wait" &&
          (e.plannedAt !== undefined ||
            e.waitingForCharge ||
            e.label.includes("occupied"))),
    ),
    lot.filling ? lot.mixerFree : lot.batchEnd,
  );
  gates(["mixing"]);
  const preparation = (...labels: string[]) =>
    batch.filter((e) => e.kind === "wait" && labels.includes(e.label));
  add("Mixer supply", preparation("Supply"));
  gates(["tempering"]);
  add(
    "Heating and inputs",
    preparation(
      "Oven and supply",
      "Receiving and oven",
      "Heating and input checks",
    ),
  );
  gates(["preparation"]);
  add("Incoming checks", preparation("Receiving"));
  gates(["receiving", "delivery"]);
  return { rows, output };
}

export const roles = {
  mixer: "Mixing",
  film: "Film line",
  tape: "Tape line",
  slitter: "Slitting",
  warehouse: "Warehouse",
  lab: "Laboratory",
  quality: "Quality",
  production: "Production",
  planning: "Planning",
  purchasing: "Purchasing",
  maintenance: "Maintenance",
  other: "Other assignments",
};
export type ShiftRole = keyof typeof roles;
export const SHIFT = 480;
export const shiftAt = (minute: number) =>
  Math.max(0, Math.min(WEEK / SHIFT - 1, Math.floor(minute / SHIFT)));

export function eventRole(site: Site, e: WeekEvent): ShiftRole | undefined {
  if (e.processOwner === "Planning") return "planning";
  if (e.processOwner === "Purchasing") return "purchasing";
  if (e.processOwner === "Maintenance") return "maintenance";
  if (e.processOwner === "Warehouse") return "warehouse";
  if (e.processOwner === "Lab") return "lab";
  if (e.processOwner === "Quality") return "quality";
  const kind = site.assets.find((a) => a.id === e.assetId)?.kind;
  if (
    e.processOwner === "Production" &&
    (!kind || e.kind === "move" || kind === "lab")
  )
    return "production";
  if (
    e.kind === "move" ||
    e.resource?.startsWith("Vehicle ") ||
    e.service === "logistics" ||
    e.assetId === "Warehouse"
  )
    return "warehouse";
  if (
    e.kind === "lab" ||
    kind === "lab" ||
    e.service === "lab" ||
    e.assetId === "Lab"
  )
    return "lab";
  if (
    kind === "film" ||
    kind === "mixer" ||
    kind === "tape" ||
    kind === "slitter"
  )
    return kind;
  if (e.crew?.length || e.processStage) return "other";
}

// Count named labor only, with each interval clipped to the selected shift.
// Resource reservations without a crew are not person-hours.
export function shiftLog(
  site: Site,
  run: WeekResult,
  shift: number,
  role: ShiftRole,
  person?: string,
  vehicle?: string,
) {
  const start = shift * SHIFT,
    end = start + SHIFT;
  const rows = run.events
    .filter(
      (e) =>
        e.end > start &&
        e.start < end &&
        eventRole(site, e) === role &&
        (!person || e.crew?.includes(person)) &&
        (!vehicle || e.resource === vehicle) &&
        e.kind !== "storage" &&
        e.kind !== "thaw",
    )
    .map((event) => ({
      event,
      start: Math.max(event.start, start),
      end: Math.min(event.end, end),
    }));
  const minutes = rows.reduce(
    (n, row) =>
      n + (row.end - row.start) * (person ? 1 : (row.event.crew?.length ?? 0)),
    0,
  );
  const roster = [...new Set(rows.flatMap((r) => r.event.crew ?? []))].sort();
  const assignments = run.events.filter(
    (e) =>
      e.end > start &&
      e.start < end &&
      (person ? e.crew?.includes(person) : e.crew?.length),
  );
  const parallel = rows.filter(
    ({ event: e }) =>
      e.crew?.length &&
      assignments.some(
        (other) =>
          other !== e &&
          other.crew?.some((id) => e.crew?.includes(id)) &&
          Math.max(start, e.start, other.start) <
            Math.min(end, e.end, other.end),
      ),
  );
  return { rows, minutes, roster, parallel };
}

export function cargoLabel(event: WeekEvent) {
  return event.itemIds?.join(", ") ?? event.itemId;
}

export type ReplayFocus = {
  lotId: string;
  orderId: string;
  minute: number;
  assetId: string;
  itemId?: string;
  phase?: WeekEvent["transportPhase"];
  resource?: string;
  label?: string;
};

export function replayPoint(
  lot: WeekLot,
  event: WeekEvent,
  minute = event.start,
  selectedItem?: string,
): ReplayFocus {
  return {
    lotId: lot.id,
    orderId: lot.orderId,
    minute,
    assetId: event.assetId,
    itemId:
      selectedItem && carries(event, selectedItem)
        ? selectedItem
        : event.itemId,
    phase: event.transportPhase,
    resource: event.resource,
    label: event.label,
  };
}

// A stored focus describes an event in a previous render of the same run.
// When the plan changes, never reuse a stale event object as evidence.
export function focusedEvent(events: WeekEvent[], point?: ReplayFocus) {
  if (!point) return;
  return events.find(
    (e) =>
      e.lotId === point.lotId &&
      e.assetId === point.assetId &&
      (point.itemId ? carries(e, point.itemId) : !e.itemId) &&
      e.transportPhase === point.phase &&
      (!point.resource || e.resource === point.resource) &&
      (!point.label || point.label === e.label) &&
      e.start <= point.minute &&
      (point.minute < e.end || point.minute === e.start),
  );
}

// Show evidence at the delivery deadline first, then an observed wait.
// This deliberately does not claim that deleting this wait recovers the order.
export function deliveryEvidence(events: WeekEvent[], due: number) {
  const active = events.filter((e) => e.start <= due && due < e.end);
  const waiting = (e: WeekEvent) => delay(e) && e.plannedAt === undefined;
  return (
    active.find(waiting) ??
    active.find((e) => e.kind !== "storage") ??
    events
      .filter(waiting)
      .sort((a, b) => b.end - b.start - (a.end - a.start))[0] ??
    active[0] ??
    events.at(-1)
  );
}
