import { processTargets, stageProcesses } from "./assistant-process";
import { changeWorkflowSettings, workflowTargets } from "./assistant-workflows";
import type { PlantWorkflow } from "./support-workflows";
import { requiredKg } from "./machines";
import {
  targetId,
  type ChatChange,
  type ChatTarget,
  type NumericChange,
} from "./assistant-types";
export { targetId } from "./assistant-types";
import { applyObjects, objectTargets } from "./assistant-objects";
import { canSetResinCleaningCrew, resinCleaningCrews } from "./changeovers";
import {
  departmentStaff,
  departments,
  type Department,
} from "./department-staff";
import {
  kindLabels,
  originLabels,
  validDistribution,
  type Distribution,
} from "./distribution";
import { setDistribution } from "./distribution-keys";
import { replaceAsset } from "./geometry";
import { record } from "./intake-provenance";
import { deliveryLeadDays } from "./material-policy";
import { saveMaterial } from "./materials";
import {
  recipeUses,
  shiftName,
  type Asset,
  type Material,
  type Recipe,
  type Shift,
  type Site,
} from "./model";
import { recipeGroups } from "./recipe-groups";
import { mixerCycle, withMixerCycle } from "./recipe-scaling";

// Only these fields can be proposed. Never expose a JSON pointer or let the
// provider construct an Asset. The fingerprint and editor keys stay local.
export type ModelTarget = ChatTarget & {
  field:
    | "capacity"
    | "cycle"
    | "resinCleaningCrew"
    | "department"
    | "leadDays"
    | "workflow"
    | "equipment"
    | "location"
    | "process"
    | "vehicle"
    | "device"
    | "warehouse"
    | "labstaff"
    | "rotation"
    | "breaks"
    | "control"
    | "operator"
    | "material";
  create?: boolean;
  workflow?: PlantWorkflow;
  personId?: string;
  resourceId?: string;
  removalRevision?: number;
  modelId?: string;
  processBlocks?: string[];
  configured: boolean;
  // Local links for assembling a request, never serialized as fields.
  links?: string[];
  recipes?: Recipe[];
  equipmentKind?: Asset["kind"];
  recipeLabels?: string[];
  recipeOutputs?: (Material | undefined)[];
  fingerprint: string;
  assetId?: string;
  productId?: string;
  stepId?: string;
  department?: Department;
  shift?: Shift;
  materialId?: string;
};

export const departmentTargetId = (department: Department, shift: Shift) =>
  "department:" + department + ":" + shiftName[shift].toLowerCase();

function cycles(minutes: number, d?: Distribution) {
  if (!d) return "Fixed · " + minutes;
  const values =
    d.params.length > 10 ? d.params.length + " samples" : d.params.join(" / ");
  return (
    "Nominal " +
    minutes +
    " · " +
    originLabels[d.origin] +
    " · " +
    kindLabels[d.kind] +
    " " +
    values
  );
}

function usedBy(names: string[]) {
  const unique = [...new Set(names)];
  return unique.length
    ? " Used by " + unique.join(", ") + "."
    : " No linked product.";
}

