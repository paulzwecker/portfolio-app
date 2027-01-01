import { rosterAt } from "./shift-model";
import {
  isMachine,
  shiftName,
  type Asset,
  type Person,
  type Shift,
  type Site,
  type StorageUse,
  type Material,
  type StorageCondition,
} from "./model";
import {
  defaultOwner,
  departmentStaff,
  trialAt,
  type Department,
} from "./department-staff";
import { canStaff } from "./staffing";
import { departmentAttendance } from "./event-draws";
import { acceptsMaterial, transferLocation } from "./places";
import { conditionsFit, storageProfile, eligibleSlots } from "./storage-layout";
import { asLocation, visitRegions } from "./storage-uses";
import type { ProcessGraph, ProcessBlock, ProcessOptions } from "./process-v7";

type Unavailable = {
  wait: string;
  blockers?: string[];
  staff?: true;
  service?: "lab";
};
export type CargoGate = () => Unavailable | undefined;
type Reservation =
  { crew: string[]; minutes: number; selected?: ProcessBlock } | Unavailable;
type SlotGroup = StorageCondition & {
  free: number;
  claims: Map<Material, number>;
};
type Stock = {
  groups?: SlotGroup[];
  initial: number;
  loads: (string | undefined)[];
  inbound: Map<ProcessBlock, string | undefined>;
};

// A claim must fit the same physical group for both temperature and
// permissions. An unconstrained load just needs a free physical slot.
function unclaim(group: SlotGroup, need: Material) {
  const count = group.claims.get(need)!;
  if (count === 1) group.claims.delete(need);
  else group.claims.set(need, count - 1);
  group.free++;
}

