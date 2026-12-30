import { testsAt, productionTestEnabled } from "./inspection-triggers";
import { codedRoster, rosterPrefix } from "./coded-roster";
import { mixerCycle } from "./recipe-scaling";
import { eventLabels, matrixCrew, type Activity } from "./changeovers";
import {
  outcomeDistribution,
  validDistribution,
  type Distribution,
  type Domain,
} from "./distribution";
import {
  cellField,
  cellKey,
  cycleKey,
  inspectionKey,
  outcomeKey,
  partKey,
  processKey,
  sampleKey,
  speedKey,
  staffKey,
  personalKey,
  rotationKey,
} from "./distribution-keys";
import { shiftName, type Site, type Shift, type Uncertainty } from "./model";
import { canDistributeDuration } from "./process-duration";
import { teamLetter } from "./shift-model";

export type Variable = {
  id: string;
  label: string;
  group: string;
  source: string;
  rate: string;
  nominal: number;
  unit: string;
  domain: Domain;
  value?: Distribution;
  field?: string;
  cell?: { activity: Activity; from: string; to: string; people: number };
  assetId?: string;
  materialId?: string;
  productId?: string;
  stepId?: string;
  shift?: Shift;
  rotationId?: string;
  team?: import("./team-coverage").Role;
  partName?: string;
  modelId?: string;
  blockId?: string;
  categories?: string[];
  inactive?: string;
};

const sampleLabels = {
  transport: "Sample transport",
  failure: "Sample transport failure",
  notification: "Lab notification",
  scheduling: "Lab scheduling",
  feedback: "Feedback",
  sampling: "Sample collection",
  measurement: "Lab measurement",
};

const fields = Object.keys(sampleLabels) as (keyof typeof sampleLabels)[];
const minutes = { unit: "min", domain: "time" } as const;