export function assistantTargets(
  site: Site,
  processIds?: Set<string>,
): ModelTarget[] {
  const rows: ModelTarget[] = [];
  function add(row: Omit<ModelTarget, "fingerprint">, evidence: unknown) {
    // Omit unsupported labels, never truncate a name to fit a different
    // target. Summaries are bounded independently of the revision guard.
    if (
      row.id.length > 180 ||
      row.label.length > 240 ||
      row.current.length > 300
    )
      return;
    rows.push({
      ...row,
      impact:
        row.impact.length <= 600 ? row.impact : row.impact.slice(0, 596) + " …",
      fingerprint: JSON.stringify([
        row.label,
        row.current,
        row.impact,
        evidence,
      ]),
    });
  }
  for (const asset of site.assets) {
    if (asset.kind !== "mixer") continue;
    const assetId = asset.id;
    const groups = recipeGroups(site, asset);
    const products = groups.flatMap((g) => g.uses.map((u) => u.product.name));
    const uses = groups.flatMap((g) =>
      g.uses.map((u) => [u.product.id, u.step.id]),
    );
    const mass = Number(requiredKg(asset).toFixed(8));
    add(
      {
        id: targetId("capacity", assetId),
        assetId,
        field: "capacity",
        configured: true,
        label: asset.name + " · Maximum batch size",
        kind: "number",
        unit: "kg",
        current: String(asset.capacity),
        impact:
          "Equipment limit only. Existing recipe quantities stay fixed." +
          (mass ? " Largest recipe requires " + mass + " kg." : "") +
          usedBy(products),
      },
      [uses, asset.provenance?.capacity],
    );

    if (site.recipeVersion === 6) {
      const counts = resinCleaningCrews(asset);
      const crew = asset.changeEvents?.resinCleaningCrew;
      if (counts.length)
        add(
          {
            id: targetId("resinCleaningCrew", assetId),
            assetId,
            field: "resinCleaningCrew",
            configured: crew !== undefined,
            label:
              asset.name +
              " · Crew for cleaning between different resin systems",
            kind: "number",
            unit: "people",
            current:
              crew === undefined
                ? "Follows machine crew · " + asset.crew
                : "Dedicated · " + crew,
            impact:
              "Directed cleaning matrix available for " +
              counts.join(" or ") +
              " people. No change to setup, production or routine cleaning." +
              usedBy(products),
          },
          [uses, asset.crew, asset.changeovers, asset.changeEvents?.times],
        );
    }

    for (const group of groups) {
      const recipe = group.recipe;
      if (!recipe) continue;
      const cycle = mixerCycle(recipe);
      if (!cycle) continue;
      const { productId, stepId } = recipe;
      add(
        {
          id: targetId("cycle", assetId, productId, stepId),
          field: "cycle",
          assetId,
          productId,
          stepId,
          label:
            asset.name +
            " · " +
            group.name +
            (recipe.filling
              ? " · Mixing cycle excluding filling and cleaning"
              : " · Mixing cycle excluding cleaning"),
          kind: "triangular",
          configured: !!recipe.uncertainty?.cycle,
          current: cycles(cycle.minutes, recipe.uncertainty?.cycle),
          unit: "min",
          impact:
            "Minimum / most likely / maximum. The mode sets the nominal cycle. Only production varies. Includes " +
            cycle.fixed +
            " fixed minutes for other phases. Clearing the distribution keeps the nominal cycle." +
            usedBy(group.uses.map((u) => u.product.name)),
        },
        [
          recipeUses(recipe),
          recipe.phases,
          recipe.uncertainty?.cycle,
          recipe.filling,
        ],
      );
    }
  }

  const staff = departmentStaff(site);
  for (const department of departments) {
    // Aggregate proposals must never overwrite individual rosters.
    if (
      (department === "Warehouse" || department === "Lab") &&
      site.teams?.[department]
    )
      continue;
    for (const shift of Object.keys(shiftName) as Shift[]) {
      add(
        {
          id: departmentTargetId(department, shift),
          field: "department",
          department,
          shift,
          label: department + " · " + shiftName[shift] + " shift",
          configured: true,
          kind: "number",
          unit: "people",
          current: String(staff[department][shift]),
          impact:
            "Available positions for " +
            department +
            " work on this shift (0–99). Production operators and qualifications stay unchanged.",
        },
        null,
      );
    }
  }
  // Include material flows and lower web paper as well as direct recipe
  // inputs. Build this index once for all purchasing targets.
  const consumers = new Map<string, Set<string>>();
  function link(id: string | undefined, productId: string) {
    if (!id) return;
    if (!consumers.has(id)) consumers.set(id, new Set());
    consumers.get(id)!.add(productId);
  }
  for (const product of site.products) {
    for (const flow of product.flows ?? [])
      if (flow.kind === "material") link(flow.materialId, product.id);
    for (const step of product.steps)
      for (const input of step.inputs) link(input.materialId, product.id);
  }
  for (const asset of site.assets)
    for (const recipe of asset.recipes ?? [])
      for (const use of recipeUses(recipe)) {
        link(recipe.bottomPaperId, use.productId);
        for (const input of recipe.inputs)
          link(input.materialId, use.productId);
      }
  for (const material of site.materials ?? []) {
    const days = deliveryLeadDays(site, material);
    if (days === undefined) continue;
    const products = consumers.get(material.id) ?? new Set<string>();
    add(
      {
        id: targetId("leadDays", material.id),
        field: "leadDays",
        materialId: material.id,
        label: material.name + " · Purchasing lead time",
        kind: "number",
        unit: "days",
        configured: material.deliveryLeadDays !== undefined,
        current:
          (material.deliveryLeadDays === undefined ? "Default · " : "") + days,
        impact:
          "Scheduled arrival before use (0–365 days). Supplier lead time and review window are separate material settings." +
          usedBy(
            site.products.filter((p) => products.has(p.id)).map((p) => p.name),
          ),
      },
      [material.materialType, [...products]],
    );
  }
  return rows.concat(
    workflowTargets(site),
    objectTargets(site),
    processTargets(site, processIds),
  );
}

