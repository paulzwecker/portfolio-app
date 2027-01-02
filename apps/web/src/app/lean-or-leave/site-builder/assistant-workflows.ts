import type { ModelTarget } from "./assistant-model";
import type { Site } from "./model";
import { supportSettings, validSupport } from "./support";
import { editPlantWorkflows, plantWorkflows } from "./support-workflows";
import {
  rollSources,
  validWorkflowValue,
  workflowBounds,
  workflowSettings,
} from "./workflow-fields";
import type { ChatTarget } from "./assistant-types";

export function workflowTargets(site: Site): ModelTarget[] {
  if (
    site.recipeVersion !== 6 ||
    (!site.products.length && !site.workflows?.length)
  )
    return [];
  const s = supportSettings(site);
  const rows: ModelTarget[] = [];
  for (const [id, { group, key, label, unit, choices }] of workflowSettings) {
    const { min, max } = workflowBounds(s, id);
    const section = group ? s[group] : undefined;
    const value = section
      ? Object.entries(section).find(([name]) => name === key)?.[1]
      : s.enabled;
    const code =
      typeof value === "string"
        ? rollSources.indexOf(value as (typeof rollSources)[number])
        : Number(value);
    const current = choices?.[code] ?? String(code);
    const active =
      s.enabled && (!section || !("enabled" in section) || section.enabled);
    const scope = !group
      ? "Controls all five standard workflows."
      : group === "supply" && key !== "travel"
        ? "Dedicated staging only. Inactive with shared fleet."
        : group === "intake"
          ? "Standard inspection only. Linked receipts have their own rules."
          : plantWorkflows[group].hint + ".";
    const range =
      choices?.map((v, i) => i + " = " + v).join(", ") ??
      "Whole numbers " + min + "–" + max;
    rows.push({
      id,
      field: "workflow",
      workflow: group,
      kind: "number",
      unit,
      current,
      label: group ? plantWorkflows[group].name + " · " + label : label,
      configured: true,
      impact:
        "Plant-wide. " +
        scope +
        (active ? "" : " Currently off.") +
        " " +
        range +
        ".",
      fingerprint: JSON.stringify([
        code,
        s.enabled,
        active,
        section && "enabled" in section && section.enabled,
        ...(group === "creel"
          ? [s.creel.delayedStation, s.creel.slots, s.creel.delay]
          : []),
      ]),
    });
  }
  return rows;
}

// Project a multi-field edit once. A custom duration could equal the
// intermediate oven + transport time without matching either final default.
export function changeWorkflowSettings(
  site: Site,
  changes: ReadonlyMap<string, number>,
) {
  let after = supportSettings(site);
  for (const [id, value] of changes) {
    const entry = workflowSettings.get(id);
    if (!entry || !validWorkflowValue(id, value))
      throw Error("Choose a whole number in the workflow setting's range.");
    const { group, key } = entry;
    const updated =
      key === "enabled"
        ? !!value
        : key === "source"
          ? rollSources[value]
          : value;
    after = group
      ? { ...after, [group]: { ...after[group], [key]: updated } }
      : { ...after, enabled: !!value };
  }
  if (!validSupport(after)) throw Error("Check the plant workflow settings.");
  return editPlantWorkflows(site, after);
}

// Disconnected demonstrations accept only exact visible field names.
export function previewWorkflow(
  message: string,
  targets: ChatTarget[],
  focus?: string | null,
) {
  const request = message
    .trim()
    .replace(/[.!]$/, "")
    .match(/^(?:set|setze) (.+) (?:to|auf) (.+)$/i);
  if (!request && !focus) return;
  const row = targets.find(
    (t) =>
      workflowSettings.has(t.id) &&
      (!focus || t.id === focus) &&
      (!request || t.label.toLowerCase() === request[1].toLowerCase()),
  );
  if (!row || (focus && !row.pending)) return;
  const { choices, unit } = workflowSettings.get(row.id)!;
  const raw = (request?.[2] ?? message).trim().toLowerCase();
  const match = raw.match(/^(\d+)(?:\s*(min|%))?$/);
  const value = choices
    ? choices.findIndex((c) => c.toLowerCase() === raw)
    : match && (!match[2] || match[2] === unit)
      ? Number(match[1])
      : -1;
  if (!validWorkflowValue(row.id, value)) return;
  return {
    reply: "Review this plant-wide setting before applying it.",
    questions: [],
    changes: [
      {
        id: row.id,
        values: [value],
        assumption: false,
        reason: "Change the standard workflow for all products.",
      },
    ],
  };
}
