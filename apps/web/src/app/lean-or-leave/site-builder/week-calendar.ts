import type { SequenceJob } from "./film-sequence";
import {
  advanceFilm,
  coatingIndex,
  filmProgram,
  type Coating,
  type FilmStep,
} from "./week-coating";
import {
  advanceTape,
  tapePhaseEnd,
  tapeProgram,
  type TapeWinding,
  type TapeStep,
} from "./tape-progress";
import { minimumRemainder } from "./material-policy";
import { mixDescription, mixingProgram } from "./mixing-sequence";
import { fitsMixerSlot } from "./nominal-mixer";
import { MaintenanceRuntime } from "./maintenance-runtime";
import {
  physicalDrawId,
  eventDraw,
  runningRecipe,
  shiftAttendance,
} from "./event-draws";
import { weekStorage } from "./week-storage";
import { KanbanRuntime } from "./kanban-runtime";
import {
  ShiftCalendar,
  type ShiftAssignment as Assignment,
} from "./shift-calendar";
import {
  phaseStaffing,
  effectiveShiftPolicy,
  type ShiftPolicy,
} from "./shift-policy";
import type { PhaseAttendance } from "./model";
import { WeekLogistics, type Load, type Transport } from "./week-logistics";
import { defaultDefectMinutes } from "./flow-settings";
import { WeekProcesses } from "./week-process-runtime";
import { shiftName } from "./model";
import {
  legacyShiftAt as shiftAt,
  nextDutyChange,
  rosterAt,
} from "./shift-model";
import { SupportRuntime } from "./support-runtime";
import { recordRest } from "./material-balance";
import {
  isMachine,
  isProductionPhase,
  type Asset,
  type LabWork,
  type Site,
  type Recipe,
  type Shift,
} from "./model";
import { changeTime, paperRolls, type LastRun } from "./changeover-time";
import { canStaff, staffing } from "./staffing";
import { stopped, stoppedAt } from "./week-isolation";
import {
  WEEK,
  type ProcessStage,
  type WeekResult,
  type WeekEvent,
  type WeekOptions,
  type WeekLot,
} from "./week-model";

export const SAT22 = 5 * 1440 + 16 * 60;
export const SUN22 = SAT22 + 1440;
export const minutes = (n: number) => Math.max(0, Math.ceil(n));
const shifts: Shift[] = ["Früh", "Spät", "Nacht"];
type Call = () => void;
type Task = {
  sequenceJob?: SequenceJob;
  coating?: Coating;
  tapeRun?: TapeWinding;
  stageInputs?: (enqueue: Call) => void;
  finishing?: "fill" | "clean";
  working?: Call;
  chargeWait?: (materialId: string) => string | undefined;
  runMinutes?: number;
  delay?: string;
  delayedAt?: number;
  bookedAt?: number;
  receipt?: { at: number; material: string };
  lot: WeekLot;
  at: number;
  machine: Asset;
  recipe: Recipe;
  resin: string;
  priority: number;
  begin: Call;
  done: Call;
  itemId?: string;
  label: string;
};
const runnable = ({
  lot,
  itemId,
  finishing,
  coating,
  tapeRun,
}: Pick<Task, "lot" | "itemId" | "finishing" | "coating" | "tapeRun">) =>
  // Losing a wound roll stops its downstream tasks. The line still owes
  // the remainder of this cycle, including routine cleaning.
  finishing === "clean" ||
  coating?.run.roll?.wound !== undefined ||
  (tapeRun !== undefined && tapeRun.run.wound.length === tapeRun.run.rolls) ||
  (lot.status === "open" && !stopped(lot, itemId));
type PauseReason = "staff" | "closed" | "outage" | "wait";
type Work = {
  film?: FilmStep;
  tape?: TapeStep;
  left: number;
  stopIndex?: number;
  phase?: string;
  attendance?: PhaseAttendance;
  people?: number;
  mix?: WeekEvent["mix"];
  pendingCharge?: string;
  correction?: Work[];
};
type Active = Task &
  Assignment & {
    work: Work[];
    materialWait?: { label: string; previous: string };
    setup: number;
    resinCleaning?: ReturnType<typeof changeTime>["resinCleaning"];
    transition: string;
    started: boolean;
    processing: boolean;
  };
function pauseLabel(job: Active, reason: PauseReason, shift: Shift) {
  if (reason === "wait") return job.materialWait!.label;
  if (reason === "outage") return "Technical stop";
  if (reason === "closed") return "Weekend shutdown";
  const phase = job.work[0];
  const detail =
    phase.mix && !job.setup
      ? phase.phase + " · " + (job.reason ?? "Waiting for qualified crew")
      : (job.reason ?? "Missing qualification");
  return detail + " · " + shiftName[shift];
}

type Sampling = Assignment & {
  handling?: string;
  rollHandling?: true;
  lot: WeekLot;
  asset: Asset;
  people: number;
  left: number;
  done: Call;
  itemId?: string;
};
// Existing lot and order tests can also release other rolls. Only cancel
// tasks dedicated to the isolated roll, even when a shared test carries its ID.
function samplingActive(job: Sampling) {
  return (
    job.lot.status === "open" &&
    (!(job.rollHandling || job.handling) || !stopped(job.lot, job.itemId))
  );
}
type Deferred = { at: number; call: Call; last: boolean };
type Service = NonNullable<WeekEvent["service"]>;

// Partition only productive time. A speed upgrade cannot shorten defect
// cutting, and a shift change can interrupt either part of a roll.
function workSegments(task: Task, options: WeekOptions): Active["work"] {
  const faster = task.machine.id === options.fasterAsset;
  const { phases } = task.recipe;
  const nominal = phases.reduce((v, p) => v + p.minutes, 0);
  const duration = Math.max(
    1,
    minutes(((task.runMinutes ?? nominal) * (faster ? 90 : 100)) / 100),
  );
  const count =
    task.machine.kind === "slitter" ? (options.slitterStops ?? 0) : 0;
  if (!count) return [{ left: duration }];
  // In timed recipes, the roll moves only during the production phase.
  // Older free-form recipes may provide just the total operation time.
  const index = phases.findIndex(isProductionPhase);
  const before =
    index < 0 ? 0 : phases.slice(0, index).reduce((v, p) => v + p.minutes, 0);
  const span = phases[index]?.minutes ?? nominal;
  const segments: Active["work"] = [];
  let elapsed = 0;
  for (let i = 1; i <= count; i++) {
    const at = Math.ceil(
      duration * ((before + (i * span) / (count + 1)) / nominal),
    );
    if (at > elapsed) segments.push({ left: at - elapsed });
    segments.push({
      left: options.defectMinutes ?? defaultDefectMinutes,
      stopIndex: i,
    });
    elapsed = at;
  }
  if (elapsed < duration) segments.push({ left: duration - elapsed });
  return segments;
}

