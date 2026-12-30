import { dutyWindow, rosterAt } from "./shift-model";
import { productionTestEnabled } from "./inspection-triggers";
import type { Asset, Material, Person, Site, Step } from "./model";
import type { SupportSettings } from "./support";
import type { SupportSummary } from "./support-runtime";
import { activeProductionSample } from "./sample-plan";
import { sampleAt, inspectionMinutes } from "./event-draws";
import { shiftMinutes as SHIFT } from "./shift-policy";
import { staffing } from "./staffing";
import type { WeekCalendar } from "./week-calendar";
import type { WeekLot } from "./week-model";

const shifts = ["Früh", "Spät", "Nacht"] as const;
const DAY = SHIFT * 3;
type Request = {
  machine: Asset;
  material: Material;
  step: Step;
  productId: string;
};
type Slot = { start: number; end: number; crew: string[] };
type Rework = SupportSettings["rework"];

function collectionTime(site: Site, job: Request) {
  if (!productionTestEnabled(job.material.inspection)) return 0;
  return (
    activeProductionSample(site, job.step)?.sampling ??
    job.material.inspection?.sampling ??
    0
  );
}

export function reworkPaths(site: Site, source: Rework["source"]) {
  const paths: Request[] = [];
  for (const product of site.products)
    for (const step of product.steps) {
      if (step.kind !== "tape" && step.kind !== "slitter") continue;
      if (source !== "both" && source !== step.kind) continue;
      const material = site.materials?.find(
        (m) => m.id === step.outputMaterialId,
      );
      if (!material) continue;
      for (const machine of site.assets) {
        if (machine.kind === "rewinder" && step.rework.includes(machine.id))
          paths.push({ machine, material, step, productId: product.id });
      }
    }
  return paths;
}

// Independent orders from existing stock. Never add their metres to the new
// customer orders. The rework queue shares the site's lab and vehicle pools.
export class ReworkSchedule {
  private reserved = new Map<number, Set<string>>();
  private windows = new Map<string, Slot[]>();
  private longest = new Map<string, number>();
  private jobs: Request[] = [];
  private stock?: Asset;

