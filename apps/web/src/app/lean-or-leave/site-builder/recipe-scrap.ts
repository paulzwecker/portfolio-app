import { isProductionPhase, type Asset, type Recipe } from "./model";
import { coatingIndex } from "./week-coating";
import { qty } from "./packaging";
import { grossWebMetres, scrapKg, scrapMetres } from "./web-scrap";

const mass = ["startupScrapKg", "changeoverScrapKg"] as const;
const length = ["startupScrapM", "changeoverScrapM"] as const;
export const scrapFields = [...mass, ...length] as const;

// Speed-derived minutes include the two edges. Manually entered minutes
// are for the good output, and productionRecipe adds the edges at run time.
export function manualMinutes(recipe: Recipe): Recipe {
  const { web, speedMPerMinute: speed } = recipe;
  const phases =
    web && speed
      ? recipe.phases.map((p) =>
          isProductionPhase(p)
            ? { ...p, minutes: (web.lengthM * web.rolls) / speed }
            : p,
        )
      : recipe.phases;
  return { ...recipe, phases, speedMPerMinute: undefined };
}

export function scrapMinutes(recipe: Recipe) {
  const { web, speedMPerMinute: speed } = recipe;
  const lost = scrapMetres(recipe);
  if (!web || !lost) return 0;
  const production = recipe.phases[coatingIndex(recipe.phases)];
  if (!production) return 0;
  return speed
    ? lost / speed
    : (production.minutes * lost) / (web.lengthM * web.rolls);
}

// Only a web recipe can grow its processed length. A mixer charge and an
// incoming master roll are finite, so losses reduce the usable quantity.
export function scrapBasis(recipe: Recipe, kind: Asset["kind"]) {
  const { web, inputs } = recipe;
  if ((kind === "film" || kind === "tape") && web)
    return {
      fields: length,
      unit: "m",
      scope: "run",
      gross: grossWebMetres(recipe),
      net: web.lengthM * web.rolls,
    };
  if (
    kind === "mixer" &&
    inputs.length &&
    inputs.every((i) => i.unit.trim().toLowerCase() === "kg")
  ) {
    const gross = inputs.reduce((sum, i) => sum + i.amount, 0);
    return {
      fields: mass,
      unit: "kg",
      scope: "batch",
      gross,
      net: gross - scrapKg(recipe),
    };
  }
  if (kind === "slitter") {
    const rolls = inputs.filter((i) => i.unit.trim().toLowerCase() === "m");
    if (rolls.length === 1) {
      const gross = rolls[0].amount;
      return {
        fields: length,
        unit: "m",
        scope: "master roll",
        gross,
        net: gross - scrapMetres(recipe),
      };
    }
  }
}

export function scrapIssue(recipe: Recipe, kind: Asset["kind"]) {
  if (!scrapFields.some((k) => recipe[k] !== undefined)) return;
  const basis = scrapBasis(recipe, kind);
  for (const key of scrapFields) {
    const v = recipe[key];
    if (v === undefined) continue;
    if (!basis || !basis.fields.some((field) => field === key))
      return "Use kg for a mixer charge or metres for a film, tape or single master roll recipe.";
    if (
      !Number.isFinite(v) ||
      v < 0 ||
      v > 1_000_000 ||
      Math.round(v * 100) / 100 !== v
    )
      return "Enter 0 to 1,000,000 with up to two decimals for each scrap quantity.";
  }
  if (basis && (!Number.isFinite(basis.gross) || basis.net <= 1e-8))
    return "Leave usable output after startup and changeover scrap.";
}

export function scrapSummary(recipe: Recipe, kind: Asset["kind"]) {
  const basis = scrapBasis(recipe, kind);
  if (!basis) return;
  const { fields, unit, scope, gross, net } = basis;
  if (!recipe.web && !fields.some((k) => recipe[k] !== undefined)) return;
  const extra = scrapMinutes(recipe);
  return [
    "Startup scrap " + qty(recipe[fields[0]] ?? 0) + " " + unit,
    "Changeover scrap " + qty(recipe[fields[1]] ?? 0) + " " + unit,
    qty(gross) +
      " " +
      unit +
      " gross, " +
      qty(net) +
      " " +
      unit +
      " usable per " +
      scope,
    ...(extra ? ["+" + qty(extra) + " min production"] : []),
  ].join(" · ");
}
