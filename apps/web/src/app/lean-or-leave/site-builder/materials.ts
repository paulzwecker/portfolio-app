import { fillingMaterialIssue } from "./resin-filling";
import { cargoMaterialIssue } from "./process-cargo";
import {
  materialPackIssue,
  materialTypes,
  materialType,
  purchased,
  validPurchaseHours,
  withGrossWeight,
} from "./material-policy";
import {
  updateFilling,
  initialResinSystem,
  matrixSystems,
  mixerOutputs,
} from "./materials-resin";
import {
  inheritMatching,
  resolvedSample,
  validInspection,
} from "./sample-plan";
import { acceptsMaterial } from "./places";
import {
  recipeUses,
  uid,
  type Material,
  type RecipeUse,
  type Site,
  type Step,
} from "./model";

export function blankMaterial(id = uid()): Material {
  return {
    id,
    name: "",
    container: "",
    quantity: 1,
    unit: "kg",
    storage: "",
    hazards: [],
    thaw: 0,
    warm: 0,
  };
}

// This constraint is enforced by validRecipes when a project reopens.
export function releasePaperIssue(site: Site, id: string, unit: string) {
  if (unit.trim().toLowerCase() === "m") return;
  const film = site.assets.find(
    (a) => a.kind === "film" && a.recipes?.some((r) => r.bottomPaperId === id),
  );
  if (film)
    return (
      film.name +
      " uses this material as release paper for the bottom film. Keep the unit in metres (m) or change the paper in Equipment first."
    );
}

export function materialUses(site: Site, id: string): string[] {
  // Deletion and assistant checks count direct references only. Machine
  // outputs are inherited from operations, which already hold the ID.
  return materialLinks(site, id)
    .filter((u) => !u.indirect)
    .map((u) => u.label);
}

type MaterialLink = {
  label: string;
  base?: RecipeUse & { kind: Step["kind"]; name: string };
  indirect?: boolean;
  recipe?: RecipeUse & { assetId: string; name: string };
  location?: string;
};

export function materialLinks(site: Site, id: string): MaterialLink[] {
  const uses: MaterialLink[] = [];
  const outputs = new Map<string, Set<string>>();
  if (site.inventory?.some((p) => p.materialId === id))
    uses.push({ label: "Receiving · Linked inventory" });
  const contains = (s: Pick<Step, "inputs">) =>
    s.inputs.some((item) => item.materialId === id);
  for (const p of site.products) {
    for (const f of p.flows ?? [])
      if (f.kind === "material" && f.materialId === id)
        uses.push({ label: p.name + " · Value stream · " + f.name });
    for (const s of p.steps) {
      if (s.outputMaterialId === id) {
        const steps = outputs.get(p.id) ?? new Set<string>();
        steps.add(s.id);
        outputs.set(p.id, steps);
      }
      if (contains(s) || s.outputMaterialId === id)
        uses.push({
          label: p.name + " · " + s.name,
          base: {
            kind: s.kind,
            productId: p.id,
            stepId: s.id,
            name: p.name === s.name ? s.name : p.name + " · " + s.name,
          },
        });
    }
  }
  for (const workflow of [
    ...(site.workflows ?? []),
    ...(site.processComponents ?? []),
  ])
    for (const block of workflow.graph.blocks)
      if (
        block.materialId === id ||
        block.cargo?.some((u) => u.materialId === id)
      )
        uses.push({
          label: workflow.name + " · Process block · " + block.name,
        });
  for (const a of site.assets) {
    if (
      acceptsMaterial(a.place, id) ||
      a.storage?.uses?.some((u) => acceptsMaterial(u.place, id))
    )
      uses.push({ label: a.name + " · Material location", location: a.id });
    for (const r of a.recipes ?? []) {
      const input = contains(r) || r.bottomPaperId === id;
      if (
        input ||
        recipeUses(r).some(({ productId, stepId }) =>
          outputs.get(productId)?.has(stepId),
        )
      )
        uses.push({
          indirect: !input,
          label: a.name + " · " + r.name,
          recipe: {
            assetId: a.id,
            productId: r.productId,
            stepId: r.stepId,
            name: r.name.endsWith(" · " + a.name)
              ? r.name
              : a.name + " · " + r.name,
          },
        });
    }
  }
  return uses;
}

export function removeMaterial(site: Site, id: string): Site {
  if (materialUses(site, id).length) return site;
  return { ...site, materials: site.materials?.filter((m) => m.id !== id) };
}

