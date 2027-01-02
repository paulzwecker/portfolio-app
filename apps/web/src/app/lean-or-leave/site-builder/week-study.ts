import { filmRollIssue } from "./film-rolls";
import { routeForOrder } from "./commitment";
import { scheduled } from "./maintenance-policy";
import { resolveResources, resourceSources } from "./resource-sources";
import { codedRoster } from "./coded-roster";
import { roomCapacity } from "./storage-layout";
import { handoffs } from "./storage-uses";
import { effectiveShiftPolicy } from "./shift-policy";
import { validPlanDistributions } from "./plan-distributions";
import { validPlanningRules } from "./planning-rules";
import type { Period } from "./planning-session";
import { isMachine, type Site } from "./model";
import {
  flowKeys,
  flowSettingsIssue,
  validFlowSettings,
} from "./flow-settings";
import { parseProject } from "./storage";
import {
  MAX_BATCHES,
  MAX_PROCESS_SEED,
  validFilmCampaign,
  validFilmReuse,
  validFilmRolls,
  validFilmTrial,
  validResinReview,
  validResinSupply,
  processStages,
  WEEK,
  type ProcessBinding,
  type WeekOptions,
  type WeekPlan,
} from "./week-model";
import { planningRoutes } from "./week-defaults";
import { processIssues } from "./week-process";
import { bookingIssues, freezerOpening, validBookings } from "./week-bookings";

export type WeekStudy = {
  period?: Period;
  site: Site;
  plan: WeekPlan;
  options: WeekOptions;
};
export const MAX_STUDY_BYTES = 2_000_000;
// Bump ENGINE whenever the same inputs can give different results. Schema
// changes only when the file structure changes. Engine 4 spans several releases.
export const STUDY_ENGINE = 27;
// Schema 7 has one continuous series of engines. Experiments embed two
// studies and must remain importable when a new engine joins the series.
export function supportedEngine(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 7 &&
    value <= STUDY_ENGINE
  );
}
const format = {
  kind: "lean-or-leave-week",
  schema: 7,
  engine: STUDY_ENGINE,
} as const;

export type HorizonMode = "week" | "plan" | "year";
export type StudyComparison = { mode: HorizonMode; baseline: WeekStudy };
export const measures = {
  area: "Released · m²",
  handedOver: "Handed over · m²",
  excludedArea: "Excluded plan · m²",
  sale: "Resin sold · kg",
  deliveries: "On time and in full",
  orders: "Orders",
  partial: "Partial lots",
  loss: "Expired lots",
  open: "Open lots",
  blocked: "Blocked lots",
} as const;
// Only enabled runs carry these measures. An older or inactive run has no
// measured break minutes, which is not equivalent to observing zero minutes.
export const shiftMeasures = {
  required: "Breaks required",
  taken: "Breaks taken",
  breakMinutes: "Breaks · person min",
  walkMinutes: "Walking · person min",
  handoverMinutes: "Handover · person min",
  reliefs: "Reliefs",
  conflicts: "Staffing conflicts",
  staffWaitMinutes: "Waiting for staff · min",
  setupHours: "CO/C · h",
} as const;
const maintenanceMeasures = {
  maintenanceOrders: "Maintenance orders due",
  maintenanceCompleted: "Maintenance completed",
  maintenanceMinutes: "Service · min",
  maintenanceWaitMinutes: "Waiting for service · min",
  maintenanceBlockedMinutes: "Unavailable · machine min",
} as const;
const kanbanMeasures = {
  kanbanSignals: "Kanban signals",
  kanbanTrips: "Refill trips started",
  kanbanDeliveries: "Refill trips received",
  kanbanStockouts: "Stockouts",
  kanbanWaitMinutes: "Waiting for stock · min",
  kanbanIssues: "Blocked Kanban locations",
} as const;
export const equipmentMeasures = { ...maintenanceMeasures, ...kanbanMeasures };
export type StudyMetrics = Record<keyof typeof measures, number> &
  Partial<
    Record<keyof typeof shiftMeasures | keyof typeof equipmentMeasures, number>
  >;
