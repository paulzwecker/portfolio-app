import { namedRecipes } from "./assistant-recipe-names";
import { matrixFields } from "@/app/api/lean-or-leave/operation-contract";
import { projectBom } from "./bom";
import {
  manualMinutes,
  scrapFields,
  scrapIssue,
  scrapSummary,
} from "./recipe-scrap";
import { mixingIssue } from "./mixing-program";
import { phaseAction, fillingAction, phaseTime } from "./assistant-mixing";
import { fillingIssue, fillingMaterial, isFillingPhase } from "./resin-filling";
import {
  matrixAxes,
  readCell,
  rollEvents,
  writeCell,
  type Activity,
  type RollEvent,
} from "./changeovers";
import { replaceAsset } from "./geometry";
import { qualifyGroup, requiredKg } from "./machines";
import {
  isMachine,
  isProductionPhase,
  recipeUses,
  uid,
  type Asset,
  type Recipe,
  type RecipeUse,
  type Site,
} from "./model";
import {
  createRecipe,
  inputFromMaterial,
  qualifyRecipe,
} from "./recipe-creation";
import { timedRecipe, validRecipes } from "./recipes";
import type { ObjectChange } from "./assistant-types";

type Fields = Map<string, string>;
type Resolve = (key: string) => string;
const numeric = (value: string) => Number(value.replace(",", "."));
const key = (v: string) => v.trim().normalize("NFC").toLowerCase();
function unique<T extends { name: string }>(rows: T[], name: string) {
  const found = rows.filter((r) => key(r.name) === key(name));
  if (found.length !== 1)
    throw Error("Choose one unique recipe or phase by its exact name.");
  return found[0];
}

// Keep locally allocated identities stable from preview to confirmation. Neither
// an API response nor the text in a recipe sheet may set a persisted ID.
const identities = new WeakMap<ObjectChange, RecipeUse>();
export function rebindOperation(
  change: ObjectChange,
  fields: ObjectChange["fields"],
): ObjectChange {
  const result = { ...change, fields };
  const ids = identities.get(change);
  if (ids) identities.set(result, ids);
  return result;
}
function operationId(change: ObjectChange) {
  let ids = identities.get(change);
  if (!ids) {
    ids = { productId: uid(), stepId: uid() };
    identities.set(change, ids);
  }
  return ids;
}

function matrixDirection(
  site: Site,
  asset: Asset,
  activity: Activity,
  fields: Fields,
) {
  const axes = matrixAxes(site, asset, activity);
  // The tape editor displays material names. Legacy axes without a linked
  // material display their own key and can collide with a material name.
  const labels =
    activity === "fibre"
      ? new Map(site.materials?.map((m) => [m.id, m.name]))
      : undefined;
  const axis = (label: string) => {
    const matches = axes.filter((id) => (labels?.get(id) ?? id) === label);
    if (matches.length !== 1)
      throw Error("Choose a unique, existing axis label in this matrix.");
    return matches[0];
  };
  const from = axis(fields.get("changeFrom")!);
  const to = axis(fields.get("changeTo")!);
  if (activity === "fibre" && from === to)
    throw Error("Select an existing, directed pair from this matrix.");
  return { from, to, people: numeric(fields.get("changePeople")!) };
}

function matrixChange(site: Site, asset: Asset, fields: Fields) {
  if (site.recipeVersion !== 6)
    throw Error("Open the current Equipment editor to upgrade this matrix.");
  const activity = fields.get("activity") as Activity | undefined;
  let next = { ...asset };
  if (activity) {
    if (
      activity !== "setup" &&
      activity !== "cleaning" &&
      !rollEvents(asset).includes(activity)
    )
      throw Error(
        "Choose an activity available in this machine’s changeover matrix.",
      );
    const timing = fields.get("timing");
    if (timing) {
      if (!rollEvents(asset).includes(activity as RollEvent))
        throw Error("Choose a roll event to change timing.");
      next.changeEvents = {
        times: [],
        ...asset.changeEvents,
        mode: { ...asset.changeEvents?.mode, [activity]: timing },
      };
    } else {
      const direction = matrixDirection(site, asset, activity, fields);
      const raw = fields.get("changeMinutes")!;
      const value = raw === "none" ? undefined : numeric(raw);
      if (readCell(asset, activity, direction) !== value)
        next = {
          ...next,
          ...writeCell(asset, activity, direction, value),
        };
    }
  }
  const idle = fields.get("afterIdleMinutes");
  if (idle)
    next.changeEvents = {
      times: [],
      ...next.changeEvents,
      afterIdleMinutes: idle === "none" ? undefined : numeric(idle),
    };
  return replaceAsset(site, asset, next);
}

