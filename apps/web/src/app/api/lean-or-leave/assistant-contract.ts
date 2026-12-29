import type { components } from "@portfolio/contracts";

type Input = components["schemas"]["TwinChatRequest"];
type Target = components["schemas"]["TwinChatTarget"];
type Output = components["schemas"]["TwinChatResponse"];

// Validate parsed JSON on both sides of the proxy. The browser also checks the
// answer against the exact selection sent, before resolving any live plant IDs.
function only(v: unknown, ...keys: string[]): v is Record<string, unknown> {
  return (
    typeof v === "object" &&
    !!v &&
    !Array.isArray(v) &&
    Object.keys(v).every((key) => keys.includes(key))
  );
}

function text(v: unknown, max: number, allowEmpty = false): v is string {
  return typeof v === "string" && v.length <= max && (allowEmpty || !!v.trim());
}

export function validInlineImage(image: unknown): image is string {
  return (
    typeof image === "string" &&
    image.length <= 2800000 &&
    /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)
  );
}

// Keep references tied to the exact approved catalogue. A creation slot is
// referenceable only after an object has actually been proposed for it.
const layout = [
  "name",
  "kind",
  "width",
  "height",
  "x",
  "y",
  "hall",
  "capacity",
];
const fieldsByEditor = {
  equipment: [...layout, "crew"],
  location: [
    ...layout,
    "machine",
    "material",
    "occupied",
    "incoming",
    "reorderAt",
    "scope",
    "usage",
    "temperatureC",
    "allowed",
    "gate",
    "gateName",
    "gateWall",
    "gatePositionM",
    "gateWidthM",
    "gateRemove",
  ],
  operator: ["shift", "skills", "assignment"],
  material: [
    "name",
    "materialType",
    "container",
    "quantity",
    "unit",
    "storage",
    "containersPerSlot",
    "deliveryLeadDays",
    "minRest",
    "thaw",
    "warm",
    "outtime",
  ],
};
export type Editor = keyof typeof fieldsByEditor;
const required: Record<Editor, string[]> = {
  equipment: ["name", "kind"],
  location: ["name", "kind"],
  operator: ["shift"],
  material: ["name", "container", "quantity", "unit"],
};
const links = {
  material: "material",
  hall: "location",
  machine: "equipment",
  skills: "equipment",
  assignment: "equipment",
};

function objectEditor(id: string): Editor | undefined {
  const create = id.startsWith("create:");
  const parts = (create ? id.slice(7) : id).split(":");
  const [editor, key] = parts;
  if (
    parts.length !== 2 ||
    !Object.hasOwn(fieldsByEditor, editor) ||
    !key.trim()
  )
    return;
  if (
    create
      ? !/^[1-6]$/.test(key)
      : editor === "operator" && !/^P[0-9]{3,8}$/.test(key)
  )
    return;
  return editor as Editor;
}

