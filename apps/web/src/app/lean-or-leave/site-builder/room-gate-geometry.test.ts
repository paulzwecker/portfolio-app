import { describe, expect, it } from "vitest";
import { createAsset, emptySite } from "./example";
import { replaceAsset } from "./geometry";
import { parseProject } from "./storage";
import {
  roomWaypoints,
  centreM,
  createGate,
  fitGate,
  gateLocation,
  snapGate,
  validGates,
} from "./room-gate-geometry";
import type { Asset, RoomGate } from "./model";
import { weekExample } from "./week-routes";
import { travelLegs } from "./week-travel";

function fixture() {
  const gate: RoomGate = {
    id: "north",
    name: "Entry",
    side: "N",
    offset: 50,
    widthM: 4,
  };
  const room: Asset = {
    ...createAsset("room", [], "r"),
    x: 10,
    y: 15,
    width: 20,
    height: 10,
    gates: [gate],
  };
  const site = { ...emptySite(), assets: [room] };
  return { room, gate, site };
}

describe("room gates", () => {
  it("round-trips an opening and keeps the centre relative and width fixed when moving or resizing", () => {
    const { room, gate, site } = fixture();
    const loaded = parseProject(JSON.stringify(site));
    expect(loaded.assets[0].gates).toEqual([gate]);
    expect(gateLocation(room, gate)).toEqual({ x: 20, y: 15 });
    const moved = replaceAsset(site, room, { ...room, x: 15, y: 18 }).assets[0];
    expect(gateLocation(moved, moved.gates![0])).toEqual({ x: 25, y: 18 });
    expect(centreM({ ...room, width: 26 }, gate)).toBe(13);
    expect(validGates({ ...room, width: 3 })).toBe(false);
  });

  it("snaps on all walls and respects the width of existing openings", () => {
    const { room, gate } = fixture();
    for (const [x, y, side, offset] of [
      [16.2, 15, "N", 30],
      [30, 21.1, "E", 60],
      [19.9, 25, "S", 50],
      [10, 18.3, "W", 30],
    ] as const) {
      expect(snapGate(room, gate, { x, y }, 1)).toMatchObject({ side, offset });
    }
    const another = createGate(room, "another")!;
    expect(validGates({ ...room, gates: [gate, another] })).toBe(true);
    expect(another.name).toBe("Gate 1");
    const near = fitGate(room, another, "N", 10)!;
    expect(Math.abs(centreM(room, near) - centreM(room, gate))).toBeCloseTo(
      (gate.widthM + near.widthM) / 2,
    );
    expect(fitGate(room, { ...gate, widthM: 11 }, "E", 5)).toBeUndefined();
    expect(createGate({ ...room, kind: "rack" }, "bad")).toBeUndefined();
  });

  it("draws in a narrow gap without silently shrinking existing gates", () => {
    const { room, gate } = fixture();
    room.height = 1.5;
    const next = createGate(room, "second")!;
    expect(next.widthM).toBe(3);
    const point = { x: room.x + room.width, y: room.y + 0.75 };
    expect(snapGate(room, next, point, 0.1, true)).toMatchObject({
      side: "E",
      widthM: 1.5,
    });
    expect(snapGate(room, gate, point, 0.1)).toMatchObject({ widthM: 4 });
    room.width = 2;
    room.gates = [];
    expect(createGate(room, "small")).toMatchObject({ widthM: 2 });
  });
  it("rejects malformed, overlapping and out-of-bounds gates before import", () => {
    const { site, room, gate } = fixture();
    const valid = { ...gate, id: "secondary", name: "Second", side: "W" };
    for (const patch of [
      { id: gate.id },
      { name: gate.name },
      { side: "Q" },
      { side: "N", offset: 35 },
      { widthM: 0 },
      { offset: 1 },
      { offset: 99 },
      { offset: "30" },
      { widthM: 11 },
      { widthM: 0.01 },
    ]) {
      const invalid = { ...room, gates: [gate, { ...valid, ...patch }] };
      expect(() =>
        parseProject(JSON.stringify({ ...site, assets: [invalid] })),
      ).toThrow("Room gates");
    }
    expect(validGates({ ...room, kind: "rack" })).toBe(false);
  });

  it("routes across room boundaries through the nearest pair of gates only", () => {
    const { room, gate, site } = fixture();
    const next: Asset = {
      ...room,
      id: "next",
      x: 40,
      gates: [gate, { ...gate, id: "west", name: "West", side: "W" }],
    };
    room.gates!.push({ ...gate, id: "east", name: "East", side: "E" });
    const start = {
      ...createAsset("rack", [], "rack"),
      x: 15,
      y: 19,
      storage: { parentId: room.id },
    };
    const end = {
      ...start,
      id: "other",
      x: 45,
      storage: { parentId: next.id },
    };
    site.assets.push(start, end, next);
    expect(roomWaypoints(site, start, end)).toMatchObject([
      { gateId: "east", roomId: room.id, x: 30, y: 20 },
      { gateId: "west", roomId: next.id, x: 40, y: 20 },
    ]);
    expect(roomWaypoints(site, start, room)).toEqual([]);
    expect(
      roomWaypoints(site, start, { ...end, storage: undefined }),
    ).toMatchObject([{ gateId: "east" }]);
    room.gates = [];
    next.gates = undefined;
    expect(roomWaypoints(site, start, end)).toEqual([]);
  });

  it("makes gates visible on transport legs without changing planning times", () => {
    const site = weekExample();
    const freezer = site.assets.find((a) => a.kind === "freezer")!;
    const original = travelLegs(site);
    const gate = createGate(freezer, "new")!;
    freezer.gates = [gate];
    const legs = travelLegs(site);
    expect(legs.filter((leg) => leg.gates).length).toBeGreaterThan(0);
    for (const [index, leg] of legs.entries()) {
      expect(leg.minutes).toBe(original[index].minutes);
      if (leg.from === freezer.id || leg.to === freezer.id)
        expect(leg.gates).toMatchObject([
          { gateId: gate.id, roomId: freezer.id },
        ]);
      else expect(leg.gates).toBeUndefined();
    }
  });
});
