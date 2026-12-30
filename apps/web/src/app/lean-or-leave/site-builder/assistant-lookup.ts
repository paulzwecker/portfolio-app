import type { Site } from "./model";
import { draftRows, relatedRows } from "./assistant-lookup-draft";
import {
  lookupResult,
  type Lookup,
  type LookupRequest,
} from "@/app/api/lean-or-leave/lookup-contract";

export type SavedPlant = { id: string; revision: number; dirty: boolean };
const base: Lookup = {
  topic: "people",
  role: null,
  search: null,
  exact: false,
  kind: null,
  skills: [],
  shift: null,
  hazard: null,
};

const lists: [RegExp, Lookup["topic"], Lookup["kind"]?][] = [
  [/^(racks|regale)$/, "map", "rack"],
  [/^(rooms|räume)$/, "map", "room"],
  [/^(buildings|gebäude|hallen)$/, "map", "hall"],
  [/^(freezers|tiefkühlräume)$/, "map", "freezer"],
  [/^(cold rooms|kühlräume)$/, "map", "cold"],
  [/^(labs|laboratories|labore)$/, "map", "lab"],
  [/^(buffers|puffer|bodenstellplätze)$/, "map", "buffer"],
  [/^(delivery points|anlieferpunkte)$/, "map", "inbound"],
  [/^(pickup points|abholpunkte)$/, "map", "outbound"],
  [/^(kanban racks|kanban-?regale)$/, "map", "kanban"],
  [/^(roads|straßen)$/, "map", "road"],
  [/^(walls|wände)$/, "map", "wall"],
  [/^(mixers|mischer)$/, "equipment", "mixer"],
  [/^(film ?lines|filmlinien)$/, "equipment", "film"],
  [/^(tape ?lines|tapelinien)$/, "equipment", "tape"],
  [/^slitters?$/, "equipment", "slitter"],
  [/^(rewinders|umspuler)$/, "equipment", "rewinder"],
  [/^(machines|equipment|anlagen|maschinen)$/, "equipment"],
  [/^(materials|materialien)$/, "materials"],
  [/^(recipes|rezepte)$/, "recipes"],
  [/^(shift models|schichtmodelle)$/, "shiftModels"],
];

function profileRole(role: string): Lookup["role"] {
  if (/^(warehouse|lager)/.test(role)) return "warehouse";
  if (/^lab/.test(role)) return "lab";
  return "production";
}

function fixedShift(shift?: string): Lookup["shift"] {
  if (!shift) return null;
  if (/^(early|früh)/.test(shift)) return "early";
  if (/^(late|spät)/.test(shift)) return "late";
  return "night";
}

function listFilter(text: string): Lookup | undefined {
  const subject = text.match(
    /^(?:show|list|how many|zeige?|liste|wie viele) (?:me |mir )?(?:all |alle |the |die )?(.+?)(?: are there| gibt es| do we have| haben wir)?$/u,
  )?.[1];
  if (!subject) return;
  for (const [pattern, topic, kind = null] of lists) {
    if (pattern.test(subject)) return { ...base, topic, kind };
  }
  const roster = subject.match(
    /^(operators|production workers|operatoren|produktionsmitarbeiter|warehouse (?:workers|staff)|lagermitarbeiter|lab (?:workers|staff)|labormitarbeiter)(?: (?:on the|in the|in der) (early shift|late shift|night shift|frühschicht|spätschicht|nachtschicht))?$/u,
  );
  if (roster)
    return {
      ...base,
      role: profileRole(roster[1]),
      shift: fixedShift(roster[2]),
    };
  const resources = subject.match(
    /^(?:(available|verfügbare|unavailable|nicht verfügbare) )?(vehicles|transport vehicles|fahrzeuge|transportfahrzeuge|devices|lab devices|laborgeräte|prüfgeräte)(?: (in maintenance|under maintenance|in wartung))?$/u,
  );
  if (resources && !(resources[1] && resources[3])) {
    const [, status, type, maintenance] = resources;
    return {
      ...base,
      topic: /vehicle|fahrzeug/.test(type) ? "vehicles" : "devices",
      kind: maintenance
        ? "maintenance"
        : !status
          ? null
          : /^(un|nicht)/.test(status)
            ? "unavailable"
            : "available",
    };
  }
  const plans = subject.match(
    /^(?:materials|materialien) (with|without|mit|ohne) (?:a |einen )?(?:test plans?|inspection plans?|prüfplan|prüfpläne)$/u,
  );
  if (plans)
    return {
      ...base,
      topic: "materials",
      kind: /^(with|mit)$/.test(plans[1]) ? "tested" : "untested",
    };
  if (
    /^(hazardous materials|gefahrstoffe|gefährliche materialien)$/.test(subject)
  )
    return { ...base, topic: "materials", hazard: "any" };
}