export function checkObjectChange(
  id: string,
  fields: unknown,
  references: ReadonlyMap<string, Editor>,
) {
  const editor = references.get(id);
  if (!editor || !Array.isArray(fields) || !fields.length || fields.length > 20)
    throw Error();
  const keys = new Map<string, string>();
  for (const f of fields) {
    if (
      !only(f, "key", "value") ||
      !text(f.key, 40) ||
      !text(f.value, 360) ||
      !fieldsByEditor[editor].includes(f.key) ||
      keys.has(f.key)
    )
      throw Error();
    keys.set(f.key, f.value.trim());
  }
  if (
    id.startsWith("create:")
      ? required[editor].some((k) => !keys.has(k))
      : keys.has("kind")
  )
    throw Error();
  const kind = keys.get("kind"),
    type = keys.get("materialType"),
    shift = keys.get("shift");
  if (kind) {
    const kinds =
      editor === "equipment"
        ? ["mixer", "film", "tape", "slitter", "rewinder"]
        : [
            "hall",
            "wall",
            "road",
            "freezer",
            "cold",
            "rack",
            "buffer",
            "lab",
            "inbound",
            "outbound",
            "kanban",
            "room",
          ];
    if (!kinds.includes(kind)) throw Error();
  }
  if (type && !["raw", "wip", "finished", "consumable"].includes(type))
    throw Error();
  if (shift && !["early", "late", "night"].includes(shift)) throw Error();
  if (editor === "location") {
    const scope = keys.get("scope");
    const usage = keys.get("usage");
    const gate = keys.get("gate");
    const gates = [...keys.keys()].filter((k) => k.startsWith("gate"));
    if (
      (scope &&
        (!/^(?:selected|rack|L[1-9]\d*|B[1-9]\d*(?:L[1-9]\d*(?:S[1-9]\d*)?)?)$/.test(
          scope,
        ) ||
          !["usage", "machine", "material", "temperatureC", "allowed"].some(
            (k) => keys.has(k),
          ) ||
          ["occupied", "incoming", "reorderAt"].some((k) => keys.has(k)))) ||
      (usage && !["random", "inbound", "outbound", "kanban"].includes(usage))
    )
      throw Error();
    if (
      gates.length &&
      (!gate ||
        !/^(?:new|G[1-9]\d{0,2})$/.test(gate) ||
        !["N", "E", "S", "W"].includes(keys.get("gateWall") ?? "N") ||
        (gate !== "new" && gates.length === 1) ||
        (keys.has("gateRemove") &&
          (keys.get("gateRemove") !== "yes" ||
            gate === "new" ||
            gates.length !== 2)) ||
        scope ||
        usage)
    )
      throw Error();
  }
  for (const [key, expected] of Object.entries(links)) {
    const value = keys.get(key);
    if (value === undefined || (value === "none" && key !== "hall")) continue;
    const ids =
      key === "skills" || key === "material"
        ? value.split(",").map((i) => i.trim())
        : [value];
    if (
      new Set(ids).size !== ids.length ||
      ids.some((ref) => ref === id || references.get(ref) !== expected)
    )
      throw Error();
  }
}

type Operation = components["schemas"]["TwinProcessOperation"];
const blockFields = [
  "name",
  "kind",
  "group",
  "minutes",
  "people",
  "owner",
  "asset",
  "skill",
  "material",
  "from",
  "to",
  "signal",
  "condition",
  "value",
  "role",
];
const processFields = {
  group: {
    pattern: /^[gG][1-9]\d{0,3}$/,
    fields: ["name", "parent"],
    required: ["name"],
  },
  block: {
    pattern: /^[bB][1-9]\d{0,3}$/,
    fields: blockFields,
    required: ["name", "kind"],
  },
  insert: {
    pattern: /^B[1-9]\d{0,3}$/,
    fields: [...blockFields, "edge"],
    required: ["name", "kind", "edge"],
  },
  edge: {
    pattern: /^[eE][1-9]\d{0,3}$/,
    fields: [
      "from",
      "to",
      "kind",
      "name",
      "when",
      "owner",
      "minutes",
      "people",
    ],
    required: ["from", "to"],
  },
};
const blockKinds = [
  "activity",
  "transport",
  "message",
  "decision",
  "wait",
  "split",
  "join",
  "event",
];
const edgeKinds = ["material", "information", "control"];
const owners = [
  "Planning",
  "Purchasing",
  "Warehouse",
  "Lab",
  "Quality",
  "Production",
  "Maintenance",
  "none",
];
const roles = [
  "order",
  "demand",
  "inventory",
  "available",
  "open",
  "purchase",
  "await",
  "receipt",
  "quarantine",
  "release",
  "putaway",
  "reserve",
  "pick",
  "issue",
  "ready",
  "reorder",
  "arrived",
  "released",
  "laboratory",
  "sample",
];
const conditions = [
  "product",
  "warm",
  "crew",
  "signal",
  "suspect",
  "inventory",
  "none",
];
const processResources = {
  material: ["material"],
  skill: ["equipment"],
  asset: ["equipment", "location"],
  from: ["equipment", "location"],
  to: ["equipment", "location"],
};

