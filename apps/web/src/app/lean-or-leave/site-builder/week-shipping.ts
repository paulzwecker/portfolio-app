import { defaultDispatchLeadMinutes } from "./flow-settings";
import type { Asset } from "./model";
import type { WeekCalendar } from "./week-calendar";
import { dispatchWindow, type DispatchTravel } from "./week-flow";
import type { PickupWindow } from "./week-logistics";
import type { WeekItem, WeekLot } from "./week-model";
import type { weekStorage } from "./week-storage";

type Shipment = {
  lot: WeekLot;
  dock: Asset;
  due: number;
  travel: DispatchTravel;
  cold: number;
  warm: number;
  item?: WeekItem;
  remaining?: () => number;
};

// Reserve the entire dock load before the first transfer. A missed window
// may be retried only while *every* unit is still frozen and no vehicle has
// committed. Mixed and partially dispatched loads keep their real outtime.
export function bookShipment(
  calendar: WeekCalendar,
  storage: ReturnType<typeof weekStorage>,
  { lot, dock, due, travel, cold, warm, item, remaining }: Shipment,
  send: (window?: PickupWindow) => void,
) {
  const options = calendar.options;
  const timed =
    options.dynamicLogistics &&
    options.pickupHours &&
    options.reschedulePickup &&
    !warm;
  function schedule(earliest = 0) {
    const { request, latest, slot } = dispatchWindow(
      calendar.now,
      due,
      travel,
      [cold, warm],
      options,
      item ? "rolls" : "pallets",
      earliest,
      timed ? (options.dispatchLeadMinutes ?? defaultDispatchLeadMinutes) : 0,
    );
    // Dock and vehicle queues already account for the previous attempt.
    // Only the interval before the next request is an extra cold wait.
    if (earliest && request > calendar.now)
      calendar.log(
        lot,
        dock.id,
        "wait",
        "Pickup rescheduled · Still frozen",
        calendar.now,
        request,
        { itemId: item?.id, plannedAt: slot },
      );
    const stage = () => {
      if (lot.status !== "open") return;
      const window = timed
        ? { latest, started: false, cancelled: false }
        : undefined;
      if (window) {
        calendar.at(Math.max(calendar.now, latest + 1), () => {
          if (window.started || lot.status !== "open") return;
          window.cancelled = true;
          if (!storage.withdraw(lot, dock, item))
            storage.release(lot, dock, item);
          schedule(slot + 1);
        });
      }
      storage.occupy(
        lot,
        dock,
        () => send(window),
        item,
        remaining?.() ?? cold + warm,
      );
    };
    if (request <= calendar.now) stage();
    else calendar.at(request, stage);
  }
  schedule();
}
