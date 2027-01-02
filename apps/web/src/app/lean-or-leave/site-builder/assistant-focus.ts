import { scrapSummary } from "./recipe-scrap";
import { explicitIntent } from "./assistant-explicit";
import { phaseAction, phaseTime, fillingAction } from "./assistant-mixing";
import { targetId } from "./assistant-types";
import type { ModelTarget } from "./assistant-model";
export { explicitRequest } from "./assistant-explicit";

type Field = ModelTarget["field"];
const fold = (s: string) => s.normalize("NFC").trim().toLowerCase();
const words = (s: string) =>
  " " +
  fold(s)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim() +
  " ";
const nameOf = (t: ModelTarget) =>
  fold(t.label.slice(t.label.indexOf(" · ") + 3));

// A named phase or ingredient can be far beyond the equipment summary.
// Keep full names and values together, never transmit raw recipe metadata.
function focusRecipes(t: ModelTarget, query: string, bom: boolean) {
  if (!t.recipes?.length) return t;
  const named = (row: { name: string }) =>
    !!row.name.trim() && query.includes(words(row.name));
  const recipes = t.recipes
    .map((recipe, i) => {
      const phases = recipe.phases.map((p, index) => ({
        rank: named(p) ? 0 : bom ? 3 : 2,
        text: [
          "Phase",
          p.name,
          phaseTime(recipe, p),
          p.attendance,
          p.people !== undefined ? p.people + " people" : "",
          phaseAction(recipe, p),
          "(position " + (index + 1) + ")",
        ]
          .filter(Boolean)
          .join(" "),
        materialId: p.charge ?? p.check?.materialId,
      }));
      const inputs = recipe.inputs.map((i) => ({
        rank: named(i) ? 0 : bom ? 2 : 3,
        text: ["Input", i.name, i.amount, i.unit, i.basis]
          .filter((v) => v !== undefined)
          .join(" "),
        materialId: i.materialId,
      }));
      const details = [...phases, ...inputs].sort((a, b) => a.rank - b.rank);
      const output = t.recipeOutputs?.[i];
      if (
        output &&
        /abfüll|gebinde|füllzeit|fill|per slot|per container/.test(query)
      ) {
        details.unshift({
          rank: 0,
          text:
            "Output " +
            output.name +
            " · " +
            (fillingAction(recipe, output) ?? "Fixed procedure"),
          materialId: output.id,
        });
      } else if (recipe.filling) {
        details.push({
          rank: 3,
          text: fillingAction(recipe)!,
          materialId: undefined,
        });
      }
      const web = recipe.web;
      const name = t.recipeLabels?.[i] ?? recipe.name;
      const scrap = t.equipmentKind && scrapSummary(recipe, t.equipmentKind);
      if (scrap && /scrap|ausschuss/.test(query))
        details.unshift({
          rank: 0,
          text: scrap,
          materialId: undefined,
        });
      return {
        rank: named({ name }) ? 0 : details[0]?.rank === 0 ? 1 : 2,
        text:
          "Recipe " +
          name +
          (web
            ? " · " +
              web.lengthM +
              " × " +
              web.widthM +
              " m, " +
              web.rolls +
              " rolls"
            : ""),
        details,
      };
    })
    .sort((a, b) => a.rank - b.rank);
  let current = t.current.split(" · ").slice(0, 4).join(" · ");
  if (current.length > 360) current = t.label;
  const links = new Set(t.links);
  const append = (line: string) => {
    if (current.length + line.length + 3 > 1196) return false;
    current += " · " + line;
    return true;
  };
  for (const recipe of recipes) {
    if (!append(recipe.text)) {
      current += " …";
      break;
    }
    for (const detail of recipe.details) {
      if (!append(detail.text)) {
        current += " …";
        break;
      }
      if (detail.materialId && (bom || detail.rank === 0))
        links.add(targetId("material", detail.materialId));
    }
    if (current.endsWith(" …")) break;
  }
  return { ...t, current, links: [...links] };
}