// Only fast-path unambiguous single questions. Longer questions can use the
// same typed filter via the model. Never broaden a failed database lookup.
export function directLookup(raw: string): Lookup | undefined {
  const text = raw
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/[?.!]$/u, "")
    .toLowerCase();
  const partial = text.match(
    /^((?:show|list|zeige?|liste) [\p{L} ]+) (?:containing|mit|whose name contains) [„“"]([^"”“]{1,120})[”"“](?: im namen)?$/u,
  );
  if (partial) {
    const filter = listFilter(partial[1]);
    const search = partial[2].trim();
    if (
      !filter ||
      !search ||
      filter.topic === "people" ||
      filter.topic === "recipes"
    )
      return;
    return { ...filter, search };
  }
  const list = listFilter(text);
  if (list) return list;
  const cap = text.match(
    /^(?:what(?:'s| is) (?:the )?(?:maximum |max\.? )?(?:capacity|batch size) (?:of|for)|wie (?:groß|hoch) ist die (?:maximale )?(?:kapazität|chargengröße) von|welche (?:maximale )?(?:kapazität|chargengröße) hat) (?:mixer |mischer )?([\p{L}\d_-]+)$/u,
  );
  if (cap) return { ...base, topic: "equipment", search: cap[1], exact: true };
  const details = text.match(
    /^(?:show|list|zeige?|liste) (?:me |mir )?(?:the |die |das |den )?(equipment|mixer|anlage|mischer|components (?:of|for)|bauteile von|maintenance (?:of|for)|wartung von|wechselzeiten von|changeovers (?:of|for)|material|packs for|gebinde für|test plan for|prüfplan (?:von|für)|rezepte (?:von|für)|recipes (?:of|for)|vehicle|fahrzeug|device|laborgerät|shift model|schichtmodell|rack|regal|room|raum|gates (?:of|for)|tore von|operator|person|skills (?:of|for)|qualifikationen von) [„“"]?([\p{L}\d][\p{L}\d_ ./-]{0,119})[”"“]?$/u,
  );
  if (
    details &&
    !/\b(and|or|und|oder|with|without|mit|ohne|where|except|außer)\b/u.test(
      details[2],
    )
  ) {
    const [, subject, search] = details;
    if (/^(operator|person|skills|qualifikationen)/.test(subject)) {
      if (!/^[pwl]\d{3,8}$/.test(search)) return;
      return {
        ...base,
        search,
        exact: true,
        role: search.startsWith("w")
          ? "warehouse"
          : search.startsWith("l")
            ? "lab"
            : "production",
      };
    }
    const exact = { ...base, search, exact: true };
    if (/^(vehicle|fahrzeug)/.test(subject))
      return { ...exact, topic: "vehicles" };
    if (/^(device|laborgerät)/.test(subject))
      return { ...exact, topic: "devices" };
    if (/^(shift model|schichtmodell)/.test(subject))
      return { ...exact, topic: "shiftModels" };
    if (/^(recipes|rezepte)/.test(subject))
      return { ...exact, topic: "recipes" };
    if (/^(material|packs|gebinde|test plan|prüfplan)/.test(subject))
      return { ...exact, topic: "materials" };
    if (/^(room|raum|gates|tore)/.test(subject))
      return { ...exact, topic: "map", kind: "room" };
    if (/^(rack|regal)/.test(subject))
      return { ...exact, topic: "map", kind: "rack" };
    return {
      ...exact,
      topic: "equipment",
      kind: /^(mixer|mischer)/.test(subject) ? "mixer" : null,
    };
  }
  const who = text.match(
    /^(?:who|wer|(?:which|how many) (operators|workers|warehouse workers|lab workers)|(?:welche|wie viele) (mitarbeiter|operatoren|lagermitarbeiter|labormitarbeiter)) (?:is |are |ist |sind )?(?:(?:on the |in the |in der )?(early shift|late shift|night shift|frühschicht|spätschicht|nachtschicht) )?(?:(?:is |are |ist |sind )?(?:qualified for|für)) ([a-z]+\d+(?:(?:, | and | und )[a-z]+\d+)*|[„“"][\p{L}\d][\p{L}\d_ ./-]{0,119}[”"“])(?: qualifiziert)?(?: (?:on the|in the|in der) (early shift|late shift|night shift|frühschicht|spätschicht|nachtschicht))?$/u,
  );
  if (who && !(who[3] && who[5])) {
    const skills = /^[„“"]/.test(who[4])
      ? [who[4].slice(1, -1)]
      : who[4].split(/, | and | und /).map((s) => s.toUpperCase());
    if (skills.length <= 10)
      return {
        ...base,
        role: profileRole(who[1] ?? who[2] ?? "production"),
        skills,
        shift: fixedShift(who[3] || who[5]),
      };
  }
  const toxic = text.match(
    /^(?:which materials are|list|show|welche materialien sind|zeige|liste) (?:all |alle )?(toxic|giftig|toxisch|wassergefährdend|umweltgefährdend|water hazardous|environmental hazard|highly flammable|corrosive|ätzend|leicht entzündlich)(?: materials|e materialien)?$/u,
  );
  if (toxic)
    return {
      ...base,
      topic: "materials",
      hazard: /corrosive|ätzend/.test(toxic[1])
        ? "Corrosive"
        : /flammable|entzündlich/.test(toxic[1])
          ? "Highly flammable"
          : /water|wasser/.test(toxic[1])
            ? "Water hazardous"
            : /umwelt|environment/.test(toxic[1])
              ? "Environmental hazard"
              : "Toxic",
    };
}

export function filterLabel(filter: Lookup) {
  return [
    filter.topic,
    filter.search &&
      (filter.exact ? filter.search : "contains “" + filter.search + "”"),
    filter.kind,
    filter.hazard,
    filter.topic === "people" ? (filter.role ?? "production") : null,
    filter.shift && "fixed " + filter.shift,
    filter.skills.length ? filter.skills.join(" + ") : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function formattedAnswer(
  text: string,
  savedRevision: number | undefined,
  filter: Lookup | string,
  rows: string[],
  total: number,
) {
  const de =
    /\b(wie|wer|welche|wo|zeige?|haben|für|gibt|ist|sind|liste|entwurf)\b/i.test(
      text,
    );
  const scope = savedRevision
    ? (de ? "Gespeichert" : "Saved") + " · R" + savedRevision
    : de
      ? "Aktueller Entwurf"
      : "Current draft";
  const label = typeof filter === "string" ? filter : filterLabel(filter);
  const more = total > rows.length;
  const ambiguous =
    typeof filter !== "string" &&
    filter.exact &&
    filter.topic !== "recipes" &&
    total > 1;
  return [
    scope + " · " + label,
    (more
      ? (de ? "Erste " : "First ") + rows.length + (de ? " von " : " of ")
      : "") +
      total +
      (de ? " Treffer" : total === 1 ? " match" : " matches"),
    ...rows,
    ...(ambiguous
      ? [
          de
            ? "Mehrere Einträge haben diesen Namen. Welchen meinst du?"
            : "Several records have that name. Which one do you mean?",
        ]
      : more
        ? [
            de
              ? "Bitte grenze die Suche weiter ein."
              : "Narrow your search for more specific results.",
          ]
        : []),
  ].join("\n");
}

// Called only after the saved-query path. A stale or unsuccessful read must
// never fall through to a local answer. Draft answers stay out of chat history.
export function draftAnswer(site: Site, text: string): string | undefined {
  const request = text
    .trim()
    .replace(/^(?:im entwurf|entwurf|in the draft|draft)[:,]?\s+/iu, "");
  const filter = directLookup(request);
  const result = filter
    ? { label: filter, rows: draftRows(site, filter) }
    : relatedRows(site, request);
  if (!result) return;
  if (typeof result.rows === "string") return result.rows;
  const rows = result.rows
    .slice(0, 12)
    .map((row) => (row.length > 960 ? row.slice(0, 958) + " …" : row));
  return formattedAnswer(
    text,
    undefined,
    result.label,
    rows,
    result.rows.length,
  );
}

export async function savedAnswer(
  plant: SavedPlant,
  filter: Lookup,
  text: string,
  signal: AbortSignal,
) {
  if (plant.dirty)
    throw Error(
      "The current draft has unsaved changes. Wait for Saved before asking about stored data.",
    );
  const body: LookupRequest = {
    ...filter,
    project_id: plant.id,
    revision: plant.revision,
    limit: 12,
  };
  let res: Response;
  try {
    res = await fetch("/api/lean-or-leave/assistant/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    });
  } catch {
    throw Error("Saved data could not be reached. No results were assumed.");
  }
  if (!res.ok) {
    if (res.status === 409)
      throw Error(
        "A newer revision exists. Reload the plant before asking about saved data.",
      );
    if (res.status === 422)
      throw Error(
        "Check the filters. Each requested qualification must identify exactly one resource.",
      );
    if (res.status === 403 || res.status === 401)
      throw Error("Sign in as the plant owner to query saved data.");
    throw Error(
      "The saved plant could not be queried. No results were assumed.",
    );
  }
  try {
    const { rows, total } = lookupResult(await res.json(), body);
    return formattedAnswer(text, plant.revision, filter, rows, total);
  } catch {
    throw Error(
      "The saved revision or the returned records could not be verified.",
    );
  }
}
