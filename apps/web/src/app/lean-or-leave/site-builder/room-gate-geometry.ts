import { clamp, portLocation } from "./geometry";
import type { Asset, Point, RoomGate, Site } from "./model";
import { isRoom, parentOf } from "./storage-layout";

export const gateWalls = ["N", "E", "S", "W"] as const;
type Side = RoomGate["side"];
const epsilon = 1e-8;
export const horizontalWall = (side: Side) => side === "N" || side === "S";
export const wallLength = (room: Asset, side: Side) =>
  horizontalWall(side) ? room.width : room.height;
export const centreM = (room: Asset, gate: RoomGate) =>
  (wallLength(room, gate.side) * gate.offset) / 100;
export const gateLocation = (room: Asset, gate: RoomGate) =>
  portLocation(room, gate);

export function validGates(room: Asset): boolean {
  const { gates } = room;
  if (gates === undefined) return true;
  if (!isRoom(room) || !Array.isArray(gates) || gates.length > 100)
    return false;
  const ids = new Set<string>(),
    names = new Set<string>();
  const ends = new Map<Side, number>();
  for (const gate of gates) {
    if (
      !gate ||
      !gateWalls.includes(gate.side) ||
      typeof gate.id !== "string" ||
      !gate.id.trim() ||
      gate.id.length > 128 ||
      ids.has(gate.id) ||
      typeof gate.name !== "string" ||
      !gate.name.trim() ||
      gate.name.length > 60 ||
      names.has(gate.name.trim()) ||
      !Number.isFinite(gate.widthM) ||
      gate.widthM < 0.1 ||
      !Number.isFinite(gate.offset)
    )
      return false;
    ids.add(gate.id);
    names.add(gate.name.trim());
  }
  for (const gate of [...gates].sort((a, b) => a.offset - b.offset)) {
    const centre = centreM(room, gate),
      radius = gate.widthM / 2;
    if (
      !Number.isFinite(centre) ||
      centre - radius < (ends.get(gate.side) ?? 0) - epsilon ||
      centre + radius > wallLength(room, gate.side) + epsilon
    )
      return false;
    ends.set(gate.side, centre + radius);
  }
  return true;
}

// Place a gate in the closest free section of this wall. Existing gates are
// fixed obstacles. The gate being moved never blocks its previous opening.
export function fitGate(
  room: Asset,
  gate: RoomGate,
  side: Side,
  position: number,
  allowNarrower = false,
) {
  const length = wallLength(room, side);
  const gates = (room.gates ?? [])
    .filter((g) => g.side === side && g.id !== gate.id)
    .sort((a, b) => a.offset - b.offset);
  let nearest: RoomGate | undefined,
    distance = Infinity,
    start = 0;
  const gap = (end: number) => {
    // When drawing a new opening, fill a shorter free section if necessary.
    // Once a gate exists its physical width must survive every move.
    const free = end - start;
    const widthM = allowNarrower
      ? Math.min(gate.widthM, Math.floor((free + epsilon) * 100) / 100)
      : gate.widthM;
    if (widthM < 0.1 || widthM > free + epsilon) return;
    const candidate = clamp(position, start + widthM / 2, end - widthM / 2);
    const d = Math.abs(candidate - position);
    if (
      !nearest ||
      d < distance ||
      (d === distance && widthM > nearest.widthM)
    ) {
      nearest = { ...gate, side, widthM, offset: (candidate / length) * 100 };
      distance = d;
    }
  };
  for (const other of gates) {
    const x = centreM(room, other);
    gap(x - other.widthM / 2);
    start = x + other.widthM / 2;
  }
  gap(length);
  return nearest;
}

export function createGate(room: Asset, id: string): RoomGate | undefined {
  const gates = room.gates ?? [];
  if (!isRoom(room) || gates.length >= 100 || gates.some((g) => g.id === id))
    return;
  let index = 1;
  while (gates.some((g) => g.name.trim() === "Gate " + index)) index++;
  const template: RoomGate = {
    id,
    name: "Gate " + index,
    side: "N",
    offset: 50,
    widthM: 3,
  };
  for (const allowNarrower of [false, true]) {
    for (const side of gateWalls) {
      const gate = fitGate(
        room,
        template,
        side,
        wallLength(room, side) / 2,
        allowNarrower,
      );
      if (gate) return gate;
    }
  }
}

// The same projection drives the hover preview, touch drawing and dragging.
export function snapGate(
  room: Asset,
  gate: RoomGate,
  point: Point,
  grid: number,
  drawing = false,
) {
  let nearest: RoomGate | undefined,
    distance = Infinity;
  for (const side of gateWalls) {
    const along = horizontalWall(side) ? point.x - room.x : point.y - room.y;
    const candidate = fitGate(
      room,
      gate,
      side,
      Math.round(along / grid) * grid,
      drawing,
    );
    if (!candidate) continue;
    const p = gateLocation(room, candidate);
    const d = Math.hypot(p.x - point.x, p.y - point.y);
    if (d < distance) {
      nearest = candidate;
      distance = d;
    }
  }
  return nearest;
}

const centre = (a: Asset) => ({ x: a.x + a.width / 2, y: a.y + a.height / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export type RoomWaypoint = Point & {
  roomId: string;
  gateId: string;
  name: string;
  widthM: number;
};

// Intermediate access points only. Nominal travel times remain independent of
// the map. Moving within a room never forces an exit and re-entry.
export function roomWaypoints(
  site: Site,
  from: Asset,
  to: Asset,
): RoomWaypoint[] {
  const roomOf = (a: Asset) => (isRoom(a) ? a : parentOf(site, a));
  const source = roomOf(from),
    destination = roomOf(to);
  if (source?.id === destination?.id) return [];
  const gates = (room?: Asset) =>
    room?.gates?.length
      ? room.gates.map((g) => ({
          ...gateLocation(room, g),
          roomId: room.id,
          gateId: g.id,
          name: room.name + " · " + g.name,
          widthM: g.widthM,
        }))
      : [undefined];
  const start = centre(from),
    end = centre(to),
    entrances = gates(destination);
  let shortest = Infinity,
    route: RoomWaypoint[] = [];
  for (const exit of gates(source)) {
    for (const entry of entrances) {
      const length =
        (exit ? distance(start, exit) : 0) +
        distance(exit ?? start, entry ?? end) +
        (entry ? distance(entry, end) : 0);
      if (length < shortest) {
        shortest = length;
        route = [exit, entry].filter((p): p is RoomWaypoint => !!p);
      }
    }
  }
  return route;
}
