import type { ChatChange, ChatTarget } from "./assistant-types";

export function metres(raw: string) {
  const clean = raw.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(clean)) return;
  const length = Number(clean);
  if (length > 0 && length <= 15000) return length;
}

// Keep the scale in the visible message, like any other user-provided
// dimension. Only the current attachment is sent, never a saved underlay.
export function sketchRequest(reference: string, raw: string, message: string) {
  const length = metres(raw);
  if (!reference.trim() || !length) return;
  return [
    "Draft a plant layout from the attached floor plan.",
    "Known length of " + reference.trim() + " = " + length + " m.",
    message.trim(),
  ]
    .filter(Boolean)
    .join("\n");
}

const isMapTarget = (id: string) => /^(create:)?(location|equipment):/.test(id);

export function layoutTargets(targets: ChatTarget[]) {
  return targets.filter((t) => t.kind === "object" && isMapTarget(t.id));
}

// An ordinary equipment photo can describe a size, not a map position.
// Never apply automatic placement when the user requested a scaled drawing.
export function sketchChanges(changes: ChatChange[], scaled: boolean) {
  const geometry = ["x", "y", "width", "height"];
  return changes.map((change) => {
    const keys = new Set(
      "fields" in change ? change.fields.map((f) => f.key) : [],
    );
    if (!scaled) {
      if (isMapTarget(change.id) && (keys.has("x") || keys.has("y")))
        throw Error(
          "Choose Use as floor plan and give one known length to place objects from an image.",
        );
      return change;
    }
    if (!isMapTarget(change.id) || !geometry.every((k) => keys.has(k)))
      throw Error(
        "The layout needs a position and size for each object. Check the reference or describe a smaller area.",
      );
    return { ...change, assumption: true };
  });
}