// These references are local to one supplied graph. Presentation and graph
// semantics stay in the process editor; this boundary checks scope and shape.
const blockDetailKeys = [
  ...blockFields.filter((key) => !["kind", "group", "name"].includes(key)),
  "ports",
  "locked",
  "phases",
];
const edgeDetailKeys = ["name", "owner", "minutes", "people", "locked"];
function processReferences(current: string) {
  const graph: unknown = JSON.parse(current);
  if (!only(graph, "groups", "blocks", "edges", "focus")) throw Error();
  const refs = new Map<string, boolean>();
  for (const [key, pattern, width] of [
    ["groups", /^g[1-9]\d{0,3}$/, 4],
    ["blocks", /^b[1-9]\d{0,3}$/, 5],
    ["edges", /^e[1-9]\d{0,3}$/, 6],
  ] as const) {
    const rows = graph[key];
    if (!Array.isArray(rows)) throw Error();
    for (const row of rows) {
      if (
        !Array.isArray(row) ||
        row.length !== width ||
        typeof row[0] !== "string" ||
        !pattern.test(row[0]) ||
        refs.has(row[0])
      )
        throw Error();
      const last = row[width - 1];
      if (
        key !== "groups" &&
        !only(last, ...(key === "blocks" ? blockDetailKeys : edgeDetailKeys))
      )
        throw Error();
      const locked =
        key === "groups" ? last : "locked" in last ? last.locked : false;
      if (typeof locked !== "boolean") throw Error();
      refs.set(row[0], locked);
    }
  }
  if (
    "focus" in graph &&
    (typeof graph.focus !== "string" ||
      !graph.focus.startsWith("b") ||
      !refs.has(graph.focus))
  )
    throw Error();
  return refs;
}

// Confirmed object references are optional when reading a local pending
// draft. Model output must reference only the resources on the sent list.
export function checkProcessChange(
  operations: unknown,
  existing: ReadonlyMap<string, boolean>,
  references?: ReadonlyMap<string, string>,
): asserts operations is Operation[] {
  if (
    !Array.isArray(operations) ||
    !operations.length ||
    operations.length > 60 ||
    JSON.stringify(operations).length > 32000
  )
    throw Error(
      "Keep the process proposal within 60 operations and 32,000 characters.",
    );
  const used = new Set(operations.map((item) => item?.ref));
  if (used.size !== operations.length)
    throw Error("Review each group, block and connection only once.");
  const slots = new Set([...existing.keys(), ...used]);
  for (const item of operations) {
    if (
      !only(item, "op", "ref", "fields") ||
      typeof item.op !== "string" ||
      !Object.hasOwn(processFields, item.op)
    )
      throw Error("Unknown process operation.");
    const { op, ref, fields } = item;
    const rule = processFields[op as Operation["op"]];
    if (
      !text(ref, 5) ||
      !rule.pattern.test(ref) ||
      (/^[gbe]/.test(ref) && existing.get(ref) !== false)
    )
      throw Error("Choose an editable item in this process.");
    if (!Array.isArray(fields) || !fields.length || fields.length > 20)
      throw Error("Check the number of process fields.");
    const values = new Map<string, string>();
    for (const field of fields) {
      if (
        !only(field, "key", "value") ||
        !text(field.key, 40) ||
        !text(field.value, 360) ||
        !rule.fields.includes(field.key) ||
        values.has(field.key)
      )
        throw Error("Complete each permitted process field once.");
      values.set(field.key, field.value.trim());
    }
    if (/^[GBE]/.test(ref) && !rule.required.every((k) => values.has(k)))
      throw Error("Complete the required fields for this new process item.");
    if (op === "insert") {
      const edge = values.get("edge")!;
      if (
        !edge.startsWith("e") ||
        existing.get(edge) !== false ||
        used.has(edge)
      )
        throw Error("Use each editable connection only once.");
      used.add(edge);
    }
    if (
      op === "block" &&
      ref.startsWith("b") &&
      (values.has("kind") || values.has("role"))
    )
      throw Error("The kind and role of an existing block are fixed.");
    for (const [key, choices] of [
      ["kind", op === "edge" ? edgeKinds : blockKinds],
      ["role", roles],
      ["condition", conditions],
      ["owner", owners],
    ] as const) {
      const value = values.get(key);
      if (value && !choices.includes(value))
        throw Error("Choose a supported process " + key + ".");
    }
    for (const key of ["minutes", "people"]) {
      const value = values.get(key);
      if (
        value &&
        (!/^\d{1,7}$/.test(value) ||
          Number(value) > (key === "people" ? 30 : 1_000_000))
      )
        throw Error(
          key === "people"
            ? "Use a whole number of people from 0 to 30."
            : "Use whole minutes from 0 to 1,000,000.",
        );
    }
    const group = values.get(op === "group" ? "parent" : "group");
    if (
      group &&
      group !== "none" &&
      (!slots.has(group) ||
        !/^[gG]/.test(group) ||
        group === ref ||
        existing.get(group))
    )
      throw Error("Choose a valid, editable parent group.");
    if (op === "edge") {
      for (const key of ["from", "to"]) {
        const id = values.get(key);
        if (id && (!slots.has(id) || !/^[bB]/.test(id)))
          throw Error("Choose a block in this process.");
      }
    } else {
      for (const [key, categories] of Object.entries(processResources)) {
        const id = values.get(key);
        if (
          id &&
          id !== "none" &&
          (id.startsWith("create:") ||
            !categories.includes(objectEditor(id) ?? "") ||
            (references && !categories.includes(references.get(id) ?? "")))
        )
          throw Error("Choose a confirmed resource in this plant.");
      }
    }
  }
}

