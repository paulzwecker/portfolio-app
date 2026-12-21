import type { WeekRoute, WeekOptions, WeekPlan } from "./week-model";
import { WEEK } from "./week-model";

export function standardWeek(): WeekOptions {
  return {
    bypass: false,
    production24: false,
    logistics24: false,
    lab24: false,
    vehicles: 1,
    vehicleSlots: 4,
    returnMinutes: 15,
    labSlots: 1,
    labMinutes: 15,
    coldMinutes: 0,
    crewBonus: 0,
    packaging: "recipe",
    width: 1,
  };
}

export function weekPlan(routes: WeekRoute[]): WeekPlan {
  const first = routes[0];
  if (!first) return { campaign: 2, orders: [] };
  const second =
    routes.find(
      (r) =>
        r.upper.mixer.id !== first.upper.mixer.id &&
        r.upper.film.id !== first.upper.film.id &&
        r.resin === first.resin,
    ) ??
    routes.find((r) => r.upper.mixer.id !== first.upper.mixer.id) ??
    first;
  const alternate =
    routes.find(
      (r) =>
        r.upper.mixer.id === second.upper.mixer.id && r.resin !== second.resin,
    ) ?? second;
  const sequence = [
    first,
    second,
    alternate,
    second,
    first,
    alternate,
    first,
    second,
    first,
    alternate,
  ];
  return {
    campaign: 2,
    orders: sequence.map((route, i) => ({
      id: "A" + String(i + 1).padStart(2, "0"),
      routeId: route.id,
      batches: 2,
      priority: 2,
      release: Math.floor(i / 4) * 24 * 60,
      due: Math.min(WEEK, (4 + Math.floor(i / 3)) * 24 * 60),
    })),
  };
}
