import { rosterAt, nextDutyChange } from "./shift-model";
import { routeForOrder } from "./commitment";
import { isMachine, type Asset, type Site } from "./model";
import { plannedPurchases } from "./procurement-plan";
import {
  bookingDuration,
  scheduleRules,
  type RuleTarget,
} from "./planning-rules";
import { shiftMinutes } from "./shift-policy";
import { canStaff } from "./staffing";
import { bookingSteps } from "./week-bookings";
import { SAT22, SUN22 } from "./week-calendar";
import { planningRoutes } from "./week-defaults";
import {
  WEEK,
  type WeekEvent,
  type WeekOptions,
  type WeekPlan,
  type WeekResult,
} from "./week-model";

type Interval = { start: number; end: number };

// All durations are machine minutes. A multiday operation may pause between
// shifts. The span is useful for navigation, the slices for capacity.
export type ScheduledOperation = {
  id: string;
  lotId: string;
  orderId: string;
  week: number;
  batch: number;
  step: string;
  assetId: string;
  label: string;
  plannedStart: number;
  plannedEnd: number;
  actualStart?: number;
  actualEnd?: number;
  planned: Interval[];
  actual: WeekEvent[];
  booked: boolean;
  estimated: boolean;
  editable: boolean;
  overlap: boolean;
  complete: boolean;
  skipped?: true;
  setup: number;
  work: number;
  stops: number;
};

export type MachineCapacity = {
  asset: Asset;
  booked: number;
  available: number;
  missing: number;
  utilization?: number;
  setup: number;
  work: number;
  stops: number;
  operations: ScheduledOperation[];
};

const elapsed = (e: Interval) => e.end - e.start;
const duration = (slices: Interval[]) =>
  slices.reduce((n, e) => n + elapsed(e), 0);
const workId = (lotId: string, assetId: string, itemId?: string) =>
  JSON.stringify([lotId, assetId, itemId]);

// Only a machine reservation consumes machine capacity. Sample collection,
// pickup, transport and messages can run alongside the next operation.
function machineWork(run: WeekResult, machines: Set<string>) {
  const events = new Map<string, WeekEvent[]>();
  for (const e of run.events) {
    if (
      !machines.has(e.assetId) ||
      (e.kind !== "work" &&
        e.kind !== "setup" &&
        !(e.processStage && e.kind === "move")) ||
      (e.processStage && e.resource !== e.assetId)
    )
      continue;
    const id = e.processStage
      ? JSON.stringify([
          e.lotId,
          e.assetId,
          e.itemId,
          e.processStage,
          e.blockId,
          e.label,
        ])
      : workId(e.lotId, e.assetId, e.itemId);
    const group = events.get(id) ?? [];
    group.push(e);
    events.set(id, group);
  }
  return events;
}

function completions(run: WeekResult) {
  const done = new Set<string>();
  const skipped = new Set<string>();
  for (const lot of run.lots) {
    if (lot.mixCheck?.skipped) skipped.add(lot.id);
    if ((lot.filling ? lot.mixerFree : lot.batchEnd) !== undefined)
      done.add(lot.id);
    for (const item of lot.items) done.add(item.workId ?? item.id);
    // Winding releases each roll independently. The machine may still be
    // cleaning or winding further rolls from the same film pair.
    for (const run of lot.filmRuns ?? []) {
      if (run.roll && run.finished === undefined) done.delete(run.id);
      // Rejected alternatives also describe a possible full replacement.
      // Only a committed replacement removes the coating operation.
      if (run.reuse?.replacesFilm && run.demandKg === 0) skipped.add(run.id);
    }
    for (const run of lot.tapeRuns ?? [])
      if (run.finished === undefined) done.delete(run.id);
  }
  return { done, skipped };
}

