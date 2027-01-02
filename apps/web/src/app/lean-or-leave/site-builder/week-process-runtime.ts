import { inspectionSteps } from "./lab-protocol";
import type { ProcessOptions, ProcessGraph } from "./process-v7";
import { MAX_PROCESS_SEED } from "./week-model";
import {
  physicalDrawId,
  eventDraw,
  processObserver,
  processWithChoices,
} from "./event-draws";
import { processKey } from "./distribution-keys";
import { canDistributeDuration } from "./process-duration";
import { isMachine, type Asset, type LabWork, type Site } from "./model";
import type { ProcessBlock, ProcessResource } from "./process-v7";
import { reachedHold, holdsLot } from "./process-ports";
import { processResources, type CargoGate } from "./process-v7-resources";
import {
  createScheduledProcess,
  simulateProcess,
  visitName,
} from "./process-v7-runtime";
import type { WeekCalendar } from "./week-calendar";
import type { WeekLot, WeekProcessRun } from "./week-model";
import type { ProcessSchedule, ScheduledProcess } from "./week-process";

export function processJob(id: string, product: string): WeekLot {
  return {
    id,
    orderId: id,
    routeId: "",
    product,
    kg: 0,
    packs: "",
    units: [],
    items: [],
    area: 0,
    plannedArea: 0,
    usedKg: 0,
    status: "open",
    reason: "",
  };
}

type Done = (run: WeekProcessRun) => void;
type Run = ReturnType<typeof createScheduledProcess>;
type Job = {
  settleFirst?: boolean;
  sharedSupply?: SharedSupply;
  // A batch can continue while unrelated receiving work still runs.
  handedOff?: boolean;
  canHandOff?: () => boolean;
  lot: WeekLot;
  engine: Run;
  run: Partial<Pick<WeekProcessRun, "stage" | "itemId">>;
  start: number;
  release: string;
  visits: Map<string, number>;
  done: (released: boolean) => void;
};
type Slot = {
  job: Job;
  count: number;
  crew: string[];
  previous?: string[];
  workedInShift?: boolean;
  approaching?: boolean;
  station?: Asset;
  resource?: string;
};
type Receipt = {
  lotId: string;
  run: WeekProcessRun;
  followers: { run: WeekProcessRun; done: Done }[];
};

// Unlike a shared quality check, a shared physical delivery has a different
// material exit for every customer. Only registered orders can reserve cargo.
type Consignee = {
  lot: WeekLot;
  model: ScheduledProcess;
  run: WeekProcessRun;
  done: Done;
};
class SharedSupply {
  private pending: Consignee[] = [];
  readonly orders = new Map<string, WeekLot>();
  private steps;
  private holds;
  constructor(
    readonly first: WeekLot,
    readonly engine: Run,
    readonly run: WeekProcessRun,
    graph: ProcessGraph,
  ) {
    this.steps = new Map(run.result.steps.map((s) => [s.blockId, s]));
    this.holds = graph.blocks.filter(holdsLot);
  }
  register(lot: WeekLot, model: ScheduledProcess, done: Done) {
    const run: WeekProcessRun =
      lot === this.first
        ? this.run
        : {
            modelId: this.run.modelId,
            stage: "receiving",
            seed: this.run.seed,
            started: this.run.started,
            sharedWith: this.first.id,
            result: this.run.result,
          };
    record(lot, run);
    for (const id of model.requestIds!) this.orders.set(id, lot);
    this.pending.push({ lot, model, run, done });
  }
  settle(now: number, horizon: boolean) {
    const held = this.holds.find((b) => this.steps.get(b.id)?.state === "done");
    const clear = this.holds.every(
      (b) => this.steps.get(b.id)?.state === "skipped",
    );
    this.pending = this.pending.filter(({ lot, model, run, done }) => {
      const steps = [
        ...model.requestIds!,
        ...(model.preparation?.required ?? []),
      ].map((id) => this.steps.get(id)!);
      const released =
        clear &&
        !run.result.issues.length &&
        this.steps.get(model.releaseBlock)?.state === "done" &&
        steps.every((s) => s.state === "done");
      if (!released && !this.engine.finished) {
        if (horizon)
          lot.reason =
            steps.find((s) => s.state === "waiting")?.reason ??
            "Waiting for shared delivery";
        return true;
      }
      if (held && !run.result.issues.includes("Lot held by " + held.name))
        run.result.issues.push("Lot held by " + held.name);
      run.released = released;
      if (released) run.releasedAt = now;
      done(run);
      return false;
    });
  }
}