function editCycle(recipe: Recipe, change: NumericChange) {
  const params = change.values;
  if (!params.length) {
    if (!recipe.uncertainty?.cycle) return recipe;
    return {
      ...recipe,
      uncertainty: setDistribution(recipe.uncertainty, "cycle"),
    };
  }
  const distribution: Distribution = {
    kind: "triangular",
    params: [...params],
    origin: change.assumption ? "assumption" : "expert",
    note: change.assumption
      ? "Factory Twin Assistant · Proposed assumption"
      : "Factory Twin Assistant · User estimate",
  };
  if (!validDistribution(distribution, "time"))
    throw Error(
      "Use minimum ≤ most likely ≤ maximum in minutes with a non-zero range.",
    );
  const cycle = mixerCycle(recipe);
  if (!cycle || params[0] < cycle.fixed + 1)
    throw Error(
      "The shortest cycle must include fixed phases and at least one production minute.",
    );
  const previous = recipe.uncertainty?.cycle;
  if (
    previous?.kind === "triangular" &&
    previous.params.every((v, i) => v === params[i]) &&
    params[1] === cycle.minutes &&
    !(
      previous.origin === "assumption" &&
      !change.assumption &&
      previous.note === "Factory Twin Assistant · Proposed assumption"
    )
  )
    return recipe;
  return {
    ...withMixerCycle(recipe, params[1]),
    uncertainty: setDistribution(recipe.uncertainty, "cycle", distribution),
  };
}

// Resolve all targets against the current catalog. Each edit is immutable,
// so rejecting one item leaves the entire batch and the caller untouched.
export function applyAssistant(site: Site, changes: ChatChange[]): Site {
  return stageAssistant(site, changes).site;
}

