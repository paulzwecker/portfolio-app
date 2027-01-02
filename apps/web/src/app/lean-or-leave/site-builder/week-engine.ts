import { scrapMetres, scrapKg } from "./web-scrap";
import { filmReady, type TapeSupply } from "./tape-supply";
import {
  FilmPool,
  tapeBalance,
  tapeRecipeBalance,
  type FilmPair,
} from "./film-pairing";
import { FilmSequence, nominalHandover } from "./film-sequence";
import { checkBeforeMix, fixedMixer } from "./before-mix";
import { FilmStock, type FilmFeed } from "./film-reuse";
import { retrieveFilm, returnFilm } from "./film-returns";
import { handOverFilm, filmRollIssue } from "./film-rolls";
import { filmInputs, stageFilmInputs } from "./week-film-inputs";
import { supplyFilm } from "./week-film-supply";
import { quarantineResin } from "./resin-quarantine";
import { fillingPlan, type FillingPlan } from "./resin-filling";
import {
  fillAtMixer,
  cleanMixer,
  startMixerWait,
  endMixerWait,
} from "./week-filling";
import { chargeReadyAt } from "./staged-charges";
import { containersPerSlot } from "./material-policy";
import { resourceSources } from "./resource-sources";
import { roomCapacity } from "./storage-layout";
import { handoffs, sourceId } from "./storage-uses";
import { matchingHandoff } from "./places";
import {
  filmDemand,
  inTolerance,
  filmLayout,
  routeForOrder,
} from "./commitment";
import { compareJobs } from "./nominal-mixer";
import { PlannerRuntime } from "./planner-runtime";
import { validPlanner } from "./model";
import { hasPlannerSchedule, scheduleRules } from "./planning-rules";
import { runOrderId, sampleAt } from "./event-draws";
import { fibreId } from "./changeovers";
import { releaseOnly } from "./inventory-ledger";
import { startPurchasing } from "./purchase-timing";
import { dynamicMaterials } from "./dynamic-materials";
import { startInventory } from "./inventory-runtime";
import { simulatedPurchases } from "./procurement-plan";
import { recordRest } from "./material-balance";
import {
  activeProductionSample,
  sampleMaterial,
  byAmount,
} from "./sample-plan";
import type { Asset, Material, Site, Step } from "./model";
import { packBatch, drumPacking, mouldPacking } from "./packaging";
import { supportSettings } from "./support";
import { WeekProcesses } from "./week-process-runtime";
import {
  compileProcesses,
  isInstantRecord,
  usesRollingPreparation,
} from "./week-process";
import { isolate, stopped } from "./week-isolation";
import { travelTime } from "./week-travel";
import { pullWhenReady } from "./week-pull";
import { bookShipment } from "./week-shipping";
import type { PickupWindow } from "./week-logistics";
import { sharedHandoff } from "./week-storage";
import {
  collectionTime,
  rollFlow,
  stagingTime,
  thawRequest,
  retrievalEstimate,
} from "./week-flow";
import { flowSettingsIssue, slitterDelay } from "./flow-settings";
import { resinDeadline, rollDeadline, runningClock } from "./week-outtime";
import { weekRoutes } from "./week-routes";
import { WeekCalendar, minutes, SUN22 } from "./week-calendar";
import { bookingIssues, freezerOpening } from "./week-bookings";
import {
  WEEK,
  MAX_BATCHES,
  validResinReview,
  validFilmTrial,
  validFilmCampaign,
  validFilmReuse,
  type FilmRun,
  validResinSupply,
  isSale,
  type TrialTimings,
  type ProcessStage,
  type WeekProcessRun,
  type ProductionRoute,
  type WeekItem,
  type WeekResult,
  type WeekOrder,
  type WeekLot,
  type WeekRoute,
  type WeekOptions,
  type WeekPlan,
} from "./week-model";

type Call = () => void;
type Demand = {
  upstreamIssue?: string;
  containerKg: number;
  filling?: FillingPlan;
  pairOffset: number;
  index: number;
  lot: WeekLot;
  route: ProductionRoute;
  order: WeekOrder;
  layout?: ReturnType<typeof filmLayout>;
  pairs: number;
  rolls: number;
  length: number;
  width: number;
};

function palletSupply(order: WeekOrder, route: ProductionRoute) {
  return (
    !isSale(route) && !!(order.resinSupply || route.upper.mixRecipe.filling)
  );
}

function materialDemand(
  order: WeekOrder,
  route: ProductionRoute,
  opt: WeekOptions,
  index: number,
  pairOffset: number,
): Demand {
  const b = route.upper;
  const filling = fillingPlan(b.mixRecipe, b.material, b.kg);
  const size = filling
    ? undefined
    : opt.packaging === "recipe"
      ? b.mixRecipe.packaging
      : opt.packaging === "drums"
        ? drumPacking
        : mouldPacking;
  // An explicit recipe (or experiment override) defines its load units.
  // Otherwise use the material's declared number of containers per slot.
  const slotKg = b.material.quantity * containersPerSlot(b.material);
  const packed = packBatch(
    b.kg,
    filling?.quantity ?? b.material.quantity,
    size,
    filling?.perSlot ?? containersPerSlot(b.material),
  );
  const sale = isSale(route);
  const width = sale ? opt.width : (route.tapeRecipe.web?.widthM ?? opt.width);
  const { rolls, length } = sale ? { rolls: 0, length: 0 } : filmDemand(route);
  const layout = sale ? undefined : filmLayout(route, order, index);
  const pairs = layout?.pairs ?? 0;
  const id = order.id + "-" + (index + 1);
  const lot: WeekLot = {
    id,
    orderId: order.id,
    routeId: route.id,
    product: b.product.name,
    kg: b.kg,
    ...(filling && {
      filling: {
        container: filling.container,
        quantity: filling.quantity,
        perSlot: filling.perSlot,
        containers: filling.containers,
        minutes: filling.minutes,
        cleanMinutes: filling.cleanMinutes,
        lastKg: filling.lastKg,
        blockedMinutes: 0,
      },
    }),
    packs: filling
      ? filling.containers +
        " × " +
        filling.container +
        " · " +
        filling.slots +
        " load units"
      : !size && slotKg !== b.material.quantity
        ? packed.slots +
          " slots · up to " +
          containersPerSlot(b.material) +
          " containers each"
        : packed.summary,
    units: [],
    items: [],
    area: 0,
    plannedArea: 0,
    ...(sale ? { plannedSaleKg: b.kg, saleKg: 0 } : {}),
    usedKg: 0,
    status: "open",
    reason: "Order awaiting release",
  };
  if (
    !Number.isSafeInteger(packed.slots) ||
    packed.slots < 1 ||
    packed.slots > 200 ||
    (!sale &&
      (pairs * rolls > 160 ||
        !Number.isSafeInteger(pairs * rolls) ||
        rolls < 1 ||
        !layout?.films))
  ) {
    lot.status = "blocked";
    lot.reason = sale
      ? "Check packaging. A lot needs 1–200 load units."
      : "Check the recipe. A lot needs 1–200 load units and 1–160 complete master rolls.";
  } else {
    const perSlot =
      size?.kind === "drums"
        ? size.kgPerDrum * size.drumsPerPallet
        : (size?.kgPerBox ?? slotKg);
    lot.units = Array.from({ length: packed.slots }, (_, i) => ({
      id: id + "-LE" + (i + 1),
      slots: 1,
      usedKg: 0,
      kg:
        filling?.loads[i].kg ??
        (i === packed.slots - 1 ? packed.lastSlotKg : perSlot),
      ...(filling && {
        fill: {
          containers: filling.loads[i].containers,
          lastKg: filling.loads[i].lastKg,
        },
      }),
    }));
    lot.plannedArea = pairs * rolls * length * width;
  }
  return {
    containerKg:
      filling?.quantity ??
      (size?.kind === "drums"
        ? size.kgPerDrum
        : (size?.kgPerBox ?? b.material.quantity)),
    filling,
    index,
    pairOffset,
    lot,
    order,
    route,
    layout,
    pairs,
    rolls,
    length,
    width,
  };
}

// Deterministic event calendar. Full-lot reservations avoid circular waits
// created by filling a freezer with several batches that cannot finish entry.
export function simulateWeek(
  site: Site,
  plan: WeekPlan,
  options: WeekOptions,
  trial?: TrialTimings,
  rollingPreparation = false,
): WeekResult {
  return simulatePeriod(site, [plan], options, trial, rollingPreparation);
}

export function oversizedPlans(plans: WeekPlan[]) {
  // Validate workload before expanding physical batches and rolls.
  return plans.some(
    (p) =>
      p.orders.some((o) => !Number.isInteger(o.batches) || o.batches < 1) ||
      p.orders.reduce((n, o) => n + o.batches, 0) > MAX_BATCHES,
  );
}

