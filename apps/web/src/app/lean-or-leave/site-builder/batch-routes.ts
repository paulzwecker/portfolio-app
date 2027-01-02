import { productionRecipe, scrapKg } from "./web-scrap";
import { fillingPlan, fillingPack, fillingIssue } from "./resin-filling";
import { mixingIssue } from "./mixing-program";
import { eligibleSlots, roomForMaterial } from "./storage-layout";
import { handoffs, sourceId } from "./storage-uses";
import { filmPaper } from "./material-balance";
import { activeProductionSample } from "./sample-plan";
import type {
  Asset,
  Material,
  Product,
  Recipe,
  SamplePlan,
  Site,
  Step,
} from "./model";
import { copyRecipe, recipeFor } from "./recipes";
import { handoffAccepts, matchingHandoff } from "./places";

export type ResinRoute = {
  id: string;
  product: Product;
  mixer: Asset;
  outbound: Asset;
  freezer: Asset;
  material: Material;
  mixStep: Step;
  mixRecipe: Recipe;
  kg: number;
  sample?: SamplePlan;
  lab?: Asset;
  unload: number;
  inbound: number;
  outboundMinutes: number;
};
export type BatchRoute = ResinRoute & {
  thaw: Asset;
  film: Asset;
  filmStep: Step;
  filmRecipe: Recipe;
  demand: number;
  feed: number;
};
type Delivery = { upper: ResinRoute; shipping: Asset };

type Leg = {
  id: string;
  from: Asset;
  to: Asset;
  materialId?: string;
  minutes?: number;
};
const kinds = ["mixer", "outbound", "freezer", "room", "film"];
const targets = [
  "Pickup point",
  "Freezer",
  "Thawing area (room temperature)",
  "Film Line",
];
const positive = (n: number) => Number.isFinite(n) && n > 0;
const inKg = (unit: string) => unit.trim().toLowerCase() === "kg";

export function mass(inputs: Step["inputs"], limit: number) {
  if (
    !inputs.length ||
    inputs.some((i) => !positive(i.amount) || !inKg(i.unit))
  )
    return;
  const kg = inputs.reduce((total, i) => total + i.amount, 0);
  if (!positive(kg)) return;
  // Decimal input amounts and proportional recipes can accumulate a few
  // floating-point units of rounding error at the exact capacity boundary.
  return Math.abs(kg - limit) <= Number.EPSILON * limit * inputs.length
    ? limit
    : kg;
}

function hasPhases(r: Recipe) {
  return (
    r.phases.length > 0 &&
    r.phases.every((p) => positive(p.minutes)) &&
    Number.isFinite(r.phases.reduce((sum, p) => sum + p.minutes, 0))
  );
}