export type StudyOutcome = { variant: StudyMetrics; baseline?: StudyMetrics };
export type StudyArchive = {
  study: WeekStudy;
  engine: number;
  comparison?: StudyComparison;
  recorded?: StudyOutcome & { savedAt: string };
};

function equipmentRules(site: Site) {
  return {
    maintenance: site.assets.some((a) =>
      a.parts.some((p) => scheduled(p.maintenance)),
    ),
    kanban: handoffs(site).some((a) => a.place?.replenishment),
  };
}
function validMetrics(v: unknown, study: WeekStudy): v is StudyMetrics {
  const withShifts = !!effectiveShiftPolicy(study.site, study.options);
  const { maintenance, kanban } = equipmentRules(study.site);
  const fields = {
    ...measures,
    ...(withShifts && shiftMeasures),
    ...(maintenance && maintenanceMeasures),
    ...(kanban && kanbanMeasures),
  };
  return (
    shape(v, Object.keys(fields)) &&
    (!withShifts || Number(v.taken) <= Number(v.required)) &&
    (!maintenance ||
      Number(v.maintenanceCompleted) <= Number(v.maintenanceOrders)) &&
    (!kanban || Number(v.kanbanDeliveries) <= Number(v.kanbanTrips)) &&
    Object.entries(v).every(
      ([key, n]) =>
        typeof n === "number" &&
        Number.isFinite(n) &&
        n >= 0 &&
        n <= Number.MAX_SAFE_INTEGER &&
        ([
          "area",
          "handedOver",
          "excludedArea",
          "sale",
          "setupHours",
          "staffWaitMinutes",
          "breakMinutes",
          "walkMinutes",
          "handoverMinutes",
        ].includes(key) ||
          Number.isInteger(n)),
    ) &&
    Number(v.deliveries) <= Number(v.orders)
  );
}

function validRecord(
  v: unknown,
  { study, comparison }: StudyArchive,
): v is NonNullable<StudyArchive["recorded"]> {
  return (
    shape(
      v,
      comparison ? ["savedAt", "variant", "baseline"] : ["savedAt", "variant"],
    ) &&
    typeof v.savedAt === "string" &&
    Number.isFinite(Date.parse(v.savedAt)) &&
    new Date(v.savedAt).toISOString() === v.savedAt &&
    validMetrics(v.variant, study) &&
    (!comparison || validMetrics(v.baseline, comparison.baseline))
  );
}

// Crew names and their IDs are not needed to reproduce dispatch. Keep roster
// order, qualifications, assignments and shifts. Plant and process free text is retained.
function withCodes(site: Site): Site {
  const people = codedRoster(site.people, "P");
  if (!site.teams) return { ...site, people };
  const { Lab, Warehouse } = site.teams;
  return {
    ...site,
    people,
    teams: {
      ...(Lab && { Lab: codedRoster(Lab, "L") }),
      ...(Warehouse && { Warehouse: codedRoster(Warehouse, "W") }),
    },
  };
}

function shape(
  v: unknown,
  keys: string[],
  optional: string[] = [],
): v is Record<string, unknown> {
  return (
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    keys.every((key) => Object.hasOwn(v, key)) &&
    Object.keys(v).every((key) => keys.includes(key) || optional.includes(key))
  );
}

function integer(n: unknown, min: number, max: number): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
}

function positive(n: unknown, max = 1_000_000_000) {
  return typeof n === "number" && Number.isFinite(n) && n > 0 && n <= max;
}

function code(id: unknown): id is string {
  return typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id);
}

