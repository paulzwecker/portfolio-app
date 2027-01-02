import type { FlowOwner, Point, Shift } from "./model";
import type { DataKey, ProcessFacts } from "./process-data";

// Module interfaces reference definition IDs. Only the projected workflow
// knows which instance owns the actual execution IDs.
export type ModuleField =
  | "materialId"
  | "from"
  | "to"
  | "assetId"
  | "minutes"
  | "alternatives"
  | "repeatCount"
  | "demandQuantity"
  | "carriersPerTrip"
  | "cargo";
export type ModuleParameter = { key: string; field: ModuleField };
export type ModulePort = {
  key: string;
  direction: "in" | "out";
  kind: NonNullable<ProcessEdge["kind"]>;
  name: string;
  when?: string;
};
export type ProcessComponent = {
  /** A temporary visitor exists from activation to the handoff. */
  visit?: "truck" | "van" | "visitor";
  /** Absent keeps the previous material/destination bindings. [] locks all fields. */
  parameters?: ModuleParameter[];
  /** Absent keeps the previous open boundary. [] closes it. */
  ports?: ModulePort[];
  id: string;
  name: string;
  graph: ProcessGraph;
};
export type Binding = { key: string } & Pick<ProcessBlock, ModuleField>;
export type Instance = {
  componentId: string;
  members: { key: string; id: string }[];
  bindings?: Binding[];
};
export type ProcessGroup = {
  shared?: Instance;
  id: string;
  name: string;
  parentId?: string;
  position?: Point;
};
export type ProcessResource = { id: string; name: string; capacity: number };
export type ProcessKind =
  | "activity"
  | "transport"
  | "message"
  | "decision"
  | "wait"
  | "split"
  | "join"
  | "event";
export type ProcessCondition =
  "product" | "warm" | "crew" | "signal" | "suspect" | "inventory" | "cargo";
export type ProcessOutcome = string;
export type ResultOption = { id: string; name: string; probability: number };
export type Measurement = { name: string; value: number; unit: string };
export type Comparison = {
  operator: "lt" | "lte" | "eq" | "gte" | "gt";
  value: number;
};

// First state is the entry point. Empty targets finish this activity.
// An optional signal guards entry, a condition chooses the exit transition.
export type ProcessState = {
  id: string;
  name: string;
  minutes: number;
  signal?: string;
  next?: string;
  condition?: ProcessCondition;
  value?: string;
  otherwise?: string;
};
export type ProcessBlock = {
  /** Plain timed work. Release resources before acquiring them for each next cycle. */
  repeatCount?: number;
  /** A trip may carry fewer if space or stock is scarce. Absent = one atomic transfer. */
  carriersPerTrip?: number;
  /** Minimum requested in the material's catalogue unit. Supply draws whole
   * released carriers from the manifests of this process run only. */
  demandQuantity?: number;
  /** Manifest-specific actions reference a local step, never a lot label. */
  cargoAction?: import("./cargo-stock").CargoAction;
  cargoSource?: string;
  /** Manifest in handling order. Actual values are scenario inputs, not inventory. */
  cargo?: import("./process-cargo").CargoUnit[];
  /** Private source reference from a reviewed VSM, excluded from public snapshots. */
  mapSource?: string;
  /** Instantaneous snapshot of a value in this process instance. */
  read?: DataKey;
  /** First and second operands follow the order of incoming edges. */
  predicate?: { operator: Comparison["operator"]; value?: number };
  flowRole?: import("./material-flow").MaterialRole;
  /** Optional single-trial quantity in the material's own unit. */
  amount?: number;
  // Completing this block prevents the weekly check from releasing the lot.
  hold?: true;
  outcomes?: ResultOption[];
  outcomeSource?: import("./distribution").Evidence;
  measurement?: Measurement;
  compare?: Comparison;
  inputRequired?: boolean;
  maxMinutes?: number;
  durationDistribution?: import("./distribution").Distribution;
  owner?: FlowOwner;
  id: string;
  name: string;
  groupId?: string;
  kind: ProcessKind;
  minutes?: number;
  people?: number;
  assetId?: string;
  /** Ordered eligible fallback resources, after the preferred asset. */
  alternatives?: string[];
  /** Release the actual chosen resource when this downstream step finishes. */
  holdUntil?: string;
  skillId?: string;
  from?: string;
  to?: string;
  materialId?: string;
  signal?: string;
  condition?: ProcessCondition;
  value?: string;
  times?: { people: number; minutes: number }[];
  priority?: number;
  position?: Point;
  states?: ProcessState[];
};
export type ProcessEdge = {
  mapSource?: string;
  retryLimit?: number;
  owner?: FlowOwner;
  minutes?: number;
  people?: number;
  from: string;
  to: string;
  when?: ProcessOutcome;
  kind?: "material" | "information" | "control";
  name?: string;
};

// The group tree is a projection. Execution follows edges across group boundaries.
export type ProcessGraph = {
  groups: ProcessGroup[];
  blocks: ProcessBlock[];
  edges: ProcessEdge[];
  resources?: ProcessResource[];
};
export type ProcessOptions = {
  facts?: ProcessFacts | ((block: ProcessBlock) => ProcessFacts);
  seed?: number;
  forcedOutcomes?: Record<string, string>;
  observeDraw?: (
    block: ProcessBlock,
    attempt: number,
    kind: "outcome" | "minutes",
    value: number,
  ) => void;
  productId?: string;
  shift?: Shift;
  crewLimit?: number;
  extraPeople?: number;
  suspect?: boolean;
  signals?: string[];
  warm?: boolean;
};
export type ProcessStatus =
  "idle" | "ready" | "waiting" | "active" | "done" | "blocked" | "skipped";
export type ProcessStep = {
  resourceId?: string;
  blockId: string;
  ready?: number;
  blockedBy?: string[];
  start?: number;
  end?: number;
  state: ProcessStatus;
  wait: number;
  reason: string;
  crew: string[];
  outcome?: ProcessOutcome;
};
export type ProcessEvent = {
  resourceId?: string;
  releases?: { blockId: string; resourceId: string }[];
  blockId: string;
  at: number;
  state: ProcessStatus;
  reason: string;
  stateId?: string;
  outcome?: ProcessOutcome;
};
export type ProcessCycle = {
  blockId: string;
  index: number;
  ready: number;
  start: number;
  end?: number;
  cancelledAt?: number;
  resourceId?: string;
  crew: string[];
  carrierIds?: string[];
  /** Snapshot for repeat trips with opened packs. */
  carrierAmounts?: number[];
  /** A pooled trip can contain identical carrier labels from different visits. */
  sourceIds?: string[];
  paused?: number;
};
export type ProcessResult = {
  // Timed edges are real work. Their local task IDs never identify an
  // editable block on the canvas.
  handovers?: {
    step: ProcessStep;
    label: string;
    owner?: FlowOwner;
    critical?: true;
  }[];
  cycles?: ProcessCycle[];
  stock?: import("./cargo-stock").CargoStockEvent[];
  /** Observed checks only. Cancelled or pending units do not create a receipt. */
  cargo?: import("./process-cargo").CargoTransfer[];
  ownerMinutes?: Partial<Record<FlowOwner, number>>;
  steps: ProcessStep[];
  duration: number;
  issues: string[];
  complete: boolean;
  personMinutes: number;
  events: ProcessEvent[];
  criticalPath: string[];
};

export { isProcessGraph, validateProcess } from "./process-v7-validation";
export { simulateProcess } from "./process-v7-runtime";