  constructor(
    private site: Site,
    private config: Rework,
    private totals: SupportSummary,
    private calendar: WeekCalendar,
    workers: Person[],
  ) {
    const { end, options, shifts: breaks } = calendar;
    const personMinutes = breaks
      ? SHIFT - breaks.policy.regular.duration - breaks.policy.flexible.duration
      : SHIFT;
    const paths = reworkPaths(site, config.source);
    const daily = config.enabled ? config.daily : 0;
    this.totals.reworkPlanned = daily * Math.ceil(end / DAY);
    this.stock =
      site.assets.find((a) => a.kind === "freezer") ??
      site.assets.find((a) => a.kind === "room");
    const machines = new Map<string, Asset>();
    const shiftCounts = new Map<string, number>();
    const used = new Map<string, number>();
    const grouped = ["tape", "slitter"]
      .map((k) => paths.filter((p) => p.step.kind === k))
      .filter((a) => a.length);
    // Keep the planned shift blocks fixed for the full horizon. A late roll
    // waits until the next block rather than taking a production worker.
    for (let i = 0; i < daily && grouped.length; i++) {
      const group = grouped[i % grouped.length];
      const job = group[Math.floor(i / grouped.length) % group.length];
      const { machine } = job;
      const minutes = config.processing + collectionTime(site, job);
      if (minutes > SHIFT) {
        const warning =
          "Rework · Rewinding and sample collection must fit in one shift.";
        if (!calendar.result.issues.includes(warning))
          calendar.result.issues.push(warning);
        continue;
      }
      this.jobs.push(job);
      machines.set(machine.id, machine);
      let load = used.get(machine.id) ?? SHIFT;
      if (load + minutes > SHIFT) {
        shiftCounts.set(machine.id, (shiftCounts.get(machine.id) ?? 0) + 1);
        load = 0;
      }
      used.set(machine.id, load + minutes);
    }
    const rewind = new Set(
      site.assets.filter((a) => a.kind === "rewinder").map((a) => a.id),
    );
    const cross = site.people.filter(
      (p) =>
        !p.assignment &&
        p.skills.some((id) => rewind.has(id)) &&
        p.skills.some((id) => !rewind.has(id)),
    );
    let planShortage = false;
    for (let i = 0; i * SHIFT < end; i++) {
      const start = i * SHIFT;
      if (!options.production24 && calendar.weekend(start)) continue;
      const shift = shifts[i % 3];
      // Rework books an entire fixed block. A partial overlap with a
      // rotating duty cannot be counted as eight hours of coverage.
      const fullBlock = (p: Person) =>
        !p.rotation ||
        (dutyWindow(site, p, start)?.end ?? start) >= start + SHIFT;
      const scheduled = calendar.rosterAt(start);
      const onDuty =
        scheduled === workers ? workers : scheduled.filter(fullBlock);
      const present =
        onDuty === workers ? undefined : new Set(onDuty.map((p) => p.id));
      const stations = [...machines.values()].filter(
        (m) => (i + 3 - config.firstShift) % 3 < shiftCounts.get(m.id)!,
      );
      const ids = new Set<string>();
      if (stations.length) {
        const { assigned } = staffing(stations, onDuty, shift);
        // A missing qualification in the saved plan is a setup error.
        // A missed assignment caused by a sampled absence is a real outcome.
        const nominal =
          onDuty === workers
            ? assigned
            : staffing(
                stations,
                rosterAt(site, workers, start).filter(fullBlock),
                shift,
              ).assigned;
        for (const station of stations) {
          if (nominal.get(station.id)!.length !== station.crew)
            planShortage = true;
          const crew = assigned.get(station.id)!.map((person) => person.id);
          if (crew.length !== station.crew) {
            totals.reworkMissing++;
            continue;
          }
          crew.forEach((id) => ids.add(id));
          const slots = this.windows.get(station.id) ?? [];
          // This crew is assigned to one rewinder for the whole shift.
          // Pin their breaks on the shared roster before booking work ahead.
          // An uninterrupted job can only use gaps common to the entire team.
          const pauses = breaks
            ? crew
                .flatMap((id) => breaks.windows(id, start))
                .sort((a, b) => a.start - b.start)
            : [];
          let cursor = start;
          const append = (end: number) => {
            if (cursor >= end) return;
            slots.push({ start: cursor, end, crew });
            this.longest.set(
              station.id,
              Math.max(this.longest.get(station.id) ?? 0, end - cursor),
            );
          };
          for (const pause of pauses) {
            append(pause.start);
            cursor = Math.max(cursor, pause.end);
          }
          append(start + SHIFT);
          this.windows.set(station.id, slots);
          // The job queue advances its own cursor. Capacity needs the
          // original shift boundary, including the reserved idle part.
          totals.reworkWindows.push({ assetId: station.id, start, crew });
          totals.reworkShifts++;
          totals.reworkPersonHours += (crew.length * personMinutes) / 60;
        }
        this.reserved.set(i, ids);
      }
      totals.freePersonHours +=
        (cross.filter(
          (p) =>
            (present ? present.has(p.id) : p.shift === shift) && !ids.has(p.id),
        ).length *
          personMinutes) /
        60;
    }
    if (!daily) return;
    if (!paths.length || !this.stock) {
      calendar.result.issues.push(
        "Rework requires an approved rewinder, roll material and a warehouse.",
      );
      return;
    }
    if (!this.jobs.length) return;
    if (planShortage)
      calendar.result.issues.push(
        "Scheduled rewinding shifts lack qualified staff.",
      );
    const day = (index: number) => {
      if (index * DAY >= end) return;
      calendar.at(index * DAY + config.order, () => {
        this.jobs.forEach((job, i) => this.request(job, index * daily + i + 1));
      });
      if ((index + 1) * DAY < end)
        calendar.at((index + 1) * DAY, () => day(index + 1));
    };
    day(0);
  }

  private available?: { shift: number; team: Person[]; people: Person[] };
  workers(team: Person[], now: number) {
    const shift = Math.floor(now / SHIFT);
    const reserved = this.reserved.get(shift);
    if (!reserved?.size) return team;
    if (this.available?.shift !== shift || this.available.team !== team)
      this.available = {
        shift,
        team,
        people: team.filter((p) => !reserved.has(p.id)),
      };
    return this.available.people;
  }

