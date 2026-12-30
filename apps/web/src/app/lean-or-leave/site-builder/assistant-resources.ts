import { shiftLabel, applyShift } from "./assistant-rotation";
import { proposedAbsence } from "./assistant-breaks";
import type { ModelTarget } from "./assistant-model";
import { targetId } from "./assistant-types";
import { codedRoster, rosterRevision } from "./coded-roster";
import { departmentStaff } from "./department-staff";
import { shiftName, type Person, type Shift, type Site } from "./model";
import {
  codeFor,
  profilesFromPositions,
  removeResource,
  resourceStatuses,
  vehicleTypes,
  type LabDevice,
  type ResourceStatus,
  type TeamKind,
  type TransportVehicle,
} from "./resources";

const teams = {
  vehicle: "Warehouse",
  device: "Lab",
  warehouse: "Warehouse",
  labstaff: "Lab",
} as const;
type ResourceField = keyof typeof teams;
export function isResourceField(field: string): field is ResourceField {
  return Object.hasOwn(teams, field);
}

const shifts = Object.keys(shiftName) as Shift[];
const slots = 6;
const prefix = (team: TeamKind) => (team === "Warehouse" ? "W" : "L");

export function resourceTargets(site: Site): ModelTarget[] {
  const targets: ModelTarget[] = [];
  const staff = departmentStaff(site);
  const labs = new Map(
    site.assets.filter((a) => a.kind === "lab").map((a) => [a.id, a.name]),
  );
  for (const team of ["Warehouse", "Lab"] as const) {
    const vehicle = team === "Warehouse";
    const field = vehicle ? "vehicle" : "device";
    const personField = vehicle ? "warehouse" : "labstaff";
    const role = vehicle ? "Vehicle" : "Device";
    const stations = vehicle ? site.vehicles : site.labDevices;
    const people = site.teams?.[team];
    const roster = codedRoster(people ?? [], prefix(team));
    const taken = new Set(roster.map((p) => p.id));
    const inventory = new Map((stations ?? []).map((r) => [r.id, r]));
    const counts = shifts.map((s) => shiftName[s] + " " + staff[team][s]);
    // Slots are independent. Consuming slot 1 must not change the identity
    // of a different resource which still awaits approval.
    for (let slot = 1; slot <= slots; slot++) {
      let n = slot;
      while (inventory.has(field + "-" + n)) n += slots;
      const resourceId = field + "-" + n;
      targets.push({
        id: targetId("create", field, String(slot)),
        kind: "object",
        field,
        resourceId,
        create: true,
        configured: false,
        label: "New " + field + " · " + slot,
        current: "Not added",
        unit: "",
        impact: vehicle
          ? "Adds a vehicle to Transport vehicles. A linked plan follows availability and pallet slots. Drivers stay separate."
          : "Adds lab equipment. Only available devices assigned to a lab count towards linked station capacity.",
        fingerprint: resourceId,
      });
      n = slot;
      while (taken.has(codeFor(team, n))) n += slots;
      const personId = codeFor(team, n);
      targets.push({
        id: targetId("create", personField, String(slot)),
        kind: "object",
        field: personField,
        personId,
        create: true,
        configured: false,
        label: "New " + team + " profile · " + slot,
        current: people
          ? "Not added"
          : "Planned positions · " + counts.join(" · "),
        unit: "",
        impact: people
          ? "Adds one coded profile to the " + team + " roster."
          : "Adding a person replaces planned positions on all three shifts with the new roster." +
            (slot === 1 ? " Use profiles=yes alone to keep shift totals." : ""),
        fingerprint: JSON.stringify([personId, !people && counts]),
      });
    }
    const links = new Map<string, { code: string; identity: number }[]>();
    for (const [i, p] of roster.entries()) {
      const refs = p.skills.map((id) => targetId(field, id));
      const assigned = p.assignment ? targetId(field, p.assignment) : "none";
      const identity = rosterRevision(people![i].id);
      for (const id of [...p.skills, ...(p.training ?? [])]) {
        const used = links.get(id) ?? [];
        used.push({
          code:
            p.id +
            (p.training?.includes(id) ? " training" : "") +
            (p.assignment === id ? " assigned" : ""),
          identity,
        });
        links.set(id, used);
      }
      const names = p.skills.map((id) => inventory.get(id)?.name);
      const skills = refs.join(",") || "none";
      const summary =
        skills.length > 900 ? refs.length + " skills (see People)" : skills;
      targets.push({
        id: targetId(personField, p.id),
        field: personField,
        personId: p.id,
        shift: p.shift,
        links: [
          ...refs,
          ...(p.training ?? []).map((id) => targetId(field, id)),
          ...(p.rotation ? [targetId("rotation", p.rotation.modelId)] : []),
        ],
        kind: "object",
        configured: true,
        label: team + " · " + p.id,
        current: [
          p.id,
          shiftLabel(site, p),
          ...(p.absence ? ["Personal absence override"] : []),
          ...(p.training?.length
            ? [
                "Training " +
                  p.training.map((id) => targetId(field, id)).join(","),
              ]
            : []),
          "Qualified " + summary,
          "Assigned " + (assigned.length > 180 ? "see People" : assigned),
        ].join(" · "),
        unit: "",
        impact: (
          "Shift coverage in " +
          team +
          ". " +
          (p.assignment
            ? "Assigned to " + inventory.get(p.assignment)?.name + ". "
            : "") +
          (names.length
            ? "Qualified for " + names.join(", ") + "."
            : "No qualifications.")
        ).slice(0, 600),
        fingerprint: JSON.stringify([
          identity,
          p.shift,
          p.skills,
          p.training,
          p.absence,
          p.rotation,
          p.rotation &&
            site.shiftModels?.find((m) => m.id === p.rotation?.modelId),
          p.assignment,
          names,
        ]),
      });
    }
    for (const item of stations ?? []) {
      const id = targetId(field, item.id);
      if (id.length > 180) continue;
      const used = links.get(item.id) ?? [];
      const lab = "labId" in item && item.labId;
      const location = lab ? targetId("location", lab) : "none";
      const details =
        "type" in item
          ? [
              vehicleTypes[item.type],
              item.slots + (item.slots === 1 ? " slot" : " slots"),
              item.payloadKg && item.payloadKg + " kg",
              item.speedKmh && item.speedKmh + " km/h",
              item.refrigerated ? "Refrigerated" : "Not refrigerated",
            ]
          : ["Lab " + (location.length > 180 ? "see People" : location)];
      targets.push({
        id,
        field,
        resourceId: item.id,
        label: role + " · " + item.name,
        ...(lab && { links: [location] }),
        kind: "object",
        configured: true,
        current: [item.name, resourceStatuses[item.status], ...details]
          .filter(Boolean)
          .join(" · "),
        unit: "",
        impact: (
          (lab ? "Lab " + labs.get(lab) + ". " : "") +
          "Affects " +
          team +
          " coverage and linked plans. " +
          (used.length
            ? "Removing clears " +
              used.length +
              " qualifications and linked assignments. " +
              used.map((u) => u.code).join(", ")
            : "No linked qualifications.")
        ).slice(0, 600),
        fingerprint: JSON.stringify([item, used, lab && labs.get(lab)]),
      });
    }
  }
  return targets;
}

