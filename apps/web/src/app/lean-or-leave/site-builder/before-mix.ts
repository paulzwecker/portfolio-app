import type { FilmStock, FrozenFilm } from "./film-reuse";
import type { WeekCalendar } from "./week-calendar";
import { filmInputs } from "./week-film-inputs";
import type { MixCheck, WeekLot, WeekOrder, WeekRoute } from "./week-model";

type Request = {
  slot: string;
  only?: "upper" | "lower";
  target?: number;
  cutAt?: number;
};

export function fixedMixer(order: WeekOrder, batch: number) {
  return order.bookings?.some(
    (b) => b.batch === batch && b.step === "mix" && !b.derived,
  );
}

// The plan is gross. Only complete, released physical cover can withdraw a
// whole batch. Never speculatively hold a side while awaiting its partner.
export function checkBeforeMix(
  calendar: WeekCalendar,
  stock: FilmStock,
  lot: WeekLot,
  order: WeekOrder,
  route: WeekRoute,
  batch: number,
  requests: Request[],
) {
  const check: MixCheck = {
    at: calendar.now,
    skipped: false,
    reason: "No complete set in released freezer stock",
    resinKg: lot.kg,
    films: requests.reduce((n, r) => n + (r.only ? 1 : 2), 0),
    replaced: 0,
    paperM: 0,
    released: [],
  };
  lot.mixCheck = check;
  if (fixedMixer(order, batch)) {
    check.reason = "Manual mixer booking protected";
    return;
  }
  const trial = new Set<FrozenFilm>();
  const pairs = requests.map(({ slot, target, only, cutAt }) =>
    stock.plan(calendar, order, route, slot, target, only, trial, cutAt),
  );
  if (!trial.size || trial.size !== check.films) {
    if (trial.size)
      check.reason =
        "Only " +
        trial.size +
        " of " +
        check.films +
        " films covered at release";
    return;
  }

  // Economic mode compares nominal work avoided with the longest
  // additional wait (parallel retrieval) and all mounting operations.
  // Never read future supplier delays or sampled processing times here.
  const policy = order.filmReuse!;
  const mix = route.upper.mixRecipe;
  const cycle = (recipe: typeof mix) =>
    Math.ceil(recipe.phases.reduce((v, p) => v + p.minutes, 0));
  const { material, unload, inbound, outboundMinutes, feed } = route.upper;
  const resinReady =
    calendar.now +
    cycle(mix) +
    unload +
    inbound +
    calendar.options.coldMinutes +
    outboundMinutes +
    (material.thaw + material.warm) * 60 +
    feed;
  let saved = cycle(mix);
  let wait = 0;
  for (const [i, pair] of pairs.entries()) {
    const ready = calendar.machineReadyAt(
      route.tape,
      Math.max(calendar.now, requests[i].target ?? 0),
      route.tapeRecipe,
    );
    for (const choice of Object.values(pair)) {
      const film = cycle(route[choice.stock.part.side].filmRecipe);
      saved += film;
      const fresh =
        resinReady +
        film +
        route.filmMove +
        order.filmRolls!.packMinutes +
        order.filmRolls!.labelMinutes;
      wait = Math.max(wait, choice.arrival - Math.max(ready, fresh));
    }
  }
  if (
    policy.mode === "economic" &&
    saved <= wait + trial.size * policy.changeMinutes
  ) {
    check.reason = "Retrieval and mounting take the time saved";
    return;
  }
  const operations = new Set([lot.id + "-mix"]);
  const add = ({
    materialId,
    name,
    amount,
    unit,
  }: (typeof mix.inputs)[number]) => {
    if (!materialId) return;
    const existing = check.released.find(
      (i) => i.materialId === materialId && i.unit === unit,
    );
    if (existing) existing.amount += amount;
    else check.released.push({ materialId, name, amount, unit });
  };
  mix.inputs.forEach(add);
  for (const [i, pair] of pairs.entries()) {
    for (const choice of Object.values(pair)) {
      stock.reserve(choice.stock, requests[i].slot);
      const side = choice.stock.part.side;
      operations.add(lot.id + (side === "upper" ? "-O" : "-U") + (i + 1));
      const inputs = filmInputs(route[side]);
      inputs.forEach(add);
      check.paperM +=
        inputs.find((i) => i.unit.trim().toLowerCase() === "m")?.amount ?? 0;
    }
  }
  check.skipped = true;
  check.reason = "Released remnants cover every film";
  check.replaced = trial.size;
  return { pairs, operations };
}

export function mixSavings(lots: WeekLot[]) {
  let checks = 0,
    batches = 0,
    resinKg = 0,
    paperM = 0;
  for (const { mixCheck } of lots) {
    if (!mixCheck) continue;
    checks++;
    if (!mixCheck.skipped) continue;
    batches++;
    resinKg += mixCheck.resinKg;
    paperM += mixCheck.paperM;
  }
  return { checks, batches, resinKg, paperM };
}
