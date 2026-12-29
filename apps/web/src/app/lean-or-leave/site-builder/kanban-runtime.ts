import { handoffs, sourceId } from "./storage-uses";
import { kanbanRackIssue } from "./inventory-policy";
import type { Asset, Recipe, Site } from "./model";
import { kanbanConsumers, kanbanRoute } from "./places";
import type { WeekCalendar } from "./week-calendar";
import { stoppedAt } from "./week-isolation";
import type { WeekLot } from "./week-model";

export type KanbanBalance = {
  placeId: string;
  sourceId?: string;
  machineId: string;
  materialId: string;
  name: string;
  unit: string;
  unitsPerSlot: number;
  capacity: number;
  reorder: number;
  initial: number;
  remaining: number;
  consumed: number;
  received: number;
  pending: number;
  issue?: string;
};
export type KanbanEvent = {
  kind: "signal" | "consume" | "wait" | "trip" | "delivery";
  placeId: string;
  start: number;
  end: number;
  quantity: number;
  balance: number;
  lotId?: string;
  itemId?: string;
  resource?: string;
  driverId?: string;
  reason?: string;
};
export type KanbanReport = {
  signals: number;
  trips: number;
  deliveries: number;
  stockouts: number;
  waitMinutes: number;
  locations: KanbanBalance[];
  events: KanbanEvent[];
};
type Bin = {
  row: KanbanBalance;
  source?: Asset;
  minutes: number;
  claims: Map<string, number>;
};
type Blocked = {
  lot: WeekLot;
  itemId?: string;
  start: number;
  shortages: Map<string, KanbanEvent>;
};
const epsilon = 1e-8;

function demand(row: KanbanBalance, recipe: Recipe) {
  let amount = 0;
  let mismatch = false;
  for (const input of recipe.inputs) {
    if (input.materialId !== row.materialId) continue;
    if (input.unit.trim().toLowerCase() !== row.unit.trim().toLowerCase())
      mismatch = true;
    amount += input.amount;
  }
  return { amount, mismatch };
}

