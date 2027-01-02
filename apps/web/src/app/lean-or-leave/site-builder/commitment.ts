import { fittingRolls, resizeProduction, scrapMetres } from "./web-scrap";
import { validTapeProduction } from "./tape-progress";
import { rollRate } from "./film-rolls";
import { mass, type BatchRoute } from "./batch-routes";
import { projectBom } from "./bom";
import {
  isProductionPhase,
  type Material,
  type Site,
  type WebReference,
} from "./model";
import { timedRecipe } from "./recipes";
import { planningRoutes } from "./week-defaults";
import {
  isSale,
  validFilmRolls,
  validFilmCampaign,
  validFilmReuse,
  MAX_BATCHES,
  WEEK,
  type Commitment,
  type ProductionRoute,
  type WeekOrder,
  type WeekPlan,
  type WeekRoute,
} from "./week-model";

export const DEFAULT_SEED = 2607;
export const TOLERANCE = 10;

export function inTolerance(
  order: Pick<WeekOrder, "target" | "tolerance">,
  amount: number,
) {
  if (order.target === undefined) return true;
  return (
    Math.abs(amount - order.target) <=
    (order.target * (order.tolerance ?? TOLERANCE)) / 100 + 1e-8
  );
}

export function lengthLimits(route: WeekRoute) {
  const upper = route.upper.filmRecipe.web;
  const lower = route.lower.filmRecipe.web;
  const tape = route.tapeRecipe.web;
  if (!upper || !lower || !tape) return;
  return {
    minFilm: Math.max(upper.minM, lower.minM),
    maxFilm: Math.min(upper.maxM, lower.maxM),
    filmM: upper.lengthM,
    minTape: tape.minM,
    maxTape: tape.maxM,
    tapeM: tape.lengthM,
  };
}

function within(value: number, ref: WebReference) {
  return Number.isFinite(value) && value >= ref.minM && value <= ref.maxM;
}

function filmRun(stage: BatchRoute, lengthM: number, individual: boolean) {
  const web = stage.filmRecipe.web;
  if (!web || !within(lengthM, web)) return;
  const next = { ...web, lengthM, rolls: 1 };
  const filmRecipe = scrapMetres(stage.filmRecipe)
    ? resizeProduction(stage.filmRecipe, next)
    : timedRecipe(projectBom(stage.filmRecipe, next));
  // Fixed-time references can describe a whole group. Only the winding
  // phase scales with metres. Each individual roll still needs its setup.
  if (individual && !filmRecipe.speedMPerMinute && !scrapMetres(filmRecipe)) {
    const scale = lengthM / (web.lengthM * web.rolls);
    filmRecipe.phases = filmRecipe.phases.map((p) =>
      isProductionPhase(p) ? { ...p, minutes: p.minutes * scale } : p,
    );
  }
  const demand = mass(
    filmRecipe.inputs.filter((i) => i.materialId === stage.material.id),
    stage.kg,
  );
  if (!demand) return;
  return { ...stage, filmRecipe, demand };
}