  private request(job: Request, index: number) {
    const { machine, material, step, productId } = job;
    const { calendar: cal, config, totals } = this;
    const frozen =
      Math.floor((index * config.frozen) / 100) >
      Math.floor(((index - 1) * config.frozen) / 100);
    const stock = frozen
      ? this.stock!
      : (this.site.assets.find((a) => a.kind === "room") ?? this.stock!);
    const sampleId = "NA." + index;
    const { sample, delay } = sampleAt(
      this.site,
      productId,
      step,
      activeProductionSample(this.site, step),
      sampleId,
    );
    const lab = this.site.assets.find(
      (a) => a.kind === "lab" && (!sample?.labId || sample.labId === a.id),
    );
    const people = sample?.people ?? material.inspection?.people ?? 1;
    const test = productionTestEnabled(material.inspection);
    if (test && (!lab || people > machine.crew)) {
      const reason = "Rework · Check the destination lab or sampling crew.";
      if (!cal.result.issues.includes(reason)) cal.result.issues.push(reason);
      return;
    }
    const lot: WeekLot = {
      id: sampleId,
      orderId: sampleId,
      routeId: "",
      product: material.name,
      kg: 0,
      packs: "",
      units: [],
      items: [],
      area: 0,
      plannedArea: 0,
      usedKg: 0,
      status: "open",
      reason: "Rework order",
    };
    const transfer = (
      from: Asset,
      to: Asset,
      duration: number,
      done: () => void,
    ) =>
      cal.service(
        lot,
        "logistics",
        from,
        cal.options.vehicles,
        duration,
        "Rework · " + from.name + " → " + to.name,
        done,
        {
          from: from.id,
          to: to.id,
          units: 1,
          depart: () => {},
        },
      );
    const store = () =>
      transfer(machine, stock, config.outbound, () => {
        totals.reworkCompleted++;
        lot.status = "complete";
        lot.end = cal.now;
      });
    const inspect = () => {
      if (!test || !lab) return store();
      if (sample) {
        cal.log(
          lot,
          machine.id,
          "sample",
          "Rework · Sample to " +
            lab.name +
            (delay ? " · Failed dispatch +" + delay + " min" : ""),
          cal.now,
          cal.now + sample.transport,
          { from: machine.id, to: lab.id },
        );
        cal.log(
          lot,
          machine.id,
          "sample",
          "Rework · Notification " + sample.channel,
          cal.now,
          cal.now + sample.notification,
        );
      }
      const transit =
        Math.max(sample?.transport ?? 0, sample?.notification ?? 0) +
        (sample?.scheduling ?? 0);
      cal.at(cal.now + transit, () =>
        cal.inspect(
          lot,
          lab,
          sample?.measurement ??
            (material.inspection
              ? inspectionMinutes(
                  this.site,
                  material.id,
                  "measurement",
                  sampleId,
                  material.inspection.measurement,
                )
              : cal.options.labMinutes),
          "Inspect rework · " + material.name,
          () => cal.at(cal.now + (sample?.feedback ?? 0), store),
          sample?.labWork,
          step.kind === "slitter" ? "slit" : "tape",
        ),
      );
    };
    transfer(stock, machine, config.inbound, () => {
      const ready = cal.now + (frozen ? Math.ceil(material.thaw * 60) : 0);
      if (ready > cal.now)
        cal.log(lot, machine.id, "wait", "Rework · Thaw", cal.now, ready);
      cal.at(ready, () => {
        const duration =
          config.processing +
          (!test
            ? 0
            : (sample?.sampling ??
              (material.inspection
                ? inspectionMinutes(
                    this.site,
                    material.id,
                    "sampling",
                    sampleId,
                    material.inspection.sampling,
                  )
                : 0)));
        // The setup and sample must fit into one booked shift, no automatic overtime.
        const window = this.windows
          .get(machine.id)
          ?.find((w) => Math.max(w.start, ready) + duration <= w.end);
        if (!window) {
          if (
            cal.shifts &&
            this.windows.has(machine.id) &&
            (this.longest.get(machine.id) ?? 0) < duration
          )
            cal.shifts.conflict(
              machine.id,
              ready,
              lot.id,
              "Rewinding and sampling cannot fit between mandatory breaks.",
            );
          cal.log(
            lot,
            machine.id,
            "wait",
            "No free rewinding shift",
            ready,
            cal.end,
          );
          return;
        }
        const start = Math.max(window.start, ready);
        const end = start + duration;
        window.start = end;
        cal.log(
          lot,
          machine.id,
          "wait",
          "Waiting for rewinding shift",
          ready,
          start,
        );
        cal.log(
          lot,
          machine.id,
          "work",
          "Rework · " + material.name,
          start,
          end,
          { crew: window.crew },
        );
        cal.at(end, inspect);
      });
    });
  }
}
