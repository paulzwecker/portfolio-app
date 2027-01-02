import { minimumRemainder } from "./material-policy";
import { testsAt } from "./inspection-triggers";
import { handoffs, sourceId } from "./storage-uses";
import { matchingHandoff } from "./places";
import { recordRest } from "./material-balance";
import { inspectionMinutes } from "./event-draws";
import { fibreId } from "./changeovers";
import { grossWebMetres } from "./web-scrap";
import type { ResinRoute } from "./batch-routes";
import type { Asset, Material, Person, Product, Recipe, Site } from "./model";
import { ReworkSchedule } from "./support-rework";
import { supportSettings, type SupportSettings } from "./support";
import { sharedHandoff } from "./week-storage";
import type { WeekCalendar } from "./week-calendar";
import { WEEK, type WeekLot } from "./week-model";

type Call = () => void;
// Several film pairs can draw from a single spool. A pending delivery is
// shared by all of them, including consumers from a different batch.
type Incoming = { waiters?: Call[] };
type FibreReservation = { ready: number; incoming: Incoming[] };
type FibreStock = {
  id: string;
  left: number;
  ready: number;
  shipment?: Incoming;
  job: CreelJob;
};

// A loading order may serve several tape runs. Only physical milestones
// observed by the end of the run belong in its history.
export type CreelJob = {
  lotId: string;
  tapeId: string;
  materialId: string;
  slots: string[];
  station: number;
  operator: number;
  loads: number;
  requested: number;
  start?: number;
  loaded?: number;
  ready?: number;
  departed?: number;
  arrived?: number;
  queueMinutes: number;
  delayMinutes: number;
};

export type SupportEvent = {
  lotId: string;
  resource: string;
  start: number;
  end: number;
};
export type SupportSummary = {
  enabled: boolean;
  intakeTests: number;
  ovenLoads: number;
  ovenWait: number;
  creelLoads: number;
  creelWait: number;
  creelJobs: CreelJob[];
  reworkPlanned: number;
  reworkCompleted: number;
  reworkShifts: number;
  reworkWindows: { assetId: string; start: number; crew: string[] }[];
  reworkPersonHours: number;
  freePersonHours: number;
  reworkMissing: number;
  events: SupportEvent[];
};

const earliest = (ends: number[]) => ends.indexOf(Math.min(...ends));
const slots = (count: number) => Array<number>(count).fill(-Infinity);

// Preparation can be booked in advance. Fit a new operator assignment into
// a free gap, e.g. load a second oven while the first one is heating.
class Handlers {
  private work: Array<Array<{ start: number; end: number }>>;
  constructor(count: number) {
    this.work = Array.from({ length: count }, () => []);
  }
  reserve(request: number, duration: number) {
    if (!duration) return request;
    let choice = 0,
      index = 0,
      first = Infinity;
    for (let i = 0; i < this.work.length; i++) {
      const row = this.work[i];
      let lo = 0,
        hi = row.length;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (row[mid].end <= request) lo = mid + 1;
        else hi = mid;
      }
      let start = request;
      while (lo < row.length && row[lo].start < start + duration)
        start = row[lo++].end;
      if (start < first) {
        choice = i;
        index = lo;
        first = start;
      }
      if (first === request) break;
    }
    const end = first + duration;
    this.work[choice].splice(index, 0, { start: first, end });
    return end;
  }
}

export class SupportRuntime {
  private settings: SupportSettings;
  private totals: SupportSummary;
  private materials: Map<string, Material>;
  private oven: number[];
  private handlers: Handlers;
  private labs: number[];
  private testers: number[];
  private creels: number[];
  private creelCrew: number[];
  private vehicles: Handlers;
  private fibre = new Map<string, FibreStock>();
  private ordersTested = new Map<string, number>();
  private receipts = new Map<string, { left: number; ready: number }>();
  private rework?: ReworkSchedule;
  private end = WEEK;
  private calendar?: WeekCalendar;
  private staged = new WeakMap<WeekLot, Call>();
  private deliveries?: Asset[];

