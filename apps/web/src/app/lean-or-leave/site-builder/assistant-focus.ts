import { explicitIntent } from "./assistant-explicit";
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
  const terms = new Set<Field>();
  const include = (...names: Field[]) => names.forEach((k) => terms.add(k));
  const capacity =
    /capacity|batch size|kapazit|chargengr/.test(text) ||
    (/\d\s*kg\b/.test(text) && /\bm\d+\b|mixer|mischer/.test(text));
  const recipe = /recipe|rezept|cycle|zyklus|bom\b/.test(text);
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
  if (/cleaning|reinig|changeover|wechsel/.test(text))
    include("resinCleaningCrew");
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
  if (focusId && (selected || !direct.length))
    for (const t of rows)
      if (t.assetId === focusId && t.kind === "object" && !t.create) add(t);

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
