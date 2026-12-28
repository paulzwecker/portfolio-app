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
  for (const [key, expected] of Object.entries(links)) {
    const value = keys.get(key);
    if (value === undefined || (value === "none" && key !== "hall")) continue;
    const ids =
      key === "skills" ? value.split(",").map((i) => i.trim()) : [value];
    if (
      new Set(ids).size !== ids.length ||
      ids.some((ref) => ref === id || references.get(ref) !== expected)
    )
      throw Error();
  }
}

function target(item: unknown): item is Target {
  return (
    only(item, "id", "label", "kind", "current", "unit", "impact", "pending") &&
    text(item.id, 180) &&
    text(item.label, 240) &&
    (item.kind === "number" ||
      item.kind === "triangular" ||
      (item.kind === "object" && !!objectEditor(item.id))) &&
    text(item.current, item.kind === "object" ? 1200 : 300, true) &&
    text(item.unit, 40, true) &&
    text(item.impact, 600, true) &&
    (item.pending == null ||
      text(item.pending, item.kind === "object" ? 1200 : 300, true))
  );
}

export function assistantRequest(input: unknown): Input {
  if (
    !only(input, "message", "image", "history", "targets", "context", "focus")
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
  const metadata = { message, history, targets, context, focus };
  if (new TextEncoder().encode(JSON.stringify(metadata)).length > 200000)
    throw Error();
  return { ...metadata, image };
}

export function assistantReply(
  input: unknown,
  targets: readonly Target[],
  focus?: string | null,
): Output {
  if (!only(input, "reply", "questions", "changes")) throw Error();
  const { reply, questions, changes } = input;
  if (
    !text(reply, 6000) ||
    !Array.isArray(questions) ||
    questions.length > 12 ||
    !questions.every((q) => text(q, 600)) ||
    !Array.isArray(changes) ||
    changes.length > 30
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
      !only(item, "id", "reason", "values", "fields", "assumption") ||
      !text(item.id, 180) ||
      !text(item.reason, 600) ||
      typeof item.assumption !== "boolean"
    )
      throw Error();
    const kind = allowed.get(item.id);
    if (!kind || !allowed.delete(item.id)) throw Error();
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
  return { reply, questions, changes };
}
