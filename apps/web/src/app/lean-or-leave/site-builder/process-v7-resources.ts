import {
  isMachine,
  shiftName,
  type Person,
  type Shift,
  type Site,
} from "./model";
import {
  defaultOwner,
  departmentStaff,
  type Department,
} from "./department-staff";
import { canStaff } from "./staffing";
import { acceptsMaterial } from "./places";
import type { ProcessGraph, ProcessBlock, ProcessOptions } from "./process-v7";

type Reservation =
  | { crew: string[]; minutes: number }
  | { wait: string; blockers?: string[]; staff?: true };
type Stock = {
  initial: number;
  loads: (string | undefined)[];
  inbound: Map<ProcessBlock, string | undefined>;
};

// One pool per trial or production calendar. Material places track load units.
// Initial occupancy has no unit-level breakdown. Incoming is a capacity test,
// not an actual inbound shipment. Machine capacity is a speed or mass, not slots.
export function processResources(
  site: Site,
  graph: ProcessGraph,
  options: ProcessOptions,
) {
  let shift = options.shift ?? "Früh";
  const people = site.people.filter((p) => p.shift === shift);
  const helpers = options.extraPeople ?? 0;
  let limit =
    Math.min(options.crewLimit ?? people.length, people.length) + helpers;
  const occupied = new Map<string, ProcessBlock>();
  const stations = new Map(site.assets.map((a) => [a.id, a]));
  const names = new Map(site.assets.map((a) => [a.id, a.name]));
  const materials = new Map(site.materials?.map((m) => [m.id, m.name]));
  const slots = new Map<string, number>();
  const stock = new Map<string, Stock>();
  for (const a of site.assets) {
    const used = a.place?.occupied ?? 0;
    slots.set(a.id, isMachine(a) ? 1 : Math.max(1, a.capacity) - used);
    if (a.place)
      stock.set(a.id, { initial: used, loads: [], inbound: new Map() });
  }
  for (const r of graph.resources ?? []) {
    slots.set(r.id, r.capacity);
    names.set(r.id, r.name);
  }
  function change(id: string, delta: number) {
    slots.set(id, slots.get(id)! + delta);
  }
  const busy = new Map<string, Set<ProcessBlock>>();
  let workers: Person[] = [...people].sort(
    (a, b) => a.skills.length - b.skills.length,
  );
  const staff = new Map(site.people.map((p) => [p.id, p]));
  const positions = departmentStaff(site);
  const teams = new Map<Department, string[]>();
  const departmentIds = new Set<string>();
  const synthetic = new Set<string>();
  for (let n = 1; synthetic.size < helpers; n++) {
    const id = "Relief operator " + n;
    if (staff.has(id)) continue;
    synthetic.add(id);
  }

  function stationFor(b: ProcessBlock) {
    const a = stations.get(b.assetId ?? "");
    return a && isMachine(a) ? a.id : b.skillId;
  }

  function ownerOf(b: ProcessBlock) {
    return b.owner ?? defaultOwner(b, stations.get(b.assetId ?? ""));
  }

  // Department positions are shared by all concurrent process instances.
  // Keep the IDs distinct even if a named operator has the same ID.
  function team(owner: Department) {
    const cached = teams.get(owner);
    if (cached) return cached;
    const ids = Array.from({ length: positions[owner][shift] }, (_, i) => {
      let id = owner + " · " + shiftName[shift] + " " + (i + 1);
      while (staff.has(id)) id += "+";
      departmentIds.add(id);
      return id;
    });
    teams.set(owner, ids);
    return ids;
  }

  function productionFree() {
    let free = limit;
    for (const id of occupied.keys()) if (!departmentIds.has(id)) free--;
    return free;
  }

  function available(b: ProcessBlock) {
    const owner = ownerOf(b);
    if (owner !== "Production")
      return team(owner).filter((id) => !occupied.has(id));
    const station = stationFor(b);
    const skill = b.skillId || station;
    const relief = [...synthetic].filter((id) => !occupied.has(id));
    const free = productionFree() - relief.length;
    if (free <= 0) return relief;
    const regular = workers
      .filter(
        (p) => !occupied.has(p.id) && (!skill || canStaff(p, skill, station)),
      )
      // Prioritise the assigned operator at their station. For general
      // tasks without a machine requirement use flexible people first.
      .sort(
        (a, b) =>
          Number(b.assignment === station) - Number(a.assignment === station),
      )
      .slice(0, free)
      .map((p) => p.id);
    return [...regular, ...relief];
  }

  function soleMaterial(id: string) {
    const place = stations.get(id)?.place;
    if ((place?.materialIds?.length ?? 0) <= 1) return place?.materialId;
  }

  function reserve(b: ProcessBlock): Reservation {
    const asset = b.assetId;
    const source = b.kind === "transport" ? stock.get(b.from!) : undefined;
    const destination = b.kind === "transport" ? stock.get(b.to!) : undefined;
    const label = names.get(asset ?? "") ?? asset;
    const place = destination && stations.get(b.to!)?.place;
    const matches = (m?: string) =>
      b.materialId
        ? m === b.materialId
        : !m || !place?.materialId || acceptsMaterial(place, m);
    const slot = source?.loads.findIndex(matches) ?? -1;
    const pickup = slot >= 0 ? source!.loads[slot] : soleMaterial(b.from!);
    if (
      source &&
      slot < 0 &&
      (!source.initial || !matches(pickup ?? b.materialId))
    ) {
      const expected = [...source.inbound].filter(([, m]) => matches(m));
      return {
        wait: "No matching load at " + names.get(b.from!) + ".",
        blockers: expected.map(([x]) => x.id),
      };
    }
    if (destination && !slots.get(b.to!))
      return { wait: "Destination " + names.get(b.to!) + " full." };
    if (asset && !slots.get(asset) && !(asset === b.from && source)) {
      const users = busy.get(asset);
      return {
        blockers: users ? [...users].map((x) => x.id) : [],
        wait:
          label +
          (users?.size ? " occupied by " + [...users][0].name : " full") +
          ".",
      };
    }
    const candidates = b.people || b.times?.length ? available(b) : [];
    const matrix = b.times?.length
      ? b.times
      : [{ people: b.people ?? 0, minutes: b.minutes ?? 0 }];
    const choice = matrix
      .filter((r) => r.people <= candidates.length)
      .sort((a, z) => a.minutes - z.minutes || a.people - z.people)[0];
    if (!choice) {
      const need = Math.min(...matrix.map((r) => r.people));
      const station = stationFor(b);
      const qualification = b.skillId || station;
      const requiredOwner = ownerOf(b);
      const cap = requiredOwner !== "Production" || productionFree() < need;
      const blockers = new Set<ProcessBlock>();
      for (const [id, owner] of occupied) {
        if (ownerOf(owner) !== requiredOwner) continue;
        const worker = staff.get(id);
        if (
          cap ||
          !qualification ||
          synthetic.has(id) ||
          (worker && canStaff(worker, qualification, station))
        )
          blockers.add(owner);
      }
      const [first] = blockers;
      return {
        staff: true,
        blockers: [...blockers].map((owner) => owner.id),
        wait:
          (requiredOwner !== "Production"
            ? requiredOwner + " staffing"
            : cap
              ? "Staffing limit"
              : qualification
                ? "Qualification " + names.get(qualification)
                : "People") +
          " · " +
          candidates.length +
          " of " +
          need +
          " free" +
          (first ? " · assigned to " + first.name : ""),
      };
    }

    // Commit personnel, pickup, staging space and equipment as one transaction.
    const crew = candidates.slice(0, choice.people);
    for (const id of crew) occupied.set(id, b);
    if (source) {
      if (slot >= 0) source.loads.splice(slot, 1);
      else source.initial--;
      change(b.from!, 1);
    }
    if (destination) {
      change(b.to!, -1);
      destination.inbound.set(b, b.materialId || pickup || soleMaterial(b.to!));
    }
    if (asset && !(asset === b.to && destination)) {
      change(asset, -1);
      if (!busy.has(asset)) busy.set(asset, new Set());
      busy.get(asset)!.add(b);
    }
    return { crew, minutes: choice.minutes };
  }
  function release(b: ProcessBlock, crew: string[]) {
    for (const id of crew) occupied.delete(id);
    const destination = b.kind === "transport" ? stock.get(b.to!) : undefined;
    if (destination) {
      destination.loads.push(destination.inbound.get(b));
      destination.inbound.delete(b);
    }
    if (b.assetId && busy.get(b.assetId)?.delete(b)) change(b.assetId, 1);
    if (b.kind === "transport")
      return (
        (materials.get(b.materialId ?? "") ?? "Load") +
        " · " +
        names.get(b.from!) +
        " → " +
        names.get(b.to!)
      );
    return "";
  }
  function abort(b: ProcessBlock, crew: string[]) {
    for (const id of crew) occupied.delete(id);
    if (b.kind === "transport" && stock.get(b.to!)?.inbound.delete(b))
      change(b.to!, 1);
    if (b.assetId && busy.get(b.assetId)?.delete(b)) change(b.assetId, 1);
  }
  // A shift change replaces the team, never the material or station locks.
  function changeShift(
    team: Person[],
    currentShift: Shift,
    retainCrew = false,
  ) {
    if (!retainCrew) occupied.clear();
    if (currentShift !== shift) {
      shift = currentShift;
      teams.clear();
      departmentIds.clear();
    }
    workers = [...team].sort((a, b) => a.skills.length - b.skills.length);
    // A worker walking to a reserved task is absent from the new roster
    // but remains in occupied. Do not deduct their slot a second time.
    limit = workers.length;
    if (retainCrew && occupied.size) {
      const roster = new Set(team.map((p) => p.id));
      for (const id of occupied.keys())
        if (!departmentIds.has(id) && !roster.has(id)) limit++;
    }
  }
  function takeOver(block: ProcessBlock, count: number, original?: string[]) {
    const crew = available(block)
      .filter((id) => !original || original.includes(id))
      .slice(0, count);
    if (crew.length !== count) return [];
    for (const id of crew) occupied.set(id, block);
    return crew;
  }
  return {
    ownerOf,
    reserve,
    release,
    available,
    abort,
    changeShift,
    takeOver,
    occupied,
  };
}
