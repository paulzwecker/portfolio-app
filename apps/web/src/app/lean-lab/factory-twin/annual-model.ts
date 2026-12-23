import type { AnnualPlan } from "./annual-plan";

// Keep the calculation in hundredths of minutes until the final display.
// Work transferred to M1 cannot also earn a cleaning saving on M2.
export function balance(plan: AnnualPlan, moved: number, cut: number) {
  const { source, target, stoppage, gap, illustrativeOee } = plan;
  const perOrder = source.batch + source.change;
  const perOrderStop = source.cleaning + source.change;
  const transfer = moved * perOrder;
  const remainingStops = stoppage - moved * perOrderStop;
  const saving = (remainingStops * cut) / 100;
  const shortfall = ((gap - transfer) * 100 - remainingStops * cut) / 100;
  const neededOrders = Math.max(
    0,
    Math.ceil(
      (gap * 100 - stoppage * cut) / (perOrder * 100 - perOrderStop * cut),
    ),
  );
  const neededCut = Math.max(
    0,
    Math.ceil(((gap - transfer) * 100) / remainingStops),
  );
  // Cover the transferred mass with full batches in the receiving mixer's
  // existing H2 campaign, even though its vessel has a different batch size.
  const m1Batches = Math.ceil((moved * source.kg) / target.kg);
  const m1Booked = target.booked + m1Batches * (target.batch + target.change);
  return {
    transfer,
    saving,
    shortfall,
    neededOrders,
    neededCut,
    m1Batches,
    load: (100 * (source.capacity + shortfall)) / source.capacity,
    receivingLoad: (100 * m1Booked) / target.capacity,
    orderEquivalent:
      (Math.max(0, shortfall) * illustrativeOee) /
      (source.batch - source.cleaning),
  };
}
