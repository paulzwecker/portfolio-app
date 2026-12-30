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

// Only fast-path unambiguous single questions. Longer questions can use the
// same typed filter via the model. Never broaden a failed database lookup.
export function directLookup(raw: string): Lookup | undefined {
  const text = raw
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/[?.!]$/u, "")
    .toLowerCase();
  const cap = text.match(
    /^(?:what(?:'s| is) (?:the )?(?:maximum |max\.? )?(?:capacity|batch size) (?:of|for)|wie (?:groß|hoch) ist die (?:maximale )?(?:kapazität|chargengröße) von|welche (?:maximale )?(?:kapazität|chargengröße) hat) (?:mixer |mischer )?([\p{L}\d_-]+)$/u,
  );
  if (cap) return { ...base, topic: "equipment", search: cap[1], exact: true };
  const details = text.match(
    /^(?:show|list|zeige|liste) (?:me |mir )?(?:the |die |das |den )?(equipment|mixer|anlage|mischer|components (?:of|for)|bauteile von|maintenance (?:of|for)|wartung von|material|packs for|gebinde für|rack|regal|room|raum|gates (?:of|for)|tore von|operator|person|skills (?:of|for)|qualifikationen von) [„“"]?([\p{L}\d][\p{L}\d_ .-]{0,119})[”"“]?$/u,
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
    if (/^(material|packs|gebinde)/.test(subject))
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
    /^(?:who|which (?:operators|workers)|how many (?:operators|workers)|wer|welche (?:mitarbeiter|operatoren)|wie viele (?:mitarbeiter|operatoren)) (?:is |are |ist |sind )?(?:(?:on the |in the |in der )?(early shift|late shift|night shift|frühschicht|spätschicht|nachtschicht) )?(?:(?:is |are |ist |sind )?(?:qualified for|für)) ([a-z]+\d+(?:(?:, | and | und )[a-z]+\d+)*)(?: qualifiziert)?(?: (?:on the|in the|in der) (early shift|late shift|night shift|frühschicht|spätschicht|nachtschicht))?$/u,
  );
  if (who && !(who[1] && who[3])) {
    const shift = who[1] || who[3],
      skills = who[2].split(/, | and | und /).map((s) => s.toUpperCase());
    if (skills.length <= 10)
      return {
        ...base,
        role: "production",
        skills,
        shift: !shift
          ? null
          : /^(early|früh)/.test(shift)
            ? "early"
            : /^(late|spät)/.test(shift)
              ? "late"
              : "night",
      };
  }
  const names = text.match(
    /^(?:show|list|how many|zeige|liste|wie viele) (?:me |mir )?(?:all |alle )?(racks|regale|rooms|räume|mixers|mischer|materials|materialien|buildings|gebäude)(?: are there| gibt es| do we have| haben wir)?$/u,
  );
  if (names) {
    const type = names[1];
    if (/material/.test(type)) return { ...base, topic: "materials" };
    if (/mixer|mischer/.test(type))
      return { ...base, topic: "equipment", kind: "mixer" };
    return {
      ...base,
      topic: "map",
      kind: /rack|regale/.test(type)
        ? "rack"
        : /rooms|räume/.test(type)
          ? "room"
          : "hall",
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
    filter.search,
    filter.kind,
    filter.hazard,
    filter.topic === "people" ? (filter.role ?? "production") : null,
    filter.shift && "fixed " + filter.shift,
    filter.skills.length ? filter.skills.join(" + ") : null,
  ]
    .filter(Boolean)
    .join(" · ");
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
    const de = /\b(wie|wer|welche|zeige|haben|für|gibt|ist|sind|liste)\b/i.test(
      text,
    );
    const more = total > rows.length;
    return [
      (de ? "Gespeichert" : "Saved") +
        " · R" +
        plant.revision +
        " · " +
        filterLabel(filter),
      (more
        ? (de ? "Erste " : "First ") + rows.length + (de ? " von " : " of ")
        : "") +
        total +
        (de ? " Treffer" : total === 1 ? " match" : " matches"),
      ...rows,
      ...(more
        ? [
            de
              ? "Bitte grenze die Suche weiter ein."
              : "Narrow your search for more specific results.",
          ]
        : []),
    ].join("\n");
  } catch {
    throw Error(
      "The saved revision or the returned records could not be verified.",
    );
  }
}
