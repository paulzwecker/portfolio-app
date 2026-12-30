import type { components } from "@portfolio/contracts";
export type Lookup = components["schemas"]["TwinLookupFilter"];
export type LookupRequest = components["schemas"]["TwinLookupRequest"];
export type LookupResult = components["schemas"]["TwinLookupResult"];

function shape(v: unknown, keys: string[]): v is Record<string, unknown> {
  return (
    typeof v === "object" &&
    !!v &&
    !Array.isArray(v) &&
    Object.keys(v).length === keys.length &&
    keys.every((k) => Object.hasOwn(v, k))
  );
}
const label = (v: unknown) =>
  typeof v === "string" &&
  !!v.trim() &&
  v.length <= 120 &&
  !/[\p{Cc}]/u.test(v);
const choice = (value: unknown, ...keys: string[]) =>
  value === null || (typeof value === "string" && keys.includes(value));
const machines = ["mixer", "film", "tape", "slitter", "rewinder"] as const;
const statuses = ["available", "maintenance", "unavailable"] as const;
const allowedKinds: Record<
  Lookup["topic"],
  readonly NonNullable<Lookup["kind"]>[]
> = {
  equipment: machines,
  recipes: machines,
  devices: statuses,
  vehicles: statuses,
  people: [],
  shiftModels: [],
  materials: ["tested", "untested"],
  map: [
    ...machines,
    "room",
    "rack",
    "hall",
    "buffer",
    "cold",
    "freezer",
    "wall",
    "road",
    "lab",
    "inbound",
    "outbound",
    "kanban",
  ],
};
function profileCode(search: unknown, role: unknown, exact: boolean) {
  if (search === null) return true;
  if (typeof search !== "string") return false;
  const prefix = role === "warehouse" ? "w" : role === "lab" ? "l" : "p";
  return (
    search.toLowerCase().startsWith(prefix) &&
    (exact ? /^[pwl]\d{3,8}$/i : /^[pwl]\d{0,8}$/i).test(search)
  );
}
export function validLookup(value: unknown): value is Lookup {
  if (
    !shape(value, [
      "topic",
      "search",
      "exact",
      "kind",
      "role",
      "skills",
      "shift",
      "hazard",
    ])
  )
    return false;
  const { topic, search, exact, kind, role, skills, shift, hazard } = value;
  return (
    typeof topic === "string" &&
    Object.hasOwn(allowedKinds, topic) &&
    choice(kind, ...allowedKinds[topic as Lookup["topic"]]) &&
    typeof exact === "boolean" &&
    (label(search) || (!exact && search === null)) &&
    Array.isArray(skills) &&
    skills.length <= 10 &&
    skills.every(label) &&
    (topic === "people"
      ? choice(role, "production", "warehouse", "lab") &&
        profileCode(search, role, exact) &&
        choice(shift, "early", "late", "night")
      : !skills.length && role === null && shift === null) &&
    (topic === "materials"
      ? choice(
          hazard,
          "any",
          "Toxic",
          "Highly flammable",
          "Water hazardous",
          "Corrosive",
          "Environmental hazard",
        )
      : hazard === null)
  );
}
export function lookupPayload(input: Record<string, unknown>): LookupRequest {
  const { project_id, revision, limit, ...filters } = input;
  if (
    typeof project_id !== "string" ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(project_id) ||
    typeof revision !== "number" ||
    !Number.isInteger(revision) ||
    revision < 1 ||
    revision > 2147483647 ||
    typeof limit !== "number" ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 25 ||
    !validLookup(filters)
  )
    throw Error();
  return { project_id, revision, limit, ...filters };
}
export function lookupResult(
  value: unknown,
  expected: LookupRequest,
): LookupResult {
  if (
    !shape(value, ["topic", "revision", "total", "rows"]) ||
    value.revision !== expected.revision ||
    value.topic !== expected.topic ||
    typeof value.total !== "number" ||
    !Number.isSafeInteger(value.total) ||
    value.total < 0 ||
    !Array.isArray(value.rows) ||
    value.rows.length !== Math.min(value.total, expected.limit) ||
    !value.rows.every(
      (r) => typeof r === "string" && !!r.trim() && [...r].length <= 480,
    )
  )
    throw Error();
  return {
    topic: expected.topic,
    revision: expected.revision,
    total: value.total,
    rows: value.rows,
  };
}