function target(item: unknown): item is Target {
  if (
    !only(
      item,
      "id",
      "label",
      "kind",
      "current",
      "unit",
      "impact",
      "pending",
    ) ||
    !text(item.id, 180) ||
    !text(item.label, 240) ||
    !text(item.unit, 40, true) ||
    !text(item.impact, 600, true)
  )
    return false;
  if (item.kind === "process") {
    const id = item.id.slice(8);
    if (
      !item.id.startsWith("process:") ||
      !id.trim() ||
      id.includes(":") ||
      !text(item.current, 48000)
    )
      return false;
    const refs = processReferences(item.current);
    if (item.pending != null) {
      if (!text(item.pending, 32000)) return false;
      checkProcessChange(JSON.parse(item.pending), refs);
    }
    return true;
  }
  const limit = item.kind === "object" ? 1200 : 300;
  return (
    (item.kind === "number" ||
      item.kind === "triangular" ||
      (item.kind === "object" && !!objectEditor(item.id))) &&
    text(item.current, limit, true) &&
    (item.pending == null || text(item.pending, limit, true))
  );
}

function cell(v: unknown, max: number, empty = false): v is string {
  return (
    typeof v === "string" &&
    Array.from(v).length <= max &&
    (empty || !!v.trim()) &&
    !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v)
  );
}

type Simulation = components["schemas"]["TwinSimulationRequest"];
// Bound the wire format independently of the plant and simulation code. The
// editor applies its own readiness and resource checks to the current study.
const hourBounds = [0, 52 * 7 * 24 - 1] as const;
const bounds: Record<
  Exclude<Simulation["lever"], "current">,
  readonly [number, number]
> = {
  labStaff: [1, 7],
  vehicles: [1, 200],
  campaign: [1, 8],
  labSlots: [1, 200],
  crewBonus: [0, 30],
  freezerSlots: [1, 1_000_000],
  film: hourBounds,
  tape: hourBounds,
  slit: hourBounds,
  cadence: hourBounds,
};