function editRun(recipe: Recipe, f: Fields) {
  const web = recipe.web && { ...recipe.web };
  for (const [field, k] of [
    ["runLength", "lengthM"],
    ["rollWidth", "widthM"],
    ["rolls", "rolls"],
    ["minLength", "minM"],
    ["maxLength", "maxM"],
  ] as const) {
    const value = f.get(field);
    if (value === undefined) continue;
    if (!web) throw Error("Select a recipe with a reference run.");
    web[k] = numeric(value);
  }
  const result = web ? projectBom(recipe, web) : { ...recipe };
  for (const field of scrapFields) {
    const raw = f.get(field);
    if (raw === undefined) continue;
    result[field] = numeric(raw);
  }
  const speed = f.get("webSpeed");
  if (speed === "none") {
    if (result.uncertainty?.speed)
      throw Error("Clear the speed distribution before switching to minutes.");
    return manualMinutes(result);
  } else if (speed) result.speedMPerMinute = numeric(speed);
  return result;
}

function editProcedure(
  r: Recipe,
  f: Fields,
  ingredient: (field: string) => string,
) {
  const phase = f.get("phase");
  if (!phase) return;
  const old = phase === "new" ? undefined : unique(r.phases, phase);
  if (
    r.filling &&
    old &&
    isFillingPhase(old) &&
    (f.has("phaseMinutes") || f.has("phaseName") || f.has("removePhase"))
  )
    throw Error("Manage the timed Fill phase in Filling.");
  if (f.has("removePhase")) r.phases = r.phases.filter((p) => p !== old);
  else {
    const next = {
      ...old,
      name: f.get("phaseName") ?? old!.name,
      minutes: f.has("phaseMinutes")
        ? numeric(f.get("phaseMinutes")!)
        : old!.minutes,
    };
    if (f.has("phaseMode"))
      next.attendance = f.get("phaseMode") as typeof next.attendance;
    if (next.attendance === "automatic" && !f.has("phasePeople"))
      next.people = 0;
    else if (f.has("phasePeople")) next.people = numeric(f.get("phasePeople")!);
    else if (old?.attendance === "automatic" && next.attendance !== "automatic")
      delete next.people;
    if (f.has("phaseCharge")) {
      if (f.get("phaseCharge") === "none") {
        if (!next.charge) throw Error("Choose a charging phase to clear.");
        delete next.charge;
      } else {
        next.charge = ingredient("phaseCharge");
        next.attendance ??= "manual";
      }
    }
    if (f.has("phaseCheck")) {
      if (f.get("phaseCheck") === "none") {
        if (!next.check) throw Error("Choose a quantity check to clear.");
        delete next.check;
      } else {
        next.check = {
          materialId: ingredient("phaseCheck"),
          shortfall: numeric(f.get("shortfall")!),
          topUpMinutes: numeric(f.get("topUpMinutes")!),
        };
        next.attendance ??= "manual";
      }
    }
    if (r.speedMPerMinute && isProductionPhase(next) && f.has("phaseMinutes"))
      throw Error("Choose web speed or manual production minutes.");
    if (
      key(next.name) === "new" ||
      r.phases.some((p) => p !== old && key(p.name) === key(next.name))
    )
      throw Error("Use a unique phase name.");
    const position = f.has("phasePosition")
      ? numeric(f.get("phasePosition")!) - 1
      : old
        ? r.phases.indexOf(old)
        : r.phases.length;
    r.phases = r.phases.filter((p) => p !== old);
    if (
      !Number.isInteger(position) ||
      position < 0 ||
      position > r.phases.length
    )
      throw Error("Choose a valid position in the recipe sequence.");
    r.phases.splice(position, 0, next);
  }
  if (!r.phases.length) throw Error("Keep at least one timed phase.");
  if (
    r.uncertainty?.cycle &&
    (f.has("phaseMinutes") || f.has("phaseName") || f.has("removePhase"))
  )
    throw Error(
      "Review or clear the existing cycle distribution before changing its phases.",
    );
}