// A replenishment belongs to the location. Its transport survives completion
// or expiry of the customer lot that triggered the order.
export class KanbanRuntime {
  private bins = new Map<string, Bin[]>();
  private locations: Bin[] = [];
  private waiting = new Map<string, Blocked>();
  private manifests = new Map<string, KanbanEvent[]>();
  private report: KanbanReport = {
    signals: 0,
    trips: 0,
    deliveries: 0,
    stockouts: 0,
    waitMinutes: 0,
    locations: [],
    events: [],
  };
  constructor(
    site: Site,
    private cal: WeekCalendar,
  ) {
    for (const asset of handoffs(site)) {
      const p = asset.place;
      if (!p?.replenishment) continue;
      const { unitsPerSlot, leadMinutes } = p.replenishment;
      const material = site.materials?.find((m) => m.id === p.materialId);
      const issue = kanbanRackIssue(site, asset, material);
      const source = issue ? undefined : kanbanRoute(site, asset).source;
      const initial = issue ? 0 : p.occupied * unitsPerSlot;
      const row: KanbanBalance = {
        placeId: asset.id,
        sourceId: source?.id,
        machineId: p.machineId ?? "",
        materialId: p.materialId ?? "",
        name: asset.name,
        unit: material?.unit ?? "",
        unitsPerSlot,
        capacity: asset.capacity * unitsPerSlot,
        reorder: (p.reorderAt ?? 0) * unitsPerSlot,
        initial,
        remaining: initial,
        consumed: 0,
        received: 0,
        pending: 0,
      };
      if (issue) row.issue = issue;
      else if (!source)
        row.issue = "Add a supply room, rack or incoming material flow";
      this.report.locations.push(row);
      if (!p.materialId) continue;
      const bin = {
        row,
        source,
        minutes: leadMinutes,
        claims: new Map<string, number>(),
      };
      this.locations.push(bin);
      if (p.machineId) {
        const bins = this.bins.get(p.machineId) ?? [];
        bins.push(bin);
        this.bins.set(p.machineId, bins);
      }
    }
    // A dedicated bin owns that input for its machine. All other consumers
    // point to the very same shared balance and replenishment order.
    for (const bin of this.locations) {
      if (bin.row.machineId) continue;
      for (const m of kanbanConsumers(site, bin.row.materialId)) {
        const bins = this.bins.get(m.id) ?? [];
        if (bins.some((b) => b.row.materialId === bin.row.materialId)) continue;
        bins.push(bin);
        this.bins.set(m.id, bins);
      }
    }
    if (this.report.locations.length) cal.result.kanban = this.report;
  }
  start() {
    for (const bin of this.locations)
      if (bin.row.remaining <= bin.row.reorder + epsilon)
        this.refill(bin, "Opening stock");
  }
  private event(
    row: KanbanBalance,
    kind: KanbanEvent["kind"],
    quantity: number,
    lotId?: string,
    itemId?: string,
    reason?: string,
  ) {
    const e: KanbanEvent = {
      kind,
      quantity,
      placeId: row.placeId,
      lotId,
      itemId,
      reason,
      start: this.cal.now,
      end: this.cal.now,
      balance: row.remaining,
    };
    this.report.events.push(e);
    return e;
  }
  private refill(bin: Bin, reason: string, lot?: WeekLot, itemId?: string) {
    const { row, source, minutes } = bin;
    const { cal, report } = this;
    if (
      !source ||
      row.pending > epsilon ||
      row.remaining >= row.capacity - epsilon ||
      cal.now >= cal.end
    )
      return;
    const amount = row.capacity - row.remaining;
    this.event(row, "signal", amount, lot?.id, itemId, reason);
    report.signals++;
    row.pending = amount;
    let left = amount;
    let index = 0;
    const order = "KB." + report.signals;
    // Maintain at most a fleet's worth of live requests, even for large bins.
    const book = () => {
      if (left <= epsilon || cal.now >= cal.end) return;
      const slots = Math.min(
        cal.options.vehicleSlots,
        Math.max(1, Math.ceil(left / row.unitsPerSlot - 1e-10)),
      );
      const quantity = Math.min(slots * row.unitsPerSlot, left);
      left -= quantity;
      const id = order + "." + ++index;
      const supply: WeekLot = {
        id,
        orderId: order,
        routeId: "",
        product: row.name,
        kg: 0,
        packs: "",
        units: [],
        items: [],
        area: 0,
        plannedArea: 0,
        usedKg: 0,
        status: "open",
        reason: "Kanban replenishment",
      };
      let trip: KanbanEvent;
      cal.service(
        supply,
        "logistics",
        source,
        cal.options.vehicles,
        minutes,
        "Kanban · " + row.name,
        () => {
          trip.end = cal.now;
          row.received += quantity;
          row.remaining += quantity;
          row.pending = Math.max(0, row.pending - quantity);
          report.deliveries++;
          const receipt = this.event(
            row,
            "delivery",
            quantity,
            lot?.id,
            itemId,
          );
          this.manifests.get(id)!.push(receipt);
          book();
          if (row.pending <= epsilon && row.remaining <= row.reorder + epsilon)
            this.refill(bin, "Reorder level");
        },
        {
          from: source.id,
          to: sourceId(row.placeId),
          units: slots,
          depart: () => {
            // Dynamic dispatch counts the departure in WeekLogistics. In
            // the fixed calendar the caller owns this one count per load.
            if (!cal.options.dynamicLogistics)
              cal.result.loadedTrips = (cal.result.loadedTrips ?? 0) + 1;
            report.trips++;
            trip = this.event(row, "trip", quantity, lot?.id, itemId);
            trip.end = cal.end;
            this.manifests.set(id, [trip]);
          },
        },
      );
    };
    for (let i = 0; i < cal.options.vehicles && left > epsilon; i++) book();
    // Dispatch currently occurs after the vehicle queue is examined.
    cal.at(cal.now, () => {});
  }
  private release(machineId: string) {
    const blocked = this.waiting.get(machineId);
    if (!blocked) return;
    const { lot, itemId, start, shortages } = blocked;
    const until = Math.min(
      this.cal.now,
      lot.end ?? Infinity,
      stoppedAt(lot, itemId) ?? Infinity,
    );
    for (const event of shortages.values()) event.end = until;
    this.report.waitMinutes += Math.max(0, until - start);
    this.waiting.delete(machineId);
  }
  waitingFor(machineId: string, lot: WeekLot, itemId?: string) {
    const waiting = this.waiting.get(machineId);
    return waiting?.lot === lot && waiting.itemId === itemId;
  }
  reason(machineId: string) {
    const blocked = this.waiting.get(machineId);
    const names = this.bins
      .get(machineId)
      ?.filter(({ row }) => blocked?.shortages.has(row.placeId))
      .map(({ row }) => row.name);
    return "Kanban · " + (names?.join(", ") || "Waiting for stock");
  }
  ready(machine: Asset, recipe: Recipe, lot: WeekLot, itemId?: string) {
    const bins = this.bins.get(machine.id);
    if (!bins) return true;
    const old = this.waiting.get(machine.id);
    if (old && (old.lot !== lot || old.itemId !== itemId))
      this.release(machine.id);
    const active = this.waiting.get(machine.id);
    const blocked = active ?? {
      lot,
      itemId,
      start: this.cal.now,
      shortages: new Map<string, KanbanEvent>(),
    };
    for (const bin of bins) {
      const { row } = bin;
      const { amount, mismatch } = demand(row, recipe);
      if (amount <= 0) continue;
      if (mismatch) row.issue ??= "Recipe and stock units differ";
      else if (amount > row.capacity + epsilon)
        row.issue ??= "Recipe demand exceeds location capacity";
      let available = row.remaining;
      for (const qty of bin.claims.values()) available -= qty;
      if (!mismatch && amount <= available + epsilon) {
        const waiting = blocked.shortages.get(row.placeId);
        if (waiting) {
          waiting.end = this.cal.now;
          blocked.shortages.delete(row.placeId);
        }
        continue;
      }
      if (
        !mismatch &&
        amount <= row.capacity + epsilon &&
        amount > row.remaining + epsilon
      )
        this.refill(bin, "Recipe shortfall", lot, itemId);
      if (!blocked.shortages.has(row.placeId)) {
        this.report.stockouts++;
        blocked.shortages.set(
          row.placeId,
          this.event(
            row,
            "wait",
            amount,
            lot.id,
            itemId,
            row.issue ?? "Recipe shortfall",
          ),
        );
      }
    }
    if (blocked.shortages.size) {
      this.waiting.set(machine.id, blocked);
      return false;
    }
    this.release(machine.id);
    return true;
  }
  // Dispatch may precede the actual draw by a setup or a staffing delay.
  // Reserve atomically so concurrent machines cannot spend the same stock.
  reserve(machine: Asset, recipe: Recipe) {
    for (const bin of this.bins.get(machine.id) ?? []) {
      if (bin.row.machineId) continue;
      const { amount } = demand(bin.row, recipe);
      if (amount > 0) bin.claims.set(machine.id, amount);
    }
  }
  unreserve(machineId: string) {
    for (const bin of this.bins.get(machineId) ?? [])
      bin.claims.delete(machineId);
  }
  consume(machine: Asset, recipe: Recipe, lot: WeekLot, itemId?: string) {
    this.unreserve(machine.id);
    for (const bin of this.bins.get(machine.id) ?? []) {
      const { row } = bin;
      const { amount } = demand(row, recipe);
      if (amount <= 0) continue;
      row.remaining = Math.max(0, row.remaining - amount);
      row.consumed += amount;
      this.event(row, "consume", amount, lot.id, itemId);
      if (row.remaining <= row.reorder + epsilon)
        this.refill(bin, "Reorder level", lot, itemId);
      else if (!row.machineId) {
        // A claim may have blocked a larger draw while physical stock was
        // still above its reorder level. Recheck as soon as stock leaves.
        for (const waiting of this.waiting.values()) {
          const shortfall = waiting.shortages.get(row.placeId);
          if (
            shortfall &&
            shortfall.quantity <= row.capacity + epsilon &&
            shortfall.quantity > row.remaining + epsilon
          ) {
            this.refill(bin, "Recipe shortfall", waiting.lot, waiting.itemId);
            break;
          }
        }
      }
    }
  }
  finish() {
    for (const id of this.waiting.keys()) this.release(id);
    if (!this.manifests.size) return;
    // Both the fixed and dynamic transport calendars own resource assignment.
    // Read their actual vehicle and driver rather than guessing from queue order.
    for (const e of this.cal.result.events) {
      if (e.kind !== "move" || !e.units) continue;
      const rows = this.manifests.get(e.lotId);
      if (!rows) continue;
      for (const row of rows) {
        row.resource = e.resource;
        row.driverId = e.driverId;
      }
    }
  }
}