export function stageAssistant(site: Site, changes: ChatChange[]) {
  const targets = new Map(
    assistantTargets(site, new Set()).map((t) => [t.id, t]),
  );
  const objects = changes.filter((c) => "fields" in c);
  for (const [field, department] of [
    ["warehouse", "Warehouse"],
    ["labstaff", "Lab"],
  ] as const) {
    const members = objects.filter((o) => targets.get(o.id)?.field === field);
    if (
      members.length &&
      changes.some((c) => targets.get(c.id)?.department === department)
    )
      throw Error(
        "Review department positions and individual profiles separately.",
      );
    if (
      members.length > 1 &&
      members.some((m) => m.fields.some((f) => f.key === "profiles"))
    )
      throw Error(
        "Convert the planned positions before editing individual profiles.",
      );
  }
  const fields = new Set<string>();
  for (const { id, fields: pairs } of objects) {
    const target = targets.get(id);
    if (!target || target.kind !== "object")
      throw Error("Object is no longer available.");
    if (!target.create)
      for (const { key } of pairs) {
        if (
          key === "recipe" &&
          target.assetId &&
          changes.some(
            (c) =>
              "values" in c &&
              targets.get(c.id)?.field === "cycle" &&
              targets.get(c.id)?.assetId === target.assetId,
          )
        )
          throw Error(
            "Review recipe and cycle changes on this machine separately.",
          );
        if (key === "capacity" && target.assetId)
          fields.add(targetId("capacity", target.assetId));
        if (key === "deliveryLeadDays" && target.materialId)
          fields.add(targetId("leadDays", target.materialId));
      }
  }
  const selectedCrews = new Map<string, number>();
  const workflowChanges = new Map<string, number>();
  let next = site;
  for (const change of changes) {
    if (!("values" in change)) continue;
    if (fields.has(change.id))
      throw Error(
        "The same field was proposed twice. Review one change at a time.",
      );
    const target = targets.get(change.id);
    if (!target || target.kind === "object")
      throw Error("Unknown or duplicate change. Refresh the proposal.");
    targets.delete(change.id);
    if (
      !Array.isArray(change.values) ||
      !change.values.every(Number.isFinite) ||
      (target.kind === "number" && change.values.length !== 1)
    )
      throw Error("Check the proposed values.");
    const [value] = change.values;
    if (target.field === "workflow") {
      workflowChanges.set(target.id, value);
    } else if (target.field === "department") {
      if (!Number.isInteger(value) || value < 0 || value > 99)
        throw Error("Choose a whole number of positions from 0 to 99.");
      const staff = departmentStaff(next);
      const team = target.department!,
        shift = target.shift!;
      if ((team === "Warehouse" || team === "Lab") && next.teams?.[team])
        throw Error("Edit the shift roster in People.");
      if (staff[team][shift] !== value)
        next = {
          ...next,
          departmentStaff: {
            ...staff,
            [team]: { ...staff[team], [shift]: value },
          },
        };
    } else if (target.field === "leadDays") {
      if (!Number.isInteger(value) || value < 0 || value > 365)
        throw Error("Choose a whole number of days from 0 to 365.");
      const material = next.materials!.find((m) => m.id === target.materialId)!;
      if (material.deliveryLeadDays !== value)
        next = saveMaterial(next, { ...material, deliveryLeadDays: value });
    } else {
      const asset = next.assets.find((a) => a.id === target.assetId)!;
      if (target.field === "capacity") {
        if (value === asset.capacity) continue;
        if (
          value < 0.01 ||
          value > 1_000_000 ||
          value + 1e-8 < requiredKg(asset)
        )
          throw Error(
            "Choose a capacity from 0.01 to 1,000,000 kg that fits every existing recipe.",
          );
        const updated = { ...asset, capacity: value };
        updated.provenance = record(updated, "capacity", {
          status: "estimated",
          source: change.assumption
            ? "Assistant assumption"
            : "User estimate via Factory Twin Assistant",
        });
        next = replaceAsset(next, asset, updated);
      } else if (target.field === "resinCleaningCrew") {
        selectedCrews.set(asset.id, value);
        if (asset.changeEvents?.resinCleaningCrew !== value)
          next = replaceAsset(next, asset, {
            ...asset,
            changeEvents: {
              times: [],
              ...asset.changeEvents,
              resinCleaningCrew: value,
            },
          });
      } else {
        const recipe = asset.recipes!.find(
          (r) => r.productId === target.productId && r.stepId === target.stepId,
        )!;
        const edited = editCycle(recipe, change);
        if (edited !== recipe)
          next = replaceAsset(next, asset, {
            ...asset,
            recipes: asset.recipes!.map((r) => (r === recipe ? edited : r)),
          });
      }
    }
  }
  if (workflowChanges.size)
    next = changeWorkflowSettings(next, workflowChanges);
  const batch = stageProcesses(
    site,
    objects.length ? applyObjects(next, objects) : next,
    changes.filter((c) => "operations" in c),
  );
  // A matrix edit in this batch may add or remove a required directed time.
  for (const [id, crew] of selectedCrews) {
    const machine = batch.site.assets.find((a) => a.id === id);
    if (!machine || !canSetResinCleaningCrew(machine, crew))
      throw Error(
        "Add the missing cleaning times for this crew and each resin change in Equipment first.",
      );
  }
  return batch;
}