export function editOperation(
  site: Site,
  id: string,
  f: Fields,
  resolve: Resolve,
  change: ObjectChange,
): Site {
  const machine = site.assets.find((a) => a.id === id);
  if (!machine || !isMachine(machine))
    throw Error("Select equipment for this operation.");
  if (matrixFields.some((k) => f.has(k))) return matrixChange(site, machine, f);
  const local = machine.recipes ?? [];
  const label = f.get("recipe")!;
  const name = f.get("recipeName");
  const source = f.get("recipeSource");
  if (source) {
    const from = site.assets.find((a) => a.id === resolve(source));
    if (!from || from === machine)
      throw Error("Choose a separate source machine.");
    const recipe = unique(namedRecipes(site, from), label).recipe;
    const transfer = qualifyRecipe(site, machine, from, recipe);
    if (local.some((r) => key(r.name) === key(transfer.recipe.name)))
      throw Error("Choose a unique destination recipe name first.");
    return transfer.site;
  }
  const material = (field: string, ref = f.get(field)!) => {
    const materialId = resolve(ref);
    const item = site.materials?.find((m) => m.id === materialId);
    if (!item) throw Error("Choose a material from this plant.");
    if (machine.kind === "mixer" && item.unit.trim().toLowerCase() !== "kg")
      throw Error("Mixer materials must use kg.");
    return item;
  };
  if (
    name &&
    (key(name) === "new" ||
      local.some(
        (r) => key(r.name) === key(name) && key(r.name) !== key(label),
      ))
  )
    throw Error("Use a unique local recipe name.");
  if (label === "new") {
    const output = material("recipeOutput");
    const amounts = f.get("amount")!.split(";");
    const inputs = f
      .get("ingredient")!
      .split(",")
      .map((ref, i) => ({
        ...inputFromMaterial(material("ingredient", ref.trim())),
        amount: numeric(amounts[i]),
      }));
    if (inputs.some((input) => output.id === input.materialId))
      throw Error("Choose separate input and output materials.");
    return createRecipe(
      site,
      machine,
      {
        name: name!,
        outputId: output.id,
        minutes: numeric(f.get("phaseMinutes")!),
        inputs,
      },
      operationId(change),
    ).site;
  }
  const old = unique(namedRecipes(site, machine), label).recipe;
  if (f.has("removeRecipe")) {
    const operations = recipeUses(old).map((use) => {
      const product = site.products.find((p) => p.id === use.productId)!;
      return { product, step: product.steps.find((s) => s.id === use.stepId)! };
    });
    return qualifyGroup(site, machine, operations, false);
  }
  const recipe = editRun(old, f);
  if (f.has("removeFilling")) {
    if (!recipe.filling) throw Error("Choose a recipe with timed filling.");
    delete recipe.filling;
  } else if (f.has("minutesPerContainer")) {
    if (machine.kind !== "mixer") throw Error("Select a mixer for filling.");
    delete recipe.packaging;
    recipe.filling = {
      ...(f.has("fillPack") && { container: f.get("fillPack")!.trim() }),
      minutesPerContainer: numeric(f.get("minutesPerContainer")!),
      minutesPerSlot: numeric(f.get("minutesPerSlot")!),
    };
  }
  if (name) recipe.name = name;
  if (f.has("bottomPaper"))
    recipe.bottomPaperId =
      f.get("bottomPaper") === "none" ? undefined : material("bottomPaper").id;
  if (f.has("ingredient")) {
    const item = material("ingredient");
    const matches = recipe.inputs.filter((i) => i.materialId === item.id);
    if (matches.length > 1)
      throw Error("Select the exact ingredient row in the bill of materials.");
    const [existing] = matches;
    if (f.has("removeInput")) {
      if (!existing) throw Error("Choose a listed ingredient.");
      recipe.inputs = recipe.inputs.filter((i) => i !== existing);
    } else {
      if (existing && key(existing.unit) !== key(item.unit))
        throw Error(
          "Confirm the ingredient unit in the bill of materials before changing its quantity.",
        );
      const line: Recipe["inputs"][number] = {
        ...(existing ?? inputFromMaterial(item)),
        amount: numeric(f.get("amount")!),
      };
      if (f.has("basis")) line.basis = f.get("basis") as typeof line.basis;
      if (recipe.web && !line.basis)
        throw Error("Specify a consumption basis for this web ingredient.");
      recipe.inputs = existing
        ? recipe.inputs.map((i) => (i === existing ? line : i))
        : [...recipe.inputs, line];
    }
  }
  // The BOM sets dose units. Container units can change independently.
  editProcedure(recipe, f, (field) => {
    const id = resolve(f.get(field)!);
    if (!site.materials?.some((m) => m.id === id))
      throw Error("Choose a material from this plant.");
    return id;
  });
  const issue =
    scrapIssue(recipe, machine.kind) ??
    mixingIssue(recipe, machine.kind === "mixer");
  if (issue) throw Error(issue);
  if (recipe.filling) {
    const material = fillingMaterial(site, machine, recipe);
    if (!material) throw Error("Select one mixer output material in kg.");
    const problem = fillingIssue(recipe, material);
    if (problem) throw Error(problem);
  }
  const recipes = local.map((r) => (r === old ? timedRecipe(recipe) : r));
  const updated = { ...machine, recipes };
  if (
    !validRecipes(recipes, updated, site) ||
    (machine.kind === "mixer" && requiredKg(updated) > machine.capacity + 1e-8)
  )
    throw Error(
      "Check recipe quantities, equipment limits, units and staffing.",
    );
  return replaceAsset(site, machine, updated);
}