// Drafts may outlive a workflow. Check the binding's shape here and resolve
// its references only when running, exporting or publishing a study.
function validBinding(v: unknown): v is ProcessBinding {
  const ref = (id: unknown, max = 160) =>
    typeof id === "string" && id.length <= max && !!id.trim();
  return (
    shape(
      v,
      ["stage", "modelId", "releaseId"],
      ["groupId", "seed", "deliveryId"],
    ) &&
    processStages.some((stage) => stage === v.stage) &&
    ref(v.modelId) &&
    ref(v.releaseId, 600) &&
    (v.groupId === undefined || ref(v.groupId)) &&
    (v.seed === undefined || integer(v.seed, 1, MAX_PROCESS_SEED)) &&
    (v.deliveryId === undefined ||
      (v.stage === "receiving" && code(v.deliveryId)))
  );
}

// An editable draft can outlive a route. Recognize the seven-part film
// route key even while the owner repairs its connections in the plant.
function filmRouteKey(routeId: string) {
  try {
    const key: unknown = JSON.parse(routeId);
    return (
      Array.isArray(key) &&
      key.length === 7 &&
      key.every((part) => typeof part === "string" && part.trim())
    );
  } catch {
    return false;
  }
}

function validRoute(order: Record<string, unknown>, available?: Set<string>) {
  const { routeId, process, additionalProcesses: extra = [] } = order;
  if (
    typeof routeId !== "string" ||
    !Array.isArray(extra) ||
    extra.length > processStages.length - 2
  )
    return false;
  if (process === undefined) {
    if (order.additionalProcesses !== undefined) return false;
  } else {
    if (!validBinding(process)) return false;
    if (process.stage === "delivery")
      return (
        routeId === "" &&
        order.resinReview === undefined &&
        order.resinSupply === undefined &&
        order.filmTrial === undefined &&
        order.filmRolls === undefined &&
        !extra.length &&
        order.target === undefined &&
        order.tolerance === undefined &&
        order.filmM === undefined &&
        order.tapeM === undefined &&
        order.bookings === undefined &&
        order.commitmentId === undefined
      );
    const stages = new Set([process.stage]);
    for (const binding of extra) {
      if (
        !validBinding(binding) ||
        binding.stage === "delivery" ||
        stages.has(binding.stage)
      )
        return false;
      stages.add(binding.stage);
    }
  }
  return (
    !!routeId.trim() &&
    (!available || available.has(routeId)) &&
    ((order.resinSupply === undefined &&
      order.filmTrial === undefined &&
      order.filmRolls === undefined) ||
      filmRouteKey(routeId))
  );
}