// Never mutate the shared master recipes. Each side consumes its own paper
// and resin. Both must reach the line for one tape run.
export function routeForOrder(
  route: ProductionRoute,
  order: WeekOrder,
): ProductionRoute | undefined {
  const policy = order.filmRolls;
  const campaign = order.filmCampaign;
  if (
    order.filmReuse !== undefined &&
    (!campaign || !validFilmReuse(order.filmReuse))
  )
    return;
  if (campaign !== undefined && (!policy || !validFilmCampaign(campaign)))
    return;
  if (
    policy !== undefined &&
    (!validFilmRolls(policy) || order.process?.stage === "delivery")
  )
    return;
  if (!policy && order.filmM === undefined && order.tapeM === undefined)
    return isSale(route) || filmDemand(route).pairs > 0 ? route : undefined;
  if (isSale(route)) return;
  const limits = lengthLimits(route);
  const web = route.tapeRecipe.web;
  if (!limits || !web) return;
  const filmM = order.filmM ?? limits.filmM;
  const tapeM = order.tapeM ?? web.lengthM;
  if (!within(tapeM, web)) return;
  // A multi-roll reference describes a BOM. Under individual tracking the
  // line winds one physical roll per operation, with its own tape partner.
  const roll = (side: BatchRoute) => {
    const part = filmRun(side, filmM, !!policy);
    return part && policy ? rollRate(part, policy) : part;
  };
  const upper = roll(route.upper);
  const lower = roll(route.lower);
  if (!upper || !lower) return;
  if (
    upper.demand + lower.demand > upper.kg + 1e-8 &&
    (!campaign?.crossBatch ||
      order.batches < 2 ||
      order.batches % 2 !== 0 ||
      Math.max(upper.demand, lower.demand) > upper.kg + 1e-8)
  )
    return;
  if (campaign && !validTapeProduction(route.tapeRecipe)) return;
  const films = [route.upperMaterial.id, route.lowerMaterial.id];
  let rolls: number;
  if (scrapMetres(route.tapeRecipe)) {
    rolls = fittingRolls(route.tapeRecipe, films, filmM, tapeM);
  } else {
    const single = projectBom(route.tapeRecipe, {
      ...web,
      lengthM: tapeM,
      rolls: 1,
    });
    const required = Math.max(
      ...films.map(
        (id) =>
          single.inputs.find((i) => i.materialId === id)?.amount ?? Infinity,
      ),
    );
    rolls = Math.floor(filmM / required + 1e-9);
  }
  if (rolls < 1 || rolls > 160 || !Number.isInteger(rolls)) return;
  const targetWeb = { ...web, lengthM: tapeM, rolls };
  const tapeRecipe = scrapMetres(route.tapeRecipe)
    ? resizeProduction(route.tapeRecipe, targetWeb)
    : timedRecipe(projectBom(route.tapeRecipe, targetWeb));
  if (tapeM <= scrapMetres(route.slitRecipe)) return;
  const slitRecipe = timedRecipe({
    ...route.slitRecipe,
    inputs: route.slitRecipe.inputs.map((i) =>
      i.materialId === route.rollMaterial.id ? { ...i, amount: tapeM } : i,
    ),
  });
  return { ...route, upper, lower, tapeRecipe, slitRecipe };
}

export function filmDemand(route: WeekRoute) {
  const web = route.tapeRecipe.web;
  const length =
    web?.lengthM ??
    route.slitRecipe.inputs.find((i) => i.materialId === route.rollMaterial.id)!
      .amount;
  const metres = (m: Material) =>
    route.tapeRecipe.inputs.find((i) => i.materialId === m.id)!.amount;
  const pairLength = Math.min(
    metres(route.upperMaterial),
    metres(route.lowerMaterial),
  );
  const rolls = web?.rolls ?? Math.floor(pairLength / length + 1e-9);
  // Do not propose or run an undersized reference. An explicit order
  // may still resize its film and tape within their recipe limits.
  const film = route.upper.filmRecipe.web;
  const tooShort =
    film &&
    scrapMetres(route.tapeRecipe) > 0 &&
    Math.max(metres(route.upperMaterial), metres(route.lowerMaterial)) >
      film.lengthM * film.rolls + 1e-8;
  const pairs = tooShort
    ? 0
    : Math.floor(
        route.upper.kg / (route.upper.demand + route.lower.demand) + 1e-9,
      );
  return { pairs, rolls, length: length - scrapMetres(route.slitRecipe) };
}

export function nominalQuantity(route: ProductionRoute): number {
  if (isSale(route)) return route.upper.kg;
  const { pairs, rolls, length } = filmDemand(route);
  return pairs * rolls * length;
}

function randomSequence(seed: number) {
  let state = seed;
  return (size: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * size);
  };
}

// The customer mix and demand are independent of plant capacity, shift
// calendars, production speeds and the planner's changes in week one.
export function generateCommitments(
  routes: ProductionRoute[],
  seed = DEFAULT_SEED,
): Commitment[] {
  const products = [...new Set(routes.map((r) => r.upper.product.id))].sort();
  if (!products.length) return [];
  const random = randomSequence(seed);
  const sale = new Set(routes.filter(isSale).map((r) => r.upper.product.id));
  const result: Commitment[] = [];
  for (let week = 2; week <= 52; week++) {
    const count = 9 + random(4);
    for (let i = 1; i <= count; i++) {
      const productId = products[random(products.length)];
      const target = sale.has(productId)
        ? (1 + random(2)) * 1000
        : [1000, 2000, 2000, 3000, 4000, 5000, 6000, 8000, 12000][random(9)];
      result.push({
        id: "K" + week + "-" + i,
        productId,
        week,
        target: Math.round((target * (94 + random(13))) / 100),
        tolerance: TOLERANCE,
        priority: 1 + random(3),
        due: WEEK - random(3) * 1440,
      });
    }
  }
  return result;
}

