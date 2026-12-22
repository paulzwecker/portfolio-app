import { filmPaper } from "./material-balance";
import { resolvedSample } from "./sample-plan";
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
import { acceptsMaterial } from "./places";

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
  "Abholplatz",
  "Freezer",
  "Auftaufläche (Raumtemperatur)",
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

  const legs = new Map<string, Leg[]>();
  for (const f of product.flows ?? []) {
    if (f.kind !== "material" || !("assetId" in f.from) || !("assetId" in f.to))
      continue;
    const from = assets.get(f.from.assetId),
      to = assets.get(f.to.assetId);
    if (
      !from ||
      !to ||
      !kinds.includes(from.kind) ||
      kinds[kinds.indexOf(from.kind) + 1] !== to.kind
    )
      continue;
    const list = legs.get(from.id) ?? [];
    list.push({
      id: f.id,
      from,
      to,
      materialId: f.materialId,
      minutes: f.minutes,
    });
    legs.set(from.id, list);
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
          `Für den Direktverkauf nur einen Mischschritt anlegen und ${mixer.name} dafür freigeben.`,
        );
        return;
      }
      options = [{ mixStep }];
    } else {
      options = approved.get(pair(mixer.id, line.to.id)) ?? [];
      if (!options.length) {
        issues.add(
          `Unter „Prozesse“ die Anlagen und den Lieferweg ${mixer.name} → ${line.to.name} für dieses Produkt freigeben.`,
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
        issues.add(
          "Das Ausgangsmaterial am Mischer und den Harztransport abgleichen.",
        );
        continue;
      }
      const mixRecipe = recipe(mixer, mixStep);
      if (!hasPhases(mixRecipe)) {
        issues.add(
          `Für „${mixRecipe.name}“ mindestens eine Phase mit positiver Dauer eintragen.`,
        );
        continue;
      }
      const kg = mass(mixRecipe.inputs, mixer.capacity);
      if (!kg) {
        issues.add(
          `Für „${mixRecipe.name}“ alle Rezeptmengen in kg eintragen.`,
        );
        continue;
      }
      if (kg > mixer.capacity) {
        issues.add(
          `„${mixRecipe.name}“ überschreitet die Nutzmenge von ${mixer.name}. Rezept oder Nutzmenge anpassen.`,
        );
        continue;
      }
      const sample = resolvedSample(site, mixStep);
      const lab = sample?.labId ? assets.get(sample.labId) : undefined;
      if (sample && lab?.kind !== "lab") {
        issues.add(
          `Für „${mixStep.name}“ unter „Probe“ ein Ziellabor wählen oder den Probenablauf entfernen.`,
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
        outbound,
        freezer: frozen.to,
        material,
        mixStep,
        mixRecipe,
        kg,
        sample,
        lab,
        unload: ab.minutes ?? 0,
        inbound: frozen.minutes ?? 60,
        outboundMinutes: room.minutes ?? 60,
      };
      if (!filmStep) {
        deliveries.push({ upper, shipping: room.to });
        continue;
      }
      const film = line.to;
      const filmRecipe = filmPaper(site, filmStep, recipe(film, filmStep));
      if (!hasPhases(filmRecipe)) {
        issues.add(
          `Für „${filmRecipe.name}“ mindestens eine Phase mit positiver Dauer eintragen.`,
        );
        continue;
      }
      const demand = mass(
        filmRecipe.inputs.filter((i) => i.materialId === material.id),
        kg,
      );
      if (!demand) {
        issues.add(
          `„${material.name}“ im Rezept „${filmRecipe.name}“ aus dem Materialstamm wählen und die Menge in kg angeben.`,
        );
        continue;
      }
      if (demand > kg) {
        issues.add(
          `Der Harzbedarf von „${filmRecipe.name}“ übersteigt den Batch. Die Mengen beider Rezepte prüfen.`,
        );
        continue;
      }
      routes.push({
        ...upper,
        thaw: room.to,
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
    for (const leg of legs.get(at.id) ?? []) {
      if (--budget < 0) return;
      if (leg.materialId !== material.id) continue;
      found = true;
      extend([...path, leg], material);
    }
    if (!found)
      issues.add(
        `Im Wertstrom „${material.name}“ von ${at.name} zur nächsten Station führen (${direct && path.length === 2 ? "Versand" : targets[path.length]}).`,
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
          `Im Wertstrom für ${first.from.name} → ${ab.name} ein Harz aus dem Materialstamm wählen.`,
        );
      } else if (
        !inKg(material.unit) ||
        !positive(material.quantity) ||
        !positive(material.outtime ?? 0)
      ) {
        issues.add(
          `Für „${material.name}“ unter „Materialien“ Gebindegröße in kg und Outtime festlegen.`,
        );
      } else if (
        ab.place?.machineId !== first.from.id ||
        !acceptsMaterial(ab.place, material.id)
      ) {
        issues.add(
          `Auf der Werkskarte ${ab.name} der Anlage ${first.from.name} und dem Material „${material.name}“ zuordnen.`,
        );
      } else {
        extend([first], material);
      }
    }
  }
  if (direct && !deliveries.length && !issues.size)
    issues.add(
      "Im Wertstrom das Verkaufsharz vom Mischer über Abholplatz und Freezer zum gewählten Versandbereich führen.",
    );
  if (!direct && !started)
    issues.add(
      "Im Wertstrom ein Harz vom Mischer über Abholplatz, Freezer und Raumtemperatur zur Film Line führen.",
    );
  if (budget < 0)
    issues.add(
      "Die Suche wurde wegen zu vieler Varianten begrenzt. Parallele Wege im Wertstrom prüfen.",
    );
  return { routes, deliveries, issues: [...issues] };
}