export function validPlan(
  p: unknown,
  available?: Set<string>,
  mode: "study" | "draft" = "study",
): p is WeekPlan {
  if (
    !shape(
      p,
      ["campaign", "orders"],
      ["frozen", "campaigns", "seed", "commitments", "rules"],
    ) ||
    (p.rules !== undefined && !validPlanningRules(p.rules)) ||
    !integer(p.campaign, 1, 8) ||
    (p.frozen !== undefined && typeof p.frozen !== "boolean") ||
    (p.seed !== undefined && !integer(p.seed, 1, 1_000_000)) ||
    (p.campaigns !== undefined &&
      (!p.campaigns ||
        typeof p.campaigns !== "object" ||
        Array.isArray(p.campaigns) ||
        !Object.entries(p.campaigns).every(
          ([key, n]) =>
            key.trim() &&
            !Object.hasOwn(Object.prototype, key) &&
            integer(n, 1, 8),
        ))) ||
    !Array.isArray(p.orders) ||
    // Only an editable project can keep an explicitly empty order book,
    // e.g. after undoing the first order. Studies and pins require orders.
    (!p.orders.length &&
      (mode !== "draft" || p.frozen || !Array.isArray(p.commitments))) ||
    p.orders.length > MAX_BATCHES
  )
    return false;
  const contracts = new Map<string, Record<string, unknown>>();
  if (p.commitments !== undefined) {
    if (
      !Array.isArray(p.commitments) ||
      p.commitments.length > 51 * MAX_BATCHES
    )
      return false;
    const perWeek = new Map<number, number>();
    for (const c of p.commitments) {
      if (
        !shape(c, [
          "id",
          "productId",
          "week",
          "target",
          "tolerance",
          "priority",
          "due",
        ]) ||
        !code(c.id) ||
        contracts.has(c.id) ||
        typeof c.productId !== "string" ||
        !c.productId.trim() ||
        !integer(c.week, 2, 52) ||
        !positive(c.target) ||
        !integer(c.tolerance, 0, 99) ||
        !integer(c.priority, 1, 3) ||
        !integer(c.due, 1, WEEK)
      )
        return false;
      const count = (perWeek.get(c.week) ?? 0) + 1;
      if (count > MAX_BATCHES) return false;
      perWeek.set(c.week, count);
      contracts.set(c.id, c);
    }
  }
  const ids = new Set<string>();
  let total = 0;
  for (const order of p.orders) {
    if (
      !shape(
        order,
        ["id", "routeId", "release", "due", "batches", "priority"],
        [
          "target",
          "tolerance",
          "filmM",
          "tapeM",
          "commitmentId",
          "process",
          "additionalProcesses",
          "resinReview",
          "resinSupply",
          "filmTrial",
          "filmRolls",
          "filmCampaign",
          "filmReuse",
          "bookings",
        ],
      ) ||
      !code(order.id) ||
      ids.has(order.id) ||
      (order.target !== undefined && !positive(order.target)) ||
      (order.tolerance !== undefined &&
        (!integer(order.tolerance, 0, 99) || order.target === undefined)) ||
      (order.filmM !== undefined && !positive(order.filmM, 1_000_000)) ||
      (order.tapeM !== undefined && !positive(order.tapeM, 1_000_000)) ||
      (order.commitmentId !== undefined &&
        (order.id !== order.commitmentId ||
          !contracts.has(order.id) ||
          contracts.get(order.id)?.target !== order.target ||
          contracts.get(order.id)?.tolerance !== order.tolerance)) ||
      (order.resinReview !== undefined &&
        !validResinReview(order.resinReview)) ||
      (order.resinSupply !== undefined &&
        !validResinSupply(order.resinSupply)) ||
      (order.filmTrial !== undefined && !validFilmTrial(order.filmTrial)) ||
      (order.filmRolls !== undefined && !validFilmRolls(order.filmRolls)) ||
      (order.filmCampaign !== undefined &&
        (order.filmRolls === undefined ||
          !validFilmCampaign(order.filmCampaign))) ||
      (order.filmReuse !== undefined &&
        (order.filmCampaign === undefined ||
          !validFilmReuse(order.filmReuse))) ||
      !validRoute(order, available) ||
      !integer(order.priority, 1, 3) ||
      !integer(order.batches, 1, 8) ||
      (order.bookings !== undefined &&
        !validBookings(order.bookings, order.batches)) ||
      !integer(order.release, 0, WEEK - 1) ||
      !integer(order.due, order.release + 1, 52 * WEEK)
    )
      return false;
    ids.add(order.id);
    total += order.batches;
  }
  return total <= MAX_BATCHES;
}

export function validOptions(o: unknown): o is WeekOptions {
  const flags = ["bypass", "production24", "logistics24", "lab24"];
  const capacity = ["vehicles", "vehicleSlots", "labSlots"];
  const times = ["returnMinutes", "labMinutes", "coldMinutes"];
  const storage = ["freezerSlots", "thawSlots"];
  return (
    shape(
      o,
      [...flags, ...capacity, ...times, "crewBonus", "packaging", "width"],
      [
        ...storage,
        "uncertainty",
        ...flowKeys,
        "fasterAsset",
        "sampleStaff",
        "plantFleet",
        "plantStations",
        "freezerOpening",
      ],
    ) &&
    (o.plantFleet === undefined || typeof o.plantFleet === "boolean") &&
    (o.plantStations === undefined || typeof o.plantStations === "boolean") &&
    validPlanDistributions(o.uncertainty) &&
    validFlowSettings(o) &&
    (o.fasterAsset === undefined || typeof o.fasterAsset === "string") &&
    (o.sampleStaff === undefined || typeof o.sampleStaff === "boolean") &&
    flags.every((key) => typeof o[key] === "boolean") &&
    capacity.every((key) => integer(o[key], 1, 200)) &&
    times.every((key) => integer(o[key], 0, 1_000_000)) &&
    storage.every(
      (key) => o[key] === undefined || integer(o[key], 1, 1_000_000),
    ) &&
    (o.freezerOpening === undefined ||
      integer(o.freezerOpening, 0, 1_000_000)) &&
    integer(o.crewBonus, 0, 30) &&
    o.width === 1 &&
    (o.packaging === "recipe" ||
      o.packaging === "drums" ||
      o.packaging === "moulds")
  );
}

