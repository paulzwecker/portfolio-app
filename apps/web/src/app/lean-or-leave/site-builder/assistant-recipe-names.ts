import { recipeGroups } from "./recipe-groups";
import type { Asset, Site } from "./model";

const key = (v: string) => v.trim().normalize("NFC").toLowerCase();

// Several operations can all be called "Impregnate · T1". In that case
// address the visible “Recipe for” label. Never use a hidden ID or index.
export function namedRecipes(site: Site, machine: Asset) {
  const local = machine.recipes ?? [];
  const counts = new Map<string, number>();
  for (const r of local)
    counts.set(key(r.name), (counts.get(key(r.name)) ?? 0) + 1);
  const groups =
    counts.size === local.length ? [] : recipeGroups(site, machine);
  const blocked = new Set<string>();
  const names = local.map((recipe) => {
    if (counts.get(key(recipe.name)) === 1) return recipe.name;
    const alias = groups.find((g) => g.recipe === recipe)?.name;
    if (alias && !counts.has(key(alias)) && key(alias) !== "new") return alias;
    // Keep an ambiguous group ambiguous if any member has no distinct label.
    blocked.add(key(recipe.name));
    return recipe.name;
  });
  return local.map((recipe, i) => ({
    recipe,
    name: blocked.has(key(recipe.name)) ? recipe.name : names[i],
  }));
}

// “Recipe for” shows the output while “Recipe name” can include the
// machine suffix. Accept either exact label only if both point to one row.
export function scrapRecipe(site: Site, machine: Asset, label: string) {
  const wanted = key(label);
  if (!wanted || wanted === "new") return;
  const rows = namedRecipes(site, machine);
  const outputs = recipeGroups(site, machine).filter(
    (group) => key(group.name) === wanted,
  );
  const matches = rows.filter(
    (row) =>
      key(row.name) === wanted ||
      outputs.some((group) => group.recipe === row.recipe),
  );
  if (matches.length !== 1 || outputs.some((group) => !group.recipe)) return;
  const [match] = matches;
  if (rows.some((row) => row !== match && key(row.name) === key(match.name)))
    return;
  return match;
}