// Keep the total and the original defect-cut boundaries. Splitting at
// rounded cumulative phase ends avoids adding rounding minutes per phase.
function staffedSegments(
  task: Task,
  options: WeekOptions,
  policy?: ShiftPolicy,
  filmBase = task.lot.usedKg,
) {
  const work = workSegments(task, options);
  const phases = task.recipe.phases;
  if (task.machine.kind === "mixer") {
    const program = mixingProgram(task.recipe, work[0].left);
    if (program) {
      const scheduled: Work[] = [];
      for (const { phase, minutes, mix } of program) {
        const { attendance, people } = phaseStaffing(
          phase,
          task.machine,
          policy,
        );
        const part: Work = {
          left: minutes,
          phase: phase.name,
          attendance,
          people,
          mix,
        };
        if (mix?.kind === "charge" && task.chargeWait)
          part.pendingCharge = mix.materialId;
        // The schedule sees the original check only. Additional work enters
        // the machine queue when that check reports the shortfall.
        if (mix?.kind === "topUp" || mix?.kind === "recheck")
          (scheduled[scheduled.length - 1].correction ??= []).push(part);
        else scheduled.push(part);
      }
      return scheduled;
    }
  }
  const singleCrew =
    !policy && !phases.some((p) => p.people !== undefined || p.attendance);
  if (!task.coating && !task.tapeRun && singleCrew) return work;
  const total = phases.reduce((v, p) => v + p.minutes, 0);
  if (!total) return work;
  const duration = work.reduce((v, p) => v + (p.stopIndex ? 0 : p.left), 0);
  let elapsed = 0;
  let index = 0;
  let nominal = phases[0].minutes;
  const production = task.coating || task.tapeRun ? coatingIndex(phases) : -1;
  let minEnd = 0;
  const segments: Active["work"] = [];
  for (const part of work) {
    if (part.stopIndex) {
      segments.push(part);
      continue;
    }
    let left = part.left;
    while (left > 0) {
      const phase = phases[index];
      let end =
        index === phases.length - 1
          ? duration
          : task.tapeRun
            ? tapePhaseEnd(duration, total, nominal, index < production)
            : Math.round((duration * nominal) / total);
      // Even at a very high web speed, retain one productive minute.
      // Each physical master roll will also need its own winding edge.
      if (index < production) end = Math.min(end, duration - 1);
      if (index === production) minEnd = elapsed + 1;
      end = Math.max(minEnd, end);
      const n = Math.min(left, end - elapsed);
      const { attendance, people } = phaseStaffing(phase, task.machine, policy);
      if (n > 0) {
        const segment = {
          left: n,
          phase: phase.name,
          attendance,
          people:
            attendance === "automatic" || phase.people !== undefined
              ? people
              : undefined,
        };
        if (task.tapeRun && index === production)
          segments.push(
            ...tapeProgram(
              segment,
              task.tapeRun,
              task.machine.crew,
              policy?.interruptSetup === false,
            ),
          );
        else segments.push(segment);
      }
      left -= n;
      elapsed += n;
      if (elapsed >= end && index < phases.length - 1)
        nominal += phases[++index].minutes;
    }
  }
  if (!task.coating) return segments;
  const parts = filmProgram(segments, filmBase, task.coating);
  if (singleCrew && !task.coating.changeMinutes && !task.coating.run.roll) {
    work[0].film = { kind: "continuous", parts };
    return work;
  }
  return parts;
}

export type QueuedService = {
  lot: WeekLot;
  lab?: string;
  queued: number;
  tryStart: (queue: QueuedService[], index: number) => boolean;
  stop: Call;
  transport?: Transport;
  deadline?: number;
};

export class WeekCalendar {
  now = 0;
  processes?: WeekProcesses;
  readonly shifts?: ShiftCalendar;
  private ticked = -1;
  private protectedCrew() {
    const ids = new Set<string>();
    for (const job of this.active.values()) {
      if (
        job.held ||
        (!this.shifts?.policy.relief &&
          !job.reason &&
          !this.technicalStop(job.machine.id) &&
          (job.setup || job.work[0].attendance !== "automatic"))
      )
        for (const id of job.crew ?? []) ids.add(id);
      for (const id of job.waiting ?? []) ids.add(id);
    }
    for (const job of this.samples)
      for (const id of job.waiting ?? []) ids.add(id);
    return ids;
  }

  get currentShift() {
    return shiftAt(this.now);
  }

  get dutyEnd() {
    return nextDutyChange(this.site, this.now);
  }

  processTeam() {
    const shift = this.currentShift;
    if (this.now < 0) {
      return rosterAt(this.site, this.workers, this.now);
    }
    const reserved = this.shifts && this.protectedCrew();
    return this.support
      .workersForShift(this.rosterAt(this.now), this.now)
      .filter(
        (p) =>
          p.shift === shift &&
          !reserved?.has(p.id) &&
          (!this.shifts || this.shifts.available(p.id, this.now)),
      );
  }

  // Modelled work and recipe work reserve the very same lab and machine.
  processSlot(asset: Asset, ready: number) {
    if (isMachine(asset))
      return this.maintenance.blocked(asset.id) ||
        this.held.has(asset.id) ||
        this.active.has(asset.id)
        ? undefined
        : asset.id;
    // Model dispatch runs before queued recipe services. Leave one free
    // bench for each earlier request to this lab, including at a shift change.
    let ahead = 0;
    for (const service of this.services)
      if (
        service.lab === asset.id &&
        service.queued < ready &&
        service.lot.status === "open"
      )
        ahead++;
    for (let i = 1; i <= Math.min(asset.capacity, this.options.labSlots); i++) {
      const label = "Lab " + asset.id + " " + i;
      if ((this.available.get(label) ?? -Infinity) > this.now) continue;
      if (!ahead) return label;
      ahead--;
    }
  }
  processLock(asset: Asset, slot: string, locked: boolean) {
    if (isMachine(asset)) {
      if (locked) this.held.add(slot);
      else this.held.delete(slot);
    } else if (locked) this.available.set(slot, Infinity);
    else this.available.delete(slot);
  }
  technicalStop(assetId?: string, at = this.now) {
    const { outageAsset, outageStart = 0, outageMinutes = 0 } = this.options;
    return (
      !!assetId &&
      assetId === outageAsset &&
      at >= outageStart &&
      at < outageStart + outageMinutes
    );
  }