// Preserve stale targets in a draft for repair. Publishing or replaying one
// requires the actual machine, roll and storage capacity in this plant.
export function planningIssue(
  site: Site,
  plan: WeekPlan,
  options: WeekOptions,
  routes = planningRoutes(site).routes,
) {
  if (
    Object.keys(plan.rules?.overrides ?? {}).some(
      (id) => !site.products.some((p) => p.id === id),
    )
  )
    return "A planning rule references a missing product.";
  const resources = resourceSources(site, options, plan.frozen);
  if (resources.blocking.length) return resources.blocking[0];
  const issue = flowSettingsIssue(site, resources.options);
  if (issue) return issue;
  for (const asset of site.assets)
    if (
      asset.kind === "freezer" &&
      freezerOpening(asset, options) >
        roomCapacity(site, asset, options.freezerSlots)
    )
      return "Opening stock exceeds freezer capacity at " + asset.name + ".";
  for (const order of plan.orders) {
    if (
      order.filmCampaign !== undefined &&
      (!order.filmRolls || !validFilmCampaign(order.filmCampaign))
    )
      return (
        "Check the film campaign and enable individual film rolls on " +
        order.id +
        "."
      );
    if (
      order.filmReuse !== undefined &&
      (!order.filmCampaign || !validFilmReuse(order.filmReuse))
    )
      return "Check film reuse and enable film campaigns on " + order.id + ".";
    if (!order.bookings?.length && !order.filmRolls) continue;
    const route = routes.find((r) => r.id === order.routeId);
    const rollIssue = filmRollIssue(site, route, order, options);
    if (rollIssue) return rollIssue;
    if (order.filmRolls && (!route || !routeForOrder(route, order)))
      return (
        "Check film and tape lengths, daily rate and available resin on " +
        order.id +
        "."
      );
    if (!order.bookings?.length) continue;
    const [issue] = bookingIssues(order, route);
    if (issue) return issue;
  }
}

export function validPeriod(value: unknown): value is Period {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { weeks, week, demand } = value as Period;
  return (
    Object.keys(value).length === 3 &&
    Number.isInteger(weeks) &&
    weeks >= 1 &&
    weeks <= 52 &&
    Number.isInteger(week) &&
    week >= 1 &&
    week <= weeks &&
    (demand === "carry" ||
      demand === "pool" ||
      (demand === "repeat" && weeks >= 3))
  );
}

export function readStudy(text: string): StudyArchive {
  if (
    text.length > MAX_STUDY_BYTES ||
    new TextEncoder().encode(text).byteLength > MAX_STUDY_BYTES
  )
    throw new Error("The production week file must be 2 MB or smaller.");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("The production week file does not contain valid JSON.");
  }
  if (
    !shape(
      data,
      ["kind", "schema", "engine", "site", "plan", "options"],
      ["period", "comparison", "recorded"],
    ) ||
    data.kind !== format.kind ||
    !(
      (data.schema === 4 &&
        data.engine === 4 &&
        !("recorded" in data) &&
        !("comparison" in data)) ||
      (data.schema === 5 && data.engine === 5) ||
      (data.schema === 6 && data.engine === 6) ||
      (data.schema === format.schema && supportedEngine(data.engine))
    )
  )
    throw new Error("Choose a supported Factory Twin production week file.");
  const study = readInputs(data, data.engine);
  const archive: StudyArchive = { study, engine: data.engine };
  const comparison = data.comparison;
  if (comparison !== undefined) {
    if (
      !shape(comparison, ["mode", "baseline"]) ||
      !(
        comparison.mode === "week" ||
        comparison.mode === "plan" ||
        comparison.mode === "year"
      ) ||
      !shape(comparison.baseline, ["site", "plan", "options"]) ||
      !study.period ||
      study.site.recipeVersion !== 6 ||
      !data.recorded
    )
      throw new Error("Invalid comparison in the production week file.");
    archive.comparison = {
      mode: comparison.mode,
      baseline: readInputs(comparison.baseline, data.engine),
    };
  }
  if (data.recorded !== undefined) {
    if (!study.period || !validRecord(data.recorded, archive))
      throw new Error("Invalid saved summary in the production week file.");
    archive.recorded = data.recorded;
  }
  return archive;
}