function times(planned: Interval[], actual: WeekEvent[]) {
  const setup = duration(actual.filter((e) => e.kind === "setup"));
  const stops = duration(actual.filter((e) => e.stopIndex !== undefined));
  return {
    planned,
    actual,
    plannedStart: planned[0]?.start ?? 0,
    plannedEnd: planned.at(-1)?.end ?? 0,
    actualStart: actual[0]?.start,
    actualEnd: actual.at(-1)?.end,
    setup,
    stops,
    work: duration(actual) - setup - stops,
    overlap: false,
  };
}

// A sweep with just the furthest end catches nested reservations as well
// as partially overlapping ones. Hand-offs at an exact boundary are valid.
function markOverlaps(operations: ScheduledOperation[]) {
  const slices = operations
    // Recipe-only demand has no reserved start to collide with another job.
    .filter((op) => !op.estimated || op.booked)
    .flatMap((op) => op.planned.map((s) => ({ ...s, op })))
    .sort((a, b) => a.start - b.start);
  const latest = new Map<string, (typeof slices)[number]>();
  for (const slice of slices) {
    const other = latest.get(slice.op.assetId);
    if (other && other.end > slice.start && other.op !== slice.op) {
      other.op.overlap = true;
      slice.op.overlap = true;
    }
    if (!other || other.end < slice.end) latest.set(slice.op.assetId, slice);
  }
}

// Project the unbooked operations with the same nominal scheduler, even
// when the user has not selected a spacing policy. These are estimates,
// never new bookings or constraints on the dispatch queue.
export function forecastOperations(
  site: Site,
  plans: WeekPlan[],
  options: WeekOptions,
  run?: WeekResult,
) {
  // The Gantt also accepts a raw week outside the planning report. Use the
  // same derived mixer slots before estimating remaining unbooked operations.
  if (site.planner) plans = scheduleRules(site, plans, options).plans;
  const gap = { unit: "hours" as const, value: 0 };
  const targets = !plans.length
    ? []
    : scheduleRules(
        site,
        [
          {
            ...plans[0],
            rules: { film: gap, tape: gap, slit: gap, cadence: gap },
          },
          ...plans.slice(1),
        ],
        options,
        { arrivals: plannedPurchases(site, plans).available },
      ).estimates;
  return plannedOperations(site, plans, undefined, run, options, targets);
}