  constructor(private site: Site) {
    const s = (this.settings = supportSettings(site));
    this.materials = new Map(site.materials?.map((m) => [m.id, m]));
    this.oven = slots(s.oven.slots);
    this.handlers = new Handlers(s.oven.operators);
    this.labs = slots(s.intake.labSlots);
    this.testers = slots(s.intake.samplers);
    this.creels = slots(s.creel.slots);
    this.creelCrew = slots(s.creel.operators);
    this.vehicles = new Handlers(s.supply.vehicles);
    this.totals = {
      enabled: s.enabled,
      intakeTests: 0,
      ovenLoads: 0,
      ovenWait: 0,
      creelLoads: 0,
      creelWait: 0,
      creelJobs: [],
      reworkPlanned: 0,
      reworkCompleted: 0,
      reworkShifts: 0,
      reworkWindows: [],
      reworkPersonHours: 0,
      freePersonHours: 0,
      reworkMissing: 0,
      events: [],
    };
  }
  // Share one set of nominal oven, sampling, lab and supply reservations
  // across the planning horizon. Draws belong to the execution site only.
  static nominal(site: Site) {
    const support = new SupportRuntime({ ...site });
    support.end = 52 * WEEK;
    return support;
  }

  start(calendar: WeekCalendar, workers: Person[]) {
    this.end = calendar.end;
    this.calendar = calendar;
    if (this.settings.enabled)
      this.rework = new ReworkSchedule(
        this.site,
        this.settings.rework,
        this.totals,
        calendar,
        workers,
      );
  }
  private fibreRest({ id, left, shipment, job }: FibreStock) {
    const rows = this.calendar?.result.remainders;
    const material = this.materials.get(id);
    if (!rows || !material || !left) return;
    const record = () => recordRest(rows, material, left, "m");
    // Unfinished preparations cannot create usable stock or offcuts.
    if (shipment?.waiters) shipment.waiters.push(record);
    else if (job.arrived !== undefined) record();
  }
  summary(): SupportSummary {
    // At the horizon the surviving creels become inventory once, even
    // when the report is requested repeatedly.
    if (this.calendar && this.calendar.now >= this.end) {
      for (const stock of this.fibre.values()) this.fibreRest(stock);
      this.fibre.clear();
    }
    return {
      ...this.totals,
      events: this.totals.events.slice(),
      creelJobs: this.totals.creelJobs.map((job) => ({
        ...job,
        slots: job.slots.slice(),
      })),
    };
  }
  workersForShift(people: Person[], now: number) {
    return this.rework?.workers(people, now) ?? people;
  }
  private event(lotId: string, resource: string, start: number, end: number) {
    // Limit only the illustrative journal, never the number of reservations.
    if (this.totals.events.length < 80 && end > start)
      this.totals.events.push({ lotId, resource, start, end });
  }
  private dispatch(at: number, id: string, job?: CreelJob) {
    const s = this.settings.supply;
    const end =
      this.vehicles.reserve(at, s.travel + s.returnMinutes) - s.returnMinutes;
    this.event(
      id,
      "Supply",
      end - s.travel,
      job ? Math.min(this.end, end) : end,
    );
    if (job) {
      if (end - s.travel <= this.end) job.departed = end - s.travel;
      if (end <= this.end) job.arrived = end;
    }
    return end;
  }
  private receipt(m: Material, at: number, lotId: string, orderId: string) {
    const s = this.settings.intake;
    const plan = m.inspection;
    if (!s.enabled || !plan || !testsAt(plan, "receipt")) return at;
    const orderKey =
      plan.frequency === "order" ? JSON.stringify([m.id, orderId]) : undefined;
    if (orderKey) {
      const ready = this.ordersTested.get(orderKey);
      if (ready !== undefined) return Math.max(at, ready);
    }
    const last = this.receipts.get(m.id);
    if (last && last.left > 0) {
      last.left--;
      return Math.max(at, last.ready);
    }
    if (plan.people > this.testers.length) {
      const issue = "Receiving · Not enough staff to sample " + m.name + ".";
      if (this.calendar && !this.calendar.result.issues.includes(issue))
        this.calendar.result.issues.push(issue);
      return this.end + 1;
    }
    this.testers.sort((a, b) => a - b);
    const sampleId = orderKey ?? lotId;
    const taken =
      Math.max(at, this.testers[plan.people - 1]) +
      inspectionMinutes(this.site, m.id, "sampling", sampleId, plan.sampling);
    this.testers.fill(taken, 0, plan.people);
    const slot = earliest(this.labs);
    const start = Math.max(
      taken + Math.max(s.transport, s.notice) + s.scheduling,
      this.labs[slot],
    );
    const end = (this.labs[slot] =
      start +
      inspectionMinutes(
        this.site,
        m.id,
        "measurement",
        sampleId,
        plan.measurement,
      ));
    this.totals.intakeTests++;
    this.event(lotId, "Incoming inspection · " + m.name, start, end);
    const ready = end + s.feedback;
    if (orderKey) this.ordersTested.set(orderKey, ready);
    else this.receipts.set(m.id, { left: s.batchesPerLot - 1, ready });
    return ready;
  }