// Link permissions and physical movements are independent. Require both,
// never inferring qualification from proximity, labels or a drawn arrow.
export function batchRoutes(
  site: Site,
  product: Product,
): { routes: BatchRoute[]; deliveries: Delivery[]; issues: string[] } {
  const routes: BatchRoute[] = [];
  const deliveries: Delivery[] = [];
  // A missing film step alone never makes a resin lot sellable.
  const direct = product.shippingId !== undefined;
  const issues = new Set<string>();
  const assets = new Map(site.assets.map((a) => [a.id, a]));
  const steps = new Map(product.steps.map((s) => [s.id, s]));
  const materials = new Map(site.materials?.map((m) => [m.id, m]));
  const approved = new Map<string, { mixStep: Step; filmStep: Step }[]>();
  const pair = (a: string, b: string) => JSON.stringify([a, b]);
  // Parallel transport variants use the same local recipe or scaled template.
  const recipes = new Map<string, Recipe>();
  function recipe(asset: Asset, step: Step) {
    const key = pair(asset.id, step.id);
    const cached = recipes.get(key);
    if (cached) return cached;
    const resolved =
      recipeFor(asset, product.id, step.id) ??
      copyRecipe(asset, product.id, step);
    recipes.set(key, resolved);
    return resolved;
  }
  for (const link of product.links) {
    const mixStep = steps.get(link.from);
    const filmStep = steps.get(link.to);
    if (mixStep?.kind !== "mixer" || filmStep?.kind !== "film") continue;
    for (const [a, b] of link.pairs) {
      if (!mixStep.machines.includes(a) || !filmStep.machines.includes(b))
        continue;
      const key = pair(a, b);
      const list = approved.get(key) ?? [];
      list.push({ mixStep, filmStep });
      approved.set(key, list);
    }
  }

  // A persistent transfer points to the physical object. Select only the
  // pickup for this mixer and material, then continue via the same rack.
  const pickups = handoffs(site).filter((a) => a.kind === "outbound");
  const legs = new Map<string, Leg[]>();
  for (const f of product.flows ?? []) {
    if (f.kind !== "material" || !("assetId" in f.from) || !("assetId" in f.to))
      continue;
    let from = assets.get(f.from.assetId),
      to = assets.get(f.to.assetId);
    if (!from || !to) continue;
    if (from.kind === "mixer" && (to.kind === "rack" || to.kind === "buffer")) {
      const storageId = to.id,
        machineId = from.id;
      const candidates = pickups.filter((a) => sourceId(a.id) === storageId);
      const output = f.materialId && materials.get(f.materialId);
      const mix = product.steps.find(
        (s) =>
          s.kind === "mixer" &&
          s.machines.includes(machineId) &&
          (!s.outputMaterialId || s.outputMaterialId === f.materialId),
      );
      const spec = mix && recipe(from, mix).filling;
      const material =
        output && (fillingPack(output, spec?.container) ?? output);
      const point =
        material && matchingHandoff(site, candidates, machineId, material);
      if (!point && candidates.length) {
        issues.add(
          `On the plant map, check the pickup assignment and storage conditions at ${to.name} for ${from.name}.`,
        );
        continue;
      }
      if (!point) continue;
      to = point;
    }
    if (from.kind === "rack" || from.kind === "buffer") {
      const storageId = from.id;
      const pickup = pickups.find((a) => sourceId(a.id) === storageId);
      if (!pickup) continue;
      from = pickup;
    }
    if (
      !kinds.includes(from.kind) ||
      kinds[kinds.indexOf(from.kind) + 1] !== to.kind
    )
      continue;
    const list = legs.get(f.from.assetId) ?? [];
    list.push({
      id: f.id,
      from,
      to,
      materialId: f.materialId,
      minutes: f.minutes,
    });
    legs.set(f.from.assetId, list);
  }

  // Even four legs can form a huge Cartesian product when many parallel
  // transfers connect the same stations. Never report a partial enumeration as complete.
  let budget = 20_000;
  function resolve(path: Leg[], material: Material) {
    const [ab, frozen, room, line] = path;
    const mixer = ab.from,
      outbound = ab.to;
    let options: { mixStep: Step; filmStep?: Step }[];
    if (direct) {
      if (room.to.id !== product.shippingId) return;
      const [mixStep] = product.steps;
      if (
        product.steps.length !== 1 ||
        mixStep?.kind !== "mixer" ||
        !mixStep.machines.includes(mixer.id)
      ) {
        issues.add(
          `For direct sales, add just one mixing step and approve ${mixer.name} for it.`,
        );
        return;
      }
      options = [{ mixStep }];
    } else {
      options = approved.get(pair(mixer.id, line.to.id)) ?? [];
      if (!options.length) {
        issues.add(
          `Under “Processes”, approve the equipment and delivery route ${mixer.name} → ${line.to.name} for this product.`,
        );
        return;
      }
    }
    for (const { mixStep, filmStep } of options) {
      if (--budget < 0) return;
      if (
        mixStep.outputMaterialId &&
        mixStep.outputMaterialId !== material.id
      ) {
        issues.add("Match the mixer output material to the resin transfer.");
        continue;
      }
      const mixRecipe = recipe(mixer, mixStep);
      const programIssue = mixingIssue(mixRecipe);
      if (programIssue) {
        issues.add(mixRecipe.name + " · " + programIssue);
        continue;
      }
      if (!hasPhases(mixRecipe)) {
        issues.add(
          `For “${mixRecipe.name}”, add at least one phase with a positive duration.`,
        );
        continue;
      }
      const inputKg = mass(mixRecipe.inputs, mixer.capacity);
      if (!inputKg) {
        issues.add(
          `For “${mixRecipe.name}”, enter all recipe quantities in kg.`,
        );
        continue;
      }
      if (inputKg > mixer.capacity) {
        issues.add(
          `“${mixRecipe.name}” exceeds the usable capacity of ${mixer.name}. Adjust the recipe or usable capacity.`,
        );
        continue;
      }
      const kg = inputKg - scrapKg(mixRecipe);
      if (!(kg > 0)) {
        issues.add(
          "Mixer scrap must leave a usable batch on " + mixer.name + ".",
        );
        continue;
      }
      const error = fillingIssue(mixRecipe, material, kg);
      if (error) {
        issues.add(mixRecipe.name + " · " + error);
        continue;
      }
      const filling = fillingPlan(mixRecipe, material, kg);
      const loaded = fillingPack(material, mixRecipe.filling?.container)!;
      const capacity = filling
        ? eligibleSlots(site, outbound, loaded)
        : outbound.capacity;
      if (filling && capacity <= 0) {
        issues.add(
          mixRecipe.name +
            " · No suitable pickup slot for " +
            loaded.container +
            " at " +
            outbound.name +
            ".",
        );
        continue;
      }
      const sample = activeProductionSample(site, mixStep);
      const lab = sample?.labId ? assets.get(sample.labId) : undefined;
      if (sample && lab?.kind !== "lab") {
        issues.add(
          `For “${mixStep.name}”, choose a destination lab under “Sample” or remove the sample flow.`,
        );
        continue;
      }
      const upper: ResinRoute = {
        id: JSON.stringify([
          product.id,
          mixStep.id,
          filmStep?.id ?? null,
          ...path.map((e) => e.id),
        ]),
        product,
        mixer,
        outbound:
          capacity === outbound.capacity ? outbound : { ...outbound, capacity },
        freezer: roomForMaterial(site, frozen.to, loaded),
        material,
        mixStep,
        // The planner sees the calculated handling time. The calendar
        // schedules these same minutes progressively as load units leave.
        mixRecipe: filling
          ? {
              ...mixRecipe,
              phases: [
                ...filling.mix.phases,
                filling.fillPhase,
                ...filling.cleaning,
              ],
            }
          : mixRecipe,
        kg,
        sample,
        lab,
        unload: ab.minutes ?? 0,
        inbound: frozen.minutes ?? 60,
        outboundMinutes: room.minutes ?? 60,
      };
      if (!filmStep) {
        deliveries.push({
          upper,
          shipping: roomForMaterial(site, room.to, loaded),
        });
        continue;
      }
      const film = line.to;
      const filmRecipe = productionRecipe(
        filmPaper(site, filmStep, recipe(film, filmStep)),
      );
      if (!hasPhases(filmRecipe)) {
        issues.add(
          `For “${filmRecipe.name}”, add at least one phase with a positive duration.`,
        );
        continue;
      }
      const demand = mass(
        filmRecipe.inputs.filter((i) => i.materialId === material.id),
        kg,
      );
      if (!demand) {
        issues.add(
          `“${material.name}” in recipe “${filmRecipe.name}” must come from the material master with its quantity in kg.`,
        );
        continue;
      }
      if (demand > kg) {
        issues.add(
          `Resin demand for “${filmRecipe.name}” exceeds the batch. Check the quantities in both recipes.`,
        );
        continue;
      }
      routes.push({
        ...upper,
        thaw: roomForMaterial(site, room.to, loaded),
        film,
        filmStep,
        filmRecipe,
        demand,
        feed: line.minutes ?? 0,
      });
    }
  }

  function extend(path: Leg[], material: Material) {
    if (path.length === (direct ? 3 : 4)) return resolve(path, material);
    const at = path[path.length - 1].to;
    let found = false;
    for (const leg of legs.get(sourceId(at.id)) ?? []) {
      if (--budget < 0) return;
      if (leg.materialId !== material.id) continue;
      found = true;
      extend([...path, leg], material);
    }
    if (!found)
      issues.add(
        `In the value stream, route “${material.name}” from ${at.name} to ${direct && path.length === 2 ? "Shipping" : targets[path.length]}.`,
      );
  }

  let started = false;
  for (const list of legs.values()) {
    if (list[0].from.kind !== "mixer") continue;
    for (const first of list) {
      if (budget < 0) break;
      started = true;
      const material = first.materialId
        ? materials.get(first.materialId)
        : undefined;
      const ab = first.to;
      if (!material) {
        issues.add(
          `In the value stream for ${first.from.name} → ${ab.name} select a resin from the material master.`,
        );
      } else if (
        !inKg(material.unit) ||
        !positive(material.quantity) ||
        !positive(material.outtime ?? 0)
      ) {
        issues.add(
          `For “${material.name}”, set container size in kg and outtime under “Materials”.`,
        );
      } else if (
        (ab.place?.machineId && ab.place.machineId !== first.from.id) ||
        !handoffAccepts(site, ab, material.id)
      ) {
        issues.add(
          `On the plant map, check ${ab.name} for equipment ${first.from.name} and material “${material.name}”.`,
        );
      } else {
        extend([first], material);
      }
    }
  }
  if (direct && !deliveries.length && !issues.size)
    issues.add(
      "In the value stream, route the resin for sale from the mixer through pickup and the freezer to the selected shipping area.",
    );
  if (!direct && !started)
    issues.add(
      "In the value stream, route a resin from the mixer through pickup, the freezer and room temperature to the film line.",
    );
  if (budget < 0)
    issues.add(
      "Too many variants to search. Check parallel routes in the value stream.",
    );
  return { routes, deliveries, issues: [...issues] };
}
