import { isMachine, type Site } from "./model";
import { scheduled } from "./maintenance-policy";
import { eventDraw } from "./event-draws";
import { partKey } from "./distribution-keys";
import type { WeekCalendar } from "./week-calendar";
import type { WeekLot } from "./week-model";

type Component = {
  assetId: string;
  component: string;
  partIndex: number;
  duration: number;
  staff: number;
  requiresStop?: boolean;
  requiresCleaning?: boolean;
};

export type MaintenanceCounter = Component & {
  intervalMinutes: number;
  startMinutes: number;
  workedMinutes: number;
  endMinutes: number;
};

export type MaintenanceOrder = Component & {
  lotId?: string;
  technician: string;
  operatingMinutes: number;
  due: number;
  queued?: number;
  start?: number;
  end?: number;
};

export type MaintenanceReport = {
  cutoff: number;
  counters: MaintenanceCounter[];
  orders: MaintenanceOrder[];
  serviceMinutes: number;
  waitingMinutes: number;
  blockedMinutes: number;
  completed: number;
};

type Meter = {
  counter: MaintenanceCounter;
  order?: MaintenanceOrder;
  cycle: number;
};
type Slot = { start: number; end: number };

// Service starts at the end of the operation that reaches the threshold.
// Only components requiring a stop lock the machine. The
// technician has a separate, shared 24/7 calendar across all machines.
export class MaintenanceRuntime {
  private meters = new Map<string, Meter[]>();
  private until = new Map<string, number>();
  private appointments: Slot[] = [];
  private report: MaintenanceReport;

  constructor(
    private site: Site,
    private cal: WeekCalendar,
  ) {
    this.report = {
      cutoff: cal.end,
      counters: [],
      orders: [],
      serviceMinutes: 0,
      waitingMinutes: 0,
      blockedMinutes: 0,
      completed: 0,
    };

    for (const asset of site.assets) {
      if (!isMachine(asset) || asset.kind === "rewinder") continue;
      const meters: Meter[] = [];
      asset.parts.forEach(({ name, hours, maintenance }, partIndex) => {
        if (!scheduled(maintenance)) return;
        const startMinutes = maintenance.elapsed * 60;
        const counter = {
          assetId: asset.id,
          component: name,
          partIndex,
          duration: maintenance.duration,
          staff: maintenance.staff ?? 1,
          requiresStop: maintenance.requiresStop,
          requiresCleaning: maintenance.requiresCleaning,
          // Imported reference intervals can include a fraction of an hour.
          intervalMinutes: Math.ceil(hours * 60 - 1e-8),
          startMinutes,
          workedMinutes: 0,
          endMinutes: startMinutes,
        };
        const meter = { counter, cycle: 0 };
        this.interval(meter);
        meters.push(meter);
        this.report.counters.push(counter);
      });
      if (meters.length) this.meters.set(asset.id, meters);
    }
  }

  private interval({ counter, cycle }: Meter) {
    const key = partKey(
      counter.assetId,
      counter.partIndex,
      "hours",
      counter.component,
    );
    const hours = eventDraw(this.site, key, String(cycle));
    if (hours !== undefined)
      counter.intervalMinutes = Math.max(1, Math.ceil(hours * 60 - 1e-8));
  }

  start() {
    if (!this.meters.size) return;
    this.cal.result.maintenance = this.report;
    for (const meters of this.meters.values()) {
      for (const meter of meters) {
        if (meter.counter.startMinutes < meter.counter.intervalMinutes)
          continue;
        this.open(meter, 0);
        this.queue(meter);
      }
    }
  }

  private open(meter: Meter, due: number, lotId?: string) {
    const { assetId, component, partIndex, duration, endMinutes } =
      meter.counter;
    const time = eventDraw(
      this.site,
      partKey(assetId, partIndex, "duration", component),
      String(meter.cycle),
    );
    meter.order = {
      assetId,
      component,
      partIndex,
      staff: meter.counter.staff,
      requiresStop: meter.counter.requiresStop,
      requiresCleaning: meter.counter.requiresCleaning,
      duration:
        time === undefined
          ? duration
          : Math.max(1, Math.min(10080, Math.round(time))),
      lotId,
      due,
      operatingMinutes: endMinutes,
      technician: "Technician 1",
    };
    this.report.orders.push(meter.order);
  }

  // Supplied only with earned recipe minutes. Setup, defect cuts and closed
  // intervals never advance this meter, even when they split a running lot.
  worked(assetId: string, lot: WeekLot, start: number, end: number) {
    if (end <= start) return;
    const meters = this.meters.get(assetId);
    if (!meters) return;
    for (const meter of meters) {
      const c = meter.counter;
      const remaining = c.intervalMinutes - c.endMinutes;
      c.workedMinutes += end - start;
      c.endMinutes += end - start;
      if (meter.order) meter.order.operatingMinutes = c.endMinutes;
      else if (c.endMinutes >= c.intervalMinutes)
        this.open(meter, start + remaining, lot.id);
    }
  }

  released(assetId: string, lot: WeekLot) {
    const meters = this.meters.get(assetId);
    if (!meters) return;
    for (const meter of meters) {
      if (meter.order?.lotId === lot.id && meter.order.queued === undefined)
        this.queue(meter);
    }
  }

  private queue(meter: Meter) {
    const order = meter.order!;
    const { assetId, duration } = order;
    const { now, options, end: cutoff } = this.cal;
    order.queued = now;
    const outage =
      options.outageAsset === assetId && options.outageMinutes
        ? {
            start: options.outageStart ?? 0,
            end: (options.outageStart ?? 0) + options.outageMinutes,
          }
        : undefined;
    const avoidStop = (t: number) =>
      outage && t < outage.end && t + duration > outage.start ? outage.end : t;

    // Keep an earlier gap available to other machines when this one has
    // a known technical stop. Each service needs a continuous free window.
    const free = this.readyAt(assetId);
    let start = avoidStop(free);
    this.appointments = this.appointments.filter((s) => s.end > now);
    let i = 0;
    for (const slot of this.appointments) {
      if (start + duration <= slot.start) break;
      start = avoidStop(Math.max(start, slot.end));
      i++;
    }
    const end = start + duration;
    this.appointments.splice(i, 0, { start, end });
    if (order.requiresStop !== false) this.until.set(assetId, end);

    // Book distinct machine minutes once even when several components fall
    // due together. Only time actually observed before cutoff earns credit.
    const overlap = outage
      ? Math.max(
          0,
          Math.min(start, cutoff, outage.end) - Math.max(free, outage.start),
        )
      : 0;
    const waiting = Math.max(0, Math.min(start, cutoff) - free) - overlap;
    const service = Math.max(0, Math.min(end, cutoff) - start);
    this.report.waitingMinutes += waiting;
    this.report.serviceMinutes += service;
    if (order.requiresStop !== false)
      this.report.blockedMinutes += waiting + service;
    if (start < cutoff) {
      if (start === now) order.start = start;
      else
        this.cal.at(start, () => {
          order.start = start;
        });
    }
    this.cal.at(end, () => {
      order.end = end;
      this.report.completed++;
      meter.counter.endMinutes = 0;
      meter.order = undefined;
      meter.cycle++;
      this.interval(meter);
    });
  }

  blocked(assetId: string, at = this.cal.now) {
    return at < (this.until.get(assetId) ?? 0);
  }

  readyAt(assetId: string) {
    return Math.max(this.cal.now, this.until.get(assetId) ?? 0);
  }

  finish() {
    this.report.orders.sort((a, b) => a.due - b.due);
  }
}
