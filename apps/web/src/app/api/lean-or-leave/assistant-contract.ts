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

function target(item: unknown): item is Target {
  return (
    only(item, "id", "label", "kind", "current", "unit", "impact", "pending") &&
    text(item.id, 180) &&
    text(item.label, 240) &&
    (item.kind === "number" || item.kind === "triangular") &&
    text(item.current, 300, true) &&
    text(item.unit, 40, true) &&
    text(item.impact, 600, true) &&
    (item.pending == null || text(item.pending, 300, true))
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
    targets.length > 160 ||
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
  for (const item of changes) {
    if (
      !only(item, "id", "reason", "values", "assumption") ||
      !text(item.id, 180) ||
      !text(item.reason, 600) ||
      typeof item.assumption !== "boolean" ||
      !Array.isArray(item.values) ||
      item.values.length > 3 ||
      !item.values.every(Number.isFinite)
    )
      throw Error();
    const kind = allowed.get(item.id);
    if (!kind || !allowed.delete(item.id)) throw Error();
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
