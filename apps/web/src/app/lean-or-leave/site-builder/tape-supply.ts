import type { WeekItem, WeekLot, WeekResult } from "./week-model";
import type { CreelJob } from "./support-runtime";
import { stoppedAt } from "./week-isolation";
import { clock } from "./batch-engine";
import { qty } from "./packaging";

export type TapeSupply = {
  id: string;
  machineId: string;
  release: number;
  target?: number;
  hold?: { id: string; at: number; side: "upper" | "lower" };
  top?: { id: string; at: number };
  bottom?: { id: string; at: number };
  requested?: number;
  fibreAt?: number;
  working?: number;
  started?: number;
  finished?: number;
};

export function filmReady(row: WeekItem, extra?: WeekItem) {
  return {
    id: row.id,
    at: Math.max(
      row.available!,
      row.release!,
      extra?.available ?? 0,
      extra?.release ?? 0,
    ),
  };
}

export const tapeQuestion = (text: string) =>
  /^(?:(?:warum|wieso) (?:wartet|steht) die tape[ -]?line(?: (?:auf (?:material|filme|fasern)|still))?|why is the tape line waiting)[.?!]?$/iu.test(
    text.trim(),
  );

const signals = ["Top film", "Bottom film", "Fibre delivery"] as const;
function status(
  lot: WeekLot,
  call: TapeSupply,
  jobs: CreelJob[],
  previous?: number,
) {
  const filmAt =
    call.top && call.bottom ? Math.max(call.top.at, call.bottom.at) : undefined;
  const times = [call.top?.at, call.bottom?.at, call.fibreAt];
  const ready =
    filmAt !== undefined && call.fibreAt !== undefined
      ? Math.max(filmAt, call.fibreAt)
      : undefined;
  const last = signals.filter((_, i) => times[i] === ready);
  // A booking is a target, not a reservation of idle machine time. When
  // another operation finishes later, only the uncovered gap remains.
  const stop =
    call.hold?.at ??
    stoppedAt(lot, call.id) ??
    (lot.status === "blocked" || lot.status === "expired"
      ? lot.end
      : undefined);
  const prior =
    stop !== undefined && previous !== undefined && previous > stop
      ? undefined
      : previous;
  const need =
    call.target === undefined && prior === undefined
      ? undefined
      : Math.max(call.release, call.target ?? 0, prior ?? 0);
  const gap =
    need !== undefined && ready !== undefined ? ready - need : undefined;
  const until = call.working ?? stop;
  const machineGap =
    need !== undefined && call.working !== undefined
      ? call.working - need
      : undefined;
  return {
    call,
    lot,
    jobs,
    filmAt,
    ready,
    need,
    gap,
    last,
    stop,
    until,
    machineGap,
  };
}

export type SupplyRow = ReturnType<typeof status>;

// Use occupied intervals of the actual line, never the projected future
// of another job. Two overlapping shortages delay a set only once.
export function tapeSupplies(run: WeekResult): SupplyRow[] {
  if (run.issues.length) return [];
  const previous = new Map<string, number>();
  const jobsBySlot = new Map<string, CreelJob[]>();
  for (const job of run.support?.creelJobs ?? []) {
    for (const id of job.slots) {
      const jobs = jobsBySlot.get(id) ?? [];
      jobs.push(job);
      jobsBySlot.set(id, jobs);
    }
  }
  const entries = run.lots.flatMap((lot) =>
    (lot.tapeSupply ?? []).map((call) => ({ lot, call })),
  );
  entries.sort(
    (a, b) => (a.call.working ?? Infinity) - (b.call.working ?? Infinity),
  );
  const rows = entries.map(({ lot, call }) => {
    const row = status(
      lot,
      call,
      jobsBySlot.get(call.id) ?? [],
      previous.get(call.machineId),
    );
    if (call.finished !== undefined)
      previous.set(call.machineId, call.finished);
    return row;
  });
  return rows.sort((a, b) => (b.gap ?? -Infinity) - (a.gap ?? -Infinity));
}

export function readySets(rows: SupplyRow[], current: SupplyRow) {
  const at = current.need ?? current.call.working;
  if (at === undefined) return;
  return rows.filter(
    ({ lot, call, filmAt, until, stop }) =>
      lot.orderId === current.lot.orderId &&
      call.machineId === current.call.machineId &&
      filmAt !== undefined &&
      filmAt <= at &&
      (until === undefined || until >= at) &&
      (stop === undefined || stop > at),
  ).length;
}

