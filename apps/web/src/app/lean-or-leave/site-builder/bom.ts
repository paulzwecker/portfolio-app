import { isProductionPhase } from "./model";
import { campusProgram } from "./campus-products";
import { createAsset } from "./example";
import { parameters, record } from "./intake-provenance";
import type {
  Asset,
  BomBasis,
  Material,
  Recipe,
  Site,
  Step,
  WebReference,
} from "./model";

type Input = Step["inputs"][number];

function defaultBasis(item: Input): BomBasis {
  const unit = item.unit.trim().toLowerCase();
  return unit === "m" ? "m" : unit === "kg" ? "m2" : "roll";
}

// Amount is stored once, for the complete reference run used by the engines.
// The editor shows consumption per metre, square metre or finished roll.
export function basisSize(web: WebReference, basis: BomBasis) {
  if (basis === "roll") return web.rolls;
  return web.lengthM * web.rolls * (basis === "m2" ? web.widthM : 1);
}

export function projectBom(recipe: Recipe, next: WebReference): Recipe {
  const previous = recipe.web;
  if (!previous) return recipe;
  const inputs = recipe.inputs.map((i) => {
    const basis = i.basis!;
    const ratio = basisSize(next, basis) / basisSize(previous, basis);
    return ratio === 1 ? i : { ...i, amount: i.amount * ratio };
  });
  return { ...recipe, web: next, inputs };
}

export function validBom(recipe: Recipe, asset: Asset): boolean {
  const w = recipe.web;
  if (w === undefined) return recipe.inputs.every((i) => i.basis === undefined);
  return (
    !!w &&
    (asset.kind === "film" || asset.kind === "tape") &&
    [w.lengthM, w.widthM, w.minM, w.maxM].every(
      (v) => Number.isFinite(v) && v >= 0.01 && v <= 1_000_000,
    ) &&
    w.minM <= w.lengthM &&
    w.lengthM <= w.maxM &&
    Number.isInteger(w.rolls) &&
    w.rolls >= 1 &&
    w.rolls <= 1_000 &&
    recipe.inputs.every(
      (i) => i.basis === "m" || i.basis === "m2" || i.basis === "roll",
    )
  );
}

// Preserve the run length of older recipes. A standard 1,000 m tape run
// yields two master rolls of 500 m, with one winding core per roll.
export function withBom(recipe: Recipe, asset: Asset): Recipe {
  if (recipe.web || (asset.kind !== "film" && asset.kind !== "tape"))
    return recipe;
  const tape = asset.kind === "tape";
  const metres = recipe.inputs.find(
    (i) => i.unit.trim().toLowerCase() === "m",
  )?.amount;
  const rolls =
    tape &&
    metres === 1000 &&
    recipe.inputs.some((i) => i.materialId === "core" && i.amount === 2)
      ? 2
      : 1;
  const lengthM = (metres ?? (tape ? 500 : 1000)) / rolls;
  if (!(lengthM >= 0.01 && lengthM <= 1_000_000)) return recipe;
  return {
    ...recipe,
    web: {
      lengthM,
      rolls,
      widthM: 1,
      minM: Math.min(lengthM, tape ? 400 : 1000),
      maxM: Math.max(lengthM, tape ? 1000 : 2000),
    },
    inputs: recipe.inputs.map((i) => ({
      ...i,
      basis: i.basis ?? defaultBasis(i),
    })),
  };
}

// Never replace a customised bill with the demonstration recipe. The old
// programme is rebuilt for comparison only, independent of the site's layout.
function originalProgram() {
  const units = [
    ["mixer", "M1", "M2", "M3"],
    ["film", "F1", "F2"],
    ["tape", "T1", "T2"],
    ["slitter", "S1", "S2"],
  ] as const;
  const assets = units.flatMap(([kind, ...ids]) =>
    ids.map((id) => createAsset(kind, [], id)),
  );
  return { assets, ...campusProgram(assets) };
}

// Only the explicitly recognised names of the original German campus
// qualify for the same upgrade as an untouched English template.
function templateLabel(value: string) {
  const aliases: Record<string, string> = {
    Basisharz: "Base resin",
    Additiv: "Additive",
    Trägerpapier: "Backing paper",
    Kohlefaser: "Carbon fibre",
    Glasfaser: "Glass fibre",
    Wickelkern: "Roll core",
    Schmalkern: "Narrow core",
    Dosieren: "Dispense",
    Produktion: "Production",
    Abfüllen: "Fill containers",
    Reinigung: "Cleaning",
  };
  return Object.hasOwn(aliases, value)
    ? aliases[value]
    : value
        .replace(/^Härter (H[1-4])$/, "Hardener $1")
        .replace(/^Harz (H[1-4])$/, "Resin $1")
        .replace(/^Oberfilm (H[1-3]-[AB])$/, "Top film $1")
        .replace(/^Unterfilm (H[1-3]-[AB])$/, "Bottom film $1");
}