function simulationDraft(
  input: unknown,
  targets: readonly Target[],
  focus?: string | null,
): Simulation | undefined {
  if (input == null) return;
  if (
    focus != null ||
    !only(
      input,
      "mode",
      "scope",
      "targetId",
      "lever",
      "values",
      "weeks",
      "trials",
      "metric",
      "includeCost",
      "question",
      "rationale",
    )
  )
    throw Error();
  const {
    mode,
    scope,
    targetId,
    lever,
    values,
    weeks,
    trials,
    metric,
    includeCost,
    question,
    rationale,
  } = input;
  if (
    (mode !== "check" && mode !== "experiment") ||
    (scope !== "lab" &&
      scope !== "receipt" &&
      scope !== "planning" &&
      scope !== "production") ||
    !cell(targetId, 180, true) ||
    (targetId &&
      !targets.some((t) => t.kind === "process" && t.id === targetId)) ||
    typeof lever !== "string" ||
    (lever !== "current" && !Object.hasOwn(bounds, lever)) ||
    !Array.isArray(values) ||
    values.length > 6 ||
    new Set(values).size !== values.length ||
    typeof weeks !== "number" ||
    !Number.isInteger(weeks) ||
    weeks < 1 ||
    weeks > 52 ||
    typeof trials !== "number" ||
    !Number.isInteger(trials) ||
    trials < 2 ||
    trials > 100_000 ||
    trials * values.length > 200_000 ||
    typeof metric !== "string" ||
    ![
      "otif",
      "dueRate",
      "area",
      "staffWaitMinutes",
      "labWaitMinutes",
      "freezerPeak",
      "releaseHours",
      "blocked",
    ].includes(metric) ||
    ((lever === "labStaff" || metric === "labWaitMinutes") &&
      scope !== "lab") ||
    typeof includeCost !== "boolean" ||
    !cell(question, 300) ||
    !cell(rationale, 300)
  )
    throw Error();
  if (lever === "current") {
    if (values.length) throw Error();
  } else {
    const [min, max] = bounds[lever as keyof typeof bounds];
    if (
      mode === "check" ||
      !values.length ||
      !values.every((v) => Number.isInteger(v) && v >= min && v <= max)
    )
      throw Error();
  }
  return {
    mode,
    scope,
    targetId,
    lever: lever as Simulation["lever"],
    values,
    weeks,
    trials,
    metric: metric as Simulation["metric"],
    includeCost,
    question: question.trim(),
    rationale: rationale.trim(),
  };
}

export function assistantRequest(input: unknown): Input {
  if (
    !only(
      input,
      "message",
      "image",
      "history",
      "targets",
      "context",
      "focus",
      "simulation",
    )
  )
    throw Error();
  const { message, image, history, targets, context, focus } = input;
  if (
    !text(message, 6000, true) ||
    (!message.trim() && !image) ||
    (image != null && !validInlineImage(image)) ||
    !text(context, 240, true) ||
    !Array.isArray(history) ||
    history.length > 12 ||
    !history.every(
      (t) =>
        only(t, "role", "text") &&
        (t.role === "user" || t.role === "assistant") &&
        text(t.text, 6000, true),
    ) ||
    !Array.isArray(targets) ||
    targets.length > 320 ||
    !targets.every(target)
  )
    throw Error();
  const ids = new Set(targets.map((t) => t.id));
  if (
    ids.size !== targets.length ||
    (focus != null && (!text(focus, 180) || !ids.has(focus)))
  )
    throw Error();
  const simulation = simulationDraft(input.simulation, targets, focus);
  const metadata = {
    message,
    history,
    targets,
    context,
    focus,
    ...(simulation && { simulation }),
  };
  if (new TextEncoder().encode(JSON.stringify(metadata)).length > 200000)
    throw Error();
  return { ...metadata, image };
}

type BacklogItem = components["schemas"]["TwinBacklogItem"];