// An explicit reference run is useful in retrospective capacity comparisons.
// Forecasts pass no reference so even an observed pause, failed inspection
// or incomplete batch cannot alter a target or its duration.
export function plannedOperations(
  site: Site,
  plans: WeekPlan[],
  control: WeekResult | undefined,
  run: WeekResult | undefined,
  options?: WeekOptions,
  estimates: RuleTarget[] = [],
): ScheduledOperation[] {
  // Unpinned work such as on-demand slitting still follows its planned
  // inputs. A control run without targets may cut the rolls weeks earlier.
  const projected = new Map(
    estimates.map((t) => [
      JSON.stringify([t.week, t.orderId, t.batch, t.step, t.assetId]),
      t,
    ]),
  );
  const routes = new Map(planningRoutes(site).routes.map((r) => [r.id, r]));
  const machines = new Set(site.assets.filter(isMachine).map((a) => a.id));
  const baseline = control && machineWork(control, machines);
  const observed = run
    ? machineWork(run, machines)
    : new Map<string, WeekEvent[]>();
  const status = run && completions(run);
  const referenceDone = control && completions(control).done;
  const changes = new Map(
    control?.lots.flatMap(
      (l) => l.tapeRuns?.map((t) => [t.id, t.changeMinutes] as const) ?? [],
    ),
  );
  const rows: ScheduledOperation[] = [];
  const deliveries = new Map<
    string,
    { week: number; orderId: string; batch: number }
  >();
  for (const [wi, plan] of plans.entries()) {
    const offset = wi * WEEK;
    const prefix = plans.length > 1 ? "W" + (wi + 1) + "-" : "";
    for (const order of plan.orders) {
      if (order.process?.stage === "delivery") {
        for (let batch = 1; batch <= order.batches; batch++)
          deliveries.set(prefix + order.id + "-" + batch, {
            orderId: order.id,
            week: wi + 1,
            batch,
          });
        continue;
      }
      const base = routes.get(order.routeId);
      const route = base && routeForOrder(base, order);
      if (!route) continue;
      const targets = new Map(
        order.bookings?.map((b) => [b.batch + "-" + b.step, b]),
      );
      for (let batch = 1; batch <= order.batches; batch++) {
        const lotId = prefix + order.id + "-" + batch;
        // A held or unfinished batch still represents real customer demand.
        // Budget missing operations backwards from due at recipe duration,
        // with no invented setup, staff, or completed work.
        let latest = offset + order.due;
        for (const { assetId, step, recipe, label } of bookingSteps(
          order,
          route,
          batch,
        ).reverse()) {
          const itemId = step === "mix" ? undefined : lotId + "-" + step;
          const id = workId(lotId, assetId, itemId);
          const target = targets.get(batch + "-" + step);
          const at =
            target?.assetId === assetId ? target.at + offset : undefined;
          const ref = baseline?.get(id) ?? [];
          const actual = observed.get(id) ?? [];
          baseline?.delete(id);
          observed.delete(id);
          const key = itemId ?? lotId;
          // A released operation needs no actual machine time. Keep its
          // original nominal load even if the reference run skipped it too.
          const skipped = !!status?.skipped.has(key);
          const estimated = !referenceDone?.has(key);
          const nominal = bookingDuration(
            order,
            step,
            recipe,
            assetId,
            options,
          );
          // The calendar records inter-roll changes as setup. Subtract their
          // elapsed minutes separately, never the setup at the start of a pair.
          const remaining = estimated
            ? Math.max(
                0,
                nominal -
                  duration(ref.filter((e) => e.kind === "work")) -
                  (changes.get(itemId ?? "") ?? 0),
              )
            : 0;
          const operationId = JSON.stringify([
            wi + 1,
            order.id,
            batch,
            step,
            assetId,
          ]);
          const projection = projected.get(operationId);
          const load = projection?.duration ?? duration(ref) + remaining;
          latest = Math.max(offset + order.release, latest - load);
          const estimate =
            at === undefined && projection ? projection.at + offset : undefined;
          const start = at ?? estimate ?? ref[0]?.start ?? latest;
          const preserveBreaks = start === ref[0]?.start;
          const planned = preserveBreaks
            ? ref.map(({ start, end }) => ({ start, end }))
            : (projection?.slices ?? [{ start, end: start + load }]);
          if (preserveBreaks && remaining) {
            planned[planned.length - 1].end += remaining;
          }
          rows.push({
            // The simulation adds a W1 prefix for multi-week runs. Opening
            // another week should keep the selected operation in view.
            id: operationId,
            lotId,
            orderId: order.id,
            week: wi + 1,
            batch,
            step,
            assetId,
            label,
            booked: at !== undefined,
            estimated: estimated || estimate !== undefined,
            editable: true,
            complete: skipped || !!status?.done.has(key),
            ...(skipped && { skipped: true }),
            ...times(planned, actual),
          });
        }
      }
    }
  }
  // Existing-stock rework and independent process deliveries reserve
  // machines, but they have no production-route step to reschedule.
  const reports = new Map(run?.lots.map((l) => [l.id, l.process?.result]));
  for (const id of new Set([...(baseline?.keys() ?? []), ...observed.keys()])) {
    const actual = observed.get(id) ?? [];
    // Independent work seen only in the run has no planned machine slot.
    const ref = baseline?.get(id) ?? [];
    const e = ref[0] ?? actual[0];
    const delivery = deliveries.get(e.lotId);
    const complete = e.processStage
      ? reports
          .get(e.lotId)
          ?.steps.some((s) => s.blockId === e.blockId && s.state === "done")
      : true;
    rows.push({
      id,
      lotId: e.lotId,
      orderId: delivery?.orderId ?? e.lotId,
      week: delivery?.week ?? 1 + Math.floor(e.start / WEEK),
      batch: delivery?.batch ?? 1,
      step: e.blockId ?? "rework",
      assetId: e.assetId,
      label: e.label,
      booked: false,
      estimated: !baseline?.has(id),
      editable: false,
      complete: !!actual.length && !!complete,
      ...times(
        ref.map(({ start, end }) => ({ start, end })),
        actual,
      ),
    });
  }
  rows.sort((a, b) => a.plannedStart - b.plannedStart);
  markOverlaps(rows);
  return rows;
}