// Validate each map against exactly the fields editable at its source. A plant
// copy keeps local defaults. Fully scoped IDs exist only in the experiment.
function visit(site: Site, result?: Variable[]): boolean {
  let valid = true;
  function owner(row: { uncertainty?: Uncertainty }) {
    const data = row.uncertainty;
    if (
      data !== undefined &&
      (!data || typeof data !== "object" || Array.isArray(data))
    )
      valid = false;
    const remaining = data ? new Set(Object.keys(data)) : undefined;
    function add(key: string, variable: Variable) {
      const value = data && Object.hasOwn(data, key) ? data[key] : undefined;
      if (remaining?.delete(key) && !validDistribution(value, variable.domain))
        valid = false;
      if (result)
        result.push({ field: key, ...variable, ...(value ? { value } : {}) });
    }
    function finish() {
      if (remaining?.size) valid = false;
    }
    return { add, finish };
  }
  const workforce = owner(site);
  const absence = {
    group: "People",
    rate: "Per person and shift",
    nominal: 0,
    domain: "absence",
    unit: "%",
  } as const;
  const roles = ["Production", "Warehouse", "Lab"] as const;
  for (const shift of Object.keys(shiftName) as Shift[]) {
    const id = staffKey(shift);
    workforce.add(id, {
      ...absence,
      id,
      label: shiftName[shift] + " shift absence",
      source: "People · " + shiftName[shift],
      shift,
    });
    for (const role of roles) {
      const field = staffKey(shift, role);
      // An inheriting team has no independent experiment input. Its rate
      // is controlled through the shift until a team override is set.
      if (!Object.hasOwn(site.uncertainty ?? {}, field)) continue;
      workforce.add(field, {
        ...absence,
        id: field,
        label: role + " absence · " + shiftName[shift],
        source: "People · " + shiftName[shift] + " · " + role,
        shift,
      });
    }
  }
  for (const role of roles) {
    for (const model of site.shiftModels ?? []) {
      const value = model.absence?.[role];
      if (!value) continue;
      if (!validDistribution(value, "absence")) valid = false;
      const id = rotationKey(model.id, role);
      result?.push({
        ...absence,
        id,
        field: id,
        label: role + " absence · " + model.name,
        source: "People · " + role + " · " + model.name,
        rotationId: model.id,
        team: role,
        shift: "Früh",
        value,
      });
    }
    const team = role === "Production" ? site.people : site.teams?.[role];
    if (!team?.some((p) => p.absence !== undefined)) continue;
    const codes = codedRoster(team, rosterPrefix[role]);
    for (const [i, p] of team.entries()) {
      if (p.absence === undefined) continue;
      if (!validDistribution(p.absence, "absence")) valid = false;
      const code = codes[i].id;
      const id = personalKey(role, code);
      const model = site.shiftModels?.find((m) => m.id === p.rotation?.modelId);
      const schedule =
        model && p.rotation
          ? model.name + " · Team " + teamLetter(p.rotation.team)
          : shiftName[p.shift];
      result?.push({
        ...absence,
        id,
        field: id,
        label: code + " absence",
        source: "People · " + schedule + " · " + role,
        shift: p.shift,
        value: p.absence,
      });
    }
  }
  workforce.finish();
  for (const model of site.workflows ?? []) {
    const shared = new Map(
      model.graph.groups.flatMap(
        (group) =>
          group.shared?.members.map((m) => [m.id, group.name] as const) ?? [],
      ),
    );
    for (const block of model.graph.blocks) {
      const value = block.durationDistribution;
      if (!result && value === undefined) continue;
      const component = shared.get(block.id);
      const source =
        "Processes · " +
        model.name +
        (component ? " · Shared · " + component : "");
      if (result && block.outcomes) {
        const probabilities = outcomeDistribution(block);
        // A work-in-progress graph can contain an unfinished outcome table.
        // Let the process editor report it before offering it for experiments.
        if (validDistribution(probabilities, "outcome")) {
          const id = outcomeKey(model.id, block.id, block.outcomes);
          result.push({
            id,
            field: id,
            modelId: model.id,
            blockId: block.id,
            source,
            label: block.name + " · Outcomes",
            group: "Processes",
            rate: "Per attempt",
            nominal: probabilities.params.indexOf(
              Math.max(...probabilities.params),
            ),
            domain: "outcome",
            unit: "%",
            categories: block.outcomes.map((o) => o.name),
            value: probabilities,
          });
        }
      }
      const eligible = canDistributeDuration(block);
      if (
        value !== undefined &&
        (!eligible || !validDistribution(value, "time"))
      )
        valid = false;
      if (!eligible || !result) continue;
      const id = processKey(model.id, block.id);
      result.push({
        ...minutes,
        id,
        field: id,
        modelId: model.id,
        blockId: block.id,
        label: block.name,
        group: "Processes",
        source,
        rate: "Per block visit",
        nominal: block.minutes,
        ...(value ? { value } : {}),
      });
    }
  }
  for (const asset of site.assets) {
    const assetId = asset.id;
    if (result || asset.uncertainty !== undefined) {
      const matrix = owner(asset);
      function add(
        activity: Activity,
        { from, to, people }: { from: string; to: string; people: number },
        nominal: number,
      ) {
        const included =
          activity !== "setup" &&
          activity !== "cleaning" &&
          (asset.changeEvents?.mode?.[activity] ?? "included") === "included";
        matrix.add(cellField(activity, from, to, people), {
          ...minutes,
          assetId,
          cell: { activity, from, to, people },
          ...(site.recipeVersion === 6 ? {} : { field: activity }),
          id: cellKey(assetId, activity, from, to, people),
          label:
            eventLabels[activity] +
            " · " +
            from +
            " → " +
            to +
            " · " +
            people +
            (people === 1 ? " person" : " people"),
          group: "Changeovers",
          source: "Equipment · " + asset.name + " · Matrix",
          rate: "Per change",
          nominal,
          ...(people !== matrixCrew(asset, activity, from, to)
            ? { inactive: "Different scheduled crew" }
            : included
              ? { inactive: "Included in recipe" }
              : {}),
        });
      }
      for (const row of asset.changeovers ?? []) {
        add("setup", row, row.setup);
        add("cleaning", row, row.cleaning);
      }
      for (const row of asset.changeEvents?.times ?? [])
        add(row.activity, row, row.minutes);
      matrix.finish();
    }
    for (const [index, part] of asset.parts.entries()) {
      if (!result && part.uncertainty === undefined) continue;
      const service = owner(part);
      if (part.maintenance) {
        const common = {
          assetId,
          partName: part.name,
          group: "Maintenance",
          ...(part.maintenance.scheduled === false
            ? { inactive: "Service not scheduled" }
            : {}),
          source: "Equipment · " + asset.name + " · " + part.name,
        };
        service.add("hours", {
          ...common,
          field: "hours-" + index,
          id: partKey(assetId, index, "hours", part.name),
          label: "Maintenance interval",
          rate: "Per service cycle",
          unit: "h",
          domain: "interval",
          nominal: part.hours,
        });
        service.add("duration", {
          ...common,
          field: "duration-" + index,
          ...minutes,
          id: partKey(assetId, index, "duration", part.name),
          label: "Service duration",
          rate: "Per service",
          nominal: part.maintenance.duration,
        });
      }
      service.finish();
    }
    for (const recipe of asset.recipes ?? []) {
      if (!result && recipe.uncertainty === undefined) continue;
      const model = owner(recipe);
      const { productId, stepId, speedMPerMinute } = recipe;
      const cycle = asset.kind === "mixer" && mixerCycle(recipe);
      if (cycle)
        model.add("cycle", {
          ...minutes,
          assetId,
          productId,
          stepId,
          id: cycleKey(assetId, productId, stepId),
          label: "Mixing cycle excluding cleaning · " + recipe.name,
          source: "Equipment · " + asset.name + " · Recipes",
          group: "Production",
          nominal: cycle.minutes,
          rate: "Per batch",
        });
      if (speedMPerMinute !== undefined)
        model.add("speed", {
          assetId,
          productId,
          stepId,
          id: speedKey(assetId, productId, stepId),
          label: "Web speed · " + recipe.name,
          source: "Equipment · " + asset.name + " · Recipes",
          group: "Production",
          domain: "speed",
          unit: "m/min",
          nominal: speedMPerMinute,
          rate: "Per operation",
        });
      model.finish();
    }
  }
  for (const material of site.materials ?? []) {
    const inspection = material.inspection;
    if (!inspection || (!result && inspection.uncertainty === undefined))
      continue;
    const model = owner(inspection);
    for (const key of ["sampling", "measurement"] as const)
      model.add(key, {
        ...minutes,
        materialId: material.id,
        field: "inspection-" + key,
        id: inspectionKey(material.id, key),
        label: sampleLabels[key],
        source: "Materials · " + material.name + " · Test plan",
        group: "Quality",
        rate: "Per test",
        nominal: inspection[key],
        ...(!testsAt(inspection, "receipt") &&
        !productionTestEnabled(inspection)
          ? { inactive: "No receiving or production test" }
          : {}),
      });
    model.finish();
  }
  const disabled = new Map(
    site.materials
      ?.filter((m) => !productionTestEnabled(m.inspection))
      .map((m) => [
        m.id,
        testsAt(m.inspection, "receipt")
          ? "Test on receipt"
          : "No production test",
      ]),
  );
  for (const product of site.products)
    for (const step of product.steps) {
      const sample = step.sample;
      if (!sample || (!result && sample.uncertainty === undefined)) continue;
      const model = owner(sample);
      const inactive =
        step.outputMaterialId && disabled.get(step.outputMaterialId);
      for (const key of fields) {
        const nominal = key === "failure" ? 0 : sample[key];
        // An inherited measurement appears once under Materials, never as a
        // second independent per-process draw.
        if (nominal === undefined) continue;
        model.add(key, {
          ...minutes,
          productId: product.id,
          stepId: step.id,
          id: sampleKey(product.id, step.id, key),
          label: sampleLabels[key],
          group:
            key === "transport" || key === "failure" ? "Logistics" : "Quality",
          source: "Processes · " + product.name + " · " + step.name,
          rate: key === "failure" ? "Per dispatch" : "Per sample",
          nominal,
          ...(key === "failure" ? { domain: "failure", unit: "%" } : {}),
          ...(inactive ? { inactive } : {}),
        });
      }
      model.finish();
    }
  return valid;
}

export function distributionCatalog(site: Site): Variable[] {
  const result: Variable[] = [];
  if (!visit(site, result))
    throw Error("Check the plant's distribution settings.");
  return result;
}

export function validUncertainty(site: Site) {
  return visit(site);
}
