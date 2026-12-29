import { isMachine, type Site } from "./model";
import { sketchPrompt } from "./assistant-sketch-example";
import { targetId, type ChatTarget } from "./assistant-types";

type Starter = {
  kind: "add" | "details" | "recipe" | "matrix" | "sketch" | "materials";
  title: string;
  detail?: string;
  message: string;
};

export const sampleMaterialsRequest =
  "Use sample materials for the M1 mixing hall.";

// The disconnected sketch has four named anchors. Do not offer its canned
// material assignment for an unrelated imported map or after acceptance.
export function sampleAnchors(targets: ChatTarget[]) {
  if (targets.some((t) => t.id.startsWith("material:") || t.pending)) return;
  function find(label: string, kind: string) {
    const matches = targets.filter(
      (t) => t.label === label && t.current.includes(" · " + kind + " · "),
    );
    return matches.length === 1 ? matches[0].id : undefined;
  }
  const mixer = find("Equipment · M1", "Mixer");
  const store = find("Location · Raw store", "Room temperature");
  const delivery = find("Location · M1 delivery", "Delivery point");
  const pickup = find("Location · M1 pickup", "Pickup point");
  if (mixer && store && delivery && pickup)
    return { mixer, store, delivery, pickup };
}

export function conversationStarters(
  site: Site,
  targets: ChatTarget[],
  assetId?: string,
  preview = false,
) {
  if (targets.some((t) => t.pending)) return [];
  const machines = site.assets.filter(isMachine);
  const selected = machines.find((a) => a.id === assetId);
  const machine =
    selected ?? machines.findLast((a) => !a.recipes?.length) ?? machines.at(-1);
  const used = new Set(site.assets.map((a) => a.name.trim().toLowerCase()));
  let n = 1;
  while (used.has("m" + n)) n++;
  const starters: Starter[] = [
    {
      kind: "add",
      title: machine ? "Add another machine" : "Add first machine",
      detail: preview ? "Mixer M" + n : "Capacity and crew",
      message: preview
        ? "Add mixer M" + n + "."
        : "Help me add " +
          (machine ? "another machine" : "my first machine") +
          ". Ask for its type, name, capacity and crew before proposing it on the map.",
    },
  ];
  if (!machine) {
    if (!site.assets.length)
      starters.push({
        kind: "sketch",
        title: preview ? "Sketch a mixing hall" : "Start from a floor plan",
        detail: preview ? "Sample layout with M1" : "Scale a sketch",
        message: preview
          ? sketchPrompt
          : "Help me map a floor plan. What reference length and layout details do you need?",
      });
    return starters;
  }
  if (
    preview &&
    !targets.some((t) => t.id === targetId("equipment", machine.id))
  )
    return starters;
  // Connected starters never insert local names or model values into a
  // message. The current selection is part of the opt-in plant context.
  const subject = preview
    ? "“" + machine.name + "”"
    : selected
      ? "the selected machine"
      : machines.length === 1
        ? "the only machine"
        : "a machine of my choice";
  const detail =
    preview || selected || machines.length === 1
      ? machine.name
      : "Choose equipment";
  starters.push({
    kind: "details",
    title: "Check equipment details",
    detail,
    message: preview
      ? "Check equipment details for " + subject + "."
      : "Check the capacity, crew and route approvals for " +
        subject +
        ". Ask me for missing data before proposing changes.",
  });
  const sample =
    preview &&
    machine.name === "M1" &&
    !site.materials?.length &&
    sampleAnchors(targets);
  if (sample || (!preview && machine.kind === "mixer")) {
    const materials: Starter = {
      kind: "materials",
      title: sample
        ? "Try sample materials"
        : site.materials?.length
          ? "Check material links"
          : "Set up materials",
      detail: sample
        ? "Two inputs and one resin"
        : "Storage, delivery and pickup",
      message: sample
        ? sampleMaterialsRequest
        : "Help me link the raw materials and output resin for " +
          subject +
          " to storage, delivery and pickup. Reuse existing entries. Ask about missing package sizes, units and storage conditions.",
    };
    // Keep the guided continuation visible on narrow preview screens.
    if (sample) starters.unshift(materials);
    else starters.push(materials);
  }
  const recipes = !!machine.recipes?.length;
  const matrix = !!(
    machine.changeovers?.length || machine.changeEvents?.times.length
  );
  starters.push(
    {
      kind: "recipe",
      title: recipes ? "Review recipes" : "Set up a recipe",
      detail,
      message:
        "How do I " +
        (recipes ? "review the recipes" : "set up a recipe") +
        " for " +
        subject +
        "?",
    },
    {
      kind: "matrix",
      title: matrix ? "Review changeovers" : "Set up changeovers",
      detail,
      message:
        "How do I " +
        (matrix ? "review" : "set up") +
        " the changeover matrix for " +
        subject +
        "?",
    },
  );
  return starters;
}