export function isBacklogItem(input: unknown): input is BacklogItem {
  if (
    !only(
      input,
      "component",
      "purpose",
      "priority",
      "rationale",
      "kind",
      "targetId",
      "question",
    )
  )
    return false;
  const { component, purpose, priority, rationale, kind, targetId, question } =
    input;
  return (
    cell(component, 100) &&
    cell(purpose, 300) &&
    cell(rationale, 240) &&
    cell(question, 240) &&
    (priority === "high" || priority === "medium" || priority === "low") &&
    (kind === "component" || kind === "model" || kind === "evidence") &&
    cell(targetId, 180, true) &&
    targetId === targetId.trim() &&
    !targetId.startsWith("create:")
  );
}

export function assistantReply(
  input: unknown,
  targets: readonly Target[],
  focus?: string | null,
  discussingSimulation = false,
): Output {
  if (!only(input, "reply", "questions", "changes", "backlog", "simulation"))
    throw Error();
  const { reply, questions, changes, backlog = [] } = input;
  const simulation = simulationDraft(input.simulation, targets, focus);
  if (
    !text(reply, 6000) ||
    !Array.isArray(questions) ||
    questions.length > 12 ||
    !questions.every((q) => text(q, 600)) ||
    !Array.isArray(changes) ||
    changes.length > 30 ||
    (changes.length > 0 && (simulation || discussingSimulation)) ||
    !Array.isArray(backlog) ||
    backlog.length > 8 ||
    !backlog.every(isBacklogItem) ||
    backlog.some(
      (item) => item.targetId && !targets.some((t) => t.id === item.targetId),
    )
  )
    throw Error();
  const allowed = new Map(
    targets
      .filter((t) => focus == null || t.id === focus)
      .map((t) => [t.id, t.kind]),
  );
  const proposed = new Set(changes.map((item) => item?.id));
  const references = new Map<string, Editor>();
  for (const t of targets) {
    if (
      t.kind === "object" &&
      (!t.id.startsWith("create:") || proposed.has(t.id) || t.pending?.trim())
    ) {
      const editor = objectEditor(t.id);
      if (!editor) throw Error();
      references.set(t.id, editor);
    }
  }
  for (const item of changes) {
    if (
      !only(
        item,
        "id",
        "reason",
        "values",
        "fields",
        "operations",
        "assumption",
      ) ||
      !text(item.id, 180) ||
      !text(item.reason, 600) ||
      typeof item.assumption !== "boolean"
    )
      throw Error();
    const kind = allowed.get(item.id);
    if (!kind || !allowed.delete(item.id)) throw Error();
    if (kind === "process") {
      if ("values" in item || "fields" in item) throw Error();
      const graph = targets.find((t) => t.id === item.id)!;
      checkProcessChange(
        item.operations,
        processReferences(graph.current),
        references,
      );
      continue;
    }
    if ("operations" in item) throw Error();
    if (kind === "object") {
      if ("values" in item) throw Error();
      checkObjectChange(item.id, item.fields, references);
      continue;
    }
    if (
      "fields" in item ||
      !Array.isArray(item.values) ||
      item.values.length > 3 ||
      !item.values.every(Number.isFinite)
    )
      throw Error();
    const [a, b, c] = item.values;
    if (kind === "number") {
      if (item.values.length !== 1 || Math.abs(a) > Number.MAX_SAFE_INTEGER)
        throw Error();
    } else if (
      item.values.length &&
      !(
        item.values.length === 3 &&
        a >= 0 &&
        a <= b &&
        b <= c &&
        a < c &&
        c <= 1000000
      )
    )
      throw Error();
  }
  return {
    reply,
    questions,
    changes,
    ...(simulation && { simulation }),
    ...(backlog.length && {
      backlog: backlog.map((item) => ({
        ...item,
        component: item.component.trim(),
        purpose: item.purpose.trim(),
        rationale: item.rationale.trim(),
        question: item.question.trim(),
      })),
    }),
  };
}