type Resolve = (key: string) => string;

function changePerson(
  site: Site,
  team: TeamKind,
  source: ModelTarget,
  values: Map<string, string>,
  resolve: Resolve,
  original: Site,
): Site {
  const current = site.teams?.[team];
  const roster = current ?? [];
  const save = (next: Person[]) => ({
    ...site,
    teams: { ...site.teams, [team]: next },
  });
  if (values.has("profiles")) {
    if (
      current ||
      !source.create ||
      !source.id.endsWith(":1") ||
      values.size !== 1 ||
      values.get("profiles") !== "yes"
    )
      throw Error(
        "Convert planned positions before adding individual profiles.",
      );
    const profiles = profilesFromPositions(team, departmentStaff(site)[team]);
    if (!profiles.length)
      throw Error("No planned positions. Add a person to start the roster.");
    return save(profiles);
  }
  const code = source.personId!;
  // Imported IDs receive codes by roster position. Resolve against the
  // original roster even when an earlier edit removed another profile.
  const before = original.teams?.[team] ?? [];
  const index = codedRoster(before, prefix(team)).findIndex(
    (p) => p.id === code,
  );
  const previous = roster.find((p) => p.id === before[index]?.id);
  if (!!source.create === !!previous)
    throw Error("The shift roster changed. Review the current team.");
  if (values.has("remove")) return save(roster.filter((p) => p !== previous));
  const person: Person = previous
    ? { ...previous }
    : { id: code, name: code, shift: "Früh", skills: [] };
  const shift = values.get("shift");
  applyShift(site, person, shift);
  editQualifications(person, values, resolve);
  return save(
    previous
      ? roster.map((p) => (p === previous ? person : p))
      : [person, ...roster],
  );
}

