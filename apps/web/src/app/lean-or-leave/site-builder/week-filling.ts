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

// A load can leave as soon as its final container is packed. One request
// per queue is sufficient. The assigned vehicle takes what is ready at
// departure, and frees those exact addresses for the next filling cycle.
export function fillAtMixer(
  cal: WeekCalendar,
  storage: ReturnType<typeof weekStorage>,
  route: ResinRoute,
  lot: WeekLot,
  plan: FillingPlan,
  collect: (
    group: Unit[],
    release: Call,
    takeReady: (capacity: number) => number,
  ) => void,
) {
  const { mixer, outbound, mixRecipe, freezer } = route;
  const spec = mixRecipe.filling!;
  const ready: { unit: Unit; release: Call }[] = [];
  let reserved = false,
    requested = false,
    queued = false;
  function requestPickup() {
    if (!ready.length || queued || lot.status !== "open") return;
    if (!reserved) {
      if (requested) return;
      requested = true;
      storage.occupy(lot, freezer, () => {
        reserved = true;
        requestPickup();
      });
      return;
    }
    queued = true;
    const group: Unit[] = [];
    const slots: Call[] = [];
    collect(
      group,
      () => {
        for (const release of slots) release();
        queued = false;
        requestPickup();
      },
      (capacity) => {
        for (const entry of ready.splice(0, capacity)) {
          group.push(entry.unit);
          slots.push(entry.release);
        }
        return group.length;
      },
    );
  }
  function stage(index: number) {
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
        const unit = lot.units[index],
          load = plan.loads[index];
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
            const next = index + 1;
            if (next === lot.units.length) {
              lot.filling!.filledAt = cal.now;
              startMixerWait(
                cal,
                lot,
                mixer.id,
                "Waiting for final pickup · " + outbound.name,
              );
            }
            ready.push({ unit, release });
            requestPickup();
            if (next < lot.units.length) stage(next);
          },
          () => {
            unit.fill!.started ??= cal.now;
          },
        );
      },
      undefined,
      1,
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
  cleared = false,
) {
  const { mixer, mixRecipe } = route;
  endMixerWait(cal, lot, mixer.id, cal.now);
  if (!cleared) {
    lot.filling!.lastPickup = cal.now;
    lot.reason = "Transfer to freezer";
  }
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
    cleared ? "After resin disposal" : "After final pickup",
    release,
  );
}
