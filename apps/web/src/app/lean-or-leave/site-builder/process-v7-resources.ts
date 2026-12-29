import {
  isMachine,
  shiftName,
  type Asset,
  type Person,
  type Shift,
  type Site,
  type StorageUse,
} from "./model";
import {
  defaultOwner,
  departmentStaff,
  type Department,
} from "./department-staff";
import { canStaff } from "./staffing";
import { acceptsMaterial, transferLocation } from "./places";
import {
  hazardOptions,
  storageConditions,
  eligibleSlots,
} from "./storage-layout";
import { asLocation, visitRegions } from "./storage-uses";
import type { ProcessGraph, ProcessBlock, ProcessOptions } from "./process-v7";

type Reservation =
  | { crew: string[]; minutes: number }
  | { wait: string; blockers?: string[]; staff?: true };
type SlotGroup = { allowed: number; free: number; claims: Map<number, number> };
type Stock = {
  groups?: SlotGroup[];
  initial: number;
  loads: (string | undefined)[];
  inbound: Map<ProcessBlock, string | undefined>;
};

// Group slots by their five permissions instead of enumerating the layout.
// Unrestricted loads only need physical space. Restricted loads also need
// a matching group, from reservation through collection or cancellation.
const mask = (values: readonly string[]) =>
  hazardOptions.reduce(
    (bits, name, i) => (values.includes(name) ? bits | (1 << i) : bits),
    0,
  );

function unclaim(group: SlotGroup, need: number) {
  const count = group.claims.get(need)!;
  if (count === 1) group.claims.delete(need);
  else group.claims.set(need, count - 1);
  group.free++;
}