  private mixerInputs(recipe: Recipe) {
    return [...new Set(recipe.inputs.map((i) => i.materialId))].flatMap(
      (id) => {
        const material = id && this.materials.get(id);
        return material ? [material] : [];
      },
    );
  }

  private heat(
    material: Material,
    verified: number,
    lotId: string,
    onLoad?: (at: number) => void,
  ) {
    const s = this.settings.oven;
    if (!s.enabled || material.warm <= 0) return verified;
    const slot = earliest(this.oven);
    const load = this.handlers.reserve(
      Math.max(verified, this.oven[slot]),
      s.load,
    );
    onLoad?.(load - s.load);
    const heat = Math.ceil(material.warm * 60);
    const finish = this.handlers.reserve(load + heat, s.unload);
    this.oven[slot] = finish;
    this.event(
      lotId,
      "Oven slot " + (slot + 1) + " · " + material.name,
      load - s.load,
      finish,
    );
    this.totals.ovenLoads++;
    return finish;
  }

  // Without a preparation gate, start heating each material as soon as its
  // own check permits. Otherwise the gate needs all inputs before it starts.
  prepareMaterials(
    recipe: Recipe,
    requested: number,
    lotId: string,
    orderId: string,
    received: ReadonlySet<string> | undefined,
    deferHeating: boolean,
    receipts?: ReadonlyMap<string, number>,
    notBefore = -Infinity,
  ) {
    if (!this.settings.enabled)
      return { ready: requested, preparedAt: requested };
    const release = Math.max(
      notBefore,
      received ? requested : requested - this.settings.oven.lead,
    );
    let ready = release;
    let firstLoad = Infinity;
    const onLoad = (at: number) => {
      firstLoad = Math.min(firstLoad, at);
    };
    for (const material of this.mixerInputs(recipe)) {
      const arrival = Math.max(
        release,
        receipts?.get(material.id) ?? -Infinity,
      );
      const verified =
        (received && (!received.size || received.has(material.id))) ||
        this.site.inventory?.some((p) => p.materialId === material.id)
          ? arrival
          : this.receipt(material, arrival, lotId, orderId);
      if (verified > this.end) return { ready: verified };
      ready = Math.max(
        ready,
        deferHeating ? verified : this.heat(material, verified, lotId, onLoad),
      );
    }
    return { ready, preparedAt: Math.min(firstLoad, ready) };
  }

  heatMaterials(recipe: Recipe, at: number, lotId: string) {
    if (!this.settings.enabled) return at;
    let ready = at;
    for (const material of this.mixerInputs(recipe))
      ready = Math.max(ready, this.heat(material, at, lotId));
    return ready;
  }

  private source(
    product: Product,
    destination: Asset,
    materials: (string | undefined)[],
    fallback: string,
  ) {
    // Support settings supply one travel time per prepared load. Use its
    // actual mapped stock location when the product has a material flow.
    for (const id of materials) {
      const store = this.site.inventory?.find((p) => p.materialId === id);
      if (store) return store.locationId;
    }
    const input = product.flows?.find(
      (f) =>
        f.kind === "material" &&
        "assetId" in f.from &&
        "assetId" in f.to &&
        f.to.assetId === sourceId(destination.id) &&
        f.materialId &&
        materials.includes(f.materialId),
    )?.from;
    return input && "assetId" in input ? input.assetId : fallback;
  }

  private deliver(
    source: string,
    destination: Asset,
    ready: number,
    lot: WeekLot,
    done: Call,
    job?: CreelJob,
  ) {
    const cal = this.calendar!;
    const start = Math.max(cal.now, ready);
    const origin = this.site.assets.find((a) => a.id === source);
    const from = origin?.id ?? "Warehouse";
    const to = sourceId(destination.id);
    cal.at(start, () => {
      if (lot.status !== "open") return;
      cal.service(
        lot,
        "logistics",
        origin ?? destination,
        cal.options.vehicles,
        this.settings.supply.travel,
        (origin?.name ?? from) + " → " + destination.name,
        () => {
          if (job) job.arrived = cal.now;
          this.event(lot.id, "Supply", start, cal.now);
          done();
        },
        {
          from,
          to,
          units: 1,
          depart: () => {
            if (job) job.departed = cal.now;
          },
        },
      );
    });
  }

