import type { Person, Shift, Site } from "./model";

export type TeamKind = "Warehouse" | "Lab";
export const vehicleTypes = {
  walkieStacker: "Walk-behind stacker",
  forklift: "Forklift",
  van: "Transport van",
  tugger: "Tugger train",
  agv: "AGV",
  // Existing projects can retain a type outside the new vehicle palette.
  palletTruck: "Pallet truck",
  truck: "Truck",
  other: "Other",
};
export const vehicleDescriptions = {
  walkieStacker:
    "An operator walks alongside the stacker to move and lift pallets.",
  forklift: "The operator steers from a cab and lifts pallets with the forks.",
  van: "Transfer material between sites, for example to a warehouse 5 km away.",
  tugger: "A towing vehicle pulls a train of loaded carts.",
  agv: "An automated guided vehicle follows a designated route.",
};
export const resourceStatuses = {
  available: "Available",
  maintenance: "Maintenance",
  unavailable: "Unavailable",
};
export type ResourceStatus = keyof typeof resourceStatuses;
type Resource = { id: string; name: string; status: ResourceStatus };
export type LabDevice = Resource & { labId?: string };
export type TransportVehicle = Resource & {
  type: keyof typeof vehicleTypes;
  slots: number;
  payloadKg?: number;
  speedKmh?: number;
  refrigerated?: boolean;
};

export function rosterCounts(people: Person[]) {
  const counts: Record<Shift, number> = { Früh: 0, Spät: 0, Nacht: 0 };
  // Only fixed profiles consume a fixed position. Team D must not fill
  // the Early shift simply because both use the same legacy band.
  for (const p of people) if (!p.rotation) counts[p.shift]++;
  return counts;
}

export function codeFor(team: TeamKind | "Production", index: number) {
  return team[0] + String(index).padStart(3, "0");
}

export function profilesFromPositions(
  team: TeamKind | "Production",
  counts: Record<Shift, number>,
): Person[] {
  let n = 1;
  const shifts: Shift[] = ["Früh", "Spät", "Nacht"];
  return shifts.flatMap((shift) =>
    Array.from({ length: counts[shift] }, () => {
      const id = codeFor(team, n++);
      return { id, name: id, shift, skills: [] };
    }),
  );
}

export function removeResource(site: Site, kind: TeamKind, id: string): Site {
  const team = site.teams?.[kind];
  const next =
    kind === "Lab"
      ? { ...site, labDevices: site.labDevices?.filter((d) => d.id !== id) }
      : { ...site, vehicles: site.vehicles?.filter((d) => d.id !== id) };
  return team
    ? {
        ...next,
        teams: {
          ...site.teams,
          [kind]: team.map((p) =>
            p.skills.includes(id) || p.training?.includes(id)
              ? {
                  ...p,
                  skills: p.skills.filter((s) => s !== id),
                  ...(p.training && {
                    training: p.training.filter((s) => s !== id),
                  }),
                  ...(p.assignment === id ? { assignment: undefined } : {}),
                }
              : p,
          ),
        },
      }
    : next;
}

function clean(s: string) {
  return typeof s === "string" && s.length > 0 && s.trim() === s;
}
function row(v: object, fields: string[]) {
  return (
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.keys(v).every((k) => fields.includes(k))
  );
}
function optionalValue(n: number | undefined, max: number) {
  return n === undefined || (Number.isFinite(n) && n >= 0.01 && n <= max);
}
function vehicle(v: TransportVehicle) {
  return (
    row(v, [
      "id",
      "name",
      "status",
      "type",
      "slots",
      "payloadKg",
      "speedKmh",
      "refrigerated",
    ]) &&
    typeof v.type === "string" &&
    Object.hasOwn(vehicleTypes, v.type) &&
    Number.isInteger(v.slots) &&
    v.slots >= 1 &&
    v.slots <= 200 &&
    optionalValue(v.payloadKg, 1_000_000) &&
    optionalValue(v.speedKmh, 200) &&
    (v.refrigerated === undefined || typeof v.refrigerated === "boolean")
  );
}

export function validSkills(person: Person, valid: (id: string) => boolean) {
  const { skills, training = [], assignment } = person;
  if (!Array.isArray(skills) || !Array.isArray(training)) return false;
  const references = [...skills, ...training];
  return (
    references.every(valid) &&
    references.length === new Set(references).size &&
    (assignment === undefined || references.includes(assignment))
  );
}

// Keep qualifications scoped to the team's inventory. Taking a resource out
// of service retains the skill. Deleting it also removes the reference.
function validTeam<T extends Resource>(
  team: Person[] | undefined,
  list: T[] | undefined,
  check: (r: T) => boolean,
) {
  const ids = new Set<string>(),
    names = new Set<string>();
  if (list !== undefined) {
    if (!Array.isArray(list) || list.length > 200) return false;
    for (const r of list) {
      if (
        !check(r) ||
        !clean(r.id) ||
        ids.has(r.id) ||
        !clean(r.name) ||
        r.name.length > 60 ||
        names.has(r.name.toLowerCase()) ||
        typeof r.status !== "string" ||
        !Object.hasOwn(resourceStatuses, r.status)
      )
        return false;
      ids.add(r.id);
      names.add(r.name.toLowerCase());
    }
  }
  if (team === undefined) return true;
  if (!Array.isArray(team) || team.length > 297) return false;
  const members = new Set<string>();
  for (const p of team) {
    if (
      !row(p, [
        "id",
        "name",
        "skills",
        "training",
        "absence",
        "shift",
        "rotation",
        "assignment",
      ]) ||
      !clean(p.id) ||
      members.has(p.id) ||
      !clean(p.name) ||
      p.name.length > 60 ||
      !["Früh", "Spät", "Nacht"].includes(p.shift) ||
      !validSkills(p, (id) => ids.has(id))
    )
      return false;
    members.add(p.id);
  }
  return Object.values(rosterCounts(team)).every((n) => n <= 99);
}

export function validResources(site: Site) {
  return (
    (site.teams === undefined || row(site.teams, ["Warehouse", "Lab"])) &&
    validTeam(site.teams?.Warehouse, site.vehicles, vehicle) &&
    validTeam(
      site.teams?.Lab,
      site.labDevices,
      (d) =>
        row(d, ["id", "name", "status", "labId"]) &&
        (d.labId === undefined ||
          site.assets.some((a) => a.kind === "lab" && a.id === d.labId)),
    )
  );
}