// Solver and project inputs never include imported results.
export function parseStudy(text: string): WeekStudy {
  return readStudy(text).study;
}

export function isWorkforceKey(key: string) {
  if (key.startsWith('["rotation",') || key.startsWith('["person",'))
    return true;
  if (!key.startsWith('["staff",')) return false;
  try {
    return JSON.parse(key).length === 3;
  } catch {
    return false;
  }
}
function requiresEngine14(site: Site) {
  const phaseCrew = (phase: { people?: number }) => phase.people !== undefined;
  return (
    site.assets.some(
      (a) =>
        a.parts.some(
          ({ maintenance }) =>
            maintenance?.scheduled !== undefined ||
            maintenance?.lastService !== undefined ||
            maintenance?.staff !== undefined ||
            maintenance?.requiresStop !== undefined ||
            maintenance?.requiresCleaning !== undefined,
        ) || a.recipes?.some((recipe) => recipe.phases.some(phaseCrew)),
    ) ||
    site.products.some((p) =>
      p.steps.some((step) => step.phases.some(phaseCrew)),
    ) ||
    site.materials?.some(
      (m) =>
        m.inspection?.triggers ||
        m.packVariants ||
        m.massKg !== undefined ||
        m.twoSigmaPct !== undefined ||
        m.carrier?.tareKg !== undefined ||
        m.minRestUnit !== undefined,
    ) ||
    site.shiftModels?.length ||
    [site.people, ...Object.values(site.teams ?? {})].some((roster) =>
      roster.some((person) => person.training || person.absence),
    ) ||
    Object.keys(site.uncertainty ?? {}).some(isWorkforceKey) ||
    site.vehicles?.some((v) => v.type === "walkieStacker" || v.type === "van")
  );
}

