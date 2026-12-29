import { plantDefaults } from "./resource-sources";
import {
  isSale,
  WEEK,
  type ProductionRoute,
  type WeekRoute,
  type WeekOptions,
  type WeekPlan,
} from "./week-model";
import { weekRoutes } from "./week-routes";
import type { Site } from "./model";

export function planningRoutes(site: Site) {
  const { routes, sales, issues } = weekRoutes(site);
  return { routes: [...routes, ...sales], issues };
}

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

// Missing commitments mean "generate future demand" for legacy studies.
// In a new plant even the first approved route must leave the order book empty.
export function emptyPlan(): WeekPlan {
  return { campaign: 2, orders: [], commitments: [] };
}

export function siteWeek(site: Site): WeekOptions {
  return plantDefaults(
    site,
    site.weekProfile === "v7"
      ? { ...standardWeek(), vehicles: 2, sampleStaff: true }
      : standardWeek(),
  );
}

export function exampleScenario(site: Site) {
  const plan = weekPlan(planningRoutes(site).routes);
  if (plan.orders.length) return { plan, options: siteWeek(site) };
}

// Product, mixer, line (0 = direct sale), batches, release and due in hours
// from Monday 06:00. The same order book is used for every experiment.
const campusOrders: [string, number, number, number, number, number][] = [
  ["h1-a-c", 1, 1, 3, 0, 72],
  ["h2-a-g", 2, 2, 3, 0, 72],
  ["h4-sale", 3, 0, 1, 0, 36],
  ["h3-b-c", 1, 2, 2, 12, 96],
  ["h1-b-g", 2, 1, 2, 12, 96],
  ["h2-b-c", 3, 1, 1, 12, 108],
  ["h3-a-g", 1, 1, 2, 30, 120],
  ["h2-a-c", 2, 2, 3, 30, 120],
  ["h1-a-g", 3, 2, 1, 30, 132],
  ["h1-b-c", 1, 2, 3, 54, 144],
  ["h3-b-g", 2, 1, 2, 54, 144],
  ["h4-sale", 3, 0, 2, 54, 120],
  ["h2-b-g", 1, 1, 3, 72, 168],
  ["h3-a-c", 2, 2, 3, 72, 168],
  ["h3-a-g", 3, 1, 1, 78, 168],
];

function campusPlan(routes: ProductionRoute[]): WeekPlan | undefined {
  if (!routes.some((r) => r.upper.product.id === "h1-a-c")) return;
  const orders = campusOrders.flatMap(
    ([product, mixer, line, batches, start, end], i) => {
      const route = routes.find(
        (r) =>
          r.upper.product.id === product &&
          r.upper.mixer.id === "M" + mixer &&
          (isSale(r) ? line === 0 : r.upper.film.id === "F" + line),
      );
      return route
        ? [
            {
              id: "A" + String(i + 1).padStart(2, "0"),
              routeId: route.id,
              batches,
              priority: line === 0 ? 1 : 2,
              release: start * 60,
              due: end * 60,
            },
          ]
        : [];
    },
  );
  if (orders.length) return { campaign: 2, orders };
}

export function weekPlan(choices: ProductionRoute[]): WeekPlan {
  const campus = campusPlan(choices);
  if (campus) return campus;
  const routes = choices.filter((r): r is WeekRoute => !isSale(r));
  const first = routes[0];
  if (!first && choices.length)
    return {
      campaign: 1,
      orders: [
        {
          id: "A01",
          routeId: choices[0].id,
          batches: 1,
          priority: 2,
          release: 0,
          due: WEEK,
        },
      ],
    };
  if (!first) return emptyPlan();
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