function upsert<T extends TransportVehicle | LabDevice>(
  rows: T[] = [],
  item: T,
): T[] {
  if (
    !item.name ||
    item.name.length > 60 ||
    rows.some(
      (r) =>
        r.id !== item.id && r.name.toLowerCase() === item.name.toLowerCase(),
    )
  )
    throw Error("Choose a unique resource name of up to 60 characters.");
  return rows.some((r) => r.id === item.id)
    ? rows.map((r) => (r.id === item.id ? item : r))
    : [...rows, item];
}

function measurement(
  raw: string | undefined,
  previous: number | undefined,
  max: number,
) {
  if (raw === undefined) return previous;
  if (raw === "none") return undefined;
  const value = Number(raw.replace(",", "."));
  if (!/^\d+([.,]\d{1,2})?$/.test(raw) || value < 0.01 || value > max)
    throw Error("Use up to two decimals between 0.01 and " + max + ".");
  return value;
}

export function editResource(
  site: Site,
  source: ModelTarget,
  values: Map<string, string>,
  resolve: Resolve,
  original: Site = site,
): Site {
  const { field } = source;
  if (!isResourceField(field)) throw Error("Choose a team or resource.");
  const team = teams[field];
  if (
    values.has("remove") &&
    (source.create || values.get("remove") !== "yes" || values.size !== 1)
  )
    throw Error("Review removal separately.");
  if (field === "warehouse" || field === "labstaff")
    return changePerson(site, team, source, values, resolve, original);
  const id = source.resourceId!;
  const previous = (
    field === "vehicle" ? site.vehicles : site.labDevices
  )?.find((r) => r.id === id);
  if (!!source.create === !!previous)
    throw Error("Review the current resource register.");
  if (values.has("remove")) return removeResource(site, team, id);
  const status = (values.get("status") ?? previous?.status) as ResourceStatus;
  if (!Object.hasOwn(resourceStatuses, status))
    throw Error("Choose a resource status.");
  const name = values.get("name") ?? previous?.name ?? "";
  if (field === "device") {
    const lab = values.get("lab");
    const labId =
      lab === undefined
        ? (previous as LabDevice | undefined)?.labId
        : lab === "none"
          ? undefined
          : resolve(lab);
    if (labId && !site.assets.some((a) => a.kind === "lab" && a.id === labId))
      throw Error("Assign the device to a lab on the plant map.");
    return {
      ...site,
      labDevices: upsert(site.labDevices, { id, name, status, labId }),
    };
  }
  const old = previous as TransportVehicle | undefined;
  const type = (values.get("vehicleType") ??
    old?.type) as TransportVehicle["type"];
  if (!Object.hasOwn(vehicleTypes, type)) throw Error("Choose a vehicle type.");
  const count = values.get("slots") ?? String(old?.slots);
  if (!/^\d+$/.test(count) || Number(count) < 1 || Number(count) > 200)
    throw Error("Choose a whole number of pallet slots from 1 to 200.");
  const vehicle = {
    id,
    name,
    status,
    type,
    slots: Number(count),
    payloadKg: measurement(values.get("payloadKg"), old?.payloadKg, 1_000_000),
    speedKmh: measurement(values.get("speedKmh"), old?.speedKmh, 200),
    refrigerated: values.has("refrigerated")
      ? values.get("refrigerated") === "yes"
      : old?.refrigerated,
  };
  return { ...site, vehicles: upsert(site.vehicles, vehicle) };
}

// An assignment pins a person to a station. It must not grant a skill.
export function editQualifications(
  person: Person,
  values: Map<string, string>,
  resolve: (key: string) => string,
) {
  for (const field of ["skills", "training"] as const) {
    const list = values.get(field);
    if (list === undefined) continue;
    const ids =
      list === "none" ? [] : list.split(",").map((key) => resolve(key.trim()));
    if (!ids.length && field === "training") delete person.training;
    else person[field] = ids;
  }
  const assignment = values.get("assignment");
  if (assignment !== undefined)
    person.assignment = assignment === "none" ? undefined : resolve(assignment);
  if (person.training?.some((id) => person.skills.includes(id)))
    throw Error("Choose either In training or Qualified for each station.");
  if (
    person.assignment &&
    !person.skills.includes(person.assignment) &&
    !person.training?.includes(person.assignment)
  )
    throw Error(
      "An assignment requires the corresponding qualification or training. Review both in People.",
    );
  const absence = values.get("absencePct");
  if (absence !== undefined) {
    const next = proposedAbsence(absence);
    if (next) person.absence = next;
    else delete person.absence;
  }
}