function trialSeed({ binding }: ScheduledProcess, index: number) {
  return (
    1 +
    (((binding.seed ?? 1) - 1 + (binding.deliveryId ? 0 : index)) %
      MAX_PROCESS_SEED)
  );
}

function record(lot: WeekLot, run: WeekProcessRun) {
  lot.process ??= run;
  (lot.processRuns ??= []).push(run);
}

// The calendar supplies the clock. Each instance owns only its decisions,
// retry counters and signals. All instances share people, places and benches.
export class WeekProcesses {
  next = Infinity;
  private shift = -Infinity;
  private jobs = new Set<Job>();
  private slots = new Map<ProcessBlock, Slot>();
  private holds = new Map<
    ProcessBlock,
    Pick<Slot, "job" | "station" | "resource">
  >();
  private waiting = new Map<
    ProcessBlock,
    {
      job: Job;
      reason: string;
      staff?: boolean;
      since: number;
      service?: "lab";
      deferredAt?: number;
    }
  >();
  private receipts = new Map<string, Receipt>();
  private sharedSupplies = new Map<string, SharedSupply>();
  private pickups = new Map<WeekLot, () => void>();
  takeDelivery(lot: WeekLot) {
    this.pickups.get(lot)?.();
    this.pickups.delete(lot);
  }
  private pool;
  private assets;
  private changed = false;

  constructor(
    private site: Site,
    private cal: WeekCalendar,
    models: ProcessSchedule,
    receiving: ScheduledProcess[] = [],
  ) {
    const resources = new Map<string, ProcessResource>();
    const stores: ProcessBlock[] = [];
    function collect({ graph }: ScheduledProcess) {
      for (const r of graph.resources ?? []) resources.set(r.id, r);
      for (const b of graph.blocks)
        if (
          b.cargoAction === "store" ||
          b.cargoAction === "supply" ||
          b.cargoAction === "return"
        )
          stores.push(b);
    }
    for (const stages of models.values())
      for (const model of stages.values()) collect(model);
    for (const model of receiving) collect(model);
    this.assets = new Map(site.assets.map((a) => [a.id, a]));
    this.pool = processResources(
      site,
      {
        groups: [],
        blocks: stores,
        edges: [],
        resources: [...resources.values()],
      },
      {},
      cal.storage.registerHandoff,
    );
  }
  // Only inbound work exists before Monday. Advance it on the same pool,
  // retaining unfinished samples, station locks and staff needs at minute zero.
  // We have a repeating roster, but no historical attendance or breaks.
  beforeWeek(arrivals: { at: number; start: () => void }[]) {
    let i = 0;
    this.cal.now = arrivals[0]?.at ?? 0;
    while (this.cal.now < 0) {
      while (arrivals[i]?.at === this.cal.now) arrivals[i++].start();
      this.dispatch();
      const until = Math.min(
        0,
        arrivals[i]?.at ?? Infinity,
        this.jobs.size ? this.cal.dutyEnd : Infinity,
        this.jobs.size ? this.next : Infinity,
      );
      this.workUntil(until);
      this.cal.now = until;
    }
  }

  get occupied() {
    return this.pool.occupied;
  }

  // The support calendar can already have booked this instant in a
  // previous shift. An unconditional record consumes no live capacity.
  recordPreparation(
    lot: WeekLot,
    model: ScheduledProcess,
    index: number,
    at: number,
  ) {
    if (at > this.cal.end) return;
    const { graph, productId, binding } = model;
    const seed = trialSeed(model, index);
    record(lot, {
      stage: binding.stage,
      modelId: binding.modelId,
      seed,
      started: Math.max(0, at),
      ...(at < 0 && { preparedInAdvance: true }),
      released: true,
      result: simulateProcess(
        this.site,
        processWithChoices(this.site, binding.modelId, graph),
        {
          productId,
          seed,
          observeDraw: processObserver(this.site, binding.modelId, seed),
        },
      ),
    });
  }

