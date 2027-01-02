import type { Asset, FlowOwner, Material, Recipe, Step } from "./model";
import type { BatchRoute, ResinRoute } from "./batch-routes";
export const WEEK = 7 * 24 * 60;
export const weeklyOrderId = (index: number, id: string) =>
  "W" + (index + 1) + "-" + id;
export const MAX_BATCHES = 48;
export type WeekRoute = {
  id: string;
  upper: BatchRoute;
  lower: BatchRoute;
  tape: Asset;
  slitter: Asset;
  tapeStep: Step;
  slitStep: Step;
  tapeRecipe: Recipe;
  slitRecipe: Recipe;
  resin: string;
  filmMove: number;
  rollMove: number;
  dispatch: Asset;
  dispatchMove: number;
  upperMaterial: Material;
  lowerMaterial: Material;
  rollMaterial: Material;
  slitMaterial: Material;
};
// Direct deliveries share the entire resin path through the freezer.
// Only a laminate route has a film pair, a Tape Line and a Slitter.
export type SaleRoute = {
  kind: "sale";
  id: string;
  resin: string;
  upper: ResinRoute;
  shipping: Asset;
};
export type ProductionRoute = WeekRoute | SaleRoute;
export function isSale(route: ProductionRoute): route is SaleRoute {
  return "kind" in route && route.kind === "sale";
}
export function productionStages(route: ProductionRoute): Asset[] {
  return isSale(route)
    ? [route.upper.mixer, route.upper.freezer, route.shipping]
    : [route.upper.mixer, route.upper.film, route.tape, route.slitter];
}
// Explicit, temporary experiment on one qualified production route.
export type TrialTimings = {
  routeId: string;
  work: Partial<Record<WeekItem["kind"] | "mix", number>>;
  transfer: Partial<Record<"upper" | "lower" | "tape", number>>;
  samples: Map<string, import("./model").SamplePlan>;
};
export const MAX_PROCESS_SEED = 2_147_483_647;
export const processStages = [
  "delivery",
  "receiving",
  "preparation",
  "tempering",
  "mixing",
  "resin",
  "film",
  "tape",
  "slit",
  "shipping",
] as const;
export type ProcessStage = (typeof processStages)[number];
export function productionProcessStages(
  route: ProductionRoute,
): ProcessStage[] {
  return processStages.filter(
    (stage) =>
      stage !== "delivery" &&
      !(
        isSale(route) &&
        (stage === "film" || stage === "tape" || stage === "slit")
      ),
  );
}
export type ProcessBinding = {
  modelId: string;
  groupId?: string;
  releaseId: string;
  stage: ProcessStage;
  seed?: number;
  deliveryId?: string;
};
// Earliest setup time, in minutes from the order week's Monday 06:00.
// The operation stays on the approved route even if that route is edited.
export type OperationBooking = {
  filmWindow?: number;
  /** Computed only in a compiled schedule, never a saved manual pin. */
  derived?: true;
  cadence?: number;
  duration?: number;
  batch: number;
  step: string;
  assetId: string;
  at: number;
};
// An experiment on the feedback for timed batches of one order. It may
// postpone a release or add a hold, never overrule a failed inspection.
export type ResinReview = {
  delayMinutes: number;
  hold: boolean;
  mixerScrapMinutes?: number;
  coldScrapMinutes?: number;
};
export function validResinReview(value: unknown): value is ResinReview {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value as Partial<ResinReview>;
  const minutes = (n: unknown, min: number) =>
    typeof n === "number" && Number.isInteger(n) && n >= min && n <= WEEK;
  return (
    Object.keys(r).every((k) =>
      [
        "hold",
        "delayMinutes",
        "mixerScrapMinutes",
        "coldScrapMinutes",
      ].includes(k),
    ) &&
    typeof r.hold === "boolean" &&
    minutes(r.delayMinutes, 0) &&
    (r.mixerScrapMinutes === undefined || minutes(r.mixerScrapMinutes, 1)) &&
    (r.coldScrapMinutes === undefined || minutes(r.coldScrapMinutes, 1))
  );
}
// Timed batches use pallet supply by default. An explicit trial also
// opts an older film route into this handling model.
export type ResinSupply = { advanceMinutes: number; delayMinutes: number };
export function validResinSupply(value: unknown): value is ResinSupply {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const trial = value as Partial<ResinSupply>;
  return (
    Object.keys(trial).length === 2 &&
    Object.keys(trial).every(
      (k) => k === "advanceMinutes" || k === "delayMinutes",
    ) &&
    [trial.advanceMinutes, trial.delayMinutes].every(
      (n) =>
        typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= WEEK,
    )
  );
}
export type FilmTrial = { stagingMinutes: number; changeMinutes: number };
export function validFilmTrial(value: unknown): value is FilmTrial {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const trial = value as Partial<FilmTrial>;
  return (
    Object.keys(trial).length === 2 &&
    Object.keys(trial).every(
      (k) => k === "stagingMinutes" || k === "changeMinutes",
    ) &&
    [trial.stagingMinutes, trial.changeMinutes].every(
      (n) =>
        typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= WEEK,
    )
  );
}
export type FilmDraw = {
  unitId: string;
  first: number;
  last: number;
  kg: number;
  leftKg: number;
  start: number;
  end: number;
};
export type FilmReuse = {
  mode: "prefer" | "economic";
  changeMinutes: number;
  beforeMix?: boolean;
};
export function validFilmReuse(value: unknown): value is FilmReuse {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value as Partial<FilmReuse>;
  return (
    Object.keys(r).every(
      (k) => k === "mode" || k === "changeMinutes" || k === "beforeMix",
    ) &&
    Object.hasOwn(r, "mode") &&
    Object.hasOwn(r, "changeMinutes") &&
    (r.beforeMix === undefined ||
      (Object.hasOwn(r, "beforeMix") && typeof r.beforeMix === "boolean")) &&
    (r.mode === "prefer" || r.mode === "economic") &&
    typeof r.changeMinutes === "number" &&
    Number.isInteger(r.changeMinutes) &&
    r.changeMinutes >= 0 &&
    r.changeMinutes <= WEEK
  );
}
export type FilmCampaign = {
  mode: "alternate" | "fixed" | "adaptive";
  setSize: number;
  minLeadMinutes: number;
  crossBatch: boolean;
  rollChangeMinutes: number;
};
export function validFilmCampaign(value: unknown): value is FilmCampaign {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const c = value as Partial<FilmCampaign>;
  const within = (v: unknown, min: number, max: number) =>
    typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
  return (
    Object.keys(c).length === 5 &&
    [
      "mode",
      "setSize",
      "minLeadMinutes",
      "crossBatch",
      "rollChangeMinutes",
    ].every((k) => Object.hasOwn(c, k)) &&
    (c.mode === "alternate" || c.mode === "fixed" || c.mode === "adaptive") &&
    typeof c.crossBatch === "boolean" &&
    within(c.setSize, 1, 160) &&
    within(c.minLeadMinutes, 0, WEEK) &&
    within(c.rollChangeMinutes, 0, WEEK)
  );
}
export type FilmUse = {
  sourceId: string;
  sourceLot: string;
  sourceFilm: string;
  metres: number;
  rolls: number;
  usedM: number;
  replacesFilm: boolean;
  changeMinutes: number;
  mode: FilmReuse["mode"];
  reason: string;
  reserved?: number;
  picked?: number;
  arrived?: number;
  finished?: number;
  expired?: number;
};
export type TapeRun = {
  // The target belongs to the whole tape run. Actual losses advance with
  // the staffed line and can still be partial at the end of the horizon.
  startupTargetM?: number;
  changeoverTargetM?: number;
  startupScrapM?: number;
  changeoverScrapM?: number;
  remnantMinutes?: number;
  returns?: {
    id: string;
    side: "upper" | "lower";
    metres: number;
    status:
      | "waiting"
      | "frozen"
      | "scrap"
      | "expired"
      | "reserved"
      | "withdrawn"
      | "used";
    target?: string;
    frozen?: number;
  }[];
  id: string;
  parents: string[];
  rolls: number;
  lengthM: number;
  upperM: number;
  lowerM: number;
  fibreM: number;
  upperUsedM: number;
  lowerUsedM: number;
  fibreUsedM: number;
  upperStockM: number;
  lowerStockM: number;
  fibreKg?: number;
  fibreUsedKg?: number;
  readyAt: number;
  creelAt: number;
  started?: number;
  finished?: number;
  wound: number[];
  draws: {
    start: number;
    end: number;
    roll: number;
    metres: number;
    startupScrapM?: number;
    changeoverScrapM?: number;
    fibreKg?: number;
    upperM: number;
    lowerM: number;
    fibreM: number;
  }[];
  changes: number;
  changeMinutes: number;
};
export type FilmRollPolicy = {
  dailyM: number;
  packMinutes: number;
  labelMinutes: number;
  directMinutes: number;
};
export function validFilmRolls(value: unknown): value is FilmRollPolicy {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = [
    "dailyM",
    "packMinutes",
    "labelMinutes",
    "directMinutes",
  ] as const;
  const policy = value as Partial<FilmRollPolicy>;
  return (
    Object.keys(value).length === keys.length &&
    keys.every((key) => {
      const n = policy[key];
      return (
        Object.hasOwn(value, key) &&
        typeof n === "number" &&
        Number.isInteger(n) &&
        n >= 0 &&
        n <= (key === "dailyM" ? 1_000_000 : WEEK)
      );
    })
  );
}
export type FilmRun = {
  webDraw?: {
    netTargetM: number;
    startupTargetM: number;
    changeoverTargetM: number;
    goodM: number;
    startupM: number;
    changeoverM: number;
  };
  reuse?: FilmUse;
  roll?: {
    lengthM: number;
    crateKg: number;
    campaign?: {
      mode: FilmCampaign["mode"];
      leadMinutes: number;
      size: number;
      paperChanges: number;
      paperSwitch?: boolean;
      reason: string;
    };
    tapeId?: string;
    wound?: number;
    wrapped?: number;
    labelled?: number;
    sampled?: number;
    heldAt?: number;
    destination?: "freezer" | "tape";
    demandAt?: number;
  };
  id: string;
  stage: "upper" | "lower";
  demandKg: number;
  usedKg: number;
  inputs: { materialId?: string; name: string; amount: number; unit: string }[];
  stagingAt?: number;
  stagedAt?: number;
  started?: number;
  coatingAt?: number;
  coatedAt?: number;
  finished?: number;
  setupMinutes: number;
  cleanMinutes: number;
  coatingMinutes: number;
  changeMinutes: number;
  changes: number;
  draws: FilmDraw[];
};
export type WeekOrder = {
  filmRolls?: FilmRollPolicy;
  filmCampaign?: FilmCampaign;
  filmReuse?: FilmReuse;
  filmTrial?: FilmTrial;
  resinSupply?: ResinSupply;
  resinReview?: ResinReview;
  bookings?: OperationBooking[];
  process?: ProcessBinding;
  additionalProcesses?: ProcessBinding[];
  id: string;
  routeId: string;
  batches: number;
  release: number;
  due: number;
  priority: number;
  target?: number;
  tolerance?: number;
  filmM?: number;
  tapeM?: number;
  commitmentId?: string;
};
// Existing weekly studies store the first binding directly on the order.
// Execution follows the physical route, independently of the order of entry.
export function orderProcesses(order: WeekOrder): ProcessBinding[] {
  return order.process
    ? [order.process, ...(order.additionalProcesses ?? [])]
    : [];
}
// Long-term demand is a commercial commitment, with no machine allocation.
export type Commitment = {
  id: string;
  productId: string;
  week: number;
  target: number;
  tolerance: number;
  priority: number;
  due: number;
};
export type WeekPlan = {
  rules?: import("./planning-rules").PlanningRules;
  orders: WeekOrder[];
  campaign: number;
  campaigns?: Record<string, number>;
  frozen?: boolean;
  seed?: number;
  commitments?: Commitment[];
};
export type TravelLeg = { from: string; to: string; minutes: number };
export type WeekOptions = {
  plantFleet?: boolean;
  plantStations?: boolean;
  uncertainty?: Partial<
    Record<
      "slitterStops" | "receiptDelayHours",
      import("./distribution").Distribution
    >
  >;
  breakMode?: import("./shift-policy").BreakMode;
  travelTimes?: TravelLeg[];
  followMachine?: boolean;
  stagingBufferMinutes?: number;
  isolateExpiredRolls?: boolean;
  dynamicLogistics?: boolean;
  combineRolls?: boolean;
  prioritizeOuttime?: boolean;
  maxQueueHours?: number;
  protectColdPickup?: boolean;
  reschedulePickup?: boolean;
  dispatchLeadMinutes?: number;
  receiptDelayHours?: number;
  dynamicMaterials?: boolean;
  drivers?: number;
  rollBuffers?: boolean;
  slitterStops?: number;
  defectMinutes?: number;
  pickupHours?: number;
  pickupEarlyHours?: number;
  pickupHour?: number;
  outageAsset?: string;
  outageStart?: number;
  outageMinutes?: number;
  sampleStaff?: boolean;
  bypass: boolean;
  production24: boolean;
  logistics24: boolean;
  lab24: boolean;
  vehicles: number;
  vehicleSlots: number;
  returnMinutes: number;
  labSlots: number;
  labMinutes: number;
  coldMinutes: number;
  freezerSlots?: number;
  freezerOpening?: number;
  thawSlots?: number;
  crewBonus: number;
  fasterAsset?: string;
  packaging: "recipe" | "drums" | "moulds";
  width: number;
};
export type EventKind =
  | "work"
  | "setup"
  | "blocked"
  | "staff"
  | "closed"
  | "lab"
  | "move"
  | "storage"
  | "thaw"
  | "wait"
  | "sample"
  | "handling"
  | "loss";
