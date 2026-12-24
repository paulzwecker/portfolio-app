import { MAX_PROCESS_SEED } from "./week-model";
import { isMachine, type Asset, type Site } from "./model";
import type { ProcessBlock, ProcessResource } from "./process-v7";
import { processResources } from "./process-v7-resources";
import { createScheduledProcess } from "./process-v7-runtime";
import type { WeekCalendar } from "./week-calendar";
import type { WeekLot, WeekOrder } from "./week-model";
import type { ProcessSchedule } from "./week-process";

type Done = (released: boolean) => void;
type Run = ReturnType<typeof createScheduledProcess>;
type Job = {
  lot: WeekLot;
  engine: Run;
  start: number;
  release: string;
  visits: Map<string, number>;
  done: Done;
};
type Slot = {
  job: Job;
  count: number;
  crew: string[];
  station?: Asset;
  resource?: string;
};
type Receipt = { lot: WeekLot; followers: { lot: WeekLot; done: Done }[] };

// The calendar supplies the clock. Each instance owns only its decisions,
// retry counters and signals. All instances share people, places and benches.
export class WeekProcesses {
  next = Infinity;
  private shift = -1;
  private jobs = new Set<Job>();
  private slots = new Map<ProcessBlock, Slot>();
  private waiting = new Map<ProcessBlock, { job: Job; reason: string }>();
  private receipts = new Map<string, Receipt>();
  private pool;
  private assets;
  private changed = false;

  constructor(
    private site: Site,
    private cal: WeekCalendar,
    private models: ProcessSchedule,
  ) {
    const resources = new Map<string, ProcessResource>();
    for (const { graph } of models.values())
      for (const r of graph.resources ?? []) resources.set(r.id, r);
    this.assets = new Map(site.assets.map((a) => [a.id, a]));
    this.pool = processResources(
      site,
      { groups: [], blocks: [], edges: [], resources: [...resources.values()] },
      {},
    );
  }
  get occupied() {
    return this.pool.occupied;
  }

  start(lot: WeekLot, order: WeekOrder, index: number, done: Done) {
    const binding = order.process!;
    const { graph, productId, releaseBlock } = this.models.get(order)!;
    const { deliveryId, modelId } = binding;
    const existing = deliveryId && this.receipts.get(deliveryId);
    if (existing) {
      const original = existing.lot.process!;
      lot.process = { ...original, sharedWith: existing.lot.id };
      if (original.released !== undefined) done(original.released);
      else {
        lot.reason = "Waiting for receiving lot " + deliveryId;
        existing.followers.push({ lot, done });
      }
      return;
    }
    const start = this.cal.now;
    const seed =
      1 +
      (((binding.seed ?? 1) - 1 + (deliveryId ? 0 : index)) % MAX_PROCESS_SEED);
    const finish = (released: boolean) => {
      lot.process!.released = released;
      done(released);
      if (!deliveryId) return;
      const receipt = this.receipts.get(deliveryId)!;
      for (const follower of receipt.followers) {
        follower.lot.process!.released = released;
        follower.done(released);
      }
      receipt.followers.length = 0;
    };
    const pool = this.pool;
    // Creation initializes the graph. The first dispatch happens only after
    // all orders arriving at this minute have entered the calendar.
    const job: Job = {
      lot,
      start,
      release: releaseBlock,
      visits: new Map(),
      done: finish,
      engine: createScheduledProcess(
        this.site,
        graph,
        { productId, seed },
        {
          ...pool,
          reserve: (block) => this.reserve(job, block),
          release: (block) => this.free(block, false),
          abort: (block) => {
            this.free(block, true);
          },
        },
      ),
    };
    lot.process = { modelId, seed, started: start, result: job.engine.result };
    if (deliveryId) this.receipts.set(deliveryId, { lot, followers: [] });
    this.jobs.add(job);
  }

  private closed(block: ProcessBlock) {
    const { options, now } = this.cal;
    if (!this.cal.weekend(now)) return false;
    const asset = this.assets.get(block.assetId ?? "");
    return (
      ((asset?.kind === "lab" || block.owner === "Lab") && !options.lab24) ||
      ((block.kind === "transport" || block.owner === "Warehouse") &&
        !options.logistics24) ||
      (!!asset &&
        isMachine(asset) &&
        asset.kind !== "mixer" &&
        !options.production24)
    );
  }