export function unplanned(routes: ProductionRoute[], plan: WeekPlan) {
  const assigned = new Set(plan.orders.map((o) => o.commitmentId));
  return (plan.commitments ?? generateCommitments(routes, plan.seed)).filter(
    (c) => !assigned.has(c.id),
  );
}

// First minimize customer deviation using whole pairs. For equal
// quantities the proposal trades an extra batch against one pair of
// unused capacity. Rotate equal choices across qualified lines.
export function proposeOrder(
  routes: ProductionRoute[],
  c: Commitment,
  max: number,
  offset = 0,
): WeekOrder | undefined {
  if (max < 1) return;
  const choices = routes.filter((r) => r.upper.product.id === c.productId);
  let best: WeekOrder | undefined;
  let error = Infinity;
  let load = Infinity;
  for (let i = 0; i < choices.length; i++) {
    const route = choices[(i + offset) % choices.length];
    const nominal = nominalQuantity(route);
    if (!(nominal > 0)) continue;
    const unit = isSale(route) ? nominal : nominal / filmDemand(route).pairs;
    for (let batches = 1; batches <= Math.min(8, max); batches++) {
      const order: WeekOrder = {
        id: c.id,
        routeId: route.id,
        batches,
        release: 0,
        due: c.due,
        priority: c.priority,
        target: c.target,
        tolerance: c.tolerance,
      };
      const amount = plannedQuantity(route, order);
      const difference = Math.abs(amount - c.target);
      const score = batches + (nominal * batches - amount) / unit;
      if (difference < error || (difference === error && score < load)) {
        error = difference;
        load = score;
        best = order;
      }
      if (amount >= c.target) break;
    }
  }
  return best;
}

export function annualPlans(
  site: Site,
  plan: WeekPlan,
  weeks = 52,
): WeekPlan[] {
  const routes = planningRoutes(site).routes;
  const pool = unplanned(routes, plan);
  const plans = [plan];
  for (let week = 2; week <= Math.min(weeks, 52); week++) {
    const due = pool
      .filter((c) => c.week === week)
      .sort((a, b) => a.priority - b.priority || a.due - b.due);
    let remaining = MAX_BATCHES;
    const orders = due.map((c, index) => {
      const max = remaining - (due.length - index - 1);
      const next = proposeOrder(routes, c, max, index + week) ?? {
        id: c.id,
        routeId: "",
        batches: 1,
        release: 0,
        due: c.due,
        priority: c.priority,
        target: c.target,
        tolerance: c.tolerance,
      };
      remaining -= next.batches;
      return next;
    });
    plans.push({
      orders,
      campaign: plan.campaign,
      ...(plan.campaigns && { campaigns: plan.campaigns }),
    });
  }
  return plans;
}

// Assignments and the unplanned view refer to the same commercial quantity.
// Returning a job to the pool keeps the planner's correction of its target.
export function setOrders(plan: WeekPlan, orders: WeekOrder[]): WeekPlan {
  if (plan.frozen) return plan;
  const assigned = new Map(
    orders.filter((o) => o.commitmentId).map((o) => [o.commitmentId, o]),
  );
  const commitments = plan.commitments?.map((c) => {
    const active = assigned.get(c.id);
    return active
      ? { ...c, target: active.target!, tolerance: active.tolerance! }
      : c;
  });
  return { ...plan, orders, ...(commitments && { commitments }) };
}

