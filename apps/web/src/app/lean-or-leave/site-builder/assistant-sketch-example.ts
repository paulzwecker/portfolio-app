import { metres } from "./assistant-floor-plan";
import type { ObjectChange } from "./assistant-types";

// A disclosed local illustration for disconnected previews. The diagram and
// the staged edits use the same proportions. All weights and crews stay at
// the editor defaults, just as when adding a blank object by hand.
export const sampleSketch = [
  { kind: "hall", name: "Mixing hall", x: 10, y: 10, width: 60, height: 40 },
  { kind: "room", name: "Raw store", x: 85, y: 10, width: 17, height: 13 },
  { kind: "freezer", name: "Freezer", x: 85, y: 35, width: 19, height: 13 },
  { kind: "mixer", name: "M1", x: 35, y: 25, width: 10, height: 11 },
  { kind: "inbound", name: "M1 delivery", x: 15, y: 27, width: 12, height: 7 },
  { kind: "outbound", name: "M1 pickup", x: 52, y: 27, width: 12, height: 7 },
] as const;
export const sketchPrompt =
  "Sketch a mixing hall with M1, delivery and pickup, a raw store and a freezer.";
const question = "How wide is the mixing hall in metres?";

export function sketchExample(message: string, lastReply?: string) {
  const request = message === sketchPrompt.slice(0, -1);
  if (!request && !lastReply?.includes(question)) return;
  const length = metres(message.replace(/\s*(m|metres?|meters?)$/i, ""));
  if (!length)
    return {
      reply: question + " Try “60 m” to set the scale for this example.",
      questions: [question],
      changes: [],
    };

  const scale = (n: number) =>
    String(Number(((n * length) / sampleSketch[0].width).toFixed(2)));
  let location = 0;
  const hall = "create:location:1";
  const machine = "create:equipment:1";
  const changes = sampleSketch.map(
    ({ kind, name, x, y, width, height }): ObjectChange => {
      const handoff = kind === "inbound" || kind === "outbound";
      const fields = {
        kind,
        name,
        x: scale(x),
        y: scale(y),
        width: scale(width),
        height: scale(height),
        ...((handoff || kind === "mixer") && { hall }),
        ...(handoff && { machine }),
      };
      return {
        id: kind === "mixer" ? machine : "create:location:" + ++location,
        fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
        reason: "Sample sketch scaled to a hall width of " + length + " m.",
        assumption: true,
      };
    },
  );
  return {
    reply:
      "Review the six outlines and adjust their positions on the map. Delivery and pickup buffers link to M1. Capacities and crew use editor defaults.",
    questions: [],
    changes,
  };
}