  // A plant decision has no production order or machine assignment. It
  // competes with the other process instances for the same Planning team.
  plan(
    id: string,
    minutes: number,
    review: boolean,
    done: (ok: boolean) => void,
  ) {
    const lot = processJob(id, "Production planning");
    const release = "publish";
    this.schedule(
      lot,
      {
        groups: [],
        blocks: [
          {
            id: "trigger",
            name: review ? "Disruption observed" : "Customer orders",
            kind: "event",
          },
          {
            id: "plan",
            name: review ? "Review mixer sequence" : "Create production plan",
            kind: "activity",
            minutes,
            people: 1,
            owner: "Planning",
          },
          {
            id: release,
            name: review ? "Publish revision" : "Order scheduled",
            kind: "message",
            owner: "Planning",
          },
        ],
        edges: [
          { from: "trigger", to: "plan", kind: "information" },
          { from: "plan", to: release, kind: "information" },
        ],
      },
      release,
      done,
    );
  }

  inspect(
    lot: WeekLot,
    lab: Asset,
    work: LabWork,
    minutes: number,
    label: string,
    done: () => void,
    run: Job["run"],
  ) {
    const { blocks, edges, release } = inspectionSteps(
      lab.id,
      work,
      minutes,
      label,
    );
    this.schedule(
      lot,
      { groups: [], blocks, edges },
      release,
      (approved) => {
        if (approved) done();
        else lot.reason = "Lab inspection incomplete";
      },
      run,
    );
  }

  // Built-in operations use the same dispatcher as linked processes, but
  // have no model binding and must not replace the lot's receiving record.
  private schedule(
    lot: WeekLot,
    graph: ProcessGraph,
    release: string,
    done: Job["done"],
    run: Job["run"] = {},
  ) {
    const engine = createScheduledProcess(
      this.site,
      graph,
      {},
      {
        ...this.pool,
        reserve: (block, cargo) => this.reserve(job, block, cargo),
        cancelWait: (block) => this.waiting.delete(block),
        release: (block, _crew, until) => this.free(block, false, until),
        releaseAsset: (block) => this.releaseAsset(block),
        abort: (block) => {
          this.free(block, true);
        },
      },
    );
    const job: Job = {
      lot,
      engine,
      release,
      start: this.cal.now,
      run,
      visits: new Map(),
      done,
    };
    this.jobs.add(job);
  }

