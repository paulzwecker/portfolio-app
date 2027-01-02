import { validMaterials } from "./materials";
import { mixingIssue } from "./mixing-program";
import {
  uid,
  validAttendance,
  type MachineKind,
  type RecipeUse,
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
  siblings: Base[] = [],
  identity?: RecipeUse,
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
        !validAttendance(p.attendance, p.people),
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
  const issue = mixingIssue(draft, kind === "mixer");
  if (issue) throw new Error(issue);
  // Update every captured source together. Route identities and local
  // machine copies are independent of this shared recipe definition.
  const selected = new Set<Step>();
  if (original) {
    const current = new Map(basesFor(site, kind).map((row) => [row.key, row]));
    for (const snapshot of [original, ...siblings]) {
      const row = current.get(snapshot.key);
      if (!row || JSON.stringify(row.step) !== JSON.stringify(snapshot.step))
        throw new Error(
          "The base changed while you were editing. Reopen it to review the latest version.",
        );
      if (row.step.outputMaterialId !== draft.outputId)
        throw new Error("Create a new recipe to change the output material.");
      if (inheritsBase(site, row).length)
        throw new Error(
          "Create a local recipe for each approved machine before editing this base.",
        );
      selected.add(row.step);
    }
  }
  const id = original?.product.id ?? identity?.productId ?? uid();
  const stepId = original?.step.id ?? identity?.stepId ?? uid();
  const update = (step?: Step): Step => ({
    ...step,
    id: step?.id ?? stepId,
    kind,
    name,
    outputMaterialId: output.id,
    inputs: structuredClone(draft.inputs),
    phases: structuredClone(draft.phases),
    machines: step?.machines ?? [],
    rework: step?.rework ?? [],
  });
  const next = {
    ...site,
    products: original
      ? site.products.map((p) =>
          !p.steps.some((step) => selected.has(step))
            ? p
            : {
                ...p,
                steps: p.steps.map((s) => (selected.has(s) ? update(s) : s)),
                name:
                  p.steps.length === 1 && p.name === p.steps[0].name
                    ? name
                    : p.name,
              },
        )
      : [...site.products, { id, name, steps: [update()], links: [] }],
  };
  if (!validMaterials(next))
    throw new Error(
      "The material catalog changed. Check for duplicate names and reselect any renamed or missing materials.",
    );
  return { site: next, operation: { productId: id, stepId } };
}

// Group only equivalent formulas with the same explicit output. A legacy
// template without an output ID remains attached to its own operation.
export function groupBases(rows: Base[]) {
  const groups = new Map<string, Base[]>();
  for (const row of rows) {
    const { name, kind, outputMaterialId, inputs, phases, bottom } = row.step;
    const id = JSON.stringify([
      kind,
      name,
      outputMaterialId ?? row.key,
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