function unchanged(inputs: Input[], original?: Input[]) {
  return (
    original &&
    inputs.length === original.length &&
    inputs.every((i, index) => {
      const o = original[index];
      return (
        i.materialId === o.materialId &&
        templateLabel(i.name) === o.name &&
        i.amount === o.amount &&
        (i.unit === o.unit || (i.unit === "Stk" && o.unit === "pcs")) &&
        i.basis === undefined
      );
    })
  );
}

// V5 included the final cleaning in the example's nominal batch time.
// Only unmodified mixer templates gain those minutes back for production.
function cycle(
  kind: Asset["kind"],
  phases: Step["phases"],
  original?: Step["phases"],
) {
  if (
    kind !== "mixer" ||
    !original ||
    phases.length !== original.length ||
    !phases.every(
      (p, i) =>
        templateLabel(p.name) === original[i].name &&
        p.minutes === original[i].minutes,
    )
  )
    return phases;
  const cleaning =
    phases.find((p) => templateLabel(p.name) === "Cleaning")?.minutes ?? 0;
  return phases.map((p) =>
    isProductionPhase(p) ? { ...p, minutes: p.minutes + cleaning } : p,
  );
}

export function upgradeBoms(site: Site): Site {
  const campus = site.products.some((p) =>
    /^h[123]-[ab]-[cg]$|^h4-sale$/.test(p.id),
  );
  const original = campus ? originalProgram() : undefined;
  const materials = (site.materials ?? []).map((m) =>
    campus &&
    ["c", "g"].includes(m.id) &&
    (m.container === "Spool" || m.container === "Spule") &&
    m.spoolLengthM === undefined
      ? { ...m, spoolLengthM: 3500 }
      : m,
  );
  const additions = new Map<string, Material>();
  function supply(
    id: string,
    name: string,
    amount: number,
    container: string,
    quantity: number,
    warm = 0,
  ): Input {
    let material = additions.get(id);
    if (!material) {
      // Never bind a new ingredient to an unrelated, user-defined material.
      let key = id;
      let label = name;
      for (
        let n = 2;
        materials.some(
          (m) =>
            m.id === key || m.name.trim().toLowerCase() === label.toLowerCase(),
        );
        n++
      ) {
        key = id + "-" + n;
        label = name + " " + n;
      }
      material = {
        id: key,
        name: label,
        container,
        quantity,
        unit: id === "wrap" ? "pcs" : "kg",
        storage: "Dry storage",
        hazards: [],
        thaw: 0,
        warm,
      };
      for (const field of parameters(material))
        material.provenance = record(material, field, { status: "example" });
      additions.set(id, material);
      materials.push(material);
    }
    return {
      materialId: material.id,
      name: material.name,
      unit: material.unit,
      amount,
    };
  }
  function enrich(kind: Asset["kind"], inputs: Input[], source?: Input[]) {
    if (!unchanged(inputs, source)) return inputs;
    if (kind === "mixer") {
      const kg = inputs.reduce((total, i) => total + i.amount, 0);
      // Split 28 percentage points from the base. The batch mass is unchanged.
      return [
        {
          ...inputs[0],
          amount: Number((inputs[0].amount - (kg * 28) / 100).toPrecision(12)),
        },
        ...inputs.slice(1),
        supply("base-b", "Base resin B", kg / 5, "Drum", 200, 8),
        supply("modifier", "Modifier", kg / 20, "Sack", 25),
        supply("filler", "Filler", kg / 50, "Sack", 20),
        supply("accelerator", "Accelerator", kg / 100, "Can", 1),
      ];
    }
    if (kind === "film" || kind === "tape")
      return [
        ...inputs,
        supply(
          "wrap",
          "Packaging film",
          kind === "film" ? 1 : 2,
          "Pack of cut sheets",
          50,
        ),
      ];
    return inputs;
  }
  const products = site.products.map((p) => {
    const template = original?.products.find((t) => t.id === p.id);
    if (!template) return p;
    return {
      ...p,
      steps: p.steps.map((s) => {
        const previous = template.steps.find(
          (t) => t.id === s.id && t.kind === s.kind,
        );
        return {
          ...s,
          inputs: enrich(s.kind, s.inputs, previous?.inputs),
          phases: cycle(s.kind, s.phases, previous?.phases),
        };
      }),
    };
  });
  const assets = site.assets.map((a) => {
    if (!a.recipes?.length) return a;
    const template = original?.assets.find(
      (t) => t.id === a.id && t.kind === a.kind,
    );
    return {
      ...a,
      recipes: a.recipes.map((r) => {
        const previous = template?.recipes?.find(
          (t) => t.productId === r.productId && t.stepId === r.stepId,
        );
        return withBom(
          {
            ...r,
            inputs: enrich(a.kind, r.inputs, previous?.inputs),
            phases: cycle(a.kind, r.phases, previous?.phases),
          },
          a,
        );
      }),
    };
  });
  return {
    ...site,
    products,
    assets,
    ...(materials.length ? { materials } : {}),
  };
}