// Keep the same machines, resources, outtime clocks and open WIP across weeks.
export function simulatePeriod(
  site: Site,
  plans: WeekPlan[],
  options: WeekOptions,
  trial?: TrialTimings,
  rollingPreparation = false,
): WeekResult {
  if (!plans.length || plans.length > 52)
    throw new RangeError("Select 1 to 52 weeks.");
  const resources = resourceSources(site, options, plans[0].frozen);
  options = resources.options;
  const oversized = oversizedPlans(plans);
  if (!validPlanner(site.planner))
    throw Error("Check the production planning settings.");
  if (
    !oversized &&
    (plans[0].rules || (site.planner && !hasPlannerSchedule(plans)))
  )
    plans = scheduleRules(site, plans, options).plans;
  const end = plans.length * WEEK;
  const plan =
    plans.length === 1
      ? plans[0]
      : {
          ...plans[0],
          orders: plans.flatMap((p, i) =>
            p.orders.map((o) => ({
              ...o,
              id: runOrderId(site, i, o.id),
              release: o.release + i * WEEK,
              due: o.due + i * WEEK,
            })),
          ),
        };
  const result: WeekResult = {
    ...(site.recipeVersion === 6 ? { remainders: [], paperChanges: 0 } : {}),
    events: [],
    lots: [],
    area: 0,
    plannedArea: 0,
    plannedSaleKg: 0,
    saleKg: 0,
    onTime: 0,
    totalOrders: plan.orders.length,
    dueOrders: plan.orders.filter((o) => o.due <= end).length,
    dueOnTime: 0,
    issues: [],
    capacity: Object.create(null),
    peak: Object.create(null),
    setup: 0,
  };
  result.issues.push(...resources.blocking);
  const problem = flowSettingsIssue(site, options);
  if (problem) result.issues.push(problem);
  const { routes, sales } = weekRoutes(site);
  const choices = [...routes, ...sales];
  for (const order of plan.orders) {
    if (
      order.resinReview !== undefined &&
      (!validResinReview(order.resinReview) ||
        !choices.find((r) => r.id === order.routeId)?.upper.mixRecipe.filling)
    )
      result.issues.push(
        "Check the resin quality trial on " +
          order.id +
          ". Enable timed filling or reset the trial in Orders.",
      );
    if (
      order.resinSupply !== undefined &&
      (!validResinSupply(order.resinSupply) ||
        order.process?.stage === "delivery" ||
        !routes.some((r) => r.id === order.routeId))
    )
      result.issues.push(
        "Check the film supply trial on " +
          order.id +
          ". Choose a film route or reset the trial in Orders.",
      );
    if (
      order.filmTrial !== undefined &&
      (!validFilmTrial(order.filmTrial) ||
        order.process?.stage === "delivery" ||
        !routes.some((r) => r.id === order.routeId))
    )
      result.issues.push(
        "Check the film production trial on " +
          order.id +
          ". Choose a film route or reset the trial in Orders.",
      );
    if (
      order.filmCampaign !== undefined &&
      (!order.filmRolls || !validFilmCampaign(order.filmCampaign))
    )
      result.issues.push(
        "Check film campaign settings and enable individual film rolls on " +
          order.id +
          ".",
      );
    if (
      order.filmReuse !== undefined &&
      (!order.filmCampaign || !validFilmReuse(order.filmReuse))
    )
      result.issues.push(
        "Check film reuse and enable film campaigns on " + order.id + ".",
      );
    if (order.filmRolls !== undefined) {
      const issue = filmRollIssue(
        site,
        routes.find((r) => r.id === order.routeId),
        order,
        options,
      );
      if (issue) result.issues.push(issue);
    }
    if (order.bookings !== undefined)
      result.issues.push(
        ...bookingIssues(
          order,
          choices.find((r) => r.id === order.routeId),
        ),
      );
  }
  if (
    [options.freezerSlots, options.thawSlots].some(
      (x) =>
        x !== undefined && (!Number.isInteger(x) || x < 1 || x > 1_000_000),
    ) ||
    (options.freezerOpening !== undefined &&
      (!Number.isInteger(options.freezerOpening) ||
        options.freezerOpening < 0 ||
        options.freezerOpening > 1_000_000))
  ) {
    result.issues.push("Check storage capacities and opening freezer stock.");
    return result;
  }
  for (const asset of site.assets) {
    if (asset.kind !== "freezer") continue;
    const capacity = roomCapacity(site, asset, options.freezerSlots);
    result.capacity[asset.id] = capacity;
    const opening = freezerOpening(asset, options);
    if (!opening) continue;
    if (opening > capacity)
      result.issues.push(asset.name + " · Opening stock exceeds capacity.");
    (result.opening ??= Object.create(null))[asset.id] = opening;
    result.peak[asset.id] = opening;
  }
  if (result.issues.length) return result;
  if (oversized) {
    result.issues.push(
      "Check your entries. The limit is " + MAX_BATCHES + " lots per week.",
    );
    return result;
  }
  const purchases = simulatedPurchases(site, plans, options);
  const { available: receipts, byInput } = purchases;
  const scheduleModels = compileProcesses(site, plan, choices);
  if (scheduleModels.issues.length) {
    result.issues.push(...scheduleModels.issues);
    return result;
  }
  const calendar = new WeekCalendar(
    site,
    options,
    result,
    plan.campaign,
    end,
    plan.campaigns,
  );
  const storage = calendar.storage;
  const { free, occupy, release } = storage;
  // A roll is in the slitter queue from release until cutting finishes,
  // even when it is on a truck, thawing or stopped on the machine.
  const infeed = handoffs(site).filter((a) => a.kind === "inbound");
  const inputs = new Map<WeekRoute, Asset>();
  const queues = new Map<string, Map<WeekItem, WeekLot>>();
  const demands: Demand[] = [];
  // A single result can release several batches when the test plan is per order.
  type PendingTest = (interrupted: boolean) => void;
  const tests = new Map<
    string,
    {
      pending: PendingTest[];
      complete: boolean;
    }
  >();
  const crewLab = site.assets.find((a) => a.kind === "lab");
  if (
    plans.some((p) =>
      p.orders.some(
        (o) =>
          !Number.isInteger(o.release) ||
          !Number.isInteger(o.due) ||
          o.release < 0 ||
          o.release >= WEEK ||
          o.due <= o.release ||
          o.due > 52 * WEEK,
      ),
    ) ||
    new Set(plan.orders.map((o) => o.id)).size !== plan.orders.length ||
    [options.vehicles, options.labSlots, options.vehicleSlots].some(
      (n) => !Number.isInteger(n) || n < 1 || n > 200,
    ) ||
    options.width <= 0 ||
    !Number.isFinite(options.width) ||
    options.crewBonus > 30 ||
    !Number.isInteger(options.crewBonus) ||
    options.crewBonus < 0 ||
    [options.labMinutes, options.returnMinutes, options.coldMinutes].some(
      (n) => !Number.isFinite(n) || n < 0,
    )
  ) {
    result.issues.push(
      "Check your entries. The limit is " +
        MAX_BATCHES +
        " lots. Capacities must be positive and time windows valid.",
    );
    return result;
  }
  const planner = site.planner
    ? new PlannerRuntime(calendar, site.planner, site)
    : undefined;
  const purchasing = startPurchasing(purchases, calendar);
  const materials = options.dynamicMaterials
    ? dynamicMaterials(purchases, calendar, purchasing)
    : undefined;
  const inventory = site.inventory?.length
    ? startInventory(
        site,
        calendar,
        purchases,
        scheduleModels.models,
        plan.orders,
        planner,
        materials,
        purchasing,
      )
    : undefined;
  if (site.inventory?.length && !inventory) {
    if (site.recipeVersion === 6) result.support = calendar.support.summary();
    return result;
  }
  purchasing?.automatic(planner);
  // Both decision points precede the pick for the operation being skipped.
  // With fixed purchases the same stock becomes free, but stays unassigned.
  const unreserve =
    materials?.release ??
    (inventory || purchasing
      ? releaseOnly(purchases, inventory?.picked)
      : undefined);
  if (!inventory && (scheduleModels.models.size || planner))
    calendar.processes = new WeekProcesses(
      site,
      calendar,
      scheduleModels.models,
    );
  function holdReason(run: WeekProcessRun) {
    const stage = run.itemId ?? run.stage;
    return (
      stage +
      " · " +
      (run.result.issues[0] ?? "Process held · Release step not reached")
    );
  }
  const deliveries: { order: WeekOrder; index: number; lot: WeekLot }[] = [];
  for (const order of plan.orders) {
    if (order.process?.stage === "delivery") {
      const model = site.workflows!.find(
        (m) => m.id === order.process!.modelId,
      )!;
      for (let index = 0; index < order.batches; index++) {
        const lot: WeekLot = {
          id: order.id + "-" + (index + 1),
          orderId: order.id,
          routeId: "",
          product: model.name,
          kg: 0,
          packs: "Delivery",
          units: [],
          items: [],
          area: 0,
          plannedArea: 0,
          usedKg: 0,
          status: "open",
          reason: "Delivery expected",
        };
        result.lots.push(lot);
        deliveries.push({ order, lot, index });
      }
      continue;
    }
    const base = choices.find((r) => r.id === order.routeId);
    const route = base && routeForOrder(base, order);
    if (base && !route) {
      result.issues.push(
        "Order " +
          order.id +
          (order.filmRolls
            ? " · Check the 1,000–2,500 m roll length, tape length, time for Production and resin for one pair. To split across two batches, enable matching resin batches and plan both batches."
            : " · Check lengths or resin quantity for one film pair."),
      );
      continue;
    }
    if (!route) {
      result.issues.push("Order " + order.id + " has no approved route.");
      continue;
    }
    const b = route.upper;
    const destination = isSale(route) ? route.shipping : route.upper.thaw;
    result.capacity[destination.id] = roomCapacity(
      site,
      destination,
      isSale(route) ? undefined : options.thawSlots,
    );
    if (!isSale(route) && (options.pickupHours || options.dynamicLogistics)) {
      result.capacity[route.dispatch.id] ??= roomCapacity(site, route.dispatch);
      if (route.dispatch.kind !== "freezer" && route.dispatch.place?.occupied)
        (result.opening ??= Object.create(null))[route.dispatch.id] =
          route.dispatch.place.occupied;
    }
    if (!isSale(route) && options.rollBuffers) {
      const input =
        matchingHandoff(site, infeed, route.slitter.id, route.rollMaterial) ??
        infeed.find(
          (a) =>
            !a.storage &&
            a.place?.machineId === route.slitter.id &&
            !a.place.materialId,
        );
      if (input) {
        inputs.set(route, input);
        storage.registerHandoff(input);
      }
    }
    if (sharedHandoff(b.outbound) || b.mixRecipe.filling)
      storage.registerHandoff(b.outbound);
    const processes = scheduleModels.models.get(order);
    let pairOffset = 0;
    for (let i = 0; i < order.batches; i++) {
      const demand = materialDemand(order, route, options, i, pairOffset);
      pairOffset += demand.pairs;
      const { lot } = demand;
      demands.push(demand);
      result.lots.push(lot);
      result.plannedArea += lot.plannedArea;
      result.plannedSaleKg += lot.plannedSaleKg ?? 0;
      if (lot.status === "blocked") continue;
      const need = (a: Asset) =>
        a === destination && palletSupply(order, route) ? 1 : lot.units.length;
      const small = [b.freezer, destination].find((a) => need(a) > free(a));
      const dispatchTooSmall =
        !isSale(route) &&
        (options.pickupHours || options.dynamicLogistics) &&
        demand.pairs * demand.rolls > free(route.dispatch);
      if (dispatchTooSmall && !isSale(route)) {
        lot.status = "blocked";
        lot.reason =
          route.dispatch.name +
          " needs " +
          demand.pairs * demand.rolls +
          " slots for this lot. " +
          free(route.dispatch) +
          " free.";
        continue;
      }
      const full = b.outbound.capacity <= (b.outbound.place?.occupied ?? 0);
      const checks = [
        { stage: "resin", machine: b.mixer, sample: b.sample },
        ...(isSale(route)
          ? []
          : (
              [
                ["film", route.upper.filmStep, route.upper.film],
                ["film", route.lower.filmStep, route.lower.film],
                ["tape", route.tapeStep, route.tape],
                ["slit", route.slitStep, route.slitter],
              ] as const
            ).map(([stage, step, machine]) => ({
              stage,
              sample:
                site.recipeVersion === 6
                  ? activeProductionSample(site, step)
                  : undefined,
              machine,
            }))),
      ] as const;
      const standard = checks.filter((check) => !processes?.has(check.stage));
      const missingLab =
        !crewLab &&
        standard.some((check) => site.recipeVersion !== 6 || check.sample);
      const insufficient =
        !options.sampleStaff &&
        standard.some(
          ({ sample, machine }) => (sample?.people ?? 0) > machine.crew,
        );
      if (small || full || missingLab || insufficient) {
        const reason = small
          ? small.name +
            " needs " +
            need(small) +
            (need(small) === 1 ? " slot" : " slots") +
            " for this lot. " +
            free(small) +
            " free."
          : full
            ? b.outbound.name + " is full."
            : missingLab
              ? "No lab available."
              : "Not enough staff to collect the sample.";
        const downstreamBlocked = standard.some(
          ({ stage, sample, machine }) =>
            (stage === "tape" || stage === "slit") &&
            ((!crewLab && (site.recipeVersion !== 6 || sample)) ||
              (!options.sampleStaff && (sample?.people ?? 0) > machine.crew)),
        );
        if (!isSale(route) && order.filmReuse?.beforeMix && !downstreamBlocked)
          demand.upstreamIssue = reason;
        else {
          lot.status = "blocked";
          lot.reason = reason;
        }
      }
    }
  }
  deliveries.sort((a, b) => a.order.priority - b.order.priority);
  for (const { order, lot, index } of deliveries) {
    calendar.at(order.release, () => {
      lot.start = calendar.now;
      lot.reason = "Delivery in progress";
      const delivery = scheduleModels.models.get(order)!.get("delivery")!;
      calendar.processes!.start(lot, delivery, index, (run) => {
        lot.end = calendar.now;
        lot.status = run.released ? "complete" : "blocked";
        lot.reason = run.released ? "Delivery completed" : holdReason(run);
      });
    });
  }
  const supportPlan = supportSettings(site);
  const creelLead = supportPlan.creel.lead;
  const log = calendar.log.bind(calendar);
  const pickupWaits = new Map<WeekLot, string>();
  const releaseWaits = new Map<
    WeekLot,
    { asset: string; label: string; since: number }
  >();
  const now = () => calendar.now;
  const filmPool = new FilmPool();
  const filmStock = new FilmStock();
  // A split pair has two release decisions but only one tape slot. An
  // early reservation stays frozen until the other lot can start its film.
  const splitPickups = new Map<
    string,
    { collect: (partnerAt: number) => number; abort: Call }
  >();
  const failedSplits = new Set<string>();
  const sequences = new Map<WeekOrder, FilmSequence>();
  function schedule({
    containerKg,
    filling,
    index,
    pairOffset,
    lot,
    order,
    route: r,
    upstreamIssue,
    layout,
    pairs,
    rolls,
    length,
    width,
  }: Demand) {
    const batchNumber = index + 1;
    const filmCount = layout?.films ?? 0;
    const splitSlot =
      layout?.extra && order.filmReuse?.beforeMix
        ? (layout.extra === "lower" ? order.id + "-" + index : lot.id) +
          "-T" +
          (layout.local + 1)
        : undefined;
    const campaign = order.filmCampaign;
    if (campaign && !sequences.has(order))
      sequences.set(order, new FilmSequence(campaign));
    const sequence = sequences.get(order);
    const stages = scheduleModels.models.get(order);
    const timings = trial?.routeId === r.id ? trial : undefined;
    const b = r.upper;
    const { mixer, freezer } = b;
    const destination = isSale(r) ? r.shipping : r.upper.thaw;
    const { priority } = order;
    const n = lot.units.length;
    const receipt = (step: string) => receipts.get(lot.id + "-" + step);
    const bookings = new Map<string, number>();
    const week = order.release - (order.release % WEEK);
    for (const booking of order.bookings ?? []) {
      if (booking.batch === index + 1)
        bookings.set(booking.step, (booking.filmWindow ?? booking.at) + week);
    }
    const films = Array.from(bookings).filter(
      ([step]) => step[0] === "O" || step[0] === "U",
    );
    // All film runs draw from one lot. A still unbooked run may need the
    // resin immediately, so only defer thawing when every run has a target.
    const resinTarget =
      !isSale(r) && films.length === filmCount
        ? Math.min(...films.map(([, at]) => at))
        : undefined;
    const outboundTravel = travelTime(
      options,
      freezer,
      destination,
      b.outboundMinutes,
    );
    const thawCapacity = palletSupply(order, r) ? free(destination) : undefined;
    const resinRequest = (at: number) =>
      isSale(r)
        ? 0
        : thawRequest(
            resinTarget === undefined
              ? at
              : at - (order.resinSupply?.advanceMinutes ?? 0),
            outboundTravel,
            travelTime(options, destination, r.upper.film, r.upper.feed),
            b.material,
            n,
            options,
            thawCapacity,
          );
    const thawAt = resinTarget === undefined ? 0 : resinRequest(resinTarget);
    const supply: WeekLot["supply"] =
      !isSale(r) && thawCapacity !== undefined
        ? {
            filmId: r.upper.film.id,
            target: resinTarget,
            planned: resinTarget === undefined ? undefined : thawAt,
          }
        : undefined;
    if (supply) lot.supply = supply;
    let draws = 0,
      filmOutputs = 0;
    let required = pairs * rolls;
    const reservations = new Map<string, Call>();
    const drawn = new Set<string>();
    const issued = new Set<string>();
    // A legacy whole-lot reservation ends when the final run takes its
    // material to the line. The line draws it later during coating.
    function issueToLine(id: string) {
      if (lot.mixCheck?.skipped || supply || issued.has(id)) return;
      issued.add(id);
      if (issued.size === filmCount) after(0, () => release(lot, destination));
    }
    function finishDraw(at = now()) {
      if (!lot.mixCheck?.skipped && ++draws === filmCount) {
        lot.lastDraw = at;
        if (result.remainders)
          recordRest(result.remainders, b.material, lot.kg - lot.usedKg, "kg");
      }
    }
    const sharedTests = new Set<string>();
    let coldArrival: Call | undefined;
    let awaitingLab: Call | undefined;
    const review = filling ? order.resinReview : undefined;
    function after(delay: number, call: Call) {
      calendar.at(now() + minutes(delay), () => {
        if (lot.status === "open") call();
      });
    }
    function failAt(
      at: number,
      reason: string,
      asset: Asset,
      held = false,
      itemId?: string,
    ) {
      if (lot.status !== "open") return;
      lot.status = held ? "blocked" : "expired";
      for (const cancel of reservations.values()) cancel();
      if (splitSlot) {
        failedSplits.add(splitSlot);
        splitPickups.get(splitSlot)?.abort();
      }
      lot.end = at;
      lot.reason = reason;
      if (lot.start === undefined)
        planner?.incident(
          [lot.id + "-mix"],
          "Batch held before mixing · " + reason,
        );
      if (
        lot.filling &&
        lot.batchEnd !== undefined &&
        lot.filling.lastPickup === undefined
      ) {
        // No modeled disposal or clearance of a stranded part batch.
        startMixerWait(calendar, lot, mixer.id, "Mixer held · " + reason);
      } else if (
        !lot.filling &&
        lot.batchEnd !== undefined &&
        lot.mixerFree === undefined
      ) {
        log(
          lot,
          mixer.id,
          "blocked",
          "Waiting for pickup · " + b.outbound.name,
          lot.batchEnd,
          at,
        );
        calendar.releaseMixer(mixer.id, lot);
        lot.mixerFree = at;
      }
      const inCustody =
        filling &&
        lot.batchEnd !== undefined &&
        (lot.labEnd === undefined ||
          lot.units.some((u) => u.frozen === undefined));
      asset = storage.cancel(lot, itemId, inCustody ? b : undefined) ?? asset;
      if (inCustody && held) {
        coldArrival = quarantineResin(calendar, b, lot, filling, review);
      }
      if (!held) {
        lot.expiredItemId = itemId;
        log(lot, asset.id, "loss", reason, at, at + 1, { itemId });
      }
      // A held roll can interrupt a standard per-order sample from the
      // same batch. Let the next eligible batch provide the missing sample.
      for (const key of sharedTests) {
        const test = tests.get(key)!;
        tests.delete(key);
        for (const callback of test.pending) callback(true);
      }
    }
    function issue(operation: string, at: number, next: Call) {
      materials?.lock(operation);
      if (!inventory) return next();
      inventory.gate(
        lot,
        operation,
        Math.max(at, order.release),
        next,
        (reason) => failAt(now(), reason, mixer, true),
        operation === lot.id + "-mix" ? mixer.id : undefined,
      );
    }
    function enqueue(task: Parameters<WeekCalendar["enqueue"]>[0]) {
      issue(task.itemId!, task.bookedAt ?? now(), () => calendar.enqueue(task));
    }
    function gate(
      stage: ProcessStage,
      approved: Call,
      item?: WeekItem,
      ordinal = index,
      onHold?: Call,
    ) {
      if (lot.status !== "open") return;
      const model = stages?.get(stage);
      if (!model) return approved();
      if (!item) lot.reason = "Waiting for " + stage + " approval";
      calendar.processes!.start(
        lot,
        model,
        ordinal,
        (run) => {
          if (run.released) approved();
          else if (onHold) onHold();
          else failAt(now(), holdReason(run), mixer, true);
        },
        item?.id,
        (block) => {
          // The gate belongs to a physical operation. Use that operation's
          // allocated bill of materials, including order-specific roll lengths.
          const operation = item?.workId ?? item?.id ?? lot.id + "-mix";
          if (model.binding.deliveryId) return {};
          const timing = { orderRelease: order.release, orderDue: order.due };
          if (!block.materialId)
            return { ...timing, lotQuantity: lot.kg, unit: "kg" };
          const materialId = block.materialId;
          const rows = purchases.reservations
            .get(operation)
            ?.filter((r) => r.materialId === materialId);
          return {
            ...timing,
            materialId,
            ...inventory?.read(operation, materialId),
            demand: rows?.length
              ? rows.reduce((sum, r) => sum + r.amount, 0)
              : operation === lot.id + "-mix"
                ? stages?.get("receiving")?.physicalDemand?.get(materialId)
                : undefined,
          };
        },
      );
    }

    function checkAge() {
      if (
        lot.status !== "open" ||
        lot.batchEnd === undefined ||
        (!isSale(r) && filmOutputs === filmCount)
      )
        return;
      const { at, unitId } = resinDeadline(lot, b.material);
      if (!Number.isFinite(at)) return;
      if (at <= now()) {
        const atFilm =
          lot.ready !== undefined ||
          lot.units.some((u) => u.id === unitId && u.atFilm !== undefined);
        failAt(
          now(),
          "Resin lot outtime exceeded",
          lot.units.some((u) => u.frozen === undefined)
            ? b.outbound
            : !atFilm || isSale(r)
              ? destination
              : r.upper.film,
          false,
          unitId,
        );
        return;
      }
      if (at !== lot.expires) {
        lot.expires = at;
        calendar.at(at, checkAge, true);
      }
    }
    // A material test releases all eligible rolls of this lot on this machine,
    // including rolls produced while the first result is still outstanding.
    const amounts = new Map<string, number>();
    function inspectionStage(item?: WeekItem) {
      return !item
        ? "resin"
        : item.kind === "upper" || item.kind === "lower"
          ? "film"
          : item.kind;
    }
    function qc(
      asset: Asset,
      step: Step,
      done: Call,
      item?: WeekItem,
      ordinal = index,
      independent?: { collected: Call; pack: Call; hold: Call },
    ) {
      const finish = () => {
        if (lot.status !== "open") return;
        if (item?.removedAt !== undefined) return;
        if (item) item.release = now();
        done();
      };
      const stage = inspectionStage(item);
      if (stages?.has(stage)) {
        // The linked process owns its sample steps and decision. Do not
        // duplicate the lab order or manufacture a sampling timestamp.
        independent?.pack();
        return gate(stage, finish, item, ordinal, independent?.hold);
      }
      if (independent)
        return inspect(
          asset,
          step,
          finish,
          item,
          item!.id,
          independent.collected,
        );
      const sample = activeProductionSample(site, step);
      if (!sample && site.recipeVersion === 6) return finish();
      const material = sampleMaterial(site, step);
      const check = material?.inspection;
      if (!check || check.frequency === "roll")
        return inspect(asset, step, finish, item);
      const key = JSON.stringify([
        asset.id,
        material.id,
        check.frequency === "order" ? order.id : lot.id,
      ]);
      let group = 0;
      if (byAmount(check.frequency) && check.interval) {
        const webWidth =
          !isSale(r) && item && (item.kind === "upper" || item.kind === "lower")
            ? r[item.kind].filmRecipe.web?.widthM
            : undefined;
        const amount = !item
          ? lot.kg
          : check.intervalUnit === "m²"
            ? item.area
            : check.intervalUnit === "m"
              ? item.area / (webWidth ?? width)
              : 1;
        group = Math.floor((amounts.get(key) ?? 0) / check.interval);
        amounts.set(key, (amounts.get(key) ?? 0) + amount);
      }
      const id = key + "-" + group;
      const test = tests.get(id);
      if (test?.complete) return finish();
      if (test) {
        test.pending.push((interrupted) => {
          if (interrupted && lot.status === "open")
            qc(asset, step, done, item, ordinal);
          else finish();
        });
        return;
      }
      if (check.frequency === "order") sharedTests.add(id);
      const pending: PendingTest[] = [finish];
      const entry = { complete: false, pending };
      tests.set(id, entry);
      inspect(
        asset,
        step,
        () => {
          entry.complete = true;
          sharedTests.delete(id);
          for (const callback of pending) callback(false);
          pending.length = 0;
        },
        item,
        id,
      );
    }
    function inspect(
      asset: Asset,
      step: Step,
      done: Call,
      item?: WeekItem,
      sampleId = item?.id ?? lot.id,
      collected?: Call,
    ) {
      const { sample, delay } = sampleAt(
        site,
        b.product.id,
        step,
        timings?.samples.get(step.id) ?? activeProductionSample(site, step),
        sampleId,
      );
      const matchedLab = sample?.labId
        ? site.assets.find((a) => a.id === sample.labId && a.kind === "lab")
        : (b.lab ?? crewLab);
      if (!matchedLab) {
        lot.reason = "Destination lab missing";
        return;
      }
      const lab = matchedLab;
      const staffed = !!sample && options.sampleStaff;
      if (staffed) {
        calendar.sample({
          lot,
          asset,
          people: sample.people,
          ...(collected ? { rollHandling: true as const } : {}),
          left: minutes(sample.sampling),
          itemId: item?.id,
          done: forward,
        });
      } else forward();
      function forward() {
        if (sample) {
          const t = now() + (staffed ? 0 : minutes(sample.sampling));
          if (collected) after(t - now(), collected);
          if (!staffed)
            log(lot, asset.id, "sample", "Prepare sample", now(), t, {
              itemId: item?.id,
            });
          log(
            lot,
            asset.id,
            "sample",
            "Sample to " +
              lab.name +
              (delay ? " · Failed dispatch +" + delay + " min" : ""),
            t,
            t + minutes(sample.transport),
            { from: asset.id, to: lab.id, itemId: item?.id },
          );
          log(
            lot,
            asset.id,
            "sample",
            "Notification · " + sample.channel,
            t,
            t + minutes(sample.notification),
            { itemId: item?.id },
          );
        }
        after(
          sample
            ? (staffed ? 0 : sample.sampling) +
                Math.max(sample.transport, sample.notification) +
                sample.scheduling
            : 0,
          () => {
            calendar.inspect(
              lot,
              lab,
              sample?.measurement ?? options.labMinutes,
              "Test · " + asset.name,
              () => after(sample?.feedback ?? 0, done),
              sample?.labWork,
              inspectionStage(item),
              item?.id,
            );
          },
        );
      }
    }
    function item(
      kind: WeekItem["kind"],
      id: string,
      asset: Asset,
      material: Material,
      parents: string[],
      area: number,
      physical?: WeekItem[],
      consume = true,
    ) {
      const row: WeekItem = {
        kind,
        id,
        parents,
        assetId: asset.id,
        at: now(),
        area,
        expires: rollDeadline(lot, material, parents, now(), physical, consume),
      };
      lot.items.push(row);
      expire(row);
      return row;
    }
    // The upper film owns the tape order, including any loss of a bottom
    // film supplied by another batch. Already wound outputs keep their own
    // expiry clocks and must not be subtracted twice.
    function losePair(route: WeekRoute, expired: WeekItem, inputs: FilmPair) {
      const tapeId = inputs[0].slot;
      const run = lot.tapeRuns?.find((t) => t.id === tapeId);
      const bundles = rolls - (run?.wound.length ?? 0);
      if (!bundles || stopped(lot, tapeId)) return;
      for (const i of inputs) {
        i.row.removedAt = now();
        if (i.returned && i.returned.row.consumed === undefined)
          i.returned.row.removedAt = now();
      }
      if (options.isolateExpiredRolls) {
        (lot.rollLosses ??= []).push({
          at: now(),
          ids: [...inputs.map((i) => i.row.id), tapeId],
          itemId: expired.id,
          bundles,
          area: bundles * length * width,
        });
        required -= bundles;
      }
      if (!options.isolateExpiredRolls || !required)
        failAt(now(), "Outtime · " + expired.id, route.tape, false, expired.id);
      else {
        storage.isolate(lot, route.dispatch, required, inputs[0].row);
        log(
          lot,
          route.tape.id,
          "loss",
          "Isolated · " + expired.id,
          now(),
          now() + 1,
          { itemId: expired.id },
        );
        tryShip(route);
      }
      for (const input of inputs) input.consumed();
    }
    function expire(row: WeekItem) {
      const deadline = row.expires;
      if (!Number.isFinite(deadline)) return;
      calendar.at(
        Math.max(now(), deadline),
        () => {
          if (!runningClock(row, deadline)) return;
          const claimed = filmPool.claims.get(row);
          if (claimed) return claimed[0].lost(row, claimed);
          if (lot.status !== "open") return;
          const asset = site.assets.find((a) => a.id === row.assetId) ?? mixer;
          if (options.isolateExpiredRolls && !isSale(r)) {
            // Until matched, a bottom film in the shared pool doesn't own a
            // tape order. Its original top may already use a different roll.
            const id = row.id.replace(/-R$/, "");
            const paired = reservations.has(id);
            if (campaign?.crossBatch && !paired && row.kind === "lower") {
              row.removedAt = now();
              storage.isolate(lot, r.dispatch, required, row);
              log(
                lot,
                asset.id,
                "loss",
                "Isolated · " + row.id,
                now(),
                now() + 1,
                { itemId: row.id },
              );
              if (!pairs)
                failAt(now(), "Outtime · " + row.id, asset, false, row.id);
              else settleFilms(r);
              return;
            }
            const { partner, bundles } = isolate(
              lot,
              id === row.id ? row : { ...row, id },
              now(),
              rolls,
              length * width,
              campaign?.crossBatch && !paired,
            );
            if (paired) {
              for (const filmId of [id, partner])
                if (filmId) {
                  reservations.get(filmId)?.();
                  const prefix = lot.items.find((i) => i.id === filmId + "-R");
                  if (prefix) prefix.removedAt = now();
                }
            }
            required -= bundles;
            if (required > 0) {
              // A prefix can expire before its own fresh film or its
              // partner has wound. Settle each cancelled coating once.
              for (const missing of [id, partner]) {
                if (!missing || lot.items.some((i) => i.id === missing))
                  continue;
                const planned = lot.filmRuns?.find((f) => f.id === missing);
                if (!planned || planned.demandKg === 0) continue;
                filmOutputs++;
                issueToLine(missing);
                if (!drawn.has(missing)) finishDraw();
              }
              queues.get(r.slitter.id)?.delete(row);
              const at =
                storage.isolate(lot, r.dispatch, required, row) ?? asset;
              log(
                lot,
                at.id,
                "loss",
                "Isolated · " + row.id,
                now(),
                now() + 1,
                { itemId: row.id },
              );
              tryShip(r);
              return;
            }
          }
          failAt(now(), "Outtime · " + row.id, asset, false, row.id);
        },
        true,
      );
    }
    const flow = rollFlow(
      calendar,
      storage,
      lot,
      freezer,
      destination,
      after,
      expire,
    );
    function handover(asset: Asset, done: Call) {
      lot.shipReady = now();
      lot.pickupAt = collectionTime(now(), order.due, options);
      if (lot.pickupAt > now()) {
        lot.reason = "Ready · Awaiting customer pickup";
        pickupWaits.set(lot, asset.id);
      }
      after(lot.pickupAt - now(), done);
    }
    const finished: WeekItem[] = [];
    const survivors = () =>
      finished.filter((row) => row.removedAt === undefined);
    let coldShipment: ReturnType<typeof storage.shipment> | undefined;
    let shipping = false;
    let checkStaged: Call | undefined;
    const dispatchTimes = (route: WeekRoute): [number, number] => [
      travelTime(options, freezer, route.dispatch, route.dispatchMove),
      travelTime(options, route.slitter, route.dispatch, route.dispatchMove),
    ];
    function allInputsSettled() {
      return (
        filmOutputs >= filmCount &&
        // A donor can finish its own tape while a borrowed roll is
        // still reserved in cold storage. It joins lot.items at pickup.
        !lot.filmRuns?.some(
          ({ reuse }) =>
            reuse?.reserved !== undefined && reuse.picked === undefined,
        ) &&
        lot.items.every(
          (i) =>
            (i.kind !== "upper" && i.kind !== "lower") ||
            i.consumed !== undefined ||
            i.removedAt !== undefined,
        )
      );
    }
    function settleFilms(route: WeekRoute) {
      if (lot.status !== "open" || !allInputsSettled()) return;
      if (pairs === 0) {
        const removed = lot.items.find((i) => i.removedAt !== undefined);
        if (removed) {
          lot.status = "expired";
          lot.end = now();
          lot.expiredItemId = removed.id;
          lot.reason = "Outtime during film supply · " + removed.id;
        } else {
          lot.status = "complete";
          lot.end = now();
          lot.reason = "Film supplied to another resin batch";
        }
      } else tryShip(route);
    }
    function tryShip(route: WeekRoute) {
      if (
        (campaign?.crossBatch || route.tapeRecipe.changeoverScrapM) &&
        !allInputsSettled()
      )
        return;
      if (lot.status !== "open" || !required) return;
      if (shipping) return checkStaged?.();
      if (survivors().length !== required) return;
      shipping = true;
      const { dispatch } = route;
      let dockKey: WeekItem | undefined;
      const complete = () => {
        const delivered = survivors();
        if (!delivered.length || delivered.length !== required) return;
        lot.end = now();
        if (lot.rollLosses?.length) {
          lot.status = "partial";
          lot.handedOverArea = delivered.reduce((n, row) => n + row.area, 0);
          lot.handedOverLength = delivered.length * length;
          lot.reason =
            "Partial handover · " +
            delivered.length +
            " of " +
            pairs * rolls +
            " bundles";
        } else {
          lot.status = "complete";
          lot.reason =
            options.pickupHours || options.dynamicLogistics
              ? "Slit tapes handed over"
              : stages?.has("shipping")
                ? "Slit tapes approved for shipment"
                : "All slit tapes released";
        }
        for (const row of delivered) {
          row.consumed = now();
          if (dispatch.kind === "freezer") release(lot, dispatch, row);
        }
        if (dispatch.kind !== "freezer") release(lot, dispatch, dockKey);
      };
      gate("shipping", () => {
        if (!options.pickupHours && !options.dynamicLogistics)
          return complete();
        if (dispatch.kind === "freezer") return handover(dispatch, complete);
        const goods = survivors();
        const coldUnits = goods.filter(
          (row) => row.frozen !== undefined,
        ).length;
        dockKey = goods[0];
        lot.reason = "Finished goods · Awaiting dispatch";
        bookShipment(
          calendar,
          storage,
          {
            lot,
            dock: dispatch,
            due: order.due,
            travel: dispatchTimes(route),
            cold: coldUnits,
            warm: goods.length - coldUnits,
            item: dockKey,
            remaining: () => required,
          },
          (window) => {
            checkStaged = () => {
              if (
                lot.shipReady === undefined &&
                survivors().every((row) => row.available !== undefined)
              )
                handover(dispatch, complete);
            };
            const size = options.dynamicLogistics ? options.vehicleSlots : 1;
            for (const cold of [true, false]) {
              const group = survivors().filter(
                (row) => (row.frozen !== undefined) === cold,
              );
              for (let i = 0; i < group.length; i += size) {
                const rows = group.slice(i, i + size);
                flow.move(
                  cold ? freezer : route.slitter,
                  dispatch,
                  rows[0],
                  route.dispatchMove,
                  () => {
                    for (const row of rows)
                      if (row.removedAt === undefined) row.available = now();
                    checkStaged?.();
                  },
                  () => {
                    if (cold)
                      for (const row of rows)
                        if (row.removedAt === undefined) flow.take(row);
                  },
                  rows.length,
                  rows,
                  window,
                );
              }
            }
          },
        );
      });
    }
    function finishLot(route: WeekRoute, bundle: WeekItem) {
      const { dispatch, dispatchMove } = route;
      const ready = () => {
        if (bundle.removedAt !== undefined) return;
        finished.push(bundle);
        tryShip(route);
      };
      if (
        dispatch.kind === "freezer" &&
        (options.pickupHours || options.dynamicLogistics)
      ) {
        coldShipment ??= storage.shipment(lot, dispatch, required);
        coldShipment(bundle, () =>
          flow.move(route.slitter, dispatch, bundle, dispatchMove, () => {
            if (bundle.removedAt !== undefined) return;
            bundle.frozen = now();
            ready();
          }),
        );
      } else if (options.pickupHours) {
        flow.freeze(route.slitter, bundle, dispatchMove, ready);
        // Keep a direct path for bundles still waiting on a freezer slot.
        const stageAt = stagingTime(
          now(),
          order.due,
          dispatchTimes(route),
          required,
          options,
        );
        after(stageAt - now(), () => {
          if (storage.withdraw(lot, freezer, bundle)) ready();
        });
      } else ready();
    }
    function sendRoll(route: WeekRoute, mother: WeekItem, ordinal: number) {
      const { tape, slitter } = route;
      const travel = timings?.transfer.tape ?? route.rollMove;
      let target = bookings.get(mother.id.slice(lot.id.length + 1) + "-S") ?? 0;
      const inbound = options.rollBuffers ? inputs.get(route) : undefined;
      if (options.rollBuffers) {
        const queue = queues.get(slitter.id) ?? new Map<WeekItem, WeekLot>();
        queues.set(slitter.id, queue);
        for (const [row, owner] of queue)
          if (owner.status !== "open") queue.delete(row);
        const run =
          minutes(
            timings?.work.slit ??
              route.slitRecipe.phases.reduce((n, p) => n + p.minutes, 0),
          ) + slitterDelay(options);
        const arrival = now() + travelTime(options, tape, slitter, travel);
        // A submitted job is already waiting for the slitter. Pull from
        // cold stock based on the work still ahead, not a fixed extra week.
        // The next roll may wait at the machine while a predecessor is
        // being cut. Spill to the freezer when every infeed position is taken.
        if (inbound ? free(inbound) < 1 : queue.size > 0)
          target = Math.max(target, arrival + Math.max(1, queue.size) * run);
        else target = Math.max(target, arrival);
        if (
          options.outageAsset === slitter.id &&
          target >= options.outageStart!
        )
          target = Math.max(
            target,
            options.outageStart! + options.outageMinutes!,
          );
        if (!options.production24 && calendar.weekend(target))
          target = target - (target % WEEK) + SUN22;
        queue.set(mother, lot);
      }
      flow.supply(
        tape,
        slitter,
        route.slitRecipe,
        mother,
        route.rollMaterial,
        travel,
        target,
        () => cut(route, mother, ordinal),
        inbound,
      );
    }
    function cut(r: WeekRoute, mother: WeekItem, ordinal: number) {
      const { slitter } = r;
      const id = mother.id + "-S";
      let trim: NonNullable<WeekLot["fixedScrap"]>[number] | undefined;
      enqueue({
        lot,
        priority,
        machine: slitter,
        bookedAt: bookings.get(id.slice(lot.id.length + 1)),
        receipt: receipt(id.slice(lot.id.length + 1)),
        recipe: r.slitRecipe,
        runMinutes: timings?.work["slit"],
        resin: r.resin,
        itemId: id,
        label: "Slit Tapes",
        begin: () => {
          if (scrapMetres(r.slitRecipe)) {
            trim = {
              operation: id,
              machineId: slitter.id,
              unit: "m",
              startup: r.slitRecipe.startupScrapM ?? 0,
              changeover: 0,
            };
            (lot.fixedScrap ??= []).push(trim);
          }
          const inbound = inputs.get(r);
          if (options.rollBuffers && inbound)
            after(0, () => release(lot, inbound, mother));
        },
        done: () => {
          if (trim) trim.changeover = r.slitRecipe.changeoverScrapM ?? 0;
          queues.get(slitter.id)?.delete(mother);
          const bundle = item(
            "slit",
            id,
            slitter,
            r.slitMaterial,
            [mother.id],
            length * width,
          );
          qc(
            slitter,
            r.slitStep,
            () => {
              lot.area += bundle.area;
              lot.lengthM = (lot.lengthM ?? 0) + length;
              finishLot(r, bundle);
            },
            bundle,
            ordinal,
          );
        },
      });
    }
    function impregnate(
      r: WeekRoute,
      index: number,
      parents: string[],
      delivery: TapeSupply,
      physical?: FilmPair,
    ) {
      const { tape } = r;
      const id = lot.id + "-T" + index;
      const run = physical
        ? tapeBalance(physical, delivery.fibreAt!)
        : scrapMetres(r.tapeRecipe)
          ? tapeRecipeBalance(
              r,
              id,
              parents,
              Math.max(delivery.top!.at, delivery.bottom!.at),
              delivery.fibreAt!,
            )
          : undefined;
      // The final good roll can be inspected while the line still consumes
      // the trailing web. Keep both inputs reserved through that last draw.
      const tail = !!run?.changeoverTargetM;
      function recordSurplus() {
        if (physical || !result.remainders) return;
        for (const [part, material] of [
          [r.upper, r.upperMaterial],
          [r.lower, r.lowerMaterial],
        ] as const) {
          const web = part.filmRecipe.web;
          const used = r.tapeRecipe.inputs.find(
            (i) => i.materialId === material.id,
          )?.amount;
          if (web && used !== undefined)
            recordRest(
              result.remainders,
              material,
              web.lengthM * web.rolls - used,
              "m",
            );
        }
      }
      function settle(j: number, at: number) {
        if (physical && run) {
          for (const input of physical) {
            const use = input.returned?.use;
            if (use && j === use.rolls)
              returnFilm(calendar, filmStock, input, run, input.returned);
            if (j === rolls && !use?.replacesFilm) {
              input.row.consumed = at;
              returnFilm(calendar, filmStock, input, run);
            }
          }
          if (j === rolls) for (const input of physical) input.consumed();
        } else if (run && j === rolls) {
          recordSurplus();
          for (const row of lot.items)
            if (parents.includes(row.id)) row.consumed = at;
        }
        if (tail && j === rolls) tryShip(r);
      }
      if (run) (lot.tapeRuns ??= []).push(run);
      function wound(j: number, at: number) {
        if (lot.status !== "open" || stopped(lot, id)) return;
        const ordinal = (pairOffset + index - 1) * rolls + j - 1;
        const sources = physical?.map(({ row, returned }) =>
          returned && j <= returned.use.rolls ? returned.row : row,
        );
        const mother = item(
          "tape",
          id + "." + j,
          tape,
          r.rollMaterial,
          sources?.map((row) => row.id) ?? parents,
          (length + scrapMetres(r.slitRecipe)) * width,
          sources,
          !run || (!tail && j === rolls),
        );
        mother.workId = id;
        run?.wound.push(at);
        if (!tail || j < rolls) settle(j, at);
        qc(
          tape,
          r.tapeStep,
          () => sendRoll(r, mother, ordinal),
          mother,
          ordinal,
        );
      }
      calendar.enqueue({
        lot,
        priority,
        machine: tape,
        bookedAt: bookings.get("T" + index),
        receipt: receipt("T" + index),
        recipe: r.tapeRecipe,
        runMinutes: timings?.work["tape"],
        resin: r.resin,
        label: "Impregnate",
        itemId: id,
        ...(run
          ? {
              tapeRun: {
                run,
                changeMinutes: campaign?.rollChangeMinutes ?? 0,
                returns: physical?.map((i) => i.returned?.use),
                wound,
                ...(tail && {
                  tailComplete: (at: number) => settle(rolls, at),
                }),
              },
            }
          : {}),
        working: () => {
          delivery.working = now();
        },
        begin: () => {
          delivery.started = now();
          if (run) run.started = now();
          if (!run) recordSurplus();
        },
        done: () => {
          delivery.finished = now();
          if (run) run.finished = now();
          else for (let j = 1; j <= rolls; j++) wound(j, now());
        },
      });
    }
    const otherBooking = (delta: number, step: string) => {
      const batch = batchNumber + delta;
      const booking = order.bookings?.find(
        (b) => b.batch === batch && b.step === step,
      );
      return booking ? (booking.filmWindow ?? booking.at) + week : undefined;
    };
    const filmRequests = () =>
      Array.from(
        { length: layout!.local + Number(!!layout!.extra) },
        (_, i) => {
          const index = i + 1;
          const only = index > layout!.local ? layout!.extra : undefined;
          const donor = only === "lower";
          const slot =
            (donor ? order.id + "-" + (batchNumber - 1) : lot.id) +
            "-T" +
            index;
          const target = donor
            ? otherBooking(-1, "T" + index)
            : bookings.get("T" + index);
          let cutAt: number | undefined;
          if (order.filmReuse?.beforeMix && !options.rollBuffers) {
            for (let j = 1; j <= rolls; j++) {
              const step = "T" + index + "." + j + "-S";
              const cut = donor ? otherBooking(-1, step) : bookings.get(step);
              if (cut !== undefined) cutAt = Math.max(cutAt ?? 0, cut);
            }
          }
          return { index, only, donor, slot, target, cutAt };
        },
      );
    // A booked creel is an independent supplier. Even if resin or film
    // production slips, allocation starts at the booked call-off time.
    // The upper film owns this gate, including cross-batch lower films.
    const gates = new Map<string, { delivery: TapeSupply; notify?: Call }>();
    function supplyGate(route: WeekRoute, slot: string, target?: number) {
      const current = gates.get(slot);
      if (current) return current;
      const delivery: TapeSupply = {
        id: slot,
        machineId: route.tape.id,
        target,
        release: order.release,
      };
      (lot.tapeSupply ??= []).push(delivery);
      const gate: { delivery: TapeSupply; notify?: Call } = { delivery };
      gates.set(slot, gate);
      const plannedPrep =
        supportPlan.enabled && supportPlan.creel.enabled && target !== undefined
          ? Math.max(order.release, target - creelLead)
          : now();
      // A film hold can cancel one pair while its siblings keep the lot
      // open. Recheck after inbound and inventory waits, before allocation.
      const cancelled = () =>
        delivery.hold || stopped(lot, slot) || lot.status !== "open";
      const request = () => {
        if (cancelled()) return;
        delivery.requested = now();
        materials?.lock(slot);
        const fibre = fibreId(route.tapeRecipe);
        const inbound = fibre ? byInput.get(slot)?.get(fibre) : undefined;
        const at = Math.max(now(), inbound ?? 0);
        const from = now();
        const prepare = () => {
          if (cancelled()) return;
          issue(slot, at, () => {
            if (cancelled()) return;
            // Unbooked stock may already be prepared within the configured
            // lead. A known booking or physical issue sets a hard lower bound.
            const earliest =
              target !== undefined || inventory?.uses(slot)
                ? now()
                : Math.max(order.release, inbound ?? 0);
            calendar.support.whenTapeReady(
              route.tapeRecipe,
              lot,
              route.tape,
              b.product,
              earliest,
              slot,
            )(() => {
              delivery.fibreAt = now();
              gate.notify?.();
            });
          });
        };
        if (at <= from) return prepare();
        const name =
          site.materials?.find((m) => m.id === fibre)?.name ?? "Fibre";
        calendar.at(Math.min(at, end), () =>
          log(
            lot,
            route.tape.id,
            "wait",
            "Inbound · " + name,
            from,
            Math.min(lot.end ?? end, at),
            { itemId: slot },
          ),
        );
        after(at - from, prepare);
      };
      if (plannedPrep > now()) after(plannedPrep - now(), request);
      else request();
      return gate;
    }
    if (!isSale(r) && supportPlan.enabled && supportPlan.creel.enabled)
      for (const req of filmRequests())
        if (!req.donor && req.target !== undefined)
          supplyGate(r, req.slot, req.target);

    function startFilms(
      r: WeekRoute,
      cover?: ReturnType<typeof checkBeforeMix>,
    ) {
      lot.reason = cover ? "Retrieving returned film" : "Film orders ready";
      for (const request of filmRequests())
        makePair(r, request, cover?.pairs[request.index - 1]);
    }
    function makePair(
      r: WeekRoute,
      {
        index,
        only,
        donor,
        slot,
        target,
        cutAt,
      }: ReturnType<typeof filmRequests>[number],
      reserved?: ReturnType<FilmStock["plan"]>,
    ) {
      let readyCount = 0;
      const { tape } = r;
      const { film } = r.upper;
      const fibre = fibreId(r.tapeRecipe);
      const fibreAt = fibre ? byInput.get(slot)?.get(fibre) : undefined;
      let physicalPair: FilmPair | undefined;
      const gate = donor ? undefined : supplyGate(r, slot, target);
      const delivery = gate?.delivery;
      const plannedPrep =
        supportPlan.enabled && supportPlan.creel.enabled && target !== undefined
          ? target - creelLead
          : now();
      let started = false;
      const startTape = () => {
        if (
          started ||
          readyCount !== 2 ||
          delivery?.fibreAt === undefined ||
          stopped(lot, slot) ||
          lot.status !== "open"
        )
          return;
        started = true;
        impregnate(
          r,
          index,
          [delivery.top!.id, delivery.bottom!.id],
          delivery,
          physicalPair,
        );
      };
      if (gate) gate.notify = startTape;
      const demandAt =
        fibreAt === undefined ? target : Math.max(target ?? 0, fibreAt);
      const choices =
        reserved ??
        filmStock.plan(
          calendar,
          order,
          r,
          slot,
          demandAt,
          only,
          undefined,
          cutAt,
        );
      const selected = Object.values(choices).filter(
        (c) => c.use.reserved !== undefined,
      );
      const pinned = selected.length > 0;
      // Do not thaw the faster film an entire conditioning cycle early.
      const partner = only ? splitPickups.get(slot) : undefined;
      const earliest = Math.max(
        demandAt ?? 0,
        ...selected.map((c) => c.arrival),
      );
      const together = partner ? partner.collect(earliest) : earliest;
      if (partner) splitPickups.delete(slot);
      for (const stage of ["upper", "lower"] as const) {
        if (only && only !== stage) continue;
        const part = r[stage];
        const material = stage === "upper" ? r.upperMaterial : r.lowerMaterial;
        const id = lot.id + (stage === "upper" ? "-O" : "-U") + index;
        const run: FilmRun = {
          id,
          stage,
          demandKg: part.demand,
          usedKg: 0,
          inputs: filmInputs(part),
          draws: [],
          setupMinutes: 0,
          cleanMinutes: 0,
          coatingMinutes: 0,
          changeMinutes: 0,
          changes: 0,
        };
        const policy = order.filmRolls;
        if (policy)
          run.roll = {
            lengthM: part.filmRecipe.web!.lengthM,
            crateKg: containerKg,
          };
        (lot.filmRuns ??= []).push(run);
        const choice = choices[stage];
        if (choice) run.reuse = choice.use;
        let returned: FilmFeed | undefined;
        let freshReady = false;
        function ready() {
          freshReady = true;
          offer();
        }
        const exchangeable =
          !!campaign?.crossBatch && !pinned && !(only && order.filmReuse);
        function offer() {
          if (lot.status !== "open" || stopped(lot, id)) return;
          if (
            returned &&
            (returned.use.arrived === undefined ||
              (!returned.use.replacesFilm && !freshReady))
          )
            return;
          if (campaign) {
            const row = lot.items.find((i) => i.id === id)!;
            if (delivery && (stage === "upper" || !exchangeable))
              delivery[stage === "upper" ? "top" : "bottom"] = filmReady(
                row,
                returned?.row,
              );
            filmPool.offer({
              route: r,
              lot,
              run,
              row,
              slot,
              returned,
              allowExchange: exchangeable,
              consumed: () => settleFilms(r),
              lost: (expired, inputs) => losePair(r, expired, inputs),
              accept: (inputs) => {
                physicalPair = inputs;
                delivery!.top = filmReady(
                  inputs[0].row,
                  inputs[0].returned?.row,
                );
                delivery!.bottom = filmReady(
                  inputs[1].row,
                  inputs[1].returned?.row,
                );
                readyCount = 2;
                bothReady();
              },
            });
          } else {
            delivery![stage === "upper" ? "top" : "bottom"] = filmReady(
              lot.items.find((item) => item.id === id)!,
            );
            readyCount++;
            bothReady();
          }
        }
        function bothReady() {
          // Both films may expire while waiting for the scheduled
          // preparation window, before the tape job is enqueued.
          if (
            readyCount === 2 &&
            delivery?.fibreAt === undefined &&
            target !== undefined &&
            plannedPrep > now()
          ) {
            const from = now();
            calendar.at(Math.min(plannedPrep, end), () =>
              log(
                lot,
                tape.id,
                "wait",
                "Planned start · " + tape.name + " · Creel preparation",
                from,
                Math.min(lot.end ?? end, plannedPrep),
                { plannedAt: target, itemId: lot.id + "-T" + index },
              ),
            );
          }
          startTape();
        }
        if (pinned) reservations.set(id, () => {});
        if (choice && choice.use.reserved !== undefined) {
          const collect = (at: number) => {
            const { feed, cancel } = retrieveFilm(
              calendar,
              filmStock,
              choice,
              r,
              lot,
              run,
              at,
              expire,
              offer,
            );
            returned = feed;
            reservations.set(id, cancel);
          };
          if (only && reserved && !partner) {
            splitPickups.set(slot, {
              abort: () =>
                failAt(
                  now(),
                  "Partner batch unavailable · " + slot,
                  tape,
                  true,
                ),
              collect: (partnerAt) => {
                const { arrival } = retrievalEstimate(
                  calendar,
                  freezer,
                  r.upper.thaw,
                  tape,
                  material,
                  r.filmMove,
                  choice.stock.row.frozen!,
                );
                const at = Math.max(arrival, partnerAt, demandAt ?? 0);
                collect(at);
                return at;
              },
            });
            reservations.set(id, () => {
              splitPickups.delete(slot);
              filmStock.cancel(choice);
            });
          } else collect(together);
          if (choice.use.replacesFilm) {
            if (!lot.mixCheck?.skipped && (materials || purchasing))
              unreserve?.(new Set([id]));
            // Close the reserved film operation without staging paper,
            // consuming resin, or requesting another production sample.
            run.demandKg = 0;
            run.inputs = [];
            run.roll!.lengthM = choice.use.metres;
            filmOutputs++;
            issueToLine(id);
            drawn.add(id);
            finishDraw();
            continue;
          }
        }
        if (scrapMetres(part.filmRecipe)) {
          const web = part.filmRecipe.web!;
          run.webDraw = {
            netTargetM: web.lengthM * web.rolls,
            startupTargetM: part.filmRecipe.startupScrapM ?? 0,
            changeoverTargetM: part.filmRecipe.changeoverScrapM ?? 0,
            goodM: 0,
            startupM: 0,
            changeoverM: 0,
          };
        }
        // Winding frees the roll for sampling even while the machine is
        // completing its recipe. Classic orders hand it off at cycle end.
        function wound() {
          if (lot.status !== "open" || stopped(lot, id)) return;
          const parents = [...new Set(run.draws.map((d) => d.unitId))];
          filmOutputs++;
          const roll = item(
            stage,
            id,
            film,
            material,
            parents,
            part.filmRecipe.web
              ? part.filmRecipe.web.lengthM *
                  part.filmRecipe.web.rolls *
                  part.filmRecipe.web.widthM
              : length * rolls * width,
          );

          const ordinal =
            (pairOffset + index - 1) * 2 + (stage === "upper" ? 0 : 1);
          // Both films and this pair's fibre are required at the tape line.
          // Bound the transfer by known dates only, never a future QC result.
          const partnerAt = only
            ? otherBooking(donor ? -1 : 1, (donor ? "O" : "U") + index)
            : bookings.get((stage === "upper" ? "U" : "O") + index);
          const handoverAt =
            policy &&
            (partnerAt !== undefined ||
              fibreAt !== undefined ||
              pinned ||
              partner)
              ? Math.max(
                  target ?? 0,
                  partnerAt ?? 0,
                  fibreAt ?? 0,
                  pinned || partner ? together : 0,
                )
              : target;
          const transfer = (arrived: Call) =>
            flow.supply(
              film,
              tape,
              r.tapeRecipe,
              roll,
              material,
              timings?.transfer[stage] ?? r.filmMove,
              handoverAt,
              arrived,
              undefined,
              policy && run.roll
                ? { roll: run.roll, directMinutes: policy.directMinutes }
                : undefined,
            );
          const record = run.roll;
          if (!record || !policy)
            return qc(
              film,
              part.filmStep,
              () => transfer(ready),
              roll,
              ordinal,
            );
          record.wound = now();
          const { check, pack } = handOverFilm(
            calendar,
            lot,
            film,
            roll,
            record,
            policy,
            transfer,
            ready,
          );
          qc(film, part.filmStep, check, roll, ordinal, {
            pack,
            collected: () => {
              if (roll.removedAt !== undefined) return;
              record.sampled = now();
              pack();
            },
            hold: () => {
              if (roll.removedAt !== undefined) return;
              record.heldAt = now();
              if (
                delivery &&
                (stage === "upper" || !exchangeable) &&
                !delivery.hold
              )
                delivery.hold = { at: now(), id, side: stage };
            },
          });
        }
        enqueue({
          lot,
          priority,
          machine: film,
          ...(sequence && policy
            ? {
                sequenceJob: {
                  sequence,
                  run,
                  tape,
                  tapeRecipe: r.tapeRecipe,
                  target,
                  allowance: nominalHandover(
                    part.filmRecipe,
                    policy,
                    travelTime(
                      options,
                      film,
                      tape,
                      timings?.transfer[stage] ?? r.filmMove,
                    ),
                    stages?.has("film")
                      ? undefined
                      : (timings?.samples.get(part.filmStep.id) ??
                          activeProductionSample(site, part.filmStep)),
                  ),
                },
              }
            : {}),
          stageInputs: (next) =>
            stageFilmInputs(
              calendar,
              lot,
              run,
              part,
              order.filmTrial?.stagingMinutes ?? 0,
              next,
            ),
          coating: {
            fixedRate: !!policy?.dailyM,
            run,
            horizon: end,
            containerKg,
            changeMinutes: order.filmTrial?.changeMinutes ?? 0,
            finish: (at) => {
              if (options.isolateExpiredRolls) drawn.add(id);
              finishDraw(at);
              if (policy) calendar.at(at, wound);
            },
          },
          bookedAt: bookings.get(id.slice(lot.id.length + 1)),
          receipt: receipt(id.slice(lot.id.length + 1)),
          resin: r.resin,
          recipe: part.filmRecipe,
          runMinutes: timings?.work[stage],
          itemId: id,
          label: part.filmStep.name,
          begin: () => {
            lot.filmStart ??= now();
            issueToLine(id);
          },
          done: () => {
            run.finished = now();
            if (!policy) wound();
          },
        });
      }
    }
    function releaseGate() {
      if (lot.ready === undefined) return;
      if (lot.labEnd === undefined) {
        releaseWaits.set(lot, {
          asset: isSale(r) ? freezer.id : r.upper.film.id,
          label: "Resin ready · Awaiting lab release",
          since: lot.ready,
        });
        return;
      }
      if (isSale(r)) {
        lot.reason = "Released · Shipping awaits pickup";
        bookShipment(
          calendar,
          storage,
          {
            lot,
            dock: destination,
            due: order.due,
            travel: outboundTravel,
            cold: n,
            warm: 0,
          },
          (window) => transfer(false, window),
        );
      } else startFilms(r);
    }
    function transfer(inbound: boolean, window?: PickupWindow) {
      const from = inbound ? b.outbound : freezer;
      const to = inbound ? freezer : destination;
      const per = Math.min(
        options.vehicleSlots,
        inbound ? from.capacity - (from.place?.occupied ?? 0) : n,
      );
      let arrived = 0,
        departed = 0;
      if (inbound && filling)
        return fillAtMixer(calendar, storage, b, lot, filling, load);
      for (let i = 0; i < n; i += per) {
        const group = lot.units.slice(i, i + per);
        if (inbound && sharedHandoff(from))
          occupy(
            lot,
            from,
            (releaseSlots) => load(group, releaseSlots),
            undefined,
            group.length,
          );
        else load(group);
      }
      function load(
        group: typeof lot.units,
        releaseSlots?: Call,
        takeReady?: (capacity: number) => number,
      ) {
        calendar.service(
          lot,
          "logistics",
          from,
          options.vehicles,
          inbound ? travelTime(options, from, to, b.inbound) : outboundTravel,
          from.name + " → " + to.name,
          () => {
            for (const u of group)
              if (inbound) u.frozen = now();
              else u.arrived = now();
            if (lot.status !== "open") {
              coldArrival?.();
              return;
            }
            arrived += group.length;
            if (arrived !== n) return;
            if (inbound) {
              lot.expires = undefined;
              lot.reason = isSale(r)
                ? "In freezer · Direct sale"
                : "In freezer · Thawing slot needed";
              const cooling = minutes(options.coldMinutes);
              if (!isSale(r) && thawAt > now() + cooling)
                lot.reason = "Frozen · Reserved for " + r.upper.film.name;
              if (supply && !isSale(r)) {
                lot.reason = "Frozen · Minimum cooling";
                return after(cooling, () => {
                  supply.coldReady = now();
                  const retrieve = () =>
                    supplyFilm(
                      calendar,
                      lot,
                      r,
                      supply,
                      order.resinSupply?.delayMinutes ?? 0,
                      outboundTravel,
                      resinRequest,
                      checkAge,
                      () => {
                        lot.ready = now();
                        releaseGate();
                      },
                    );
                  if (lot.labEnd !== undefined) return retrieve();
                  lot.reason = "Frozen · Awaiting resin inspection";
                  releaseWaits.set(lot, {
                    asset: freezer.id,
                    label: "Resin frozen · Awaiting lab release",
                    since: now(),
                  });
                  awaitingLab = retrieve;
                });
              }
              after(Math.max(cooling, thawAt - now()), () => {
                if (isSale(r)) {
                  lot.ready = now();
                  lot.reason = "In freezer · Waiting for lab release";
                  releaseGate();
                } else {
                  pullWhenReady(
                    calendar,
                    {
                      lot,
                      machine: r.upper.film,
                      recipe: r.upper.filmRecipe,
                      target: resinTarget,
                      requestAt: resinRequest,
                    },
                    () => {
                      lot.reason =
                        "Waiting for thawing space · " + destination.name;
                      occupy(lot, destination, () => transfer(false));
                    },
                  );
                }
              });
            } else if (isSale(r)) {
              // The customer handover is a full-lot event. Pallets on earlier
              // trips remain at dispatch until the final pallet arrives.
              gate("shipping", () => {
                const complete = () => {
                  for (const unit of lot.units) {
                    unit.usedKg = unit.kg;
                    unit.consumed = now();
                  }
                  lot.saleKg = lot.usedKg = lot.kg;
                  lot.end = now();
                  lot.status = "complete";
                  lot.reason =
                    "Direct sale · Full lot at " +
                    destination.name +
                    " handed over";
                  release(lot, destination);
                };
                if (options.pickupHours) handover(destination, complete);
                else complete();
              });
            } else {
              const { thaw, film, feed } = r.upper;
              lot.reason = "Thaw and stage";
              const delay = (b.material.thaw + b.material.warm) * 60;
              after(delay, () => {
                flow.move(
                  thaw,
                  film,
                  undefined,
                  feed,
                  () => {
                    lot.ready = now();
                    lot.reason = "Waiting for lab release";
                    releaseGate();
                  },
                  undefined,
                  n,
                );
              });
            }
          },
          {
            from: sourceId(from.id),
            to: sourceId(to.id),
            units: takeReady ? 1 : group.length,
            takeReady,
            pallets: takeReady ? group : undefined,
            resin: inbound,
            window,
            depart: () => {
              // A weekend shutdown can split the event log for a single trip.
              if (!options.dynamicLogistics)
                result.loadedTrips = (result.loadedTrips ?? 0) + 1;
              for (const u of group)
                if (inbound) u.pickup = now();
                else u.exit = now();
              releaseSlots?.();
              departed += group.length;
              if (!inbound) checkAge();
              if (departed !== n) return;
              if (inbound && filling)
                return cleanMixer(calendar, b, lot, filling);
              if (inbound) {
                calendar.releaseMixer(mixer.id, lot);
                lot.mixerFree = now();
                log(
                  lot,
                  mixer.id,
                  "blocked",
                  "Waiting for final pickup · " + b.outbound.name,
                  lot.batchEnd!,
                  now(),
                );
              } else release(lot, freezer);
            },
          },
        );
      }
    }
    if (!isSale(r) && order.filmReuse?.beforeMix) {
      if (splitSlot && failedSplits.has(splitSlot))
        return failAt(
          now(),
          "Partner batch unavailable · " + splitSlot,
          r.tape,
          true,
        );
      const cover = checkBeforeMix(
        calendar,
        filmStock,
        lot,
        order,
        r,
        batchNumber,
        filmRequests(),
      );
      if (cover) {
        planner?.skipMix(lot);
        unreserve?.(cover.operations);
        lot.start = now();
        lot.kg = 0;
        lot.packs = "Returned film";
        lot.units = [];
        delete lot.supply;
        delete lot.filling;
        startFilms(r, cover);
        return;
      }
      if (upstreamIssue) return failAt(now(), upstreamIssue, mixer, true);
    }
    const receiving = stages?.get("receiving");
    const received = receiving?.materials;
    const operation = lot.id + "-mix";
    const earliest = Math.max(order.release, planner?.report.signedAt ?? 0);
    let revisedAt: number | undefined;
    requestInputs(false);
    function requestInputs(changed: boolean) {
      if (changed) revisedAt = now();
      const raw = inventory?.uses(operation)
        ? inventory.otherArrival(operation)
        : receipt("mix");
      // A standard recipe may be scheduled at the start of the week but
      // still be waiting for its raw materials. Keep that wait revisable
      // until call-off without shifting the rest of the plant to rolling prep.
      if (
        materials &&
        !receiving &&
        !inventory?.uses(operation) &&
        raw &&
        Math.min(earliest, raw.at) > now()
      ) {
        materials.waitForInput(
          operation,
          Math.min(earliest, raw.at),
          requestInputs,
        );
        return;
      }
      materials?.lock(operation);
      const start = Math.max(earliest, raw?.at ?? 0);
      if (raw && raw.at > earliest) {
        lot.reason = "Inbound · " + raw.material;
        log(lot, mixer.id, "wait", lot.reason, earliest, raw.at);
      }
      // A scheduled visit runs independently of the other recipe inputs.
      // Wait for both before preparing the batch, whichever arrives last.
      const physical = receiving?.physicalDemand;
      let pending = physical ? 2 : 1;
      const readyForPreparation = () => {
        if (--pending === 0 && lot.status === "open") {
          if (physical) calendar.processes!.takeDelivery(lot);
          prepare(now());
        }
      };
      if (physical)
        calendar.at(earliest, () => gate("receiving", readyForPreparation));
      const remainingInputsReady = () => {
        if (received && !physical) gate("receiving", readyForPreparation);
        else readyForPreparation();
      };
      if (inventory?.uses(operation)) {
        // The material call-off follows the scheduled production slot. A late
        // receipt delays preparation, an early one remains in stock until then.
        const derived = order.bookings?.some(
          (b) => b.derived && b.step === "mix" && b.batch === index + 1,
        );
        const callOff = derived
          ? earliest
          : Math.max(order.release, bookings.get("mix") ?? 0) -
            (supportPlan.enabled ? supportPlan.oven.lead : 0);
        issue(operation, Math.max(callOff, raw?.at ?? 0), () => {
          if (received)
            calendar.at(Math.max(now(), start), remainingInputsReady);
          else prepare(Math.max(now(), order.release));
        });
      } else if (received) calendar.at(start, remainingInputsReady);
      else if (raw && raw.at > now()) calendar.at(raw.at, () => prepare(start));
      else prepare(start);
    }

    function prepare(requested: number) {
      const support = calendar.support;
      const prep = stages?.get("preparation");
      const temper = stages?.get("tempering");
      const deferHeating = !!prep && !isInstantRecord(prep);
      // An explicit oven activity has already occupied the process oven.
      // Keep other inputs on the normal intake and heating path, including
      // heating deferred until a separate preparation check has finished.
      const heatedInputs = receiving?.preparation?.heated;
      const remaining = heatedInputs?.size
        ? {
            ...b.mixRecipe,
            inputs: b.mixRecipe.inputs.filter(
              (i) => !i.materialId || !heatedInputs.has(i.materialId),
            ),
          }
        : b.mixRecipe;
      const { ready: checked, preparedAt } = support.prepareMaterials(
        remaining,
        requested,
        lot.id,
        order.id,
        received,
        deferHeating,
        byInput.get(operation),
        // The oven lead is a target, never a licence to work backwards
        // through a warehouse issue which has just completed.
        inventory?.uses(operation) ||
          planner ||
          (lot.mixCheck && !fixedMixer(order, batchNumber))
          ? now()
          : revisedAt,
      );
      if (preparedAt === undefined)
        return mixWhenReady(requested, checked, "Receiving");
      if (prep && !deferHeating)
        calendar.processes!.recordPreparation(lot, prep, index, preparedAt);
      const wait = (start: number, end: number, reason: string, call: Call) => {
        if (end > start) {
          lot.reason = reason;
          log(lot, mixer.id, "wait", reason, start, end);
        }
        calendar.at(Math.max(start, end), call);
      };
      const heated = (from: number, at: number) => {
        if (!temper || isInstantRecord(temper)) {
          if (temper)
            calendar.processes!.recordPreparation(lot, temper, index, at);
          const reason =
            received || deferHeating ? "Oven and supply" : "Receiving and oven";
          if (options.dynamicLogistics && at > from)
            log(lot, mixer.id, "wait", "Heating and input checks", from, at);
          return support.deliverMixer(at, from, lot, b, (ready) =>
            mixWhenReady(
              options.dynamicLogistics ? ready : from,
              ready,
              reason,
            ),
          );
        }
        wait(from, at, "Heating and input checks", () =>
          gate("tempering", () => {
            support.deliverMixer(now(), now(), lot, b, (ready) =>
              mixWhenReady(now(), ready, "Supply"),
            );
          }),
        );
      };
      if (!deferHeating) return heated(requested, checked);
      wait(requested, checked, "Receiving", () =>
        gate("preparation", () =>
          heated(now(), support.heatMaterials(remaining, now(), lot.id)),
        ),
      );
    }

    function mixWhenReady(from: number, ready: number, reason: string) {
      if (ready > from) {
        lot.reason = reason;
        log(lot, mixer.id, "wait", reason, from, ready);
      }
      calendar.at(Math.max(ready, now(), earliest), () => gate("mixing", mix));
    }

    function mix() {
      if (planner) planner.ready(lot, enqueueMixer);
      else enqueueMixer(bookings.get("mix"));
    }
    function enqueueMixer(bookedAt?: number) {
      let loss: NonNullable<WeekLot["fixedScrap"]>[number] | undefined;
      lot.reason = "Waiting for " + mixer.name;
      calendar.enqueue({
        lot,
        priority,
        machine: mixer,
        bookedAt,
        recipe: filling?.mix ?? b.mixRecipe,
        ...(receiving?.preparation?.charges && {
          chargeWait: (id: string) => {
            const port = receiving.preparation!.charges!.get(id);
            if (!port) return;
            const run = lot.processRuns?.find((r) => r.stage === "receiving");
            if (run && chargeReadyAt(run.result, port) !== undefined) return;
            const row = b.mixRecipe.inputs.find((i) => i.materialId === id)!;
            return (
              "Waiting for weighing · " +
              row.name +
              " · " +
              row.amount +
              " " +
              row.unit
            );
          },
        }),
        runMinutes: timings?.work["mix"],
        resin: r.resin,
        label: b.mixStep.name,
        begin: () => {
          if (scrapKg(b.mixRecipe)) {
            loss = {
              operation: lot.id + "-mix",
              machineId: mixer.id,
              unit: "kg",
              startup: b.mixRecipe.startupScrapKg ?? 0,
              changeover: 0,
            };
            (lot.fixedScrap ??= []).push(loss);
          }
          calendar.support.consumeMixer(lot);
          lot.reason = "Resin production in progress";
        },
        done: () => {
          if (loss) loss.changeover = b.mixRecipe.changeoverScrapKg ?? 0;
          lot.batchEnd = now();
          lot.reason = "Lot awaiting pickup";
          calendar.held.add(mixer.id);
          checkAge();
          if (lot.status !== "open") return;
          const approved = () => {
            if (review?.hold)
              return failAt(
                now(),
                "Resin quality hold · " + order.id,
                mixer,
                true,
              );
            lot.labEnd = now();
            if (supply) supply.reservedAt = now();
            if (awaitingLab) awaitingLab();
            else releaseGate();
          };
          if (filling)
            startMixerWait(
              calendar,
              lot,
              mixer.id,
              "Prepare handover · " + b.outbound.name,
            );
          qc(mixer, b.mixStep, () => {
            // A what-if can add decision time after the actual test. It
            // never skips a mandatory inspection or reverses its rejection.
            if (!review?.delayMinutes) return approved();
            log(
              lot,
              b.lab?.id ?? freezer.id,
              "wait",
              "Awaiting lab feedback",
              now(),
              now() + review.delayMinutes,
              { resinWait: "feedback" },
            );
            after(review.delayMinutes, approved);
          });
          after(travelTime(options, mixer, b.outbound, b.unload), () =>
            filling
              ? transfer(true)
              : occupy(lot, freezer, () => transfer(true)),
          );
        },
      });
    }
  }
  // A modeled receipt requests the oven only when its result arrives. In a
  // mixed schedule, book standard batches when their preparation window opens
  // so a Thursday reservation cannot push a Monday approval behind it.
  // Keep the original advance booking for unmodified reference schedules.
  const mixed =
    !!planner ||
    !!inventory ||
    rollingPreparation ||
    usesRollingPreparation(site, plan, scheduleModels.models);
  const lead = supportSettings(site).oven.lead;
  const starts = new Map<number, Demand[]>();
  for (const d of demands)
    if (d.lot.status === "open") {
      planner?.register(
        d.lot,
        d.order,
        d.route.upper.mixer.id,
        d.index + 1,
        (until) =>
          calendar.fitsBefore(
            {
              machine: d.route.upper.mixer,
              recipe: d.route.upper.mixRecipe,
              resin: d.route.resin,
              lot: d.lot,
            },
            until,
          ),
        !!plans[Math.floor(d.order.release / WEEK)]?.frozen,
      );
      const { release } = d.order;
      const at =
        planner ||
        (d.order.filmReuse?.beforeMix && !fixedMixer(d.order, d.index + 1))
          ? release
          : mixed
            ? Math.max(0, release - lead)
            : release - (release % WEEK);
      if (!starts.has(at)) starts.set(at, []);
      starts.get(at)!.push(d);
    }
  function releaseWork() {
    for (const [at, jobs] of starts)
      calendar.at(Math.max(now(), at), () => {
        jobs.sort(
          (a, b) =>
            a.order.release - b.order.release ||
            (site.planner
              ? compareJobs(site.planner.sequence, a.order, b.order) ||
                a.order.id.localeCompare(b.order.id, "en") ||
                a.index - b.index
              : a.order.priority - b.order.priority),
        );
        for (const d of jobs) schedule(d);
      });
  }
  if (planner) {
    planner.afterSignoff(releaseWork);
    const { outageAsset: id, outageMinutes = 0, outageStart = 0 } = options;
    if (id && outageMinutes > 0) {
      calendar.at(outageStart, () => planner.machine(id, true), true);
      calendar.at(
        outageStart + outageMinutes,
        () => planner.machine(id, false),
        true,
      );
    }
    planner.start();
  } else releaseWork();
  calendar.run();
  planner?.finish();
  inventory?.close();
  if (materials) result.materialPlan = materials.result();
  if (purchasing) {
    result.purchases = purchasing.result();
    if (!materials) result.purchaseLots = purchases.lots;
  }
  if (site.recipeVersion === 6) result.support = calendar.support.summary();
  storage.close();
  // Only approval resumes production. A rejection or the reporting cutoff
  // also ends the observed wait, even when the resin stays in storage.
  for (const [lot, wait] of releaseWaits)
    log(
      lot,
      wait.asset,
      "wait",
      wait.label,
      wait.since,
      lot.labEnd ?? lot.end ?? end,
      { resinWait: "release" },
    );
  for (const [lot, asset] of pickupWaits)
    log(
      lot,
      asset,
      "wait",
      "Customer pickup window",
      lot.shipReady!,
      lot.end ?? end,
    );
  for (const lot of result.lots) {
    if (lot.filling?.waiting)
      endMixerWait(
        calendar,
        lot,
        demands.find((d) => d.lot === lot)!.route.upper.mixer.id,
        end,
      );
    else if (
      !lot.filling &&
      lot.batchEnd !== undefined &&
      lot.mixerFree === undefined
    )
      log(
        lot,
        demands.find((d) => d.lot === lot)!.route.upper.mixer.id,
        "blocked",
        "Waiting for pickup",
        lot.batchEnd,
        end,
      );
    if (
      lot.status === "open" &&
      lot.items.length &&
      !lot.reason.startsWith("No space available") &&
      !lot.reason.startsWith("Finished goods") &&
      lot.shipReady === undefined &&
      !lot.reason.startsWith("Inbound ·") &&
      !lot.reason.startsWith("Planned start ·") &&
      !lot.processRuns?.some((p) => p.released === undefined)
    )
      lot.reason =
        "In progress · Slitting orders released · " +
        lot.items.filter((i) => i.kind === "slit" && i.release !== undefined)
          .length;
    const hold = lot.filmRuns?.find((f) => f.roll?.heldAt !== undefined);
    if (hold && lot.status === "open") {
      lot.status = "blocked";
      lot.reason = "Film quality hold · " + hold.id;
    }
    result.area += lot.area;
    result.saleKg += lot.saleKg ?? 0;
  }
  for (const order of plan.orders) {
    const lots = result.lots.filter((l) => l.orderId === order.id);
    if (
      lots.length === order.batches &&
      inTolerance(
        order,
        lots.reduce((sum, l) => sum + (l.saleKg ?? l.lengthM ?? 0), 0),
      ) &&
      lots.every((l) => l.status === "complete" && l.end! <= order.due)
    ) {
      result.onTime++;
      if (order.due <= end) result.dueOnTime++;
    }
  }
  result.events.sort((a, b) => a.start - b.start || a.end - b.end);
  return result;
}