function readInputs(data: Record<string, unknown>, engine: number): WeekStudy {
  if (data.period !== undefined && !validPeriod(data.period))
    throw new Error("Invalid period in the production week file.");
  if (!validOptions(data.options))
    throw new Error("Invalid experiment settings in the production week file.");
  if (engine < 24 && data.options.dynamicMaterials !== undefined)
    throw new Error(
      "Dynamic material planning requires a newer production week file.",
    );
  if (engine < 13 && (data.options.plantFleet || data.options.plantStations))
    throw new Error("Linked resources require a newer production week file.");
  let site: Site;
  try {
    site = withCodes(parseProject(JSON.stringify(data.site)));
  } catch {
    throw new Error("The plant model in this production week file is invalid.");
  }
  if (
    engine < 25 &&
    site.materials?.some(
      (m) =>
        m.supplierLeadHours !== undefined ||
        m.purchaseReviewHours !== undefined,
    )
  )
    throw new Error("Purchasing times require a newer production week file.");
  if (engine < 15 && site.assets.some((a) => a.recipes?.some((r) => r.filling)))
    throw new Error(
      "Timed resin filling requires a newer production week file.",
    );
  if (engine < 14 && requiresEngine14(site))
    throw new Error(
      "Phase staffing, maintenance conditions, new material settings and workforce rules require a newer production week file.",
    );
  if (
    engine < 12 &&
    site.products.some((p) =>
      p.steps.some((step) => step.sample?.labWork !== undefined),
    )
  )
    throw new Error(
      "Lab work on production samples requires a newer production week file.",
    );
  if (
    engine < 11 &&
    site.assets.some(
      (a) =>
        a.changeEvents?.resinCleaningCrew !== undefined ||
        a.recipes?.some((r) => r.uncertainty?.cycle),
    )
  )
    throw new Error(
      "Mixing distributions and dedicated cleaning crews require a newer production week file.",
    );
  if (engine < 10 && site.planner)
    throw new Error(
      "Production planning requires a newer production week file.",
    );
  if (
    engine < 6 &&
    (site.shiftPolicy ||
      data.options.breakMode ||
      site.assets.some((a) =>
        a.recipes?.some((r) => r.phases.some((p) => p.attendance)),
      ) ||
      site.products.some((p) =>
        p.steps.some((s) => s.phases.some((phase) => phase.attendance)),
      ))
  )
    throw new Error("Shift rules require a newer production week file.");
  if (engine < 7) {
    const { maintenance, kanban } = equipmentRules(site);
    if (maintenance || kanban)
      throw new Error(
        "Maintenance and Kanban rules require a newer production week file.",
      );
  }
  const { fasterAsset } = data.options;
  if (
    fasterAsset !== undefined &&
    !site.assets.some((a) => isMachine(a) && a.id === fasterAsset)
  )
    throw new Error("Unknown equipment in the experiment settings.");
  const { routes } = planningRoutes(site);
  const available = new Set(routes.map((r) => r.id));
  if (!validPlan(data.plan, available))
    throw new Error(
      "Check the weekly plan, due dates and approved routes. Maximum of " +
        MAX_BATCHES +
        " batches.",
    );
  if (engine < 16 && data.plan.orders.some((o) => o.resinReview))
    throw new Error(
      "Resin quality trials require a newer production week file.",
    );
  if (engine < 18 && data.plan.orders.some((o) => o.resinSupply))
    throw new Error("Film supply trials require a newer production week file.");
  if (engine < 19 && data.plan.orders.some((o) => o.filmTrial))
    throw new Error(
      "Film production trials require a newer production week file.",
    );
  if (engine < 20 && data.plan.orders.some((o) => o.filmRolls))
    throw new Error(
      "Individual film rolls require a newer production week file.",
    );
  if (engine < 21 && data.plan.orders.some((o) => o.filmCampaign))
    throw new Error("Film campaigns require a newer production week file.");
  if (engine < 22 && data.plan.orders.some((o) => o.filmReuse))
    throw new Error("Film reuse requires a newer production week file.");
  if (
    engine < 23 &&
    data.plan.orders.some((o) => o.filmReuse?.beforeMix !== undefined)
  )
    throw new Error(
      "Checking film before mixing requires a newer production week file.",
    );
  const [issue] = processIssues(site, data.plan);
  if (issue) throw new Error("Check the weekly process. " + issue);
  const conflict = planningIssue(site, data.plan, data.options, routes);
  if (conflict) throw new Error("Check the weekly plan. " + conflict);
  return {
    site,
    plan: data.plan,
    options: resolveResources(site, data.options, data.plan.frozen),
    ...(data.period ? { period: data.period } : {}),
  };
}

// Each plant is pseudonymised separately. Only the comparison explicitly
// requested at export may include a second plant. No event log or draft history.
function inputs({ site, plan, options }: WeekStudy) {
  return {
    site: withCodes(site),
    plan,
    options: resolveResources(site, options, plan.frozen),
  };
}

export function serializeStudy(
  study: WeekStudy,
  recorded?: StudyArchive["recorded"],
  comparison?: StudyComparison,
): string {
  const json = JSON.stringify({
    ...format,
    ...inputs(study),
    period: study.period,
    comparison: comparison && {
      mode: comparison.mode,
      baseline: inputs(comparison.baseline),
    },
    recorded,
  });
  readStudy(json);
  return json;
}
