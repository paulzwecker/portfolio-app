import { describe, expect, it } from "vitest";
import { applyAssistant, assistantTargets } from "./assistant-model";
import {
  acceptChanges,
  previewChanges,
  reviewProposals,
  sharedTargets,
} from "./assistant-review";
import type { ObjectChange } from "./assistant-types";
import { werkSite } from "./werk-v7";
import { createAsset, emptySite } from "./example";
import { blankMaterial } from "./materials";
import type { Site } from "./model";
import { defaultPlace } from "./places";
import { parseProject } from "./storage";
import { syncStorage } from "./storage-layout";

const remove = (id: string): ObjectChange => ({
  id,
  fields: [{ key: "remove", value: "yes" }],
  reason: "Retire this entry",
  assumption: false,
});
const preview = (site: Site, ...ids: string[]) =>
  previewChanges(site, assistantTargets(site), ids.map(remove));

function linkedSite(): Site {
  const room = createAsset("room", [], "room");
  room.storage = { temperatureC: 4 };
  const rack = createAsset("rack", [], "rack");
  rack.storage = {
    parentId: room.id,
    layout: { bays: 2, levels: 2, slots: 2 },
    uses: [
      {
        level: 1,
        role: "inbound",
        place: { ...defaultPlace("inbound"), machineId: "mix" },
      },
    ],
  };
  const buffer = createAsset("buffer", [], "buffer");
  buffer.storage = { mode: "outbound" };
  buffer.place = { ...defaultPlace("outbound"), machineId: "mix" };
  return syncStorage({
    ...emptySite(),
    assets: [
      room,
      rack,
      buffer,
      createAsset("mixer", [], "mix"),
      createAsset("lab", [], "lab"),
    ],
    labDevices: [
      {
        id: "station",
        name: "Test station",
        status: "available",
        labId: "lab",
      },
    ],
    people: [
      {
        id: "private-id",
        name: "Private name",
        shift: "Früh",
        skills: ["mix"],
        assignment: "mix",
      },
    ],
  });
}

describe("Reviewing assistant removals", () => {
  it("shows cascades before clearing qualifications, assignments, room parents and lab links", () => {
    const site = linkedSite();
    const before = structuredClone(site);
    const proposals = preview(
      site,
      "equipment:mix",
      "location:room",
      "location:lab",
    );
    const [machine, room, lab] = proposals.map((p) => p.review);
    expect(machine.impact).toContain("1 operator qualification");
    expect(machine.impact).toContain("1 assignment");
    expect(machine.impact).toContain("2 handoff assignments");
    expect(room.impact).toContain("1 child location");
    expect(lab.impact).toContain("1 lab device link");
    const payload = JSON.stringify(
      sharedTargets(assistantTargets(site), proposals),
    );
    expect(payload).not.toMatch(/private-id|Private name|removalRevision/);
    const next = parseProject(JSON.stringify(acceptChanges(site, proposals)));
    expect(next.assets.map((a) => a.id)).toEqual(["rack", "buffer"]);
    expect(next.assets[0].storage?.parentId).toBeUndefined();
    expect(next.assets[0].storage?.uses?.[0].place.machineId).toBeUndefined();
    expect(next.assets[1].place?.machineId).toBeUndefined();
    expect(next.labDevices![0].labId).toBeUndefined();
    expect(next.people[0].skills).toEqual([]);
    expect(next.people[0].assignment).toBeUndefined();
    expect(site).toEqual(before);
  });

  it("invalidates a pending machine deletion when only its operator assignment changes", () => {
    const site = linkedSite();
    const proposals = preview(site, "equipment:mix");
    const changed = applyAssistant(site, [
      {
        id: "operator:P001",
        fields: [{ key: "assignment", value: "none" }],
        reason: "Release assignment",
        assumption: false,
      },
    ]);
    expect(changed.assets).toEqual(site.assets);
    expect(changed.people[0].assignment).toBeUndefined();
    expect(
      reviewProposals(assistantTargets(changed), proposals)[0].conflict,
    ).toBeTruthy();
    expect(() => acceptChanges(changed, proposals)).toThrow(/plant changed/i);
    const refreshed = preview(changed, "equipment:mix");
    expect(refreshed[0].review.impact).not.toContain("1 assignment");
    expect(acceptChanges(changed, refreshed).people[0].skills).toEqual([]);
  });

  it.each(["workflows", "processComponents"] as const)(
    "blocks direct resource links in %s without partially applying other removals",
    (collection) => {
      const site = linkedSite();
      site[collection] = [
        {
          id: "check",
          name: "Inspection",
          graph: {
            groups: [],
            edges: [],
            blocks: [
              {
                id: "sample",
                name: "Inspect",
                kind: "activity",
                minutes: 5,
                people: 1,
                owner: "Lab",
                assetId: "lab",
              },
            ],
          },
        },
      ];
      const before = structuredClone(site);
      expect(() => preview(site, "equipment:mix", "location:lab")).toThrow(
        /Processes/,
      );
      expect(site).toEqual(before);
    },
  );

  it("blocks removal of the receiving location or its linked material", () => {
    const site = werkSite();
    site.inventory = [
      {
        materialId: "base",
        locationId: "stock",
        modelId: "comet",
        groupId: "receiving",
        releaseId: "store",
      },
    ];
    expect(() => preview(site, "location:stock")).toThrow(
      /receiving location/i,
    );
    expect(() => preview(site, "material:base")).toThrow(/still in use/i);
  });

  it("removes standalone equipment, materials and coded operators only on acceptance", () => {
    const site: Site = {
      ...emptySite(),
      assets: [createAsset("mixer", [], "standalone")],
      materials: [
        { ...blankMaterial("resin"), name: "Resin", container: "Drum" },
      ],
      people: [{ id: "P001", name: "P001", shift: "Spät", skills: [] }],
    };
    const proposals = preview(
      site,
      "equipment:standalone",
      "material:resin",
      "operator:P001",
    );
    expect(proposals.map((p) => p.review.kind)).toEqual([
      "remove",
      "remove",
      "remove",
    ]);
    expect(acceptChanges(site, proposals)).toMatchObject({
      assets: [],
      materials: [],
      people: [],
    });
    expect(site.assets).toHaveLength(1);
    expect(site.people).toHaveLength(1);
    expect(site.materials).toHaveLength(1);
    expect(() =>
      applyAssistant(site, [
        { ...remove("equipment:standalone"), assumption: true },
      ]),
    ).toThrow();
  });
});