function claim(
  groups: SlotGroup[],
  need: number,
  opening: number,
  seen = new Set<SlotGroup>(),
): boolean {
  const candidates = groups.filter(
    (g) => (g.allowed & need) === need && !seen.has(g),
  );
  // Initial loads have no addresses. Conservatively allow for them in
  // the eligible subset until they have been collected.
  if (opening && candidates.reduce((n, g) => n + g.free, 0) <= opening)
    return false;
  for (const group of candidates) {
    if (seen.has(group)) continue;
    seen.add(group);
    if (!group.free) {
      // A flexible claim can use another group to leave a rarer permission
      // available. Change balances only when a free slot has been found.
      for (const other of group.claims.keys()) {
        if (other !== need && claim(groups, other, 0, seen)) {
          unclaim(group, other);
          break;
        }
      }
    }
    if (group.free) {
      group.free--;
      group.claims.set(need, (group.claims.get(need) ?? 0) + 1);
      return true;
    }
  }
  return false;
}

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
  const stations = new Map<string, Asset>();
  const names = new Map<string, string>();
  const materials = new Map(site.materials?.map((m) => [m.id, m.name]));
  const required = new Map(site.materials?.map((m) => [m.id, mask(m.hazards)]));
  const slots = new Map<string, number>();
  const stock = new Map<string, Stock>();
  function register(a: Asset) {
    const used = a.place?.occupied ?? 0;
    stations.set(a.id, a);
    names.set(a.id, a.name);
    slots.set(a.id, isMachine(a) ? 1 : Math.max(1, a.capacity) - used);
    if (a.place)
      stock.set(a.id, { initial: used, loads: [], inbound: new Map() });
  }
  function relinquish(s: Stock, material?: string) {
    const need = material && required.get(material);
    if (!need || !s.groups) return;
    const group = s.groups.find((g) => g.claims.has(need));
    if (group) unclaim(group, need);
  }
  const pickups = new Map<string, Asset[]>();
  for (const a of site.assets) {
    register(a);
    if (!a.storage || (a.kind !== "rack" && a.kind !== "buffer")) continue;
    // A transfer's eligible count depends on its material. Register the
    // complete physical capacity of each assignment once, independent of
    // which material arrives first.
    const areas = new Map<StorageUse, Map<number, SlotGroup>>();
    const inherited = storageConditions(site, a).allowed;
    visitRegions(
      a,
      (use, count, allowed = inherited) => {
        const area = areas.get(use) ?? new Map<number, SlotGroup>();
        areas.set(use, area);
        const bits = mask(allowed);
        const group = area.get(bits) ?? {
          allowed: bits,
          free: 0,
          claims: new Map<number, number>(),
        };
        group.free += count;
        area.set(bits, group);
      },
      true,
    );
    for (const [use, area] of areas) {
      const groups = [...area.values()];
      const location = asLocation(
        a,
        use,
        groups.reduce((n, g) => n + g.free, 0),
      );
      register(location);
      if (a.kind === "rack" || a.storage.allowed !== undefined)
        stock.get(location.id)!.groups = groups;
      if (use.role === "outbound") {
        const list = pickups.get(a.id) ?? [];
        list.push(location);
        pickups.set(a.id, list);
      }
    }
  }

  // Independent balances share the map object but never each other's
  // reserved slots. Keep each block on the same balance through release.
  const endpoints = new Map<ProcessBlock, { from?: string; to?: string }>();
  function endpoint(b: ProcessBlock, destination: boolean) {
    const id = destination ? b.to : b.from;
    if (b.kind !== "transport") return id;
    const a = site.assets.find((x) => x.id === id);
    if (!a?.storage || (a.kind !== "rack" && a.kind !== "buffer")) return id;
    const other = destination ? b.from : b.to;
    const location = transferLocation(
      site,
      a,
      other,
      b.materialId,
      destination,
    );
    if (!location) return null;
    // The second leg of a pickup refers to the rack rather than a
    // machine. Recheck on retries so it follows the actual delivery.
    const alternatives = pickups.get(a.id);
    if (
      destination ||
      location.kind !== "outbound" ||
      !b.materialId ||
      !alternatives ||
      alternatives.length < 2 ||
      site.assets.some((x) => x.id === other && isMachine(x))
    )
      return location.id;
    const material = site.materials?.find((m) => m.id === b.materialId);
    if (!material) return location.id;
    const loaded = (x: Asset) => {
      const balance = stock.get(x.id)!;
      return balance.loads.includes(material.id) || balance.initial > 0;
    };
    if (loaded(location)) return location.id;
    return (
      alternatives.find(
        (x) => loaded(x) && eligibleSlots(site, x, material) > 0,
      )?.id ?? location.id
    );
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
    const from = endpoint(b, false),
      to = endpoint(b, true);
    if (from === null || to === null)
      return { wait: "No compatible location for " + b.name + "." };
    const asset = b.assetId;
    const source = b.kind === "transport" ? stock.get(from!) : undefined;
    const destination = b.kind === "transport" ? stock.get(to!) : undefined;
    const label = names.get(asset ?? "") ?? asset;
    const place = destination && stations.get(to!)?.place;
    const matches = (m?: string) =>
      b.materialId
        ? m === b.materialId
        : !m || !place?.materialId || acceptsMaterial(place, m);
    const slot = source?.loads.findIndex(matches) ?? -1;
    const pickup = slot >= 0 ? source!.loads[slot] : soleMaterial(from!);
    if (
      source &&
      slot < 0 &&
      (!source.initial || !matches(pickup ?? b.materialId))
    ) {
      const expected = [...source.inbound].filter(([, m]) => matches(m));
      return {
        wait: "No matching load at " + names.get(from!) + ".",
        blockers: expected.map(([x]) => x.id),
      };
    }
    if (destination && (slots.get(to!) ?? 0) <= 0)
      return { wait: "Destination " + names.get(to!) + " full." };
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
    const load = b.materialId || pickup || soleMaterial(to!);
    const need = load && required.get(load);
    if (
      destination?.groups &&
      need &&
      !claim(destination.groups, need, destination.initial)
    )
      return { wait: "No compatible slot at " + names.get(to!) + "." };
    if (b.kind === "transport") endpoints.set(b, { from, to });
    const crew = candidates.slice(0, choice.people);
    for (const id of crew) occupied.set(id, b);
    if (source) {
      if (slot >= 0) relinquish(source, source.loads.splice(slot, 1)[0]);
      else source.initial--;
      change(from!, 1);
    }
    if (destination) {
      change(to!, -1);
      destination.inbound.set(b, load);
    }
    if (asset && !(asset === b.to && destination)) {
      change(asset, -1);
      if (!busy.has(asset)) busy.set(asset, new Set());
      busy.get(asset)!.add(b);
    }
    return { crew, minutes: choice.minutes };
  }
  function release(b: ProcessBlock, crew: string[]) {
    const { from, to } = endpoints.get(b) ?? b;
    endpoints.delete(b);
    for (const id of crew) occupied.delete(id);
    const destination = b.kind === "transport" ? stock.get(to!) : undefined;
    if (destination) {
      destination.loads.push(destination.inbound.get(b));
      destination.inbound.delete(b);
    }
    if (b.assetId && busy.get(b.assetId)?.delete(b)) change(b.assetId, 1);
    if (b.kind === "transport")
      return (
        (materials.get(b.materialId ?? "") ?? "Load") +
        " · " +
        names.get(from!) +
        " → " +
        names.get(to!)
      );
    return "";
  }
  function abort(b: ProcessBlock, crew: string[]) {
    const { to } = endpoints.get(b) ?? b;
    for (const id of crew) occupied.delete(id);
    endpoints.delete(b);
    const destination = b.kind === "transport" ? stock.get(to!) : undefined;
    if (destination?.inbound.has(b)) {
      relinquish(destination, destination.inbound.get(b));
      destination.inbound.delete(b);
      change(to!, 1);
    }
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
