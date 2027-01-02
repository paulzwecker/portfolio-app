import { scrapKg } from "./web-scrap";
import {
  isRoutineCleaning,
  type Asset,
  type Material,
  type Recipe,
  type Site,
} from "./model";
import { containersPerSlot } from "./material-policy";
import { outputMaterial } from "./materials-resin";
import { packBatch } from "./packaging";

type Phase = Recipe["phases"][number];

export function isFillingPhase(p: Pick<Phase, "name">) {
  return /^(fill|fill containers|abfüllen)$/i.test(p.name.trim());
}

export function fillingMaterial(site: Site, machine: Asset, recipe: Recipe) {
  if (machine.kind !== "mixer") return;
  const product = site.products.find((p) => p.id === recipe.productId);
  const step = product?.steps.find((s) => s.id === recipe.stepId);
  if (!product || !step) return;
  return step.outputMaterialId
    ? site.materials?.find((m) => m.id === step.outputMaterialId)
    : outputMaterial(site, product, machine);
}

// Pack labels are the stable keys exposed by the material editor and the
// assistant. An ambiguous named pack must never fall back to another load.
export function fillingPack(
  material: Material,
  container?: string,
): Material | undefined {
  if (container === undefined) return material;
  const matches = [material, ...(material.packVariants ?? [])].filter(
    (p) => p.container.trim() === container,
  );
  if (matches.length !== 1) return;
  const [pack] = matches;
  if (pack === material) return material;
  return {
    ...material,
    ...pack,
    carrier: pack.carrier,
    containersPerSlot: pack.containersPerSlot ?? 1,
    massKg: pack.massKg,
    twoSigmaPct: pack.twoSigmaPct,
  };
}

export function fillingIssue(
  recipe: Recipe,
  material?: Material,
  kg?: number,
): string | undefined {
  const spec = recipe.filling;
  if (spec === undefined) return;
  if (
    !spec ||
    !Number.isInteger(spec.minutesPerContainer) ||
    spec.minutesPerContainer < 1 ||
    spec.minutesPerContainer > 10080 ||
    !Number.isInteger(spec.minutesPerSlot) ||
    spec.minutesPerSlot < 0 ||
    spec.minutesPerSlot > 10080
  )
    return "Use 1–10080 whole minutes per container and 0–10080 per load unit.";
  if (recipe.packaging !== undefined)
    return "Switch to material settings before timing the fill.";
  if (!material || material.unit.trim().toLowerCase() !== "kg")
    return "Select a mixer output from Materials measured in kg.";
  const pack = fillingPack(material, spec.container);
  if (
    !pack ||
    !pack.container?.trim() ||
    (spec.container !== undefined && spec.container !== pack.container.trim())
  )
    return "Choose a unique container name for this recipe in Materials → Packaging.";
  const perSlot = containersPerSlot(pack);
  if (
    !Number.isSafeInteger(perSlot) ||
    perSlot < 1 ||
    !Number.isFinite(pack.quantity) ||
    pack.quantity <= 0
  )
    return "Check the output pack quantity and containers per slot.";
  const size =
    kg ?? recipe.inputs.reduce((sum, i) => sum + i.amount, 0) - scrapKg(recipe);
  if (
    !recipe.inputs.every((i) => i.unit.trim().toLowerCase() === "kg") ||
    !Number.isFinite(size) ||
    size <= 0
  )
    return "Enter the mixer recipe quantities in kg.";
  const packed = packBatch(size, pack.quantity, undefined, perSlot);
  if (
    !Number.isSafeInteger(packed.slots) ||
    packed.slots > 200 ||
    !Number.isSafeInteger(
      packed.containers * spec.minutesPerContainer +
        packed.slots * spec.minutesPerSlot,
    )
  )
    return "Check the output pack. A batch needs 1–200 load units.";
  let end = recipe.phases.length;
  while (end && isRoutineCleaning(recipe.phases[end - 1])) end--;
  const fill = recipe.phases.find(isFillingPhase);
  if (fill) {
    if (
      recipe.phases[end - 1] !== fill ||
      recipe.phases.filter(isFillingPhase).length !== 1
    )
      return "Keep one Fill phase after mixing and before cleaning.";
    if (
      fill.charge ||
      fill.check ||
      fill.attendance === "automatic" ||
      fill.people === 0
    )
      return "Use a staffed Fill phase without ingredient additions or checks.";
    end--;
  }
  if (!end || recipe.phases.slice(0, end).some(isRoutineCleaning))
    return "Keep at least one mixing phase and place routine cleaning last.";
}

export function fillingMaterialIssue(site: Site, material: Material) {
  for (const a of site.assets)
    for (const recipe of a.recipes ?? []) {
      if (
        !recipe.filling ||
        fillingMaterial(site, a, recipe)?.id !== material.id
      )
        continue;
      const issue = fillingIssue(recipe, material);
      if (issue) return a.name + " · " + recipe.name + " · " + issue;
    }
}

// One load unit per address, never one object per kg or per drum. The
// partially filled last container still needs its full handling time.
export function fillingPlan(recipe: Recipe, material: Material, kg: number) {
  const spec = recipe.filling;
  if (!spec || fillingIssue(recipe, material, kg)) return;
  const pack = fillingPack(material, spec.container)!;
  const quantity = pack.quantity,
    perSlot = containersPerSlot(pack);
  const { containers, slots, lastKg, lastSlotKg } = packBatch(
    kg,
    quantity,
    undefined,
    perSlot,
  );
  const minutes =
    containers * spec.minutesPerContainer + slots * spec.minutesPerSlot;
  const cleaning = recipe.phases.filter(isRoutineCleaning);
  const cleanMinutes = cleaning.reduce(
    (sum, p) => sum + Math.ceil(p.minutes),
    0,
  );
  const fillPhase: Phase = {
    name: "Fill containers",
    attendance: "manual",
    ...recipe.phases.find(isFillingPhase),
    minutes,
  };
  const mix: Recipe = {
    ...recipe,
    phases: recipe.phases.filter(
      (p) => !isFillingPhase(p) && !isRoutineCleaning(p),
    ),
  };
  delete mix.filling;
  const loads = Array.from({ length: slots }, (_, i) => {
    const count = Math.min(perSlot, containers - i * perSlot);
    return {
      containers: count,
      kg: i === slots - 1 ? lastSlotKg : quantity * perSlot,
      minutes: count * spec.minutesPerContainer + spec.minutesPerSlot,
      lastKg: i === slots - 1 ? lastKg : quantity,
    };
  });
  return {
    container: pack.container,
    quantity,
    perSlot,
    containers,
    slots,
    lastKg,
    lastSlotKg,
    minutes,
    cleanMinutes,
    fillPhase,
    cleaning,
    mix,
    loads,
  };
}
export type FillingPlan = NonNullable<ReturnType<typeof fillingPlan>>;
