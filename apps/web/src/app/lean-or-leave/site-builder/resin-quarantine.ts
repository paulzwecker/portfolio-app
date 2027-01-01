import type { ResinRoute } from "./batch-routes";
import type { FillingPlan } from "./resin-filling";
import type { WeekCalendar } from "./week-calendar";
import type { ResinReview, WeekLot } from "./week-model";
import { cleanMixer } from "./week-filling";
import { resinBalance } from "./resin-balance";
import { qty } from "./packaging";

// The production order fails at the quality decision. Physical custody
// continues beyond that time, even if a vehicle crosses a shift boundary.
export function quarantineResin(
  cal: WeekCalendar,
  route: ResinRoute,
  lot: WeekLot,
  plan: FillingPlan,
  review?: ResinReview,
) {
  const filling = lot.filling!;
  const at = (filling.heldAt = cal.now);
  const kg = resinBalance(lot, at);
  const local = kg.mixer + kg.pickup;
  const cold = kg.transit + kg.frozen;
  const { mixer, outbound, freezer } = route;
  const scrap = (id: string, amount: number) =>
    cal.log(
      lot,
      id,
      "loss",
      "Quality scrap · " + qty(amount) + " kg",
      cal.now,
      cal.now + 1,
      { scrapKg: amount },
    );
  if (local && review?.mixerScrapMinutes !== undefined) {
    cal.at(at + review.mixerScrapMinutes, () => {
      filling.mixerClearedAt = cal.now;
      lot.reason = "Quality hold · Local resin scrapped";
      cal.storage.clearResin(lot, outbound);
      scrap(mixer.id, local);
      cleanMixer(cal, route, lot, plan, true);
    });
  }
  let scheduled = false;
  function afterArrival() {
    if (
      scheduled ||
      !cold ||
      review?.coldScrapMinutes === undefined ||
      lot.units.some((u) => u.pickup !== undefined && u.frozen === undefined)
    )
      return;
    scheduled = true;
    // Disposal of the cold stock can only begin once every committed
    // pallet is accounted for. The reserved address is kept until then.
    cal.at(cal.now + review.coldScrapMinutes, () => {
      filling.coldClearedAt = cal.now;
      cal.storage.clearResin(lot, freezer);
      scrap(freezer.id, cold);
    });
  }
  afterArrival();
  return afterArrival;
}
