import { bookingSteps } from "./week-bookings";
import { eventDraw, runOrderId } from "./event-draws";
import { maxReceiptDelayHours } from "./flow-settings";
import { scheduleRules } from "./planning-rules";
import { routeForOrder } from "./commitment";
import { containersPerSlot, deliveryLeadDays } from "./material-policy";
import type { Material, Site } from "./model";
import { planningRoutes, weekPlan } from "./week-defaults";
import { WEEK, type WeekOptions, type WeekPlan } from "./week-model";

const DAY = 1440;
type Requirement = { material: Material; quantity: number; need: number };
export function netRequirements(site: Site, needs: Requirement[]) {
  const available = new Map<string, number>();
  for (const asset of site.assets) {
    const place = asset.place;
    const id = place?.materialId;
    // Occupied is a slot count. Mixed locations have no allocation by material.
    if (!id || !place || (place.materialIds?.length ?? 0) > 1) continue;
    const m = site.materials?.find((m) => m.id === id);
    if (m)
      available.set(
        id,
        (available.get(id) ?? 0) +
          place.occupied *
            (place.replenishment?.unitsPerSlot ??
              m.quantity * containersPerSlot(m)),
      );
  }
  const lines = [...needs]
    .sort((a, b) => a.need - b.need)
    .flatMap(({ material, quantity, need }) => {
      const days = deliveryLeadDays(site, material);
      if (days === undefined || quantity <= 0) return [];
      const stock = available.get(material.id) ?? 0;
      const deficit = (quantity - stock) / material.quantity;
      const containers = Math.max(0, Math.ceil(deficit - 1e-9));
      const slots = Math.ceil(containers / containersPerSlot(material));
      const remaining = Math.max(
        0,
        stock + containers * material.quantity - quantity,
      );
      available.set(material.id, remaining);
      return [
        {
          material,
          quantity,
          need,
          stock,
          containers,
          slots,
          remaining,
          arrival: need - days * DAY,
        },
      ];
    });
  return lines.sort(
    (a, b) =>
      a.arrival - b.arrival ||
      a.material.name.localeCompare(b.material.name, "en"),
  );
}

type Allocation = { operation: string; amount: number };
type Demand = Requirement & { uses: Allocation[] };

export function procurementPlan(
  site: Site,
  plan?: WeekPlan,
  options?: WeekOptions,
) {
  const active = plan ?? weekPlan(planningRoutes(site).routes);
  return plannedPurchases(
    site,
    scheduleRules(site, [active], options).plans,
    options,
  );
}

// Inputs are required at the consuming operation, not at a customer's due
// date. The UI and the calendar share one netting pass for the entire horizon.
export function plannedPurchases(
  site: Site,
  plans: WeekPlan[],
  options?: WeekOptions,
) {
  const routes = new Map(planningRoutes(site).routes.map((r) => [r.id, r]));
  const needs = new Map<string, Demand>();
  const issues = new Set<string>();
  const catalogue = new Map(site.materials?.map((m) => [m.id, m]));
  let orders = 0;
  const key = (time: number, id: string) => JSON.stringify([time, id]);
  for (const [index, plan] of plans.entries()) {
    const offset = index * WEEK;
    for (const order of plan.orders) {
      if (order.process?.stage === "delivery") continue;
      orders++;
      const base = routes.get(order.routeId);
      const route = base && routeForOrder(base, order);
      if (!route) {
        issues.add(order.id + " · Check route and lengths");
        continue;
      }
      const bookings = new Map(
        order.bookings?.map((b) => [b.batch + ":" + b.step, b.at]),
      );
      for (let batch = 1; batch <= order.batches; batch++) {
        const lot =
          (plans.length > 1 ? runOrderId(site, index, order.id) : order.id) +
          "-" +
          batch;
        let tapeAt = order.release;
        for (const { step, recipe } of bookingSteps(order, route, batch)) {
          const booked = bookings.get(batch + ":" + step);
          // A pull slitter has no booked start. Stage its consumables with the tape.
          const at = Math.max(
            order.release,
            booked ?? (step.endsWith("-S") ? tapeAt : order.release),
          );
          if (step.startsWith("T") && !step.endsWith("-S")) tapeAt = at;
          const need = offset + at;
          for (const row of recipe.inputs) {
            const material = row.materialId && catalogue.get(row.materialId);
            if (
              !material ||
              row.unit.trim().toLowerCase() !==
                material.unit.trim().toLowerCase()
            ) {
              issues.add(row.name + " · Check material and unit");
              continue;
            }
            if (deliveryLeadDays(site, material) === undefined) continue;
            const id = key(need, material.id);
            const demand = needs.get(id) ?? {
              material,
              quantity: 0,
              need,
              uses: [],
            };
            demand.quantity += row.amount;
            demand.uses.push({
              operation: lot + "-" + step,
              amount: row.amount,
            });
            needs.set(id, demand);
          }
        }
      }
    }
  }
  const lines = netRequirements(site, [...needs.values()]);
  // An inbound delay changes actual availability, never the stated need date.
  // Reserve stock once in chronological need order. Container remainders
  // become usable only after the parent delivery has arrived.
  const available = new Map<string, { at: number; material: string }>();
  const byInput = new Map<string, Map<string, number>>();
  const lastReceipt = new Map<string, number>();
  for (const row of lines) {
    const id = row.material.id;
    const { uses } = needs.get(key(row.need, id))!;
    // The same material and consuming operations share a physical delivery.
    // A changed buffer may move its date without changing its random draw.
    const hours = row.containers
      ? eventDraw(
          site,
          "receiptDelayHours",
          JSON.stringify([id, uses.map((u) => u.operation).sort()]),
        )
      : undefined;
    const delay =
      hours === undefined
        ? (options?.receiptDelayHours ?? 0) * 60
        : Math.round(Math.min(maxReceiptDelayHours, hours) * 60);
    const arrival = row.arrival + delay;
    let stock = row.stock;
    for (const { operation, amount } of uses) {
      const needsRemainder = stock > 1e-8;
      stock -= amount;
      let at = lastReceipt.get(id);
      // Draws can swap arrival order. Mixed stock needs both deliveries.
      if (stock < -1e-8 && row.containers)
        at =
          needsRemainder && at !== undefined ? Math.max(at, arrival) : arrival;
      if (at === undefined) continue;
      const inputs = byInput.get(operation) ?? new Map<string, number>();
      inputs.set(id, at);
      byInput.set(operation, inputs);
      if (at > (available.get(operation)?.at ?? -Infinity))
        available.set(operation, { at, material: row.material.name });
    }
    if (row.containers) lastReceipt.set(id, arrival);
  }
  return { lines, issues: [...issues], orders, available, byInput };
}