// This is the capacity of an individual station. A flexible crew may qualify
// for several stations. Only the simulation assigns those people concurrently.
export function machineCapacity(
  site: Site,
  options: WeekOptions,
  run: WeekResult,
  operations: ScheduledOperation[],
  from: number,
  to: number,
): MachineCapacity[] {
  const clip = (s: Interval) =>
    Math.max(0, Math.min(to, s.end) - Math.max(from, s.start));
  const rows = new Map<string, MachineCapacity>();
  for (const asset of site.assets.filter(isMachine)) {
    rows.set(asset.id, {
      asset,
      booked: 0,
      available: 0,
      work: 0,
      stops: 0,
      setup: 0,
      missing: 0,
      operations: [],
    });
  }
  for (const op of operations) {
    const row = rows.get(op.assetId);
    if (!row) continue;
    const booked = op.planned.reduce((n, s) => n + clip(s), 0);
    row.booked += booked;
    if (booked || op.actual.some((e) => clip(e) > 0)) row.operations.push(op);
    for (const e of op.actual) {
      if (e.kind === "setup") row.setup += clip(e);
      else if (e.stopIndex !== undefined) row.stops += clip(e);
      else row.work += clip(e);
    }
  }
  const byShift = new Map<number, Array<Interval & { personId: string }>>();
  const autonomous = new Map<number, WeekEvent[]>();
  if (run.shifts) {
    for (const event of run.shifts.events) {
      if (event.kind === "conflict" || !clip(event)) continue;
      for (
        let start = Math.floor(event.start / shiftMinutes) * shiftMinutes;
        start < event.end;
        start += shiftMinutes
      ) {
        const absences = byShift.get(start) ?? [];
        absences.push(event);
        byShift.set(start, absences);
      }
    }
    for (const event of run.events) {
      if (
        event.kind !== "work" ||
        event.blockId ||
        event.crew?.length !== 0 ||
        !clip(event)
      )
        continue;
      for (
        let start = Math.floor(event.start / shiftMinutes) * shiftMinutes;
        start < event.end;
        start += shiftMinutes
      ) {
        const unattended = autonomous.get(start) ?? [];
        unattended.push(event);
        autonomous.set(start, unattended);
      }
    }
  }

  // A due component can still be running or awaiting pickup. Only the
  // released machine waits for the technician. Index each overlapping shift
  // once so annual plans do not rescan all orders for every crew interval.
  const closures = new Map<number, Array<Interval & { assetId: string }>>();
  function close(assetId: string, start: number, end: number) {
    const interval = { assetId, start, end };
    for (
      let shift =
        Math.floor(Math.max(start, from) / shiftMinutes) * shiftMinutes;
      shift < Math.min(end, to);
      shift += shiftMinutes
    ) {
      const blocks = closures.get(shift) ?? [];
      blocks.push(interval);
      closures.set(shift, blocks);
    }
  }
  if (options.outageAsset && options.outageMinutes) {
    const start = options.outageStart ?? 0;
    close(options.outageAsset, start, start + options.outageMinutes);
  }
  if (run.maintenance)
    for (const order of run.maintenance.orders)
      if (order.queued !== undefined && order.requiresStop !== false)
        close(order.assetId, order.queued, order.end ?? run.maintenance.cutoff);

  // Capacity measures one station at a time. Sweep overlapping absences
  // together: a spare qualification covers a break, a common break costs
  // the team one interval, and autonomous operating minutes stay available.
  // Concurrent component orders and technical stops close a machine once.
  function available(
    asset: Asset,
    start: number,
    count: number,
    eligible: (id: string) => boolean,
    end = start + shiftMinutes,
  ) {
    const band = Math.floor(start / shiftMinutes) * shiftMinutes;
    if (!byShift.has(band) && !autonomous.has(band) && !closures.has(band))
      return count >= asset.crew ? clip({ start, end }) : 0;
    const deltas = new Map<number, { crew: number; locks: number }>();
    function add(interval: Interval, key: "crew" | "locks", change: number) {
      const first = Math.max(start, interval.start);
      const last = Math.min(end, interval.end);
      if (first >= last) return;
      function at(time: number, amount: number) {
        const delta = deltas.get(time) ?? { crew: 0, locks: 0 };
        delta[key] += amount;
        deltas.set(time, delta);
      }
      at(first, change);
      at(last, -change);
    }
    for (const absence of byShift.get(band) ?? [])
      if (eligible(absence.personId)) add(absence, "crew", -1);
    for (const work of autonomous.get(band) ?? [])
      if (work.assetId === asset.id) add(work, "crew", asset.crew);
    for (const block of closures.get(band) ?? [])
      if (block.assetId === asset.id) add(block, "locks", 1);

    let cursor = start;
    let total = 0;
    let locks = 0;
    for (const [at, delta] of [...deltas].sort(([a], [b]) => a - b)) {
      if (!locks && count >= asset.crew)
        total += clip({ start: cursor, end: at });
      count += delta.crew;
      locks += delta.locks;
      cursor = at;
    }
    if (!locks && count >= asset.crew) total += clip({ start: cursor, end });
    return total;
  }

  const windows = new Map<number, Set<string>>();
  for (const w of run.support?.reworkWindows ?? []) {
    const reserved = windows.get(w.start) ?? new Set<string>();
    for (const id of w.crew) reserved.add(id);
    windows.set(w.start, reserved);
    const row = rows.get(w.assetId);
    if (row)
      row.available += available(row.asset, w.start, w.crew.length, (id) =>
        w.crew.includes(id),
      );
  }
  const workers = new Set(site.people.map((p) => p.id));
  const rotating = site.people.some((p) => p.rotation);
  const rosters = new Map<number, { until: number; people: Site["people"] }>();
  for (const row of rows.values()) {
    const { asset } = row;
    if (asset.kind !== "rewinder") {
      const team = (["Früh", "Spät", "Nacht"] as const).map(
        (s) =>
          new Set(
            site.people
              .filter((p) => p.shift === s && canStaff(p, asset.id))
              .map((p) => p.id),
          ),
      );
      for (
        let start = Math.floor(from / shiftMinutes) * shiftMinutes;
        start < to;
        start += shiftMinutes
      ) {
        if (
          !options.production24 &&
          asset.kind !== "mixer" &&
          start % WEEK >= SAT22 &&
          start % WEEK < SUN22
        )
          continue;
        const reserved = windows.get(start);
        for (let at = start; at < start + shiftMinutes;) {
          let qualified = team[(start / shiftMinutes) % 3];
          let until = start + shiftMinutes;
          if (rotating) {
            const roster = rosters.get(at) ?? {
              until: nextDutyChange(site, at),
              people: rosterAt(site, site.people, at),
            };
            rosters.set(at, roster);
            until = roster.until;
            qualified = new Set(
              roster.people
                .filter((p) => canStaff(p, asset.id))
                .map((p) => p.id),
            );
          }
          const qualifiedOrRelief = (id: string) =>
            qualified.has(id) || !workers.has(id);
          let count = qualified.size + options.crewBonus;
          for (const id of reserved ?? []) if (qualifiedOrRelief(id)) count--;
          row.available += available(
            asset,
            at,
            count,
            (id) => qualifiedOrRelief(id) && !reserved?.has(id),
            until,
          );
          at = until;
        }
      }
    }
    row.missing = Math.max(0, row.booked - row.available);
    if (row.available) row.utilization = (100 * row.booked) / row.available;
  }
  return [...rows.values()];
}