// Fingerprints and the dependency index stay local. Select from the
// *entire* permitted catalogue before imposing the transport limits.
export function focusedTargets(
  rows: ModelTarget[],
  priority: Set<string>,
  message: string,
  section?: string,
  peoplePage?: string,
  focusId?: string,
  priorMessage?: string,
) {
  const pinned = rows.filter(
    (t) => t.field === "control" || priority.has(t.id),
  );
  const result = new Map(pinned.map((t) => [t.id, t]));
  const add = (t: ModelTarget) => result.set(t.id, t);
  const intent = explicitIntent(message);
  if (intent?.gate) {
    if (!focusId || (section && section !== "Plant map"))
      return [...result.values()];
    const room = rows.find(
      (t) => !t.create && t.field === "location" && t.assetId === focusId,
    );
    if (room) add(room);
    return [...result.values()];
  }
  if (intent?.pack) {
    for (const t of rows)
      if (!t.create && t.field === "material" && nameOf(t) === intent.pack)
        add(t);
    return [...result.values()];
  }
  if (intent?.asset) {
    const limits = rows.filter(
      (t) =>
        t.field === "capacity" &&
        fold(t.label) === intent.asset + " · maximum batch size",
    );
    if (limits.length) {
      limits.forEach(add);
      return [...result.values()];
    }
  }
  if (intent?.skills) {
    const matches = rows.filter(
      (t) =>
        t.field === "equipment" &&
        !t.create &&
        intent.skills.includes(nameOf(t)),
    );
    // A qualification only needs the reference. Do not send maintenance,
    // map coordinates, product routes or other equipment details.
    for (const t of matches)
      if (!priority.has(t.id))
        add({
          ...t,
          current: "Existing equipment",
          impact: "Qualification reference only.",
        });
    if (
      intent.skills.every(
        (skill) => matches.filter((t) => nameOf(t) === skill).length === 1,
      )
    ) {
      const slot = rows.find(
        (t) => t.field === "operator" && t.create && !priority.has(t.id),
      );
      if (slot) add(slot);
    }
    return [...result.values()];
  }

  // The caller supplies only the last shared question's user turn. A
  // clarification like “350 kg” retains the target even if the screen changed.
  const clarification =
    priorMessage &&
    message.length <= 120 &&
    !/[?]|\b(add|new|create|set|change|remove|delete|show|find|how|what|who|erstelle|füge|ändere|setze|lösche|zeige|wer|wie)\b/i.test(
      message,
    );
  const text = fold(clarification ? priorMessage + " " + message : message);
  const query = words(text);
  // Only share the relevant standard workflow. Its limits are plant-wide,
  // independent of a product's own graph or the active simulation scenario.
  const workflows = [
    ["intake", /incoming|receiving|wareneingang|materialempfang|probenahme/],
    ["oven", /oven|preheat|ofen|vorwärm|temperier/],
    ["creel", /creel|spulengatter/],
    ["supply", /supply|staging vehicles|bereitstellung|versorgung/],
    ["rework", /rework|nacharbeit|umspul/],
  ] as const;
  const matching = workflows
    .filter(([, pattern]) => pattern.test(text))
    .map(([key]) => key);
  const all = /plant workflows?|standard workflows?|werksabläufe/.test(text);
  for (const t of rows)
    if (
      t.field === "workflow" &&
      (all ||
        (matching.length && (!t.workflow || matching.includes(t.workflow))) ||
        query.includes(words(t.label)))
    )
      add(t);
  const terms = new Set<Field>();
  const include = (...names: Field[]) => names.forEach((k) => terms.add(k));
  const capacity =
    /capacity|batch size|kapazit|chargengr/.test(text) ||
    (/\d\s*kg\b/.test(text) && /\bm\d+\b|mixer|mischer/.test(text));
  const bom =
    /bom\b|stückliste|ingredient|zutat|bottom paper|unterpapier|roll width|run length|bahnbreite|laufmeter|rohstoff|zugabe|nachdosier|quantity check|shortfall|top[- ]?up|\bcharg(?:e|ing)\b/.test(
      text,
    );
  const recipe =
    bom ||
    /recipe|rezept|cycle|zyklus|phase|procedure|arbeitsschritt|web speed|bahngeschwindigkeit|abfüll|füllzeit|filling|per container|ausschuss|scrap/.test(
      text,
    );
  const map =
    /\bmap\b|room|hall|\brack|gate|building|buffer|kanban|pickup|delivery|location|slot|freezer|wall|road|karte|raum|regal|\btor\b|gebäude|platz|anlieferung|abholung|puffer|wand|straße/.test(
      text,
    );
  const personnel =
    /worker|operator|profile|person|people|mitarbeiter|fachkraft|fahrer|technician|driver|staff|qualif|training|skill/.test(
      text,
    );
  const shifts = /shift|team|schicht|coverage|besetzung|staffing/.test(text);
  const create =
    /\b(add|new|create|insert|hire|erstelle|ergänze|füge|lege|neu\w*|anlegen|hinzufügen)\b/.test(
      text,
    );
  const lab =
    /\blab\b|labor|technician|bench/.test(text) ||
    peoplePage?.startsWith("Lab");
  const warehouse =
    /warehouse|vehicle|forklift|tugger|\bagv\b|driver|fahrzeug|stapler|fahrer|lager/.test(
      text,
    ) || /^(Warehouse|Transport)/.test(peoplePage ?? "");
  if (capacity) include("capacity");
  if (recipe) include("cycle", "equipment");
  if (bom) include("material");
  if (/cleaning|reinig|changeover|wechsel/.test(text))
    include("resinCleaningCrew", "equipment");
  if (
    capacity ||
    /machine|mixer|equipment|mischer|anlage|maintenance|wartung|crew|film ?line|tape ?line|slitter|rewinder|\b[mfstue]\d+\b/.test(
      text,
    )
  )
    include("equipment");
  if (map) include("location");
  if (
    /material|gebinde|pack|harz|resin|carrier|hazard|container|träger|kanban|prüfplan/.test(
      text,
    )
  )
    include("material");
  if (
    /lead time|delivery time|lieferzeit|lieferfrist|lieferdauer|vorlauf|beschaffung/.test(
      text,
    )
  )
    include("leadDays", "material");
  if (
    /absence|abwesenheit|krankheit|breaks?|pause|relief|handover|übergabe/.test(
      text,
    )
  )
    include("breaks");
  if (shifts || /rotation|24\/|16\/5|8\/5/.test(text))
    include("rotation", "department");
  if (lab) include("device");
  if (warehouse) include("vehicle");
  if (personnel || shifts) {
    if (lab) include("labstaff");
    if (warehouse) include("warehouse");
    if (!lab && !warehouse) include("operator");
  }
  if (
    section === "Processes" ||
    /process|prozess|workflow|receipt|wareneingang/.test(text)
  )
    include("process");

  // A complete object name takes precedence over a stale UI selection.
  // Never use a substring of a coded ID (M1 vs M10 or P001 vs P0012).
  for (const t of rows) {
    if (
      t.field === "department" &&
      t.department &&
      query.includes(words(t.department))
    )
      add(t);
    if (t.create || t.kind !== "object" || t.field === "breaks") continue;
    const name = words(nameOf(t));
    if (name.trim() && query.includes(name)) add(t);
  }
  const direct = [...result.values()].filter((t) => !priority.has(t.id));
  const selected = /selected|current|this |diese|ausgewähl|aktuell/.test(text);
  if (
    focusId &&
    (selected ||
      !direct.length ||
      (recipe && !direct.some((t) => t.field === "equipment")))
  )
    for (const t of rows)
      if (t.assetId === focusId && t.kind === "object" && !t.create) add(t);

  if (recipe) {
    const equipment = rows.filter((t) => t.field === "equipment" && !t.create);
    if (
      ![...result.values()].some((t) => t.field === "equipment" && !t.create)
    ) {
      // A named recipe may be the only reference to equipment on another page.
      for (const row of equipment)
        if (
          row.recipes?.some((r, i) =>
            query.includes(words(row.recipeLabels?.[i] ?? r.name)),
          )
        )
          add(row);
    }
    for (const t of result.values())
      if (t.field === "equipment" && !t.create)
        add(focusRecipes(t, query, bom));
  }
  if (!terms.size && !result.size) {
    if (section === "People") include("operator", "rotation", "breaks");
    else if (section === "Materials") include("material");
    else if (section === "Plant map") include("location", "equipment");
    else include("equipment", "capacity");
  }
  if (terms.has("process"))
    for (const t of rows) if (t.field === "process") add(t);
  // An exact profile may depend on older qualifications, a shift model or
  // a resource beyond the usual first page. Never reconstruct IDs from prose.
  const linked = new Set([...result.values()].flatMap((t) => t.links ?? []));
  const assets = new Set([...result.values()].map((t) => t.assetId));
  const materials = new Set([...result.values()].map((t) => t.materialId));
  for (const t of rows) {
    if (result.has(t.id)) continue;
    if (t.create) {
      // Keep slots for linked records (e.g. delivery for a new mixer).
      if (
        create &&
        (terms.has(t.field) ||
          (terms.has("equipment") &&
            ["operator", "location"].includes(t.field)))
      )
        add(t);
    } else if (
      linked.has(t.id) ||
      (terms.has(t.field) &&
        ((t.assetId && assets.has(t.assetId)) ||
          (t.materialId && materials.has(t.materialId)))) ||
      (t.field === "rotation" && shifts) ||
      (t.field === "breaks" && terms.has("breaks"))
    )
      add(t);
  }
  // Keep a small relevant sample when no concrete record is given. This
  // context is never an authoritative source for plant-wide counts.
  const remaining = new Set(terms);
  for (const t of result.values()) if (!t.create) remaining.delete(t.field);
  const counts = new Map<Field, number>();
  for (const t of rows) {
    if (t.create || !remaining.has(t.field)) continue;
    if (create && ["operator", "warehouse", "labstaff"].includes(t.field))
      continue;
    const count = counts.get(t.field) ?? 0;
    if (count >= 12 && t.field !== "department") continue;
    counts.set(t.field, count + 1);
    add(t);
  }
  return [...result.values()];
}