  consumeMixer(lot: WeekLot) {
    this.staged.get(lot)?.();
    this.staged.delete(lot);
  }

  deliverMixer(
    ready: number,
    requested: number,
    lot: WeekLot,
    { mixer, product, mixRecipe }: ResinRoute,
    done: (at: number) => void,
  ) {
    const cal = this.calendar!;
    if (!this.settings.enabled) return done(ready);

    const deliveries = (this.deliveries ??= handoffs(this.site).filter(
      (a) => a.kind === "inbound",
    ));
    if (!cal.options.dynamicLogistics && !deliveries.some(sharedHandoff))
      return done(this.supplyMixer(ready, requested, lot.id));
    const options = this.mixerInputs(mixRecipe).map((m) =>
      matchingHandoff(this.site, deliveries, mixer.id, m),
    );
    // Supply moves a single prepared load. Keep a dedicated destination
    // ahead of a shared one, regardless of ingredient order.
    const destination =
      options.find((a) => a?.place?.machineId) ??
      deliveries.find(
        (a) =>
          !a.storage && a.place?.machineId === mixer.id && !a.place.materialId,
      ) ??
      options.find(Boolean) ??
      mixer;
    const stage = (at: number, send: Call) => {
      if (!sharedHandoff(destination)) return send();
      cal.storage.registerHandoff(destination);
      cal.at(Math.max(at, cal.now), () => {
        if (lot.status !== "open") return;
        cal.storage.occupy(
          lot,
          destination,
          (release) => {
            this.staged.set(lot, release);
            send();
          },
          undefined,
          1,
        );
      });
    };
    if (!cal.options.dynamicLogistics) {
      const arrival = this.supplyMixer(ready, requested, lot.id);
      return stage(arrival, () => done(Math.max(cal.now, arrival)));
    }

    // Accrue the wait up to the horizon, then remove the unused tail on
    // delivery. An order still in the queue at cutoff also has a wait.
    this.totals.ovenWait += Math.max(0, cal.end - requested);
    const from = this.source(
      product,
      destination,
      mixRecipe.inputs.map((i) => i.materialId),
      "stock",
    );
    stage(Math.max(ready, cal.now), () =>
      this.deliver(from, destination, ready, lot, () => {
        const arrival = Math.max(cal.now, requested);
        this.totals.ovenWait -= Math.max(0, cal.end - arrival);
        done(arrival);
      }),
    );
  }

  private supplyMixer(ready: number, requested: number, lotId: string) {
    if (!this.settings.enabled) return ready;
    const arrival = Math.max(requested, this.dispatch(ready, lotId));
    this.totals.ovenWait += Math.max(
      0,
      Math.min(this.end, arrival) - requested,
    );
    return arrival;
  }

  prepareMixer(
    recipe: Recipe,
    requested: number,
    lotId: string,
    orderId = lotId,
    received?: ReadonlySet<string>,
    notBefore = -Infinity,
  ) {
    const { ready, preparedAt } = this.prepareMaterials(
      recipe,
      requested,
      lotId,
      orderId,
      received,
      false,
      undefined,
      notBefore,
    );
    return preparedAt === undefined
      ? ready
      : this.supplyMixer(ready, requested, lotId);
  }

  prepareTape(recipe: Recipe, requested: number, lotId: string, tapeId = "") {
    return this.reserveTape(recipe, requested, lotId, tapeId).ready;
  }

  whenTapeReady(
    recipe: Recipe,
    lot: WeekLot,
    tape: Asset,
    product: Product,
    earliestStart?: number,
    slot?: string,
  ) {
    const cal = this.calendar!;
    const requested = cal.now;
    const { ready, incoming } = this.reserveTape(
      recipe,
      requested,
      lot.id,
      tape.id,
      cal.options.dynamicLogistics ? { lot, tape, product } : undefined,
      // Booked or stock-linked calls set the actual release as the floor.
      // A nominal unbooked run can draw on the declared advance preparation.
      earliestStart,
      slot,
    );
    // Material preparation starts with the films. It may finish before or
    // after either film. The line can start only once all three are present.
    let waiting = incoming.length;
    let resume: Call | undefined;
    if (waiting) {
      this.totals.creelWait += cal.end - requested;
      for (const load of incoming)
        load.waiters!.push(() => {
          if (--waiting) return;
          this.totals.creelWait -= cal.end - cal.now;
          resume?.();
        });
    }
    return (done: Call) => {
      const start = () =>
        cal.at(Math.max(ready, cal.now), () => {
          if (lot.status === "open") done();
        });
      if (waiting) resume = start;
      else start();
    };
  }