export function recipeContext(recipes: string[]) {
  if (!recipes.length) return;
  let summary = "Recipes";
  for (const name of recipes) {
    if (summary.length + name.length > 280) return summary + " …";
    summary += " · " + name;
  }
  return summary;
}
function describe(site: Site, asset: Asset, r?: Recipe) {
  if (!r) return "No local recipe";
  const web = r.web;
  return [
    r.name,
    scrapSummary(r, asset.kind),
    r.filling && fillingAction(r, fillingMaterial(site, asset, r)),
    ...r.inputs.map(
      (i) =>
        i.name +
        " " +
        i.amount +
        " " +
        i.unit +
        (i.basis ? " (" + i.basis + " basis)" : ""),
    ),
    ...r.phases.map((p) =>
      [
        p.name,
        phaseTime(r, p),
        p.attendance,
        p.people !== undefined ? p.people + " people" : "",
        phaseAction(r, p),
      ]
        .filter(Boolean)
        .join(" "),
    ),
    web &&
      web.lengthM +
        " × " +
        web.widthM +
        " m · " +
        web.rolls +
        " rolls · " +
        web.minM +
        "–" +
        web.maxM +
        " m",
    r.speedMPerMinute && r.speedMPerMinute + " m/min",
    r.bottomPaperId &&
      "Bottom paper " +
        site.materials?.find((m) => m.id === r.bottomPaperId)?.name,
    recipeUses(r).length + " approved operation(s)",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function operationReview(
  site: Site,
  next: Site,
  change: ObjectChange,
  asset: Asset,
) {
  const f = new Map(change.fields.map(({ key, value }) => [key, value.trim()]));
  const old = site.assets.find((a) => a.id === asset.id);
  if (!old) return;
  if (f.has("recipe")) {
    const label = f.get("recipe")!;
    const adding = label === "new" || f.has("recipeSource");
    const before = adding
      ? undefined
      : unique(namedRecipes(site, old), label).recipe;
    const after = adding
      ? asset.recipes?.at(-1)
      : asset.recipes?.find(
          (r) =>
            r.productId === before!.productId && r.stepId === before!.stepId,
        );
    const output = next.products
      .find((p) => p.id === after?.productId)
      ?.steps.find((s) => s.id === after?.stepId)?.outputMaterialId;
    const product = next.materials?.find((m) => m.id === output);
    return {
      before:
        (before && label !== before.name ? label + " · " : "") +
        describe(site, old, before),
      after: after
        ? describe(next, asset, after) +
          (product ? " · Output " + product.name : "")
        : "Remove local recipe and revoke its production and supply approvals. Keep the library entry.",
    };
  }
  if (!matrixFields.some((k) => f.has(k))) return;
  const activity = f.get("activity") as Activity;
  const direction = f.has("changeMinutes")
    ? matrixDirection(next, old, activity, f)
    : undefined;
  const summary = (a: Asset) => {
    const idle =
      f.has("afterIdleMinutes") &&
      "After idle " +
        (a.changeEvents?.afterIdleMinutes !== undefined
          ? a.changeEvents.afterIdleMinutes + " min"
          : "off");
    const timing =
      f.has("timing") &&
      activity +
        " · " +
        (a.changeEvents?.mode?.[activity as RollEvent] ?? "included");
    const value = direction && readCell(a, activity, direction);
    const cell =
      direction &&
      [
        activity,
        f.get("changeFrom") + " → " + f.get("changeTo"),
        direction.people + " people",
        value === undefined ? "Not set" : value + " min",
      ].join(" · ");
    return [cell, idle, timing].filter(Boolean).join(" · ");
  };
  return { before: summary(old), after: summary(asset) };
}
