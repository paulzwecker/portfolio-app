import { minimumRemainder } from "./material-policy";
import type { Material, Recipe, Site, Step } from "./model";

export type Remainder = {
  materialId: string;
  unit: string;
  kept: number;
  scrap: number;
};
export function recordRest(
  rows: Remainder[],
  material: Material,
  quantity: number,
  unit = material.unit,
) {
  if (!(quantity > 1e-8)) return;
  let row = rows.find((x) => x.materialId === material.id && x.unit === unit);
  if (!row) {
    row = { materialId: material.id, unit, kept: 0, scrap: 0 };
    rows.push(row);
  }
  if (quantity + 1e-8 < minimumRemainder(material, unit)) row.scrap += quantity;
  else row.kept += quantity;
}

// One coating specification, separate backing stock for the lower station.
export function filmPaper(site: Site, step: Step, recipe: Recipe): Recipe {
  if (!step.bottom || !recipe.bottomPaperId) return recipe;
  const bottom = site.materials?.find((m) => m.id === recipe.bottomPaperId);
  const primary = recipe.inputs.find(
    (i) => i.unit.trim().toLowerCase() === "m",
  );
  if (!bottom || !primary) return recipe;
  return {
    ...recipe,
    inputs: recipe.inputs.map((i) =>
      i === primary ? { ...i, materialId: bottom.id, name: bottom.name } : i,
    ),
  };
}

export function productionSettings(site: Site): Site {
  const materials = (site.materials ?? []).map((m) => {
    if (m.minRest !== undefined) return m;
    const minRest =
      m.id === "paper"
        ? 1000
        : /-(upper|lower)$/.test(m.id)
          ? 100
          : m.spoolLengthM
            ? 200
            : /^h[1-4]$/.test(m.id)
              ? 10
              : /-roll$/.test(m.id)
                ? 50
                : undefined;
    return minRest === undefined ? m : { ...m, minRest };
  });
  const primary = materials.find((m) => m.id === "paper" && m.unit === "m");
  let id = "paper-lower";
  let name = "Release paper · bottom film";
  if (primary && site.products.some((p) => p.steps.some((s) => s.bottom))) {
    for (
      let i = 2;
      materials.some(
        (m) =>
          m.id === id || m.name.trim().toLowerCase() === name.toLowerCase(),
      );
      i++
    ) {
      id = "paper-lower-" + i;
      name = "Release paper · bottom film " + i;
    }
    materials.push({ ...primary, id, name, provenance: undefined });
  } else id = "";
  const assets = site.assets.map((a) => {
    if (a.kind !== "film" || !id) return a;
    return {
      ...a,
      recipes: a.recipes?.map((r) =>
        r.inputs.some((i) => i.materialId === "paper")
          ? { ...r, bottomPaperId: id }
          : r,
      ),
      changeEvents: {
        ...a.changeEvents,
        times: a.changeEvents?.times ?? [],
        mode: { paper: "extra" as const, ...a.changeEvents?.mode },
      },
    };
  });
  return { ...site, assets, materials };
}
