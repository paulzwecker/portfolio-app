import { isMachine, type Site } from "./model";
import { findingEditors, type Finding } from "./intake-summary";

export function machinesWithBaseRecipes(site: Site) {
  const withBaseRecipe = new Set<string>();
  for (const product of site.products)
    for (const step of product.steps)
      if (step.inputs.length && step.phases.length)
        for (const id of step.machines) withBaseRecipe.add(id);
  return withBaseRecipe;
}

// Work from confirmed data. The plant check already covers approvals,
// missing materials, unit errors, incomplete operations and staffing.
// Also flag a missing recipe before the first operation even exists.
export function setupGaps(
  site: Site,
  findings: Finding[],
  section: string,
  assetId?: string,
): Finding[] {
  const withBaseRecipe = machinesWithBaseRecipes(site);
  const recipes: Finding[] = [];
  for (const asset of site.assets) {
    if (
      !isMachine(asset) ||
      asset.recipes?.length ||
      withBaseRecipe.has(asset.id)
    )
      continue;
    recipes.push({
      label: asset.name,
      asset,
      field: "recipe",
      tab: 3,
      message:
        "No recipe yet. Open Recipes & BOM to choose the output, add inputs and set the processing time.",
    });
  }
  const score = (gap: Finding) => {
    const current = assetId && gap.asset?.id === assetId;
    if (current && gap.field === "recipe") return 0;
    if (current && findingEditors[gap.tab] === section) return 1;
    if (gap.field === "recipe" && section === "Plant map") return 2;
    if (findingEditors[gap.tab] === section) return 3;
    if (current) return 4;
    return gap.field === "recipe" ? 5 : 6;
  };
  return [...recipes, ...findings].sort((a, b) => score(a) - score(b));
}