  private reserve(job: Job, block: ProcessBlock) {
    const wait = (reason: string) => {
      this.waiting.set(block, { job, reason });
      return { wait: reason };
    };
    if (
      this.closed(block) &&
      (block.minutes || block.states?.length || block.times?.length)
    )
      return wait("Weekend shutdown");
    const asset = this.assets.get(block.assetId ?? "");
    const station =
      asset && (asset.kind === "lab" || isMachine(asset)) ? asset : undefined;
    const resource = station && this.cal.processSlot(station);
    if (station && !resource)
      return wait(
        station.kind === "lab"
          ? "Test station busy"
          : station.name + " occupied",
      );
    const reservation = this.pool.reserve(block);
    if ("wait" in reservation) {
      this.waiting.set(block, { job, reason: reservation.wait });
      return reservation;
    }
    this.waiting.delete(block);
    if (station && resource) this.cal.processLock(station, resource, true);
    job.visits.set(block.id, (job.visits.get(block.id) ?? 0) + 1);
    const crew = reservation.crew;
    this.slots.set(block, { job, crew, count: crew.length, station, resource });
    if (block.kind === "transport") this.changed = true;
    return reservation;
  }
  private free(block: ProcessBlock, cancel: boolean) {
    const { crew, station, resource } = this.slots.get(block)!;
    if (station && resource) this.cal.processLock(station, resource, false);
    this.slots.delete(block);
    this.changed = true;
    if (!cancel) return this.pool.release(block, crew);
    this.pool.abort(block, crew);
    return "";
  }

  dispatch() {
    const { now, end } = this.cal;
    const shift = Math.floor(now / 480);
    if (this.shift !== shift) {
      this.shift = shift;
      this.pool.changeShift(this.cal.processTeam());
      for (const slot of this.slots.values()) slot.crew = [];
    }
    // A block that resumes after a shift handover keeps its machine and
    // its chosen time/crew row. Only the people on duty can take it over.
    do {
      this.changed = false;
      for (const [b, s] of this.slots) {
        if (!s.crew.length && s.count && !this.closed(b))
          s.crew = this.pool.takeOver(b, s.count);
      }
      this.next = Infinity;
      for (const job of this.jobs) {
        const { engine, lot, start } = job;
        if (lot.status !== "open") engine.stop(now - start);
        const deadline = engine.advance(now - start);
        if (!engine.finished && now < end) {
          this.next = Math.min(this.next, start + deadline);
          continue;
        }
        this.jobs.delete(job);
        for (const [b, w] of this.waiting)
          if (w.job === job) this.waiting.delete(b);
        if (lot.status !== "open") continue;
        if (!engine.finished) {
          engine.snapshot(now - start);
          lot.reason =
            engine.result.steps.find((s) => s.state === "waiting")?.reason ||
            "Process in progress";
          continue;
        }
        const { complete, steps } = engine.result;
        job.done(
          complete &&
            steps.some((s) => s.blockId === job.release && s.state === "done"),
        );
      }
      // A later job can release a bench for an earlier waiter at the same
      // timestamp. Only a pickup or completion can justify another pass.
    } while (this.changed && this.jobs.size && now < end);
  }

  workUntil(until: number) {
    const { now } = this.cal;
    if (until <= now) return;
    const station = (b: ProcessBlock) =>
      b.assetId ?? b.from ?? b.owner ?? "Process";
    for (const [b, { job, reason }] of this.waiting) {
      this.cal.log(
        job.lot,
        station(b),
        reason === "Weekend shutdown" ? "closed" : "wait",
        b.name + " · " + reason,
        now,
        until,
        { blockId: b.id, crew: [] },
      );
    }
    for (const [b, { job, crew, count, resource, station: asset }] of this
      .slots) {
      const pause = this.closed(b)
        ? "closed"
        : crew.length < count
          ? "staff"
          : undefined;
      const move = b.kind === "transport";
      const retry = job.visits.get(b.id)! - 1;
      this.cal.log(
        job.lot,
        station(b),
        pause ?? (move ? "move" : asset?.kind === "lab" ? "lab" : "work"),
        b.name +
          (retry ? " · Retry " + retry : "") +
          (pause === "closed"
            ? " · Weekend shutdown"
            : pause
              ? " · Waiting for staff"
              : ""),
        now,
        until,
        {
          crew: [...crew],
          resource,
          blockId: b.id,
          ...(move && !pause ? { from: b.from, to: b.to, units: 1 } : {}),
        },
      );
      if (pause) job.engine.delay(b, until - now);
    }
  }
}
