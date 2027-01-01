import type { ResinRoute } from "./batch-routes";
import type { FillingPlan } from "./resin-filling";
import type { WeekCalendar } from "./week-calendar";
import type { Unit, WeekLot } from "./week-model";
import { sharedHandoff, type weekStorage } from "./week-storage";
import { qty } from "./packaging";

type Call = () => void;

export function endMixerWait(
  cal: WeekCalendar,
  lot: WeekLot,
  id: string,
  at: number,
) {
  const filling = lot.filling;
  const wait = filling?.waiting;
  if (!filling || !wait) return;
  cal.log(lot, id, "blocked", wait.label, wait.since, at);
  filling.blockedMinutes += at - wait.since;
  delete filling.waiting;
}

export function startMixerWait(
  cal: WeekCalendar,
  lot: WeekLot,
  id: string,
  label: string,
) {
  if (!lot.filling) return;
  endMixerWait(cal, lot, id, cal.now);
  lot.filling.waiting = { since: cal.now, label };
  lot.reason = label;
}

// Reserve one vehicle group atomically. Two mixers sharing a small pickup
// area must not deadlock by each reserving half a vehicle. A following group
// can fill while the previous one waits for the warehouse or travels.
export function fillAtMixer(
  cal: WeekCalendar,
  storage: ReturnType<typeof weekStorage>,
  route: ResinRoute,
  lot: WeekLot,
  plan: FillingPlan,
  perTrip: number,
  collect: (units: Unit[], release: Call) => void,
) {
  const { mixer, outbound, mixRecipe, freezer } = route;
  const spec = mixRecipe.filling!;
  const waiting: Call[] = [];
  let reserved = false,
    requested = false;
  function requestPickup(group: Unit[], release: Call) {
    if (reserved) return collect(group, release);
    waiting.push(() => collect(group, release));
    if (requested) return;
    requested = true;
    // Keep the all-lot freezer reservation. Space at the mixer can still
    // be used while the destination is full.
    storage.occupy(lot, freezer, () => {
      reserved = true;
      for (const dispatch of waiting.splice(0)) dispatch();
    });
  }
  function stage(first: number) {
    const group = lot.units.slice(first, first + perTrip);
    startMixerWait(
      cal,
      lot,
      mixer.id,
      "Waiting for pickup space · " + outbound.name,
    );
    storage.occupy(
      lot,
      outbound,
      (release) => {
        endMixerWait(cal, lot, mixer.id, cal.now);
        function fill(index: number) {
          const unit = group[index],
            load = plan.loads[first + index];
          const phases = [
            {
              ...plan.fillPhase,
              name:
                "Fill " +
                load.containers +
                " × " +
                plan.container +
                " · " +
                qty(load.kg) +
                " kg",
              minutes: load.containers * spec.minutesPerContainer,
            },
          ];
          if (spec.minutesPerSlot)
            phases.push({
              ...plan.fillPhase,
              name: "Prepare load unit",
              minutes: spec.minutesPerSlot,
            });
          lot.reason = "Filling · " + unit.id;
          cal.finishMixer(
            lot,
            mixer,
            mixRecipe,
            "fill",
            phases,
            unit.id,
            () => {
              unit.fill!.ready = cal.now;
              if (index + 1 < group.length) return fill(index + 1);
              const next = first + group.length;
              if (next === lot.units.length) {
                lot.filling!.filledAt = cal.now;
                startMixerWait(
                  cal,
                  lot,
                  mixer.id,
                  "Waiting for final pickup · " + outbound.name,
                );
              }
              requestPickup(group, release);
              if (next < lot.units.length) stage(next);
            },
            () => {
              unit.fill!.started ??= cal.now;
            },
          );
        }
        fill(0);
      },
      undefined,
      group.length,
    );
  }
  if (sharedHandoff(outbound)) {
    // Reserve in the same order as every other shared pickup. Otherwise
    // a second mixer can occupy the only pickup slot while waiting for
    // freezer space held by the first, which still needs that pickup.
    startMixerWait(
      cal,
      lot,
      mixer.id,
      "Waiting for freezer space · " + freezer.name,
    );
    storage.occupy(lot, freezer, () => {
      reserved = true;
      stage(0);
    });
  } else stage(0);
}

export function cleanMixer(
  cal: WeekCalendar,
  route: ResinRoute,
  lot: WeekLot,
  plan: FillingPlan,
) {
  const { mixer, mixRecipe } = route;
  endMixerWait(cal, lot, mixer.id, cal.now);
  lot.filling!.lastPickup = cal.now;
  lot.reason = "Transfer to freezer";
  function release() {
    lot.mixerFree = cal.now;
    cal.releaseMixer(mixer.id, lot);
  }
  if (!plan.cleaning.length) return release();
  cal.finishMixer(
    lot,
    mixer,
    mixRecipe,
    "clean",
    plan.cleaning,
    "After final pickup",
    release,
  );
}