export function assignCommitment(
  routes: ProductionRoute[],
  plan: WeekPlan,
  id: string,
): WeekPlan {
  if (plan.frozen || plan.orders.some((o) => o.id === id)) return plan;
  const commitments =
    plan.commitments ?? generateCommitments(routes, plan.seed);
  const c = commitments.find((c) => c.id === id);
  if (!c) return plan;
  const free = MAX_BATCHES - plan.orders.reduce((sum, o) => sum + o.batches, 0);
  const order = proposeOrder(routes, c, free);
  if (!order) return plan;
  return {
    ...plan,
    commitments,
    orders: [...plan.orders, { ...order, commitmentId: id, due: WEEK }],
  };
}

export function regenerate(
  routes: ProductionRoute[],
  plan: WeekPlan,
  seed: number,
) {
  const keep = new Set(plan.orders.map((o) => o.commitmentId));
  const existing = (plan.commitments ?? []).filter((c) => keep.has(c.id));
  const generated = generateCommitments(routes, seed).filter(
    (c) => !keep.has(c.id),
  );
  return { ...plan, seed, commitments: [...existing, ...generated] };
}

export function initializePlanning(site: Site, plan: WeekPlan): WeekPlan {
  return freezePlanning(planningRoutes(site).routes, plan);
}

// A lock snapshots implicit quantities and awarded jobs too. Later edits to
// a recipe, machine or qualification must not change customer demand.
export function freezePlanning(
  routes: ProductionRoute[],
  plan: WeekPlan,
): WeekPlan {
  // Upgrading an empty draft must not freeze it or synthesize commitments.
  if (!plan.orders.length) return plan;
  const seed = plan.seed ?? DEFAULT_SEED;
  const orders = plan.orders.map((order) => {
    const route = routes.find((r) => r.id === order.routeId);
    const selected = route && routeForOrder(route, order);
    const target =
      order.target ?? (selected && plannedQuantity(selected, order));
    if (!target || target <= 0 || !Number.isFinite(target)) return order;
    return { ...order, target, tolerance: order.tolerance ?? TOLERANCE };
  });
  return {
    ...plan,
    orders,
    frozen: true,
    seed,
    commitments: plan.commitments ?? generateCommitments(routes, seed),
  };
}

// Resin is produced in fixed batches. Consume only whole film pairs, keeping
// at least one pair for each explicitly ordered batch and loading early lots first.
export function pairsForBatch(
  order: WeekOrder,
  nominalPairs: number,
  metresPerPair: number,
  index: number,
) {
  if (order.target === undefined || !nominalPairs || !metresPerPair)
    return nominalPairs;
  const count = Math.max(
    order.batches,
    Math.round(order.target / metresPerPair),
  );
  return Math.min(
    nominalPairs,
    Math.max(1, count - index * nominalPairs - (order.batches - index - 1)),
  );
}

// Plan complete pairs first. When each of two batches can still coat one
// whole side, book the tape (and cuts) once against the top film's lot.
// Neither an individual film nor its resin draw ever spans two batches.
export function filmLayout(route: WeekRoute, order: WeekOrder, index: number) {
  const { pairs: capacity, rolls, length } = filmDemand(route);
  const local = pairsForBatch(order, capacity, rolls * length, index);
  const remaining =
    route.upper.kg - capacity * (route.upper.demand + route.lower.demand);
  const group = Math.floor(index / 2);
  const targetPairs =
    order.target === undefined
      ? Infinity
      : Math.round(order.target / (rolls * length));
  const split =
    !!order.filmCampaign?.crossBatch &&
    group * 2 + 1 < order.batches &&
    (capacity + 1) * rolls <= 160 &&
    Math.max(route.upper.demand, route.lower.demand) <= remaining + 1e-8 &&
    (!capacity || targetPairs > capacity * order.batches + group);
  const extra: "upper" | "lower" | undefined = split
    ? index % 2 === 0
      ? "upper"
      : "lower"
    : undefined;
  return {
    local,
    extra,
    pairs: local + (extra === "upper" ? 1 : 0),
    films: 2 * local + Number(split),
  };
}

export function plannedQuantity(route: ProductionRoute, order: WeekOrder) {
  if (isSale(route)) return route.upper.kg * order.batches;
  const { rolls, length } = filmDemand(route);
  const perPair = rolls * length;
  let result = 0;
  for (let i = 0; i < order.batches; i++)
    result += filmLayout(route, order, i).pairs * perPair;
  return result;
}
