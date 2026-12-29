import { validMaterials } from "./materials";
import {
  uid,
  validAttendance,
  type MachineKind,
  type Site,
  type Step,
} from "./model";
import { asUse, recipeUseKey } from "./recipe-groups";
import { storedRecipe } from "./recipes";

// The operation is the shared source. Installation creates a separate snapshot
// in the equipment's existing recipe collection. No second catalogue to sync.
export function basesFor(site: Site, kind: MachineKind) {
  return site.products.flatMap((product) =>
    product.steps
      .filter((step) => step.kind === kind)
      .map((step) => ({
        product,
        step,
        key: recipeUseKey(asUse({ product, step })),
      })),
  );
}
export type Base = ReturnType<typeof basesFor>[number];
export type Formula = Pick<Step, "name" | "inputs" | "phases"> & {
  outputId: string;
};

export function inheritsBase(site: Site, { product, step }: Base) {
  return site.assets.filter(
    (a) =>
      step.machines.includes(a.id) && !storedRecipe(a, product.id, step.id),
  );
}

export function saveBase(
  site: Site,
  kind: MachineKind,
  draft: Formula,
  original?: Base,
) {
  const name = draft.name.trim();
  if (!name) throw new Error("Enter a recipe name.");
  const output = site.materials?.find((m) => m.id === draft.outputId);
  if (!output) throw new Error("Choose an output material.");
  if (
    !draft.phases.length ||
    draft.phases.some(
      (p) =>
        !p.name.trim() ||
        !Number.isFinite(p.minutes) ||
        p.minutes <= 0 ||
        !validAttendance(p.attendance),
    )
  )
    throw new Error("Add at least one timed step under Procedure.");
  if (
    draft.inputs.some(
      (i) =>
        !i.name.trim() ||
        !i.unit.trim() ||
        !Number.isFinite(i.amount) ||
        i.amount <= 0,
    )
  )
    throw new Error("Check the quantities and units in the bill of materials.");
  const base =
    original && basesFor(site, kind).find((row) => row.key === original.key);
  if (
    original &&
    (!base || JSON.stringify(base.step) !== JSON.stringify(original.step))
  )
    throw new Error(
      "The base changed while you were editing. Reopen it to review the latest version.",
    );
  if (base && base.step.outputMaterialId !== draft.outputId)
    throw new Error("Create a new recipe to change the output material.");
  if (base && inheritsBase(site, base).length)
    throw new Error(
      "Create a local recipe for each approved machine before editing this base.",
    );
  const step: Step = {
    ...base?.step,
    id: base?.step.id ?? uid(),
    kind,
    name,
    outputMaterialId: output.id,
    inputs: structuredClone(draft.inputs),
    phases: structuredClone(draft.phases),
    machines: base?.step.machines ?? [],
    rework: base?.step.rework ?? [],
  };
  const id = base?.product.id ?? uid();
  const next = {
    ...site,
    products: base
      ? site.products.map((p) =>
          p !== base.product
            ? p
            : {
                ...p,
                steps: p.steps.map((s) => (s === base.step ? step : s)),
                name:
                  p.steps.length === 1 && p.name === base.step.name
                    ? name
                    : p.name,
              },
        )
      : [...site.products, { id, name, steps: [step], links: [] }],
  };
  if (!validMaterials(next))
    throw new Error(
      "The material catalog changed. Check for duplicate names and reselect any renamed or missing materials.",
    );
  return { site: next, operation: { productId: id, stepId: step.id } };
}

// Keep repeated production routes out of the overview. Each route is still
// selected explicitly for approval, so no unrelated product gains a machine.
export function groupBases(rows: Base[]) {
  const groups = new Map<string, Base[]>();
  for (const row of rows) {
    const { name, kind, outputMaterialId, inputs, phases, bottom } = row.step;
    const id = JSON.stringify([
      kind,
      name,
      outputMaterialId,
      inputs,
      phases,
      bottom,
    ]);
    const group = groups.get(id) ?? [];
    group.push(row);
    groups.set(id, group);
  }
  return [...groups.values()];
}