export type WeekEvent = {
  // A batch waiting for inputs has not yet occupied its mixer.
  materialWait?: {
    machineId: string;
    operation: string;
    status: "released" | "held" | "pending";
    blockingId?: string;
  };
  rollHandling?: true;
  scrapKg?: number;
  waitingForCharge?: string;
  // Only the interval completing the phase gets a material record.
  // An inspection reports a deficit. Only charge and topUp add material.
  mix?: {
    phase: string;
    materialId: string;
    unit: string;
    amount: number;
    kind: "charge" | "check" | "topUp" | "recheck";
  };
  maintenance?: true;
  machineHold?: "waiting" | "unavailable";
  itemIds?: string[];
  signal?: boolean;
  transportPhase?: "empty" | "pickup" | "loaded" | "dropoff";
  driverId?: string;
  progressStart?: number;
  progressEnd?: number;
  stopIndex?: number;
  stock?: "film" | "tape" | "finished";
  // A planned wait reserves no staff or machine time.
  plannedAt?: number;
  processStage?: ProcessStage;
  processOwner?: FlowOwner;
  service?: "lab" | "logistics";
  // A decision can hold up the lot without occupying a lab station.
  resinWait?: "release" | "feedback";
  blockId?: string;
  assetId: string;
  lotId: string;
  start: number;
  end: number;
  kind: EventKind;
  label: string;
  from?: string;
  to?: string;
  units?: number;
  crew?: string[];
  resource?: string;
  itemId?: string;
};
export type Unit = {
  thawReserved?: number;
  thawed?: number;
  warmed?: number;
  feedPickup?: number;
  atFilm?: number;
  fill?: {
    containers: number;
    lastKg: number;
    started?: number;
    ready?: number;
  };
  id: string;
  usedKg: number;
  kg: number;
  slots: number;
  pickup?: number;
  frozen?: number;
  exit?: number;
  arrived?: number;
  consumed?: number;
};
export type WeekItem = {
  removedAt?: number;
  frozen?: number;
  exit?: number;
  consumed?: number;
  available?: number;
  id: string;
  // Several master rolls can share one tape-line operation.
  workId?: string;
  parents: string[];
  kind: "upper" | "lower" | "tape" | "slit";
  at: number;
  assetId: string;
  release?: number;
  area: number;
  expires: number;
};
export type WeekProcessRun = {
  /** Plant clock when the required material became available to the order. */
  releasedAt?: number;
  preparedInAdvance?: true;
  stage: ProcessStage;
  itemId?: string;
  modelId: string;
  started: number;
  seed: number;
  result: import("./process-v7").ProcessResult;
  released?: boolean;
  sharedWith?: string;
};
export type MixCheck = {
  at: number;
  skipped: boolean;
  reason: string;
  resinKg: number;
  films: number;
  replaced: number;
  paperM: number;
  // Gross inputs removed at release, before any picking or heating.
  released: {
    materialId: string;
    name: string;
    unit: string;
    amount: number;
  }[];
};
export type WeekLot = {
  mixCheck?: MixCheck;
  filmRuns?: FilmRun[];
  tapeRuns?: TapeRun[];
  tapeSupply?: import("./tape-supply").TapeSupply[];
  fixedScrap?: {
    operation: string;
    machineId: string;
    unit: "m" | "kg";
    startup: number;
    changeover: number;
  }[];
  supply?: {
    filmId: string;
    target?: number;
    planned?: number;
    reservedAt?: number;
    coldReady?: number;
    requested?: number;
  };
  stockRuns?: WeekProcessRun[];
  stockUses?: import("./inventory-policy").StockUse[];
  rollLosses?: {
    ids: string[];
    itemId: string;
    at: number;
    bundles: number;
    area: number;
  }[];
  handedOverArea?: number;
  handedOverLength?: number;
  expiredItemId?: string;
  lastDraw?: number;
  shipReady?: number;
  pickupAt?: number;
  process?: WeekProcessRun;
  processRuns?: WeekProcessRun[];
  lengthM?: number;
  id: string;
  orderId: string;
  routeId: string;
  product: string;
  kg: number;
  packs: string;
  units: Unit[];
  items: WeekItem[];
  start?: number;
  batchEnd?: number;
  mixerFree?: number;
  filling?: {
    container: string;
    quantity: number;
    perSlot: number;
    containers: number;
    minutes: number;
    cleanMinutes: number;
    lastKg: number;
    filledAt?: number;
    lastPickup?: number;
    blockedMinutes: number;
    heldAt?: number;
    mixerClearedAt?: number;
    coldClearedAt?: number;
    waiting?: { since: number; label: string };
  };
  ready?: number;
  labEnd?: number;
  filmStart?: number;
  end?: number;
  expires?: number;
  plannedArea: number;
  plannedSaleKg?: number;
  saleKg?: number;
  area: number;
  usedKg: number;
  status: "open" | "complete" | "expired" | "blocked" | "partial";
  reason: string;
};
export type WeekResult = {
  planning?: import("./planner-runtime").PlanningLog;
  inventory?: import("./inventory-policy").InventoryRecord[];
  materialPlan?: import("./dynamic-materials").MaterialPlan;
  purchases?: import("./purchase-timing").PurchaseTrace[];
  purchaseLots?: import("./inventory-ledger").InventoryLot[];
  maintenance?: import("./maintenance-runtime").MaintenanceReport;
  kanban?: import("./kanban-runtime").KanbanReport;
  shifts?: import("./shift-calendar").ShiftReport;
  loadedTrips?: number;
  paperChanges?: number;
  remainders?: import("./material-balance").Remainder[];
  support?: import("./support-runtime").SupportSummary;
  lots: WeekLot[];
  events: WeekEvent[];
  area: number;
  plannedArea: number;
  plannedSaleKg: number;
  saleKg: number;
  onTime: number;
  totalOrders: number;
  dueOrders: number;
  dueOnTime: number;
  capacity: Record<string, number>;
  opening?: Record<string, number>;
  issues: string[];
  setup: number;
  peak: Record<string, number>;
};