  private loadCreel(
    booking: number,
    loads: number,
    id: string,
    lotId: string,
    tapeId: string,
  ) {
    const s = this.settings.creel;
    const slot = earliest(this.creels);
    const operator = earliest(this.creelCrew);
    const start = Math.max(
      booking,
      this.creels[slot],
      this.creelCrew[operator],
    );
    // Each request is a single consignment. The external crew is free
    // after loading even if this particular station is still blocked.
    const loaded = (this.creelCrew[operator] = start + loads * s.minutes);
    const delay =
      !s.delayedStation || s.delayedStation === slot + 1
        ? (s.delay ?? 0) * loads
        : 0;
    const end = (this.creels[slot] = loaded + delay);
    const job: CreelJob = {
      lotId,
      tapeId,
      materialId: id,
      loads,
      slots: [],
      station: slot + 1,
      operator: operator + 1,
      requested: booking,
      ...(start <= this.end && { start }),
      ...(loaded <= this.end && { loaded }),
      ...(end <= this.end && { ready: end }),
      queueMinutes: Math.max(0, Math.min(this.end, start) - booking),
      delayMinutes: Math.max(0, Math.min(this.end, end) - loaded),
    };
    this.totals.creelJobs.push(job);
    this.totals.creelLoads += loads;
    this.event(
      lotId,
      "Creeling · " + (this.materials.get(id)?.name ?? id),
      start,
      Math.min(this.end, loaded),
    );
    if (delay)
      this.event(
        lotId,
        "Creeler delay · Station " + job.station,
        loaded,
        Math.min(this.end, end),
      );
    return { job, end };
  }

  private reserveTape(
    recipe: Recipe,
    requested: number,
    lotId: string,
    tapeId: string,
    supply?: { lot: WeekLot; tape: Asset; product: Product },
    earliestStart = -Infinity,
    slot?: string,
  ): FibreReservation {
    const s = this.settings.creel;
    const direct = { ready: requested, incoming: [] };
    if (!this.settings.enabled || !s.enabled) return direct;
    const id = fibreId(recipe);
    if (!id) return direct;
    const length = recipe.web
      ? grossWebMetres(recipe)
      : recipe.inputs.find((i) => i.unit.trim().toLowerCase() === "m")?.amount;
    if (!length) return direct;
    let stock = this.fibre.get(tapeId);
    if (stock && stock.id !== id) {
      this.fibreRest(stock);
      stock = undefined;
    }
    const remaining = stock?.left ?? 0;
    const incoming: Incoming[] = [];
    if (stock && remaining > 0) {
      if (slot) stock.job.slots.push(slot);
      if (stock.shipment?.waiters) incoming.push(stock.shipment);
    }
    const material = this.materials.get(id);
    const spool = material?.spoolLengthM ?? length;
    let ready =
      stock && remaining ? Math.max(requested, stock.ready) : requested;
    const loads = Math.max(
      remaining ? 0 : 1,
      Math.ceil((length - remaining) / spool - 1e-9),
    );
    if (loads > 0) {
      const booking = Math.max(earliestStart, requested - s.lead);
      const { job, end } = this.loadCreel(booking, loads, id, lotId, tapeId);
      stock = { id, job, left: 0, ready: requested };
      if (supply) {
        const load: Incoming = { waiters: [] };
        stock.shipment = load;
        incoming.push(load);
        // A creel is common stock. Losing one consuming batch must not
        // cancel a shipment already allocated to another batch.
        const from = this.source(supply.product, supply.tape, [id], "fibres");
        this.deliver(
          from,
          supply.tape,
          end,
          { ...supply.lot },
          () => {
            for (const done of load.waiters!) done();
            load.waiters = undefined;
          },
          job,
        );
      } else {
        stock.ready = this.dispatch(end, lotId, job);
        ready = Math.max(ready, stock.ready);
      }
    }
    if (!stock) return direct;
    if (loads && slot) stock.job.slots.push(slot);
    stock.left = Math.max(0, remaining + loads * spool - length);
    if (stock.left + 1e-8 < (material ? minimumRemainder(material, "m") : 0)) {
      this.fibreRest(stock);
      stock.left = 0;
    }
    this.fibre.set(tapeId, stock);
    if (!incoming.length)
      this.totals.creelWait += Math.max(
        0,
        Math.min(this.end, ready) - requested,
      );
    return { ready, incoming };
  }
}