// Keep readable names in JSON for compatibility with free-text v1 items.
// Unit changes describe the container, never rescale the recipe.
export function saveMaterial(site: Site, m: Material): Site {
  m = withGrossWeight(m, m.unit);
  if (m.packVariants)
    m = {
      ...m,
      packVariants: m.packVariants.map((pack) => withGrossWeight(pack, m.unit)),
    };
  const catalog = site.materials ?? [];
  const previous = catalog.find((old) => old.id === m.id);
  if (!previous) return { ...site, materials: [...catalog, m] };
  const issue = cargoMaterialIssue(site, m) ?? fillingMaterialIssue(site, m);
  if (issue) throw new Error(issue);
  if (
    site.recipeVersion === 6 &&
    !m.resinSystem &&
    (previous.resinSystem || mixerOutputs(site).has(previous.id))
  ) {
    // Includes renames from the intake table and file imports.
    m = {
      ...m,
      resinSystem: initialResinSystem(previous, matrixSystems(site)),
    };
  }
  site = updateFilling(site, previous, m);
  const materials = catalog.map((old) => (old.id === m.id ? m : old));
  const newPlan = !previous.inspection && m.inspection;
  const detached = previous.inspection && !m.inspection;
  const renamed = previous.name !== m.name;
  if (!renamed && !newPlan && !detached) return { ...site, materials };
  const rename = <T extends Pick<Step, "inputs">>(step: T): T => ({
    ...step,
    inputs: step.inputs.map((i) =>
      i.materialId === m.id ? { ...i, name: m.name } : i,
    ),
  });
  return {
    ...site,
    materials,
    products: site.products.map((p) => ({
      ...p,
      steps: p.steps.map((s) => {
        const step = renamed ? rename(s) : s;
        if (s.outputMaterialId !== m.id || !s.sample) return step;
        if (detached) return { ...step, sample: resolvedSample(site, s) };
        if (newPlan)
          return { ...step, sample: inheritMatching(s.sample, newPlan) };
        return step;
      }),
    })),
    assets: !renamed
      ? site.assets
      : site.assets.map((a) => ({
          ...a,
          ...(a.storage?.uses?.some((u) => u.place.materialId === m.id)
            ? {
                storage: {
                  ...a.storage,
                  uses: a.storage.uses.map((u) =>
                    u.place.materialId === m.id
                      ? { ...u, place: { ...u.place, material: m.name } }
                      : u,
                  ),
                },
              }
            : {}),
          ...(a.place?.materialId === m.id
            ? { place: { ...a.place, material: m.name } }
            : {}),
          ...(a.recipes ? { recipes: a.recipes.map(rename) } : {}),
        })),
  };
}

const label = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const size = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1_000_000;
export function validMaterials(site: Site): boolean {
  const rows = site.materials === undefined ? [] : site.materials;
  if (!Array.isArray(rows)) return false;
  const catalog = new Map<string, string>();
  const names = new Set<string>();
  for (const m of rows) {
    if (
      !label(m?.id) ||
      !label(m.name) ||
      catalog.has(m.id) ||
      names.has(m.name.trim().toLowerCase()) ||
      (m.materialType !== undefined &&
        (typeof m.materialType !== "string" ||
          !Object.hasOwn(materialTypes, m.materialType))) ||
      (m.deliveryLeadDays !== undefined &&
        (!Number.isInteger(m.deliveryLeadDays) ||
          m.deliveryLeadDays < 0 ||
          m.deliveryLeadDays > 365)) ||
      !validPurchaseHours(m.supplierLeadHours) ||
      !validPurchaseHours(m.purchaseReviewHours) ||
      ((m.supplierLeadHours !== undefined ||
        m.purchaseReviewHours !== undefined) &&
        !purchased(materialType(site, m))) ||
      !label(m.unit) ||
      materialPackIssue(m) ||
      typeof m.storage !== "string" ||
      !Array.isArray(m.hazards) ||
      !m.hazards.every(label) ||
      new Set(m.hazards).size !== m.hazards.length ||
      !size(m.thaw) ||
      !size(m.warm) ||
      (m.minRest !== undefined && !size(m.minRest)) ||
      (m.resinSystem !== undefined &&
        (site.recipeVersion !== 6 ||
          !label(m.resinSystem) ||
          m.resinSystem.trim() !== m.resinSystem)) ||
      (m.inspection !== undefined && !validInspection(m.inspection)) ||
      (m.outtime !== undefined && (!size(m.outtime) || !m.outtime))
    )
      return false;
    catalog.set(m.id, m.name);
    names.add(m.name.trim().toLowerCase());
  }
  const matches = (id: string | undefined, name: string) =>
    id === undefined || catalog.get(id) === name;
  const validInputs = (s: Pick<Step, "inputs">) =>
    s.inputs.every((i) => matches(i.materialId, i.name));
  return (
    site.products.every((p) =>
      p.steps.every(
        (s) =>
          validInputs(s) &&
          (s.outputMaterialId === undefined || catalog.has(s.outputMaterialId)),
      ),
    ) &&
    site.assets.every(
      (a) =>
        (!a.place || matches(a.place.materialId, a.place.material)) &&
        (!a.storage?.uses ||
          (Array.isArray(a.storage.uses) &&
            a.storage.uses.every(
              (u) => u?.place && matches(u.place.materialId, u.place.material),
            ))) &&
        (!a.recipes || a.recipes.every(validInputs)),
    )
  );
}