function claim(
  groups: SlotGroup[],
  need: Material,
  opening: number,
  seen = new Set<SlotGroup>(),
): boolean {
  const candidates = groups.filter(
    (g) => !seen.has(g) && conditionsFit(g, need),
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
  registerPoint?: (point: Asset) => void,
) {
  let shift = options.shift ?? "Früh";
  const people = rosterAt(site, site.people, trialAt[shift]);
  const helpers = options.extraPeople ?? 0;
  let limit =
    Math.min(options.crewLimit ?? people.length, people.length) + helpers;
  const occupied = new Map<string, ProcessBlock>();
  const stations = new Map<string, Asset>();
  const names = new Map<string, string>();
  const materials = new Map(site.materials?.map((m) => [m.id, m]));
  function requirement(id?: string) {
    const m = id && materials.get(id);
    return m &&
      (m.hazards.length ||
        m.minTemperatureC !== undefined ||
        m.maxTemperatureC !== undefined)
      ? m
      : undefined;
  }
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
    const need = requirement(material);
    if (!need || !s.groups) return;
    const group = s.groups.find((g) => g.claims.has(need));
    if (group) unclaim(group, need);
  }
  const pickups = new Map<string, Asset[]>();
  const roomStores = new Map<string, Asset[]>();
  const rackStores = new Map<string, Asset[]>();
  for (const a of site.assets) {
    register(a);
    if (!a.storage || (a.kind !== "rack" && a.kind !== "buffer")) continue;
    rackStores.set(a.id, []);
    // A room with racks aliases their ordinary stock. Even a room with
    // exclusively dedicated handoffs has no independent floor balance.
    const room = a.kind === "rack" ? a.storage.parentId : undefined;
    if (room && !roomStores.has(room)) roomStores.set(room, []);
    // A transfer's eligible count depends on its material. Register the
    // complete physical capacity of each assignment once, independent of
    // which material arrives first.
    const areas = new Map<StorageUse, Map<string, SlotGroup>>();
    const profile = storageProfile(site, a);
    visitRegions(
      a,
      (
        use,
        count,
        allowed = profile.allowed,
        temperatureC = profile.temperatureC,
      ) => {
        const area = areas.get(use) ?? new Map<string, SlotGroup>();
        areas.set(use, area);
        const key = JSON.stringify([allowed?.toSorted(), temperatureC]);
        const group = area.get(key) ?? {
          allowed,
          temperatureC,
          free: 0,
          claims: new Map<Material, number>(),
        };
        group.free += count;
        area.set(key, group);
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
      stock.get(location.id)!.groups = groups;
      if (use.role === "random") {
        rackStores.get(a.id)!.push(location);
        if (room) roomStores.get(room)!.push(location);
      }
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
  // Legacy rooms and local resources used to be unbounded transfer endpoints.
  // Once explicitly used as stores, anonymous transports need a real balance
  // there too. Their loads never include identified cargo, even after release.
  function registerCargo(blocks: ProcessBlock[]) {
    for (const b of blocks) {
      const area =
        b.cargoAction === "supply" && b.to ? stations.get(b.to) : undefined;
      if (area?.kind === "inbound") registerPoint?.(area);
      if (
        (b.cargoAction === "store" ||
          b.cargoAction === "supply" ||
          b.cargoAction === "return") &&
        b.to &&
        !stock.has(b.to)
      )
        stock.set(b.to, { initial: 0, loads: [], inbound: new Map() });
    }
  }
  registerCargo(graph.blocks);
  function change(id: string, delta: number) {
    slots.set(id, slots.get(id)! + delta);
  }
  const busy = new Map<string, Set<ProcessBlock>>();
  let workers: Person[] = [...people].sort(
    (a, b) => a.skills.length - b.skills.length,
  );
  const staff = new Map(site.people.map((p) => [p.id, p]));
  const positions = departmentStaff(site);
  const attendance = {
    Warehouse: departmentAttendance(site, "Warehouse", positions.Warehouse),
    Lab: departmentAttendance(site, "Lab", positions.Lab),
  };
  let shiftStart = trialAt[shift];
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
    const present =
      owner === "Warehouse" || owner === "Lab"
        ? shiftStart >= 0
          ? attendance[owner]?.(shiftStart)
          : site.teams?.[owner] && rosterAt(site, site.teams[owner], shiftStart)
        : undefined;
    const ids = Array.from(
      { length: present?.length ?? positions[owner][shift] },
      (_, i) => {
        let id = owner + " · " + shiftName[shift] + " " + (i + 1);
        while (staff.has(id)) id += "+";
        departmentIds.add(id);
        return id;
      },
    );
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

  function claimSlot(balance: Stock, id?: string) {
    const need = requirement(id);
    return (
      !balance.groups || !need || claim(balance.groups, need, balance.initial)
    );
  }

  // Putaway is atomic at carrier level. Reuse exactly the slots and material
  // permissions that ordinary transports claim. A room is an alias for its
  // racks, excluding delivery points, pickup points and Kanban positions.
  function claimCargo(
    destination: string,
    pending: string[],
    tripSize?: number,
    deliveryPoint = false,
    block?: ProcessBlock,
    reservePoint?: (point: Asset, eligible: number) => (() => void) | undefined,
  ) {
    const areas = deliveryPoint
      ? undefined
      : (roomStores.get(destination) ?? rackStores.get(destination));
    // When several racks can take the first load, include the other docked
    // carriers in the matching pass. A flexible rack may be the only one
    // suitable for a later material. Single-area stores need no lookahead.
    const matchAcrossTrips =
      (areas?.length ?? 0) > 1 && pending.some((id) => id !== pending[0]);
    const materialIds =
      tripSize && !matchAcrossTrips ? pending.slice(0, tripSize) : pending;
    const choices = new Map<string, string[]>();
    for (const id of new Set(materialIds)) {
      const material = materials.get(id)!;
      const candidates = areas?.map((a) => a.id) ?? [destination];
      choices.set(
        id,
        candidates.filter((key) => {
          const area = stations.get(key);
          return !area || eligibleSlots(site, area, material) > 0;
        }),
      );
    }
    const assigned: string[] = [];
    // An earlier carrier of this putaway may have taken the last suitable
    // rack for the next one. Reassign only this batch, never stored pallets
    // or an in-flight putaway from another visit.
    function place(i: number, seen: Set<number>): boolean {
      seen.add(i);
      const id = materialIds[i];
      const candidates = choices.get(id)!;
      for (const key of candidates) {
        if (!slots.get(key) || !claimSlot(stock.get(key)!, id)) continue;
        change(key, -1);
        assigned[i] = key;
        return true;
      }
      for (const [j, key] of assigned.entries()) {
        const previous = materialIds[j];
        if (seen.has(j) || previous === id || !candidates.includes(key))
          continue;
        // Probe the swap on a copy: even a failed attempt must retain
        // temperature and hazard counts at the original address.
        const balance = stock.get(key)!;
        const before = balance.groups;
        if (before)
          balance.groups = before.map((g) => ({
            ...g,
            claims: new Map(g.claims),
          }));
        relinquish(balance, previous);
        if (claimSlot(balance, id) && place(j, seen)) {
          assigned[i] = key;
          return true;
        }
        balance.groups = before;
      }
      return false;
    }
    function free(locationId: string, i: number) {
      relinquish(stock.get(locationId)!, materialIds[i]);
      change(locationId, 1);
    }
    for (let i = 0; i < materialIds.length; i++) {
      if (place(i, new Set())) continue;
      // A repeated trip may depart with an ordered prefix of this load.
      // Never skip an incompatible pallet, or split one across several slots.
      if (tripSize && assigned.length) break;
      assigned.forEach(free);
      return {
        wait:
          "No compatible slot currently free at " +
          names.get(destination) +
          ".",
      };
    }
    // Only the departing trip holds capacity. Every other provisional match
    // goes back to the shared pool before any competing request runs.
    if (tripSize)
      while (assigned.length > tripSize) {
        const key = assigned.pop()!;
        free(key, assigned.length);
      }
    const area = deliveryPoint && block ? stations.get(destination) : undefined;
    const releases: (() => void)[] = [];
    if (area && reservePoint) {
      for (let i = 0; i < assigned.length; i++) {
        const release = reservePoint(
          area,
          eligibleSlots(site, area, materials.get(materialIds[i])!),
        );
        if (release) {
          releases.push(release);
          continue;
        }
        // Roll back the undeliverable tail only. The trip can leave with
        // a smaller load when some of the slots were available.
        while (assigned.length > i) {
          const key = assigned.pop()!;
          free(key, assigned.length);
        }
        if (!assigned.length)
          return {
            wait: "No compatible slot currently free at " + area.name + ".",
          };
        break;
      }
    }
    return assigned.map((locationId, i) => ({
      locationId,
      free: () => {
        free(locationId, i);
        releases[i]?.();
      },
    }));
  }

  // Only the winning candidate is committed. A failed staffing or calendar
  // check cannot partially occupy a slot or enter another waiting queue.
  function reserve(
    request: ProcessBlock,
    cargo?: CargoGate,
    unavailable?: (candidate: ProcessBlock) => Unavailable | undefined,
  ): Reservation {
    if (!request.alternatives?.length)
      return unavailable?.(request) ?? attempt(request, cargo);
    const reasons = new Set<string>();
    const blockers = new Set<string>();
    let staff: true | undefined;
    let allLabBusy = true;
    for (const assetId of [request.assetId!, ...request.alternatives]) {
      const candidate = { ...request, assetId };
      candidate.owner = ownerOf(candidate);
      const slot = unavailable?.(candidate) ?? attempt(candidate, cargo);
      if (!("wait" in slot)) return { ...slot, selected: candidate };
      reasons.add(slot.wait);
      for (const id of slot.blockers ?? []) blockers.add(id);
      staff ||= slot.staff;
      allLabBusy &&= slot.service === "lab";
    }
    return {
      wait: [...reasons].join(" · "),
      blockers: [...blockers],
      staff,
      service: allLabBusy ? "lab" : undefined,
    };
  }

  const retained = new Map<ProcessBlock, string>();

  function attempt(b: ProcessBlock, cargo?: CargoGate): Reservation {
    let from = endpoint(b, false),
      to = endpoint(b, true);
    if (from === null || to === null)
      return { wait: "No compatible location for " + b.name + "." };
    const asset = b.assetId;
    const transport = b.kind === "transport";
    const origins = transport ? roomStores.get(from!) : undefined;
    const targets = transport ? roomStores.get(to!) : undefined;
    let destination = transport && !targets ? stock.get(to!) : undefined;
    const label = names.get(asset ?? "") ?? asset;
    const place = destination && stations.get(to!)?.place;
    const matches = (m?: string) =>
      b.materialId
        ? m === b.materialId
        : !m || !place?.materialId || acceptsMaterial(place, m);
    if (origins) {
      const material = materials.get(b.materialId ?? "");
      const blockers: string[] = [];
      const location = origins.find((area) => {
        if (
          area.id === to ||
          (material && !eligibleSlots(site, area, material))
        )
          return false;
        const balance = stock.get(area.id)!;
        if (
          balance.loads.some(matches) ||
          (balance.initial && matches(soleMaterial(area.id) ?? b.materialId))
        )
          return true;
        for (const [incoming, id] of balance.inbound)
          if (matches(id)) blockers.push(incoming.id);
        return false;
      });
      if (!location)
        return {
          wait: "No matching load at " + names.get(from!) + ".",
          blockers,
        };
      from = location.id;
    }
    const source = transport ? stock.get(from!) : undefined;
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
      const users = [...(busy.get(asset) ?? [])];
      const first = users[0];
      const until = first && retained.get(first);
      return {
        blockers: users.map((x) => (retained.has(x) ? x.holdUntil! : x.id)),
        wait: !first
          ? label + " full."
          : until
            ? label + " occupied · reserved through " + until + "."
            : label + " occupied by " + first.name + ".",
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

    // A cargo action is always a plain activity. No further availability
    // check can fail once its storage transition has been committed.
    const blocked = cargo?.();
    if (blocked) return blocked;
    // Commit personnel, pickup, staging space and equipment as one transaction.
    let load = b.materialId || pickup || soleMaterial(to!);

    if (targets) {
      // Try the next rack if the first one's matching positions are busy.
      // The selected address stays pinned to this trip through release.
      const location = targets.find((area) => {
        if (area.id === from || !slots.get(area.id)) return false;
        const id = load || soleMaterial(area.id);
        const material = materials.get(id ?? "");
        return (
          (!material || eligibleSlots(site, area, material) > 0) &&
          claimSlot(stock.get(area.id)!, id)
        );
      });
      if (!location)
        return { wait: "No compatible slot at " + names.get(to!) + "." };
      to = location.id;
      destination = stock.get(to);
      load ||= soleMaterial(to);
    } else if (destination && !claimSlot(destination, load))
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
  function releaseAsset(b: ProcessBlock) {
    retained.delete(b);
    if (b.assetId && busy.get(b.assetId)?.delete(b)) change(b.assetId, 1);
  }
  function release(b: ProcessBlock, crew: string[], until?: string) {
    const { from, to } = endpoints.get(b) ?? b;
    endpoints.delete(b);
    for (const id of crew) occupied.delete(id);
    const destination = b.kind === "transport" ? stock.get(to!) : undefined;
    if (destination) {
      destination.loads.push(destination.inbound.get(b));
      destination.inbound.delete(b);
    }
    if (b.holdUntil) retained.set(b, until ?? b.name);
    else releaseAsset(b);
    if (b.kind === "transport")
      return (
        (materials.get(b.materialId ?? "")?.name ?? "Load") +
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
    releaseAsset(b);
  }
  // A shift change replaces the team, never the material or station locks.
  function changeShift(
    team: Person[],
    currentShift: Shift,
    retainCrew = false,
    at = trialAt[currentShift],
  ) {
    if (!retainCrew) {
      occupied.clear();
      shiftStart = at;
    }
    if (!retainCrew || currentShift !== shift) {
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
    registerCargo,
    claimCargo,
    reserve,
    release,
    releaseAsset,
    available,
    abort,
    changeShift,
    takeOver,
    occupied,
  };
}