  // Present-tense test for dispatch. No future outage end, actual cycle
  // time or hidden material-arrival date enters a planning decision.
  fitsBefore(
    job: { machine: Asset; recipe: Recipe; resin: string; lot: WeekLot },
    until: number,
  ) {
    return fitsMixerSlot(
      this.site,
      this.options,
      job,
      this.previous.get(job.machine.id),
      this.now,
      until,
    );
  }
  mixerIdle(id: string) {
    return (
      !this.active.has(id) &&
      !this.held.has(id) &&
      !this.maintenance.blocked(id) &&
      !this.technicalStop(id) &&
      !this.queued.get(id)?.some(runnable)
    );
  }

  // Work already on the machine and jobs with released inputs can push
  // a booking back. Future bookings do not reserve the machine. Only the
  // current changeover is known, so queued setups are observed on recheck.
  machineReadyAt(
    machine: Asset,
    target = this.now,
    recipe?: Pick<Recipe, "phases">,
  ): number {
    if (!Number.isFinite(target)) return Infinity;
    const { id, crew } = machine;
    const active = this.active.get(id);
    // Forecast each remaining segment using its own staffing requirement.
    // Copy durations so calculating a pull can never advance the actual job.
    const queue: { left: number; people: number }[] = [];
    const append = (minutes: number, people = crew) => {
      if (minutes <= 0) return;
      const previous = queue.at(-1);
      if (previous?.people === people) previous.left += minutes;
      else queue.push({ left: minutes, people });
    };
    // Advance a separate barrel balance per batch. Only the unfinished
    // portion of an active run still lies ahead of the actual ledger.
    const projected = new Map<WeekLot, number>();
    if (active && runnable(active)) {
      if (active.coating) {
        const { run } = active.coating;
        projected.set(
          active.lot,
          active.lot.usedKg + (run.demandKg - run.usedKg),
        );
      }
      const cleaning = Math.min(
        active.setup,
        active.resinCleaning?.minutes ?? 0,
      );
      append(active.setup - cleaning);
      append(cleaning, active.resinCleaning?.people);
      for (const part of active.work) append(part.left, part.people);
    }
    for (const task of this.queued.get(id) ?? []) {
      if (!runnable(task)) continue;
      const base = projected.get(task.lot) ?? task.lot.usedKg;
      for (const part of staffedSegments(
        task,
        this.options,
        this.shifts?.policy,
        base,
      ))
        append(part.left, part.people);
      if (task.coating)
        projected.set(task.lot, base + task.coating.run.demandKg);
    }
    const first = recipe?.phases.find((p) => p.minutes > 0);
    const startCrew = first
      ? phaseStaffing(first, machine, this.shifts?.policy).people
      : crew;
    let index = 0;
    // Forecast against the shift roster without claiming shared workers.
    // Actual dispatch still arbitrates competing stations and sampling.
    const available = (team: Site["people"], shift: Shift, need: number) =>
      need === 0 ||
      team.filter((p) => p.shift === shift && canStaff(p, id)).length >= need;
    const peak = queue.reduce((n, part) => Math.max(n, part.people), startCrew);
    const rotating = this.workers.some((p) => p.rotation);
    if (
      rotating
        ? this.workers.filter((p) => canStaff(p, id)).length < peak
        : !shifts.some((shift) => available(this.workers, shift, peak))
    )
      return Infinity;
    const stop =
      this.options.outageAsset === id && this.options.outageMinutes
        ? (this.options.outageStart ?? 0)
        : Infinity;
    let at = this.maintenance.readyAt(id);
    const next = this.processes?.next;
    if (this.held.has(id) && next !== undefined && Number.isFinite(next))
      at = Math.max(at, next);
    // Teams with cycles of 1–4 weeks repeat together after at most 12.
    // Individually qualified people may never be on duty together.
    let waitingSince = at;
    for (;;) {
      const work = queue[index];
      if (!work) at = Math.max(at, target);
      if (this.technicalStop(id, at)) {
        at = stop + this.options.outageMinutes!;
        waitingSince = at;
        continue;
      }
      if (
        !this.options.production24 &&
        machine.kind !== "mixer" &&
        this.weekend(at)
      ) {
        at = this.weekendEnd(at);
        continue;
      }
      // Future absences are unknown at the time of this forecast.
      if (rotating && at > Math.max(waitingSince, this.end, target) + 12 * WEEK)
        return Infinity;
      const untilDuty = nextDutyChange(this.site, at);
      const team =
        at < this.dutyEnd
          ? this.rosterAt(at)
          : rotating
            ? rosterAt(this.site, this.workers, at)
            : this.workers;
      if (
        !available(
          this.support.workersForShift(team, at),
          shiftAt(at),
          work?.people ?? startCrew,
        )
      ) {
        at = untilDuty;
        continue;
      }
      if (!work) return at;
      const until = Math.min(untilDuty, at < stop ? stop : Infinity);
      const used = Math.min(work.left, until - at);
      work.left -= used;
      if (!work.left) index++;
      at += used;
      waitingSince = at;
    }
  }