export function scrapTotals(lots: WeekLot[]) {
  const groups = new Map<
    string,
    { name: string; unit: string; startup: number; changeover: number }
  >();
  function add(name: string, unit: string, startup = 0, changeover = 0) {
    if (!startup && !changeover) return;
    const row = groups.get(name) ?? { name, unit, startup: 0, changeover: 0 };
    row.startup += startup;
    row.changeover += changeover;
    groups.set(name, row);
  }
  for (const lot of lots) {
    for (const entry of lot.fixedScrap ?? [])
      add(
        entry.unit === "kg" ? "Mixing" : "Slitting",
        entry.unit,
        entry.startup,
        entry.changeover,
      );
    for (const f of lot.filmRuns ?? [])
      add("Film", "m", f.webDraw?.startupM, f.webDraw?.changeoverM);
    for (const t of lot.tapeRuns ?? [])
      add("Tape", "m", t.startupScrapM, t.changeoverScrapM);
  }
  return [...groups.values()];
}

export function supplyLabel({ gap, ready, last, call, stop }: SupplyRow) {
  if (call.hold)
    return (
      (call.hold.side === "upper" ? "Top film" : "Bottom film") +
      " held · " +
      clock(call.hold.at)
    );
  if (stop !== undefined && call.working === undefined)
    return "Stopped before start";
  if (ready === undefined) return "Not ready · " + last.join(" + ");
  if (gap === undefined) return "Inputs ready · " + clock(ready);
  if (gap <= 0)
    return gap === 0 ? "Ready on time" : "Ready " + -gap + " min early";
  return last.join(" + ") + " · " + gap + " min late";
}

// A load can arrive earlier than the current tape call or wait for another
// load. Show the real consignment clock separately from the line's gate.
export function creelLabel(job: CreelJob) {
  const { start, loaded, ready, departed, arrived } = job;
  const stage =
    start === undefined
      ? "Queued"
      : loaded === undefined
        ? "Loading"
        : ready === undefined
          ? "Station blocked"
          : departed === undefined
            ? "Awaiting pickup"
            : arrived === undefined
              ? "In transit"
              : "Delivered " + clock(arrived);
  return [
    "Creeler " + job.station,
    job.queueMinutes + " min queued",
    start !== undefined &&
      loaded !== undefined &&
      loaded - start + " min loading",
    job.delayMinutes + " min delay",
    job.slots.length > 1 && "Shared by " + job.slots.length + " tape runs",
    stage,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function tapeAnswer(row: SupplyRow, sets?: number) {
  const { call, lot, last, ready, need, gap, filmAt, stop } = row;
  const at = (v?: number) => (v === undefined ? "Pending" : clock(v));
  return [
    call.id + " · " + call.machineId + " · " + supplyLabel(row),
    "Top film " +
      at(call.top?.at) +
      " · Bottom film " +
      at(call.bottom?.at) +
      " · Fibre delivery " +
      at(call.fibreAt),
    ...row.jobs.map((job) =>
      [
        creelLabel(job),
        "Request " + at(job.requested),
        job.ready !== undefined && "Ready " + at(job.ready),
        job.departed !== undefined && "Dispatched " + at(job.departed),
      ]
        .filter(Boolean)
        .join(" · "),
    ),
    "Complete film set " +
      at(filmAt) +
      (sets === undefined
        ? ""
        : " · " + sets + " ready for this order at need"),
    need !== undefined
      ? "Needed " + at(need) + " · All inputs " + at(ready)
      : "No booking or previous run to measure a delay against.",
    call.hold
      ? "Quality hold · " + call.hold.id
      : stop !== undefined && call.working === undefined
        ? "Review the lot status · " + lot.reason
        : ready === undefined
          ? "Outstanding · " + last.join(" + ")
          : "Last input · " +
            last.join(" + ") +
            " · Line start " +
            at(call.working),
    gap !== undefined &&
      gap > 0 &&
      "Overlapping waits count once. Check staffing, downtime and other bookings separately.",
    ...scrapTotals([lot]).map(
      (s) =>
        s.name +
        " · Lot scrap " +
        qty(s.startup) +
        " " +
        s.unit +
        " startup + " +
        qty(s.changeover) +
        " " +
        s.unit +
        " changeover",
    ),
  ]
    .filter(Boolean)
    .join("\n");
}