  start(
    lot: WeekLot,
    model: ScheduledProcess,
    index: number,
    done: Done,
    itemId?: string,
    facts?: ProcessOptions["facts"],
  ) {
    const { graph, productId, releaseBlock, binding } = model;
    const { deliveryId, modelId, stage } = binding;
    const common =
      deliveryId && model.physicalDemand
        ? this.sharedSupplies.get(deliveryId)
        : undefined;
    if (common) {
      this.pickups.set(lot, () =>
        common.engine.take(releaseBlock, this.cal.now - common.run.started),
      );
      common.register(lot, model, done);
      if (common.engine.finished) common.settle(this.cal.now, false);
      return;
    }
    const existing = deliveryId && this.receipts.get(deliveryId);
    if (existing) {
      const run = { ...existing.run, modelId, sharedWith: existing.lotId };
      record(lot, run);
      if (run.released !== undefined) done(run);
      else {
        lot.reason = "Waiting for receiving lot " + deliveryId;
        existing.followers.push({ run, done });
      }
      return;
    }
    const start = this.cal.now;
    const seed = trialSeed(model, index);
    const pool = this.pool;
    // A group output is an observation point. Keep staged carriers there
    // until the route can take them, including any other ingredient checks.
    const internal = model.physicalDemand
      ? new Set(graph.edges.map((e) => e.from))
      : undefined;
    // A terminal weighing step takes custody itself. Only a terminal
    // observation point must wait for the other inputs on the route.
    if (internal)
      for (const b of graph.blocks)
        if (b.cargoAction === "weigh" || b.cargoAction === "preheat")
          internal.add(b.id);
    let sharedSupply: SharedSupply | undefined;
    // The calendar starts dispatch only after every arrival at this minute.
    const engine = createScheduledProcess(
      this.site,
      processWithChoices(this.site, modelId, graph),
      {
        productId,
        seed,
        observeDraw: processObserver(this.site, modelId, seed),
        facts:
          facts ??
          (model.order && !binding.deliveryId
            ? {
                orderRelease: model.order.release,
                orderDue: model.order.due,
                ...(lot.kg > 0 ? { lotQuantity: lot.kg, unit: "kg" } : {}),
              }
            : {}),
      },
      {
        ...pool,
        requested: (id) =>
          !(deliveryId && model.physicalDemand) ||
          !!sharedSupply?.orders.has(id),
        deferPickup: (id) => !!internal && !internal.has(id),
        claimCargo: (destination, pending, tripSize, deliveryPoint, block) =>
          pool.claimCargo(
            destination,
            pending,
            tripSize,
            deliveryPoint,
            block,
            (point, eligible) =>
              this.cal.storage.tryDelivery(
                (block && sharedSupply?.orders.get(block.id)) ?? lot,
                point,
                eligible,
              ),
          ),
        stagingChanged: () => {
          this.changed = true;
        },
        reserve: (block, cargo) => this.reserve(job, block, cargo),
        cancelWait: (block) => this.waiting.delete(block),
        release: (block, _crew, until) => this.free(block, false, until),
        releaseAsset: (block) => this.releaseAsset(block),
        abort: (block) => {
          this.free(block, true);
        },
      },
      (block, attempt) => {
        if (!canDistributeDuration(block)) return;
        // A shared receipt has one visit even when the first consuming order
        // differs across plans. Each retry or cycle is a fresh visit.
        const event = JSON.stringify([
          stage,
          deliveryId,
          deliveryId ? undefined : physicalDrawId(this.site, itemId ?? lot.id),
          attempt,
        ]);
        const minutes = eventDraw(
          this.site,
          processKey(modelId, block.id),
          event,
        );
        return minutes === undefined ? undefined : Math.round(minutes);
      },
    );
    const run: WeekProcessRun = {
      stage,
      itemId,
      modelId,
      seed,
      started: start,
      result: engine.result,
    };
    if (model.physicalDemand)
      this.pickups.set(lot, () =>
        engine.take(releaseBlock, this.cal.now - start),
      );
    if (deliveryId && model.physicalDemand) {
      sharedSupply = new SharedSupply(lot, engine, run, graph);
      this.sharedSupplies.set(deliveryId, sharedSupply);
      sharedSupply.register(lot, model, done);
    } else record(lot, run);
    if (deliveryId && !sharedSupply)
      this.receipts.set(deliveryId, { lotId: lot.id, run, followers: [] });
    const calls = graph.blocks.filter((b) => b.cargoAction === "supply");
    const holds = graph.blocks.filter(holdsLot);
    const states = new Map(run.result.steps.map((s) => [s.blockId, s]));
    const firstPort =
      model.preparation?.charges &&
      [...model.preparation.charges.values()].find(
        (port) => port.exit === releaseBlock,
      );
    const allSupplied = () =>
      firstPort
        ? states.get(firstPort.weigh)?.state === "done"
        : calls.every((b) => states.get(b.id)?.state === "done") &&
          (model.preparation?.required.every(
            (id) => states.get(id)?.state === "done",
          ) ??
            true);
    const job: Job = {
      // The physical receipt outlives each individual consuming batch.
      ...(sharedSupply && { sharedSupply, handedOff: true }),
      ...(stage === "receiving" &&
        calls.length && {
          canHandOff: () =>
            states.get(releaseBlock)?.state === "done" &&
            allSupplied() &&
            holds.every((b) => states.get(b.id)?.state === "skipped"),
        }),
      settleFirst: graph.blocks.some(
        (b) => b.alternatives?.length || b.repeatCount || b.carriersPerTrip,
      ),
      lot,
      run,
      start,
      engine,
      release: releaseBlock,
      visits: new Map(),
      done: (approved) => {
        // A hold can run beside the release or prevent that branch entirely.
        // In both cases the operator needs the actual reason for the stop.
        const hold = reachedHold(graph, run.result);
        if (hold) run.result.issues.push("Lot held by " + hold.name);
        const released = approved && !hold && allSupplied();
        if (released && calls.length) run.releasedAt = this.cal.now;
        run.released = released;
        done(run);
        if (!deliveryId) return;
        const receipt = this.receipts.get(deliveryId)!;
        for (const follower of receipt.followers) {
          follower.run.released = released;
          follower.done(follower.run);
        }
        receipt.followers.length = 0;
      },
    };
    this.jobs.add(job);
  }

