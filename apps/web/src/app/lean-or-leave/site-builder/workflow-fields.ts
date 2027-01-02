import type { SupportSettings } from "./support";
import type { PlantWorkflow } from "./support-workflows";

// Both the editor and chat use these same labels, units and bounds. A choice
// travels over the existing numeric contract as its index, never as a path.
type WorkflowField = {
  label: string;
  min: number;
  max: number;
  unit: string;
  choices?: readonly string[];
};

function field(
  label: string,
  min = 0,
  max = 10080,
  unit = "min",
): WorkflowField {
  return { label, min, max, unit };
}
function choice(label: string, choices: string[]): WorkflowField {
  return { ...field(label, 0, choices.length - 1, ""), choices };
}
function toggle(label: string) {
  return choice(label, ["Off", "On"]);
}
function count(label: string) {
  return field(label, 1, 100, "");
}

export const rollSources = ["both", "tape", "slitter"] as const;
export const workflowSwitch = toggle("Enable the five standard workflows");
export const workflowFields = {
  intake: {
    enabled: toggle("Standard receiving active"),
    batchesPerLot: count("Batches per delivery lot"),
    labSlots: count("Incoming inspection stations"),
    samplers: count("People collecting incoming samples"),
    transport: field("Incoming sample transport"),
    notice: field("Notify the incoming inspection lab"),
    scheduling: field("Schedule incoming sample"),
    feedback: field("Feedback to warehouse"),
  },
  oven: {
    enabled: toggle("Preheating active"),
    slots: count("Oven slots"),
    operators: count("Oven crew size"),
    load: field("Loading per slot"),
    unload: field("Unloading per slot"),
    lead: field("Lead time before mixing order"),
  },
  creel: {
    enabled: toggle("Creeling active"),
    slots: count("Loading stations"),
    operators: count("Creel crew size"),
    minutes: field("Loading per creel", 1),
    lead: field("Lead time before tape order"),
    delay: field("Delay per creel"),
    delayedStation: field("Delayed station (0 for all)", 0, 100, ""),
  },
  supply: {
    vehicles: count("Staging vehicles"),
    travel: field("Delivery to machine"),
    returnMinutes: field("Return to warehouse"),
  },
  rework: {
    enabled: toggle("Rework active"),
    daily: field("Rolls to rework per day", 0, 24, ""),
    source: choice("Roll type", [
      "Master rolls and slit tapes",
      "Master rolls",
      "Slit Tapes",
    ]),
    frozen: field("Frozen share", 0, 100, "%"),
    order: field("Create order"),
    processing: field("Rewind and remove defects", 1, 480),
    firstShift: choice("Preferred shift", ["Early", "Late", "Night"]),
    inbound: field("Transport to rewinder"),
    outbound: field("Return to storage"),
  },
} satisfies {
  [K in PlantWorkflow]: Record<keyof SupportSettings[K], WorkflowField>;
};

export const workflowSettingId = (group?: PlantWorkflow, key = "enabled") =>
  group ? "workflow:" + group + ":" + key : "workflow:enabled";

// Keep the affected station in range when the number of stations changes.
export function workflowBounds(settings: SupportSettings, id: string) {
  const { min, max } = workflowSettings.get(id)!;
  if (id === workflowSettingId("creel", "delayedStation"))
    return { min, max: settings.creel.slots };
  if (id === workflowSettingId("creel", "slots"))
    return { min: Math.max(min, settings.creel.delayedStation ?? 0), max };
  return { min, max };
}

type Setting = WorkflowField & { group?: PlantWorkflow; key: string };
export const workflowSettings = new Map<string, Setting>([
  [workflowSettingId(), { ...workflowSwitch, key: "enabled" }],
]);
for (const group of Object.keys(workflowFields) as PlantWorkflow[]) {
  for (const [key, spec] of Object.entries(workflowFields[group]))
    workflowSettings.set(workflowSettingId(group, key), {
      ...spec,
      group,
      key,
    });
}

export function validWorkflowValue(id: string, value: number) {
  const setting = workflowSettings.get(id);
  return (
    !!setting &&
    Number.isInteger(value) &&
    value >= setting.min &&
    value <= setting.max
  );
}
