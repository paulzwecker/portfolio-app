import { grossWebMetres } from "./web-scrap";
import type { BatchRoute } from "./batch-routes";
import { isProductionPhase, type Site } from "./model";
import { fillingPack } from "./resin-filling";
import {
  isSale,
  orderProcesses,
  validFilmRolls,
  type ProductionRoute,
  type WeekOptions,
  type WeekOrder,
  type FilmRollPolicy,
  type FilmRun,
  type WeekLot,
  type WeekItem,
} from "./week-model";
import type { WeekCalendar } from "./week-calendar";

import { mouldPacking } from "./packaging";
import { activeProductionSample } from "./sample-plan";

export function filmRollIssue(
  site: Site,
  route: ProductionRoute | undefined,
  order: WeekOrder,
  options: WeekOptions,
) {
  if (order.filmRolls === undefined) return;
  if (
    !route ||
    isSale(route) ||
    !validFilmRolls(order.filmRolls) ||
    order.process?.stage === "delivery"
  )
    return "Check the individual film roll settings on " + order.id + ".";
  const size = trayKg(route.upper);
  if (
    !size ||
    options.packaging === "drums" ||
    (options.packaging === "moulds" &&
      !route.upper.mixRecipe.filling &&
      size !== mouldPacking.kgPerBox)
  )
    return (
      "Order " +
      order.id +
      " · Use the tray crate in Materials and the mixer recipe. Check the packaging override."
    );
  if (
    !orderProcesses(order).some((p) => p.stage === "film") &&
    [route.upper, route.lower].some(
      (side) => !activeProductionSample(site, side.filmStep),
    )
  )
    return (
      "Order " +
      order.id +
      " · Enable production samples for both film sides or link a film inspection."
    );
}

// Older recipes have typed mould packs. Newer filling instructions select
// a named material pack. Never replace a selected drum with a crate variant.
export function trayKg({ material, mixRecipe }: BatchRoute) {
  const size = mixRecipe.packaging;
  if (size && !mixRecipe.filling)
    return size.kind === "moulds" ? size.kgPerBox : undefined;
  const pack = fillingPack(material, mixRecipe.filling?.container);
  if (!pack || pack.unit.toLowerCase() !== "kg" || !(pack.quantity > 0)) return;
  if (
    /^(?:crate of (?:moulds|molds|trays)|tray crate|(?:box|crate) (?:with|of) trays|kiste mit (?:trays|formen)|tray[- ]?kiste|formenkiste)$/i.test(
      pack.container.trim(),
    )
  )
    return pack.quantity;
}

// The optional operating point represents an uninterrupted 24 h line day.
// Both film sides use the same metre basis. Fixed recipe time stays fixed.
// No order-specific experiment writes its rates back into the master data.
export function rollRate(part: BatchRoute, policy: FilmRollPolicy) {
  const crate = trayKg(part);
  const { filmRecipe, material } = part;
  const web = filmRecipe.web;
  if (!crate || !web || web.lengthM < 1000 || web.lengthM > 2500) return;
  if (!policy.dailyM) return part;
  const phases = filmRecipe.phases;
  const production = phases.filter(isProductionPhase);
  const fixed = phases.reduce(
    (v, p) => v + (isProductionPhase(p) ? 0 : p.minutes),
    0,
  );
  const gross = grossWebMetres(filmRecipe);
  const minutes = (gross * 1440) / policy.dailyM - fixed;
  if (minutes < 1 || production.length !== 1) return;
  const demand = (gross * 3 * crate) / policy.dailyM;
  return {
    ...part,
    demand,
    filmRecipe: {
      ...filmRecipe,
      speedMPerMinute: gross / minutes,
      phases: phases.map((p) => (isProductionPhase(p) ? { ...p, minutes } : p)),
      inputs: filmRecipe.inputs.map((i) =>
        i.materialId === material.id
          ? { ...i, amount: (i.amount * demand) / part.demand }
          : i,
      ),
    },
  };
}

// One roll can travel before its lab result. Only the rendezvous of both
// physical arrival and approval may signal readiness to the tape operation.
export function handOverFilm(
  calendar: WeekCalendar,
  lot: WeekLot,
  film: BatchRoute["film"],
  item: WeekItem,
  roll: NonNullable<FilmRun["roll"]>,
  policy: FilmRollPolicy,
  transport: (arrived: () => void) => void,
  ready: () => void,
) {
  const active = () => lot.status === "open" && item.removedAt === undefined;
  let delivered = false;
  function check() {
    if (
      !active() ||
      delivered ||
      item.available === undefined ||
      item.release === undefined
    )
      return;
    delivered = true;
    ready();
  }
  function handle(label: string, left: number, done: () => void) {
    if (!active()) return;
    if (!left) return done();
    calendar.sample({
      asset: film,
      lot,
      itemId: item.id,
      handling: label,
      people: 1,
      left,
      done,
    });
  }
  function pack() {
    if (!active()) return;
    handle("Wrap film roll", policy.packMinutes, () => {
      roll.wrapped = calendar.now;
      handle("Label film roll", policy.labelMinutes, () => {
        roll.labelled = calendar.now;
        transport(check);
      });
    });
  }
  return { check, pack };
}