  // An operation completing a reservation depends on the equipment it
  // releases, even when it also needs its own personnel or a second tool.
  private interrupted(block: ProcessBlock, job: Job) {
    if (this.cal.technicalStop(block.assetId)) return true;
    if (!this.cal.options.outageAsset) return false;
    for (const [held, slot] of this.holds)
      if (
        slot.job === job &&
        held.holdUntil === block.id &&
        this.cal.technicalStop(held.assetId)
      )
        return true;
    return false;
  }

  private closed(block: ProcessBlock, job: Job) {
    const { options, now } = this.cal;
    if (this.interrupted(block, job)) return true;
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

  private reserve(job: Job, request: ProcessBlock, cargo?: CargoGate) {
    const previous = this.waiting.get(request);
    const since = previous?.since ?? this.cal.now;
    let station: Asset | undefined;
    let resource: string | undefined;
    const reservation = this.pool.reserve(request, cargo, (block) => {
      if (
        (block.minutes ||
          block.states?.length ||
          block.times?.length ||
          block.holdUntil ||
          block.alternatives?.length) &&
        this.closed(block, job)
      )
        return {
          wait: this.interrupted(block, job)
            ? "Technical stop"
            : "Weekend shutdown",
        };
      const asset = this.assets.get(block.assetId ?? "");
      station =
        asset && (asset.kind === "lab" || isMachine(asset)) ? asset : undefined;
      resource = station && this.cal.processSlot(station, since);
      if (station && !resource)
        return station.kind === "lab"
          ? { wait: "Test station busy", service: "lab" }
          : { wait: station.name + " occupied" };
      if (station?.kind === "lab") {
        // Earlier eligible requests get first refusal. A deferred attempt
        // (e.g. no lab crew) lets the next job try at this same instant.
        for (const [other, prior] of this.waiting)
          if (
            (other.assetId === station.id ||
              other.alternatives?.includes(station.id)) &&
            prior.since < since &&
            prior.deferredAt !== this.cal.now &&
            (prior.job.handedOff || prior.job.lot.status === "open")
          )
            return { wait: "Test station busy", service: "lab" };
        if (previous && previous.deferredAt !== this.cal.now)
          this.changed = true;
      }
    });
    if ("wait" in reservation) {
      this.waiting.set(request, {
        job,
        reason: reservation.wait,
        staff: reservation.staff,
        since,
        service: reservation.service,
        deferredAt: reservation.service ? undefined : this.cal.now,
      });
      return reservation;
    }
    const block = reservation.selected ?? request;
    this.waiting.delete(request);
    if (station && resource) this.cal.processLock(station, resource, true);
    job.visits.set(block.id, (job.visits.get(block.id) ?? 0) + 1);
    const crew = reservation.crew;
    this.slots.set(block, { job, crew, count: crew.length, station, resource });
    if (block.kind === "transport") this.changed = true;
    return reservation;
  }
  private releaseAsset(block: ProcessBlock) {
    const held = this.holds.get(block);
    if (!held) return; // A cancelled acquisition was already returned by abort.
    const { station, resource } = held;
    if (station && resource) this.cal.processLock(station, resource, false);
    this.holds.delete(block);
    this.pool.releaseAsset(block);
    this.changed = true;
  }
  private free(block: ProcessBlock, cancel: boolean, until?: string) {
    const { crew, station, previous, resource, job } = this.slots.get(block)!;
    if (
      this.cal.now >= 0 &&
      !cancel &&
      block.kind === "transport" &&
      block.to &&
      previous
    )
      this.cal.shifts?.arrive(previous, block.to);
    if (block.holdUntil && !cancel)
      this.holds.set(block, { job, station, resource });
    else if (station && resource)
      this.cal.processLock(station, resource, false);
    this.slots.delete(block);
    this.changed = true;
    if (!cancel) return this.pool.release(block, crew, until);
    this.pool.abort(block, crew);
    return "";
  }

  dispatch() {
    if (!this.jobs.size) return;
    const { now, end } = this.cal;
    const shifts = now < 0 ? undefined : this.cal.shifts;
    const shift = this.cal.dutyEnd;
    if (this.shift !== shift) {
      this.shift = shift;
      const available = this.cal.processTeam();
      this.pool.changeShift(available, this.cal.currentShift, false, now);
      const present = new Set(available.map((p) => p.id));
      for (const [block, slot] of this.slots) {
        // A second team starting or ending its day must not force a
        // handover for operators still working on another schedule.
        slot.crew =
          this.pool.ownerOf(block) === "Production"
            ? slot.crew.filter((id) => present.has(id))
            : [];
        for (const id of slot.crew) this.pool.occupied.set(id, block);
        // An outgoing operator can be replaced even when relief is off.
        if (slot.crew.length < slot.count) slot.workedInShift = false;
      }
    } else if (shifts) {
      // Only the person starting a break leaves. Other crew and incoming
      // relief stay reserved for this exact task, even across a lab retry.
      for (const [block, slot] of this.slots) {
        if (this.pool.ownerOf(block) !== "Production") continue;
        slot.crew = slot.crew.filter((id) => {
          if (!shifts.onBreak(id, now)) return true;
          this.pool.occupied.delete(id);
          return false;
        });
      }
      this.pool.changeShift(
        this.cal.processTeam(),
        this.cal.currentShift,
        true,
      );
    }
    // A later order can be returning a preferred station exactly when
    // an earlier order would otherwise take its second choice. Return
    // all due reservations first, without starting new work in this pass.
    const pending = this.jobs.size > 1 ? [...this.jobs] : undefined;
    if (pending?.some((job) => job.settleFirst)) {
      // Return repeating jobs to the back of the queue. This preserves the
      // order of older waiters even with three or more competing lots.
      for (const job of pending) {
        const { lot, engine, start } = job;
        if (!job.handedOff && lot.status !== "open") engine.stop(now - start);
        else engine.advance(now - start, true);
        if (engine.requeuedAt === now - start && !engine.finished) {
          this.jobs.delete(job);
          this.jobs.add(job);
        }
      }
    }
    // A block that resumes after a shift handover keeps its machine and
    // its chosen time/crew row. Only the people on duty can take it over.
    do {
      this.changed = false;
      for (const [b, s] of this.slots) {
        if (s.crew.length && this.interrupted(b, s.job)) {
          for (const id of s.crew) this.pool.occupied.delete(id);
          s.crew = [];
        }
        if (s.crew.length < s.count && !this.closed(b, s.job)) {
          const replacements = this.pool.takeOver(
            b,
            s.count - s.crew.length,
            shifts && !shifts.policy.relief && s.workedInShift
              ? s.previous
              : undefined,
          );
          if (replacements.length) s.crew = s.crew.concat(replacements);
        }
      }
      this.next = Infinity;
      for (const job of this.jobs) {
        const { engine, lot, start } = job;
        if (!job.handedOff && lot.status !== "open") engine.stop(now - start);
        const deadline = engine.advance(now - start);
        job.sharedSupply?.settle(now, now >= end);
        if (
          !job.handedOff &&
          lot.status === "open" &&
          !engine.finished &&
          job.canHandOff?.()
        ) {
          job.handedOff = true;
          job.done(true);
        }
        if (!engine.finished && now < end) {
          this.next = Math.min(this.next, start + deadline);
          continue;
        }
        this.jobs.delete(job);
        for (const [b, w] of this.waiting)
          if (w.job === job) this.waiting.delete(b);
        if (job.handedOff) {
          if (!engine.finished) engine.snapshot(now - start);
          continue;
        }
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
      // A pickup, completion or a newly considered lab request may have
      // freed capacity for another job at this same timestamp.
    } while (this.changed && this.jobs.size && now < end);
    // Wait until all same-minute completions have released their slots.
    // A task ending at a break boundary needs no new crew or handover.
    if (shifts && now < end)
      for (const [b, s] of this.slots) {
        if (
          !s.count ||
          s.crew.length < s.count ||
          this.closed(b, s.job) ||
          this.pool.ownerOf(b) !== "Production"
        )
          continue;
        const station = b.kind === "transport" ? b.from : b.assetId;
        s.approaching = !shifts.prepare(
          s.crew,
          station ?? "",
          now,
          s.job.lot.id,
          s.previous,
        );
      }
  }

  workUntil(until: number) {
    const { now } = this.cal;
    if (until <= now) return;
    const station = (b: ProcessBlock) =>
      b.assetId ?? b.from ?? b.owner ?? "Process";
    for (const [b, { job, reason, service, staff }] of this.waiting) {
      this.cal.log(
        job.lot,
        station(b),
        reason === "Weekend shutdown" || reason === "Technical stop"
          ? "closed"
          : staff && (this.cal.shifts || this.pool.ownerOf(b) !== "Production")
            ? "staff"
            : "wait",
        b.name + " · " + reason,
        now,
        until,
        {
          blockId: b.id,
          processStage: job.run.stage,
          processOwner: b.owner,
          itemId: job.run.itemId,
          service,
          crew: [],
        },
      );
    }
    // Retention consumes capacity, but does not book the arrival crew a
    // second time or charge any handover/shift minutes to them.
    for (const [b, { job, station: asset, resource }] of this.holds) {
      this.cal.log(
        job.lot,
        station(b),
        this.cal.technicalStop(b.assetId)
          ? "closed"
          : asset?.kind === "lab"
            ? "lab"
            : "work",
        "Reserved · " + b.name,
        now,
        until,
        {
          crew: [],
          resource,
          blockId: b.id,
          processStage: job.run.stage,
          processOwner: b.owner,
          itemId: job.run.itemId,
        },
      );
    }
    for (const [b, slot] of this.slots) {
      const { job, crew, count, resource, station: asset, approaching } = slot;
      const pause = this.closed(b, job)
        ? "closed"
        : crew.length < count || approaching
          ? "staff"
          : undefined;
      if (
        now >= 0 &&
        !pause &&
        count &&
        this.cal.shifts &&
        this.pool.ownerOf(b) === "Production"
      ) {
        if (job.engine.continues(b, until - job.start))
          this.cal.shifts.busy(crew);
        slot.previous = crew;
        slot.workedInShift = true;
      }
      const move = b.kind === "transport";
      const visit = job.visits.get(b.id)!;
      this.cal.log(
        job.lot,
        station(b),
        pause ?? (move ? "move" : asset?.kind === "lab" ? "lab" : "work"),
        visitName(b, visit) +
          (pause === "closed"
            ? this.interrupted(b, job)
              ? " · Technical stop"
              : " · Weekend shutdown"
            : pause
              ? approaching && crew.length === count
                ? " · Walking or handing over"
                : " · Waiting for staff"
              : ""),
        now,
        until,
        {
          crew: pause && this.cal.shifts ? [] : [...crew],
          resource,
          blockId: b.id,
          processStage: job.run.stage,
          processOwner: b.owner,
          itemId: job.run.itemId,
          ...(b.kind === "message" && !pause && { signal: true }),
          ...(move && !pause ? { from: b.from, to: b.to, units: 1 } : {}),
        },
      );
      if (pause) job.engine.delay(b, until - now);
    }
  }
}