  private samples: Sampling[] = [];
  sample(job: Sampling) {
    this.samples.push(job);
    this.lastStaff = undefined;
  }
  private timers: Deferred[] = [];
  private queued = new Map<string, Task[]>();
  private active = new Map<string, Active>();
  private previous = new Map<string, LastRun & { count: number }>();
  private rolls: Map<string, number>;
  private workers: Site["people"];
  private attendance: ReturnType<typeof shiftAttendance>;
  rosterAt(at: number) {
    return this.attendance?.(at) ?? this.workers;
  }
  private logistics?: WeekLogistics;
  private available = new Map<string, number>();
  private services: QueuedService[] = [];
  private lastEvent = new Map<string, WeekEvent>();
  held = new Set<string>();
  readonly storage: ReturnType<typeof weekStorage>;
  readonly support: SupportRuntime;
  readonly maintenance: MaintenanceRuntime;
  readonly kanban: KanbanRuntime;
  private byMaterial;
  private lastStaff?: {
    key: string;
    sampling: Map<Sampling, string[]>;
    assigned: ReturnType<typeof staffing>["assigned"];
    paused: Map<string, PauseReason>;
  };
  constructor(
    private site: Site,
    readonly options: WeekOptions,
    readonly result: WeekResult,
    private campaign: number,
    readonly end: number = WEEK,
    private campaigns: Record<string, number> = {},
  ) {
    this.byMaterial = new Map(site.materials?.map((m) => [m.id, m]));
    this.storage = weekStorage(this);
    this.support = new SupportRuntime(site);
    this.rolls = paperRolls(site.materials ?? []);
    this.workers = site.people.slice();
    const skills = site.assets.filter(isMachine).map((a) => a.id);
    const used = new Set(site.people.map((p) => p.id));
    for (const shift of ["Früh", "Spät", "Nacht"] as Shift[]) {
      for (let i = 0; i < options.crewBonus; i++) {
        const name = "Relief operator " + shiftName[shift] + " " + (i + 1);
        let id = name;
        while (used.has(id)) id += "+";
        used.add(id);
        this.workers.push({ id, name, skills, shift });
      }
    }
    this.attendance = shiftAttendance(site, this.workers);
    const policy = effectiveShiftPolicy(site, options);
    if (policy) {
      this.shifts = new ShiftCalendar(
        policy,
        this.workers,
        this.end,
        this.attendance,
        site,
      );
      this.result.shifts = this.shifts.report;
    }
    this.maintenance = new MaintenanceRuntime(site, this);
    this.kanban = new KanbanRuntime(site, this);
    this.maintenance.start();
    this.kanban.start();
    this.support.start(this, this.workers);
    const { outageAsset, outageStart = 0, outageMinutes } = options;
    if (outageAsset && outageMinutes && outageMinutes > 0) {
      // Split active jobs at both edges and rematch the available crew.
      const reassign = () => {
        this.lastStaff = undefined;
      };
      this.at(outageStart, reassign);
      this.at(outageStart + outageMinutes, reassign);
    }
  }
  at(at: number, call: Call, last = false) {
    if (at <= this.end) this.timers.push({ at, call, last });
  }
  log(
    lot: WeekLot,
    assetId: string,
    kind: WeekEvent["kind"],
    label: string,
    start: number,
    end: number,
    extra: Partial<WeekEvent> = {},
  ) {
    if (end <= 0) return;
    if (kind === "wait")
      end = Math.min(end, stoppedAt(lot, extra.itemId) ?? end);
    if (start >= this.end || start >= end) return;
    const event = {
      assetId,
      kind,
      lotId: lot.id,
      label,
      start,
      end: Math.min(this.end, end),
      ...extra,
    };
    const key = JSON.stringify([
      assetId,
      lot.id,
      kind,
      label,
      extra.crew,
      extra.itemId,
      extra.resource,
      extra.blockId,
      extra.processStage,
      extra.processOwner,
      extra.service,
      extra.waitingForCharge,
    ]);
    const prev = this.lastEvent.get(key);
    if (
      prev &&
      !prev.mix &&
      prev.end === start &&
      extra.crew &&
      !extra.transportPhase
    ) {
      prev.end = event.end;
      return prev;
    }
    this.lastEvent.set(key, event);
    this.result.events.push(event);
    return event;
  }
  weekend(t: number) {
    const local = ((t % WEEK) + WEEK) % WEEK;
    return local >= SAT22 && local < SUN22;
  }
  weekendEnd(time: number) {
    return time - (time % WEEK) + SUN22;
  }
  nextStop(time: number) {
    const stop = time - (time % WEEK) + SAT22;
    return time >= stop ? stop + WEEK : stop;
  }
  crossesAvoidableStop(work: number) {
    // Jobs exceeding the entire staffed window must span a closure.
    // Deferring them each week would starve an otherwise feasible trip.
    return (
      work <= WEEK - (SUN22 - SAT22) &&
      this.now + work > this.nextStop(this.now)
    );
  }
  inspect(
    lot: WeekLot,
    lab: Asset,
    duration: number,
    label: string,
    done: Call,
    work: LabWork | undefined,
    stage: ProcessStage,
    itemId?: string,
  ) {
    if (work) {
      // Most studies already share a dispatcher with receiving or planning.
      this.processes ??= new WeekProcesses(this.site, this, new Map());
      this.processes.inspect(lot, lab, work, minutes(duration), label, done, {
        stage,
        itemId,
      });
    } else {
      this.service(
        lot,
        "lab",
        lab,
        Math.min(this.options.labSlots, lab.capacity),
        duration,
        label,
        done,
        undefined,
        itemId,
      );
    }
  }

  // Reservations are made only when a request is actually ready.
  // A job that crosses the scheduled stop resumes at the next staffed minute.
  service(
    lot: WeekLot,
    kind: Service,
    asset: Asset,
    count: number,
    duration: number,
    label: string,
    done: Call,
    move?: Load,
    itemId?: string,
  ) {
    if (move && kind === "logistics" && this.options.dynamicLogistics) {
      this.logistics ??= new WeekLogistics(
        this,
        new Set(this.workers.map((w) => w.id)),
      );
      const request = this.logistics.request(
        lot,
        move,
        minutes(duration),
        label,
        done,
        itemId,
      );
      // Stable FCFS ties. Never preempt an active vehicle or reorder lab jobs.
      const before = Number.isFinite(request.deadline)
        ? this.services.findIndex(
            (e) => e.transport && (e.deadline ?? Infinity) > request.deadline,
          )
        : -1;
      if (before < 0) this.services.push(request);
      else this.services.splice(before, 0, request);
      return;
    }
    const open = kind === "lab" ? this.options.lab24 : this.options.logistics24;
    const pool = kind === "lab" ? "Lab " + asset.id : "Vehicle";
    const slots = Array.from({ length: count }, (_, i) => pool + " " + (i + 1));
    const queued = this.now;
    const wait = kind === "lab" ? "Test station busy" : "Vehicle busy";
    const stop = () => {
      const end = lot.end ?? this.now;
      for (let cursor = queued; cursor < end;) {
        const closed = !open && this.weekend(cursor);
        const next = open
          ? end
          : Math.min(
              end,
              closed ? this.weekendEnd(cursor) : this.nextStop(cursor),
            );
        this.log(
          lot,
          asset.id,
          closed ? "closed" : "wait",
          closed
            ? (kind === "lab" ? "Lab" : "Logistics") +
                " during weekend shutdown"
            : wait,
          cursor,
          next,
          { itemId, service: kind },
        );
        cursor = next;
      }
    };
    const startService = (resource: string) => {
      const units = move?.takeReady?.(this.options.vehicleSlots) ?? move?.units;
      const palletIds = move?.pallets?.map((unit) => unit.id);
      let time = this.now;
      const extra = { resource, itemId };
      const start = time;
      const step = (n: number, back: boolean) => {
        const segment = (length: number) => {
          this.log(
            lot,
            asset.id,
            move ? "move" : "lab",
            back ? "Empty trip" : label,
            time,
            time + length,
            move
              ? {
                  ...extra,
                  from: back ? move.to : move.from,
                  to: back ? move.from : move.to,
                  units: back ? 0 : units,
                  ...(!back && palletIds && { itemIds: palletIds }),
                }
              : extra,
          );
          time += length;
        };
        while (!open && n > 0 && time < this.end) {
          if (!this.weekend(time)) {
            const part = Math.min(n, this.nextStop(time) - time);
            segment(part);
            n -= part;
          }
          if (n > 0) {
            const restart = this.weekendEnd(time);
            this.log(
              lot,
              asset.id,
              "closed",
              "Weekend shutdown · " + pool,
              time,
              restart,
              { itemId, service: kind },
            );
            time = restart;
          }
        }
        segment(n);
      };
      step(minutes(duration), false);
      const arrival = time;
      if (move) step(minutes(this.options.returnMinutes), true);
      this.available.set(resource, time);
      if (move?.takeReady) move.depart();
      else if (move)
        this.at(start, () => {
          if (lot.status === "open") move.depart();
        });
      this.at(arrival, () => {
        if (lot.status === "open" || move?.takeReady) done();
      });
      if (time !== arrival) this.at(time, () => {});
    };
    const tryStart = () => {
      if (!open && this.weekend(this.now)) return false;
      const resource = slots.find(
        (k) => (this.available.get(k) ?? 0) <= this.now,
      );
      if (!resource) return false;
      stop();
      if (move?.takeReady) {
        // Reserve only the truck until this minute's lab decisions settle.
        // Never log a loaded trip for a lot rejected at dispatch.
        this.available.set(resource, Infinity);
        this.at(
          this.now,
          () => {
            this.available.delete(resource);
            if (lot.status === "open") startService(resource);
          },
          true,
        );
      } else startService(resource);
      return true;
    };
    this.services.push({
      lot,
      lab: kind === "lab" ? asset.id : undefined,
      queued,
      tryStart,
      stop,
    });
  }
  enqueue(task: Omit<Task, "at">) {
    // A future booking is not a lock. Other work can use this machine
    // meanwhile, and a late material release must still delay its start.
    const { bookedAt, lot, machine, itemId } = task;
    if (!runnable(task)) return;
    if (bookedAt !== undefined && bookedAt > this.now) {
      const ready = this.now;
      const label = "Planned start · " + machine.name + " · " + task.label;
      this.at(Math.min(bookedAt, this.end), () => {
        this.log(lot, machine.id, "wait", label, ready, lot.end ?? this.now, {
          plannedAt: bookedAt,
          itemId,
        });
        if (!runnable(task)) return;
        if (this.now < this.end) this.enqueue(task);
        else lot.reason = label;
      });
      return;
    }
    const delivery = task.receipt;
    if (delivery && delivery.at > this.now) {
      const start = this.now;
      const label = "Inbound · " + delivery.material;
      this.at(Math.min(delivery.at, this.end), () => {
        this.log(lot, machine.id, "wait", label, start, lot.end ?? this.now, {
          itemId,
        });
        if (!runnable(task)) return;
        if (this.now < this.end) this.enqueue(task);
        else lot.reason = label;
      });
      return;
    }
    if (task.stageInputs)
      return task.stageInputs(() =>
        this.enqueue({ ...task, stageInputs: undefined }),
      );
    const q = this.queued.get(task.machine.id) ?? [];
    q.push({ ...task, at: this.now });
    this.queued.set(task.machine.id, q);
  }
  private choose(id: string, queue: Task[]) {
    const prior = this.previous.get(id);
    // Dispatch previously booked, now executable operations in target order.
    // Ties and unbooked operations retain the normal campaign rule.
    queue.sort(
      (a, b) =>
        (a.bookedAt ?? Number.MAX_SAFE_INTEGER) -
          (b.bookedAt ?? Number.MAX_SAFE_INTEGER) ||
        a.priority - b.priority ||
        a.at - b.at,
    );
    const cap =
      this.campaigns[id] ??
      (queue[0].machine.kind === "mixer" ? this.campaign : undefined);
    if (!prior || !cap) return queue[0];
    const same = prior.count < cap;
    return (
      queue.find(
        (t) =>
          t.bookedAt === queue[0].bookedAt &&
          t.priority === queue[0].priority &&
          (t.resin === prior.resin) === same,
      ) ?? queue[0]
    );
  }
  // Split a wait when its cause changes, for example when a service
  // order ends but the next operation is still short of material.
  private queueDelay(t: Task, reason?: string) {
    if (t.delay === reason) return;
    this.log(
      t.lot,
      t.machine.id,
      "wait",
      (t.delay ?? t.machine.name + " occupied") + " · " + t.label,
      t.delayedAt ?? t.at,
      this.now,
      { itemId: t.itemId },
    );
    t.delayedAt = this.now;
    t.delay = reason;
  }
  // A continuation runs on the still-held vessel. It needs a qualified
  // crew but never issues ingredients, advances the campaign or repeats setup.
  finishMixer(
    lot: WeekLot,
    machine: Asset,
    recipe: Recipe,
    finishing: "fill" | "clean",
    phases: Recipe["phases"],
    label: string,
    done: Call,
    working?: Call,
  ) {
    const id = machine.id;
    if (!this.held.has(id) || this.active.has(id) || !phases.length)
      throw Error("A mixer continuation needs its own held vessel.");
    this.lastStaff = undefined;
    this.active.set(id, {
      at: this.now,
      lot,
      machine,
      recipe,
      finishing,
      label,
      done,
      working,
      resin: "",
      priority: 0,
      started: true,
      processing: true,
      begin: () => {},
      setup: 0,
      transition: "",
      work: phases.map((p) => ({
        phase: p.name,
        left: Math.ceil(p.minutes),
        ...phaseStaffing(p, machine, this.shifts?.policy),
      })),
    });
  }
  releaseMixer(id: string, lot: WeekLot) {
    if (this.held.delete(id)) this.maintenance.released(id, lot);
  }
  private dispatch() {
    for (const [id, q] of this.queued) {
      if (!q.length || this.active.has(id)) continue;
      if (
        this.site.planner &&
        q[0].machine.kind === "mixer" &&
        this.technicalStop(id)
      ) {
        for (const t of q) this.queueDelay(t, "Technical stop");
        continue;
      }
      if (this.held.has(id)) {
        // A concurrent process may claim an idle machine during a shortage.
        // End the material wait on delivery even if the machine remains busy.
        const waiting = q.find((t) =>
          this.kanban.waitingFor(id, t.lot, t.itemId),
        );
        if (
          waiting &&
          this.kanban.ready(
            waiting.machine,
            waiting.recipe,
            waiting.lot,
            waiting.itemId,
          )
        )
          this.queueDelay(waiting);
        continue;
      }
      if (this.maintenance.blocked(id)) {
        for (const t of q)
          this.queueDelay(
            t,
            this.technicalStop(id) ? "Technical stop" : "Maintenance",
          );
        continue;
      }
      const preferred = this.choose(id, q);
      const selection = preferred.sequenceJob?.sequence.select(
        preferred,
        q,
        this.now,
        (job, at) => this.machineReadyAt(job.tape, at, job.tapeRecipe),
        this.previous.get(id),
        this.rolls,
      );
      const task = selection?.chosen ?? preferred;
      const ready = this.kanban.ready(
        task.machine,
        task.recipe,
        task.lot,
        task.itemId,
      );
      for (const t of q)
        this.queueDelay(
          t,
          t === task && !ready ? this.kanban.reason(id) : undefined,
        );
      if (!ready) continue;
      if (selection && task.sequenceJob?.run.roll)
        task.sequenceJob.run.roll.campaign = selection.decision;
      q.splice(q.indexOf(task), 1);
      const { machine, lot } = task;
      this.log(
        lot,
        id,
        "wait",
        machine.name + " occupied · " + task.label,
        task.delayedAt ?? task.at,
        this.now,
        { itemId: task.itemId },
      );
      // Draw once on dispatch. A handover resumes the remaining work with
      // the same speed and planned defect cuts.
      const operation = physicalDrawId(this.site, task.itemId ?? lot.id);
      const recipe = task.coating?.fixedRate
        ? task.recipe
        : runningRecipe(this.site, id, task.recipe, operation);
      const running = recipe === task.recipe ? task : { ...task, recipe };
      const stops =
        machine.kind === "slitter"
          ? eventDraw(this.site, "slitterStops", operation)
          : undefined;
      const options =
        stops === undefined
          ? this.options
          : {
              ...this.options,
              slitterStops: Math.min(30, Math.round(stops)),
            };
      // Consecutive jobs may keep the same asset IDs but require different
      // crews from their first minute, e.g. a change with zero setup time.
      this.lastStaff = undefined;
      this.kanban.reserve(machine, recipe);
      this.active.set(id, {
        ...running,
        work: staffedSegments(running, options, this.shifts?.policy),
        setup: 0,
        started: false,
        processing: false,
        transition: "",
      });
    }
  }
  // The changeover ends with deep cleaning. Only that interval selects
  // a different staffing row. A shift boundary resumes the same interval.
  private changeSegment(t: Active) {
    const { setup, resinCleaning } = t.started
      ? t
      : changeTime(
          t,
          this.previous.get(t.machine.id),
          this.now,
          this.rolls,
          this.site,
        );
    const cleaning =
      resinCleaning && setup > 0 && setup <= resinCleaning.minutes;
    return {
      minutes:
        cleaning || !resinCleaning || !setup
          ? setup
          : setup - resinCleaning.minutes,
      people: cleaning
        ? resinCleaning.people
        : setup
          ? t.machine.crew
          : (t.work[0].people ?? t.machine.crew),
      cleaning,
    };
  }
  private shiftAssignments(calendar: ShiftCalendar, shift: Shift) {
    const paused = new Map<string, PauseReason>();
    const assigned = new Map<string, Site["people"]>();
    const sampling = new Map<Sampling, string[]>();
    const workers = this.support
      .workersForShift(this.rosterAt(this.now), this.now)
      .filter((p) => p.shift === shift && !this.processes?.occupied.has(p.id));
    const taken = new Set<string>();
    const weekend = !this.options.production24 && this.weekend(this.now);
    const reserve = (
      job: Assignment,
      station: Asset,
      count: number,
      lotId: string,
      continuous = 0,
    ) => {
      const stop =
        station.id === this.options.outageAsset && this.options.outageMinutes
          ? (this.options.outageStart ?? 0)
          : 0;
      const crew = calendar.assign(
        job,
        workers.filter((p) => !taken.has(p.id)),
        station,
        count,
        this.now,
        lotId,
        continuous,
        continuous && stop > this.now ? stop : Infinity,
      );
      if (crew) for (const p of crew) taken.add(p.id);
      else for (const id of job.waiting ?? []) taken.add(id);
      return crew;
    };
    const station = (id: string, t: Active) => {
      if (this.technicalStop(id)) {
        paused.set(id, "outage");
        return;
      }
      if (t.materialWait) {
        paused.set(id, "wait");
        return;
      }
      if (weekend && t.machine.kind !== "mixer") {
        paused.set(id, "closed");
        return;
      }
      const { minutes: setup, people } = this.changeSegment(t);
      const phase = t.work[0];
      if (!setup && phase.attendance === "automatic") {
        t.crew = undefined;
        t.workedAt = undefined;
        t.held = false;
        t.waiting = undefined;
        assigned.set(id, []);
        return;
      }
      const continuous = setup
        ? !calendar.policy.interruptSetup
          ? setup
          : 0
        : phase.attendance === "continuous"
          ? phase.left
          : 0;
      const crew = reserve(t, t.machine, people, t.lot.id, continuous);
      if (crew) assigned.set(id, crew);
      else paused.set(id, "staff");
    };
    // Ongoing non-interruptible work and journeys keep their reservations.
    for (const [id, t] of this.active) if (t.held || t.waiting) station(id, t);
    const sample = (job: Sampling) => {
      if (weekend && job.asset.kind !== "mixer") return;
      const crew = reserve(job, job.asset, job.people, job.lot.id);
      if (crew)
        sampling.set(
          job,
          crew.map((p) => p.id),
        );
    };
    for (const job of this.samples) if (job.waiting) sample(job);
    for (const [id, t] of this.active)
      if (t.crew && !t.reason && !assigned.has(id) && !paused.has(id))
        station(id, t);
    for (const job of this.samples)
      if (!job.waiting && !sampling.has(job)) sample(job);
    for (const [id, t] of this.active)
      if (!assigned.has(id) && !paused.has(id)) station(id, t);
    return { paused, assigned, sampling };
  }
  private assignments(shift: Shift) {
    if (this.shifts) return this.shiftAssignments(this.shifts, shift);
    const key = JSON.stringify([
      this.dutyEnd,
      ...this.active.keys(),
      ...(this.processes?.occupied.keys() ?? []),
    ]);
    if (this.lastStaff?.key === key) return this.lastStaff;
    const roster = this.support.workersForShift(
      this.rosterAt(this.now),
      this.now,
    );
    const workers = this.processes?.occupied.size
      ? roster.filter((p) => !this.processes!.occupied.has(p.id))
      : roster;
    let working: Asset[] = [];
    const selected: Sampling[] = [];
    const sampling = new Map<Sampling, string[]>();
    const extend = (station: Asset, count: number) => {
      const list = working.map((a) =>
        a.id === station.id ? { ...a, crew: a.crew + count } : a,
      );
      if (!working.some((a) => a.id === station.id))
        list.push({ ...station, crew: count });
      const fit = staffing(list, workers, shift);
      if (fit.filled < fit.required) return false;
      working = list;
      return true;
    };
    for (const job of this.samples) {
      if (
        job.asset.kind !== "mixer" &&
        !this.options.production24 &&
        this.weekend(this.now)
      )
        continue;
      if (extend(job.asset, job.people)) selected.push(job);
    }
    const paused = new Map<string, PauseReason>();
    for (const [id, t] of this.active) {
      if (this.technicalStop(id)) {
        paused.set(id, "outage");
        continue;
      }
      if (t.materialWait) {
        paused.set(id, "wait");
        continue;
      }
      if (
        t.machine.kind !== "mixer" &&
        !this.options.production24 &&
        this.weekend(this.now)
      ) {
        paused.set(id, "closed");
        continue;
      }
      const count =
        t.machine.changeEvents?.resinCleaningCrew !== undefined ||
        t.work[0].people !== undefined
          ? this.changeSegment(t).people
          : t.machine.crew;
      if (!extend(t.machine, count)) {
        paused.set(id, "staff");
      }
    }
    const { assigned } = staffing(working, workers, shift);
    for (const job of selected)
      sampling.set(
        job,
        assigned
          .get(job.asset.id)!
          .splice(0, job.people)
          .map((p) => p.id),
      );
    return (this.lastStaff = { key, paused, assigned, sampling });
  }
  // Pull the current readiness only at the charge boundary, before assigning
  // a worker. The machine stays in active while timers and other jobs advance.
  private checkCharges() {
    for (const t of this.active.values()) {
      const part = t.work[0];
      if (!part.pendingCharge || t.setup) continue;
      const reason = t.chargeWait!(part.pendingCharge);
      if (reason !== undefined) {
        const label = part.phase + " · " + reason;
        if (t.materialWait?.label === label) continue;
        t.materialWait = {
          label,
          previous: t.materialWait?.previous ?? t.lot.reason,
        };
        t.lot.reason = label;
        t.crew = undefined;
        t.waiting = undefined;
        t.held = false;
        t.workedAt = undefined;
      } else {
        if (t.materialWait && t.lot.reason === t.materialWait.label)
          t.lot.reason = t.materialWait.previous;
        t.materialWait = undefined;
        part.pendingCharge = undefined;
      }
      this.lastStaff = undefined;
    }
  }
  private advance() {
    this.checkCharges();
    const shift = shiftAt(this.now);
    // Match all sampling and plant jobs together, including two jobs for
    // the same station. Represent the latter by extra staffing slots.
    const { paused, assigned, sampling } = this.assignments(shift);

    let until = Math.min(
      this.end,
      this.dutyEnd,
      this.shifts?.next ?? Infinity,
      this.processes?.next ?? Infinity,
    );
    for (const e of this.timers) until = Math.min(until, e.at);
    for (const [id, t] of this.active) {
      if (paused.has(id)) continue;
      if (!t.started) {
        t.started = true;
        if (t.coating) t.coating.run.started = this.now;
        const prior = this.previous.get(id);
        const change = changeTime(t, prior, this.now, this.rolls, this.site);
        if (t.sequenceJob?.run.roll?.campaign) {
          t.sequenceJob.sequence.started(t.sequenceJob.run.stage);
          t.sequenceJob.run.roll.campaign.paperChanges = change.paperChanges;
          t.sequenceJob.run.roll.campaign.paperSwitch =
            !!prior?.paper &&
            !!change.next.paper &&
            prior.paper.id !== change.next.paper.id;
        }
        if (this.result.remainders)
          this.result.paperChanges =
            (this.result.paperChanges ?? 0) + change.paperChanges;
        if (change.offcutM > 0 && prior?.paper && this.result.remainders) {
          const material = this.byMaterial.get(prior.paper.id);
          if (material)
            recordRest(this.result.remainders, material, change.offcutM, "m");
        }
        const stock = change.next.paper;
        if (stock && this.result.remainders) {
          const material = this.byMaterial.get(stock.id);
          if (material && stock.left + 1e-8 < minimumRemainder(material, "m")) {
            recordRest(this.result.remainders, material, stock.left, "m");
            stock.left = 0;
          }
        }
        t.setup = change.setup;
        t.resinCleaning = change.resinCleaning;
        t.transition = change.transition;
        for (const issue of change.issues)
          if (!this.result.issues.includes(issue))
            this.result.issues.push(issue);
        this.previous.set(id, {
          ...change.next,
          count: prior?.resin === t.resin ? prior.count + 1 : 1,
        });
        if (t.machine.kind === "mixer") t.lot.start = this.now;
      }
      if (!t.setup && !t.processing) {
        t.processing = true;
        this.kanban.consume(t.machine, t.recipe, t.lot, t.itemId);
        t.begin();
      }
      until = Math.min(
        until,
        this.now + (t.setup ? this.changeSegment(t).minutes : t.work[0].left),
      );
    }
    for (const e of this.timers) until = Math.min(until, e.at);
    for (const job of sampling.keys())
      until = Math.min(until, this.now + job.left);
    // A begin callback can schedule an immediate release. Retain the team
    // through that dispatch so a just-completed walk actually leads to work.
    if (until === this.now && this.shifts) {
      for (const [id, team] of assigned)
        if (team.length) this.active.get(id)!.waiting = team.map((p) => p.id);
      for (const [job, team] of sampling) job.waiting = team;
    }
    for (const job of this.samples) {
      const crew = sampling.get(job);
      const closed =
        job.asset.kind !== "mixer" &&
        !this.options.production24 &&
        this.weekend(this.now);
      this.log(
        job.lot,
        job.asset.id,
        crew
          ? job.handling
            ? "handling"
            : "sample"
          : closed
            ? "closed"
            : "staff",
        crew
          ? (job.handling ?? "Prepare sample")
          : closed
            ? (job.handling ?? "Sample") + " · Weekend shutdown"
            : (job.handling ?? "Sample") +
              " · " +
              (job.reason ?? "Missing qualification"),
        this.now,
        until,
        {
          crew: crew ?? [],
          itemId: job.itemId,
          ...(job.rollHandling || job.handling
            ? { rollHandling: true as const }
            : {}),
        },
      );
      if (crew) job.left -= until - this.now;
    }
    for (const [id, t] of this.active) {
      const reason = paused.get(id);
      if (reason) {
        this.log(
          t.lot,
          id,
          reason === "outage" ? "closed" : reason,
          pauseLabel(t, reason, shift),
          this.now,
          until,
          {
            crew: [],
            itemId: t.itemId,
            ...(reason === "wait" && {
              waitingForCharge: t.work[0].pendingCharge,
            }),
          },
        );
        continue;
      }
      const change = t.setup > 0;
      const rollChange = !change && t.work[0].tape?.kind === "change";
      const stopIndex = change ? undefined : t.work[0].stopIndex;
      if (until > this.now && t.working) {
        t.working();
        delete t.working;
      }
      const interval = this.log(
        t.lot,
        id,
        change || rollChange ? "setup" : "work",
        change
          ? this.changeSegment(t).cleaning
            ? "Deep cleaning · " + t.transition
            : t.transition
          : stopIndex
            ? "Defect cut " + stopIndex
            : t.work[0].phase
              ? t.label +
                " · " +
                t.work[0].phase +
                (t.work[0].attendance === "automatic" ? " · Automatic" : "")
              : t.label,
        this.now,
        until,
        {
          ...(stopIndex && { stopIndex }),
          crew: assigned.get(id)!.map((person) => person.id),
          itemId: t.itemId,
        },
      );
      if (change) {
        if (t.coating) t.coating.run.setupMinutes += until - this.now;
        t.setup -= until - this.now;
        if (!t.setup) t.held = false;
        if (
          (t.resinCleaning &&
            (!t.setup || t.setup === t.resinCleaning.minutes)) ||
          (!t.setup && t.work[0].people !== undefined)
        ) {
          // A changed headcount is a planned team change, even in a shift
          // that forbids spontaneous relief during production.
          this.lastStaff = undefined;
          t.held = false;
          t.workedAt = undefined;
        }
        this.result.setup += until - this.now;
      } else {
        const part = t.work[0];
        if (part.film && t.coating)
          advanceFilm(t.lot, t.coating, part.film, part.left, this.now, until);
        if (part.tape && t.tapeRun) {
          const tape = t.tapeRun;
          const roll = advanceTape(
            tape.run,
            part.tape,
            part.left,
            this.now,
            until,
            tape.returns,
          );
          if (roll !== undefined) this.at(until, () => tape.wound(roll, until));
          if (
            part.tape.kind === "wind" &&
            part.tape.scrap === "changeover" &&
            part.left === until - this.now &&
            tape.tailComplete
          )
            this.at(until, () => tape.tailComplete!(until));
          if (rollChange) this.result.setup += until - this.now;
        }
        if (
          stopIndex === undefined &&
          !rollChange &&
          part.film?.kind !== "change" &&
          until > this.now
        )
          this.maintenance.worked(id, t.lot, this.now, until);
        t.work[0].left -= until - this.now;
        if (!t.work[0].left) {
          const previous = t.work.shift()!;
          if (previous.mix && interval) {
            interval.mix = previous.mix;
            interval.label =
              t.label +
              " · " +
              previous.mix.phase +
              " · " +
              mixDescription(t.recipe, previous.mix);
          }
          if (previous.correction) t.work.unshift(...previous.correction);
          t.held = false;
          // Release the prior crew before dispatching other processes. The
          // upcoming addition might still await its own weighing.
          if (t.work[0]?.pendingCharge) {
            t.crew = undefined;
            t.workedAt = undefined;
          }
          // A planned headcount change allows new workers even without relief.
          if (previous.people !== t.work[0]?.people) {
            this.lastStaff = undefined;
            t.workedAt = undefined;
          }
        }
      }
    }
    this.processes?.workUntil(until);
    this.now = until;
  }
  run() {
    for (;;) {
      for (const [id, t] of this.active) {
        if (!t.work.length) {
          const prior = this.previous.get(id);
          if (prior) prior.ended = this.now;
          this.active.delete(id);
          if (runnable(t)) t.done();
          // A filled mixer stays locked until the last pickup. The
          // maintenance technician can start only once it is empty.
          if (!t.finishing && !this.held.has(id))
            this.maintenance.released(id, t.lot);
        }
      }
      const finished = this.samples.filter((j) => !j.left);
      if (finished.length) {
        this.samples = this.samples.filter((j) => j.left > 0);
        this.lastStaff = undefined;
        for (const j of finished) if (samplingActive(j)) j.done();
      }
      if (this.shifts && this.now < this.end && this.ticked !== this.now) {
        this.ticked = this.now;
        const continuing = new Set<string>();
        const weekend = !this.options.production24 && this.weekend(this.now);
        for (const [id, t] of this.active)
          if (
            runnable(t) &&
            (!weekend || t.machine.kind === "mixer") &&
            (!t.reason || t.waiting) &&
            !this.technicalStop(id) &&
            (t.setup || t.work[0].attendance !== "automatic")
          )
            for (const p of t.waiting ?? t.crew ?? []) continuing.add(p);
        for (const sample of this.samples)
          if (
            (!weekend || sample.asset.kind === "mixer") &&
            (!sample.reason || sample.waiting)
          )
            for (const p of sample.waiting ?? sample.crew ?? [])
              continuing.add(p);
        this.shifts.tick(this.now, continuing);
      }
      // Finishes and releases precede expiry and new processing at a tie.
      for (;;) {
        let index = this.timers.findIndex((t) => t.at === this.now && !t.last);
        if (index < 0) {
          this.processes?.dispatch();
          index = this.timers.findIndex((t) => t.at === this.now && !t.last);
          if (index < 0)
            index = this.timers.findIndex((t) => t.at === this.now);
        }
        if (index < 0) break;
        this.timers.splice(index, 1)[0].call();
      }
      if (this.samples.some((j) => !samplingActive(j))) {
        this.samples = this.samples.filter(samplingActive);
        this.lastStaff = undefined;
      }
      for (const [id, t] of this.active)
        if (!runnable(t)) {
          this.kanban.unreserve(id);
          this.active.delete(id);
          if (!this.held.has(id)) this.maintenance.released(id, t.lot);
        }
      for (const [id, q] of this.queued) {
        if (q.length)
          this.queued.set(
            id,
            q.filter((task) => {
              if (runnable(task)) return true;
              if (task.delay) this.queueDelay(task);
              return false;
            }),
          );
      }
      for (let i = 0; i < this.services.length;) {
        const entry = this.services[i];
        if (
          entry.lot.status !== "open" ||
          entry.transport?.load.window?.cancelled ||
          this.now === this.end
        )
          entry.stop();
        else if (!entry.tryStart(this.services, i)) {
          i++;
          continue;
        }
        this.services.splice(i, 1);
      }
      if (this.now === this.end) break;
      if (this.timers.some((t) => t.at === this.now)) continue;
      this.dispatch();
      if (this.timers.some((t) => t.at === this.now)) continue;
      this.advance();
    }
    this.shifts?.finish();
    this.maintenance.finish();
    // A service owns its machine and technician, independent of the order
    // that reached the interval. Keep the reservation out of customer lead time.
    this.result.maintenance?.orders.forEach((order, index) => {
      // Online work appears in the technician log, never as a machine closure.
      if (order.start === undefined || order.requiresStop === false) return;
      this.result.events.push({
        assetId: order.assetId,
        lotId: "Maintenance " + (index + 1),
        kind: "closed",
        maintenance: true,
        label: "Maintenance · " + order.component,
        resource: order.technician,
        start: order.start,
        end: order.end ?? this.end,
      });
    });
    this.kanban.finish();
    for (const [id, q] of this.queued)
      for (const t of q)
        this.log(
          t.lot,
          id,
          "wait",
          (t.delay ?? t.machine.name + " occupied") + " · " + t.label,
          t.delayedAt ?? t.at,
          this.end,
          { itemId: t.itemId },
        );
  }
}
