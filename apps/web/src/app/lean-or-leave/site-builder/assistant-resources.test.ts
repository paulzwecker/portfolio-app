import { describe, expect, it } from "vitest";
import { matchExisting } from "./assistant-master-data";
import {
  applyAssistant,
  assistantTargets,
  departmentTargetId,
} from "./assistant-model";
import { resourceTargets } from "./assistant-resources";
import {
  acceptChanges,
  previewChanges,
  remainingProposals,
  reviewProposals,
  sharedTargets,
} from "./assistant-review";
import { targetId, type ObjectChange } from "./assistant-types";
import { departmentStaff } from "./department-staff";
import { createAsset, emptySite } from "./example";
import type { Site } from "./model";
import { exampleResources } from "./resource-example";
import { resolveResources } from "./resource-sources";
import { validResources } from "./resources";
import { parseProject } from "./storage";
import { werkSite } from "./werk-v7";
import { siteWeek } from "./week-defaults";

const example = (): Site => ({
  ...emptySite(),
  assets: [createAsset("lab", [], "lab")],
  ...exampleResources(),
});
const edit = (id: string, values: Record<string, string>): ObjectChange => ({
  id,
  fields: Object.entries(values).map(([key, value]) => ({ key, value })),
  reason: "Requested in People",
  assumption: false,
});
const preview = (site: Site, ...changes: ObjectChange[]) =>
  previewChanges(site, assistantTargets(site), changes);
const addTruck = edit("create:vehicle:1", {
  name: "Chiller",
  vehicleType: "truck",
  slots: "8",
  status: "available",
  payloadKg: "2600,5",
  speedKmh: "12.5",
  refrigerated: "yes",
});
const driver = edit("create:warehouse:1", {
  shift: "early",
  skills: addTruck.id,
  assignment: addTruck.id,
});

describe("People and resource proposals", () => {
  it("creates a lab, a device, a vehicle and qualified teams in one ordered transaction", () => {
    const site = emptySite();
    const changes = preview(
      site,
      driver,
      edit("create:labstaff:1", {
        shift: "late",
        skills: "create:device:1",
        assignment: "create:device:1",
      }),
      edit("create:device:1", {
        name: "Bench A",
        status: "available",
        lab: "create:location:1",
      }),
      addTruck,
      edit("create:location:1", { kind: "lab", name: "Analysis lab" }),
    );
    expect(changes[0].review.dependsOn).toEqual(["Vehicle · Chiller"]);
    expect(changes[1].review.dependsOn).toEqual(["Device · Bench A"]);
    expect(() => acceptChanges(site, [changes[1]])).toThrow();
    const next = acceptChanges(site, changes);
    expect(next.vehicles).toEqual([
      {
        id: "vehicle-1",
        name: "Chiller",
        type: "truck",
        slots: 8,
        speedKmh: 12.5,
        payloadKg: 2600.5,
        refrigerated: true,
        status: "available",
      },
    ]);
    expect(next.labDevices![0].labId).toBe(next.assets[0].id);
    expect(next.teams).toMatchObject({
      Warehouse: [
        {
          id: "W001",
          shift: "Früh",
          skills: ["vehicle-1"],
          assignment: "vehicle-1",
        },
      ],
      Lab: [
        {
          id: "L001",
          shift: "Spät",
          skills: ["device-1"],
          assignment: "device-1",
        },
      ],
    });
    expect(parseProject(JSON.stringify(next)).teams).toEqual(next.teams);
    expect(siteWeek(next)).toMatchObject({
      plantFleet: true,
      plantStations: true,
      vehicleSlots: 8,
      labSlots: 1,
    });
    expect(site).toEqual(emptySite());
  });

  it("binds a partially accepted vehicle to its permanent ID and reuses a request by exact name and type", () => {
    const site = emptySite();
    const proposals = preview(site, driver, addTruck);
    const accepted = acceptChanges(site, [proposals[1]]);
    const rest = remainingProposals(proposals, [proposals[1]], accepted, site);
    expect(rest[0].references.map((t) => t.id)).toEqual(["vehicle:vehicle-1"]);
    expect(acceptChanges(accepted, rest).teams!.Warehouse![0].assignment).toBe(
      "vehicle-1",
    );
    const shared = sharedTargets(assistantTargets(accepted), []);
    const repeated = matchExisting(accepted, shared, [addTruck, driver]);
    const next = applyAssistant(accepted, repeated);
    expect(next.vehicles).toHaveLength(1);
    expect(next.teams!.Warehouse![0].assignment).toBe("vehicle-1");
    expect(() =>
      matchExisting(accepted, shared, [
        edit(addTruck.id, {
          name: "CHILLER",
          vehicleType: "forklift",
          slots: "2",
          status: "available",
        }),
      ]),
    ).toThrow();
    const retired = acceptChanges(
      next,
      preview(next, edit("vehicle:vehicle-1", { remove: "yes" })),
    );
    expect(retired.vehicles).toEqual([]);
    const replacement = applyAssistant(retired, [addTruck]);
    expect(replacement.teams!.Warehouse![0].skills).toEqual([]);
    expect(replacement.teams!.Warehouse![0].assignment).toBeUndefined();
  });

  it("keeps a vehicle and driver reviewable in either acceptance order without reviving manual conflicts", () => {
    const site = example();
    const proposals = preview(
      site,
      edit("vehicle:lift", { name: "Lift 02", status: "available" }),
      edit("warehouse:W001", { assignment: "vehicle:lift" }),
    );
    const together = acceptChanges(site, proposals);
    for (const proposal of proposals) {
      const first = acceptChanges(site, [proposal]);
      const rest = remainingProposals(proposals, [proposal], first, site);
      expect(acceptChanges(first, rest)).toEqual(together);
    }
    const manual = applyAssistant(site, [
      edit("warehouse:W001", { shift: "late" }),
    ]);
    const accepted = acceptChanges(manual, [proposals[0]]);
    const stale = remainingProposals(
      proposals,
      [proposals[0]],
      accepted,
      manual,
    );
    expect(() => acceptChanges(accepted, stale)).toThrow();
  });

  it("updates linked shift counts and plan inputs, retaining qualifications through downtime but clearing disposed links", () => {
    const site = example();
    const plan = siteWeek(site);
    const changes = preview(
      site,
      edit("vehicle:lift", {
        name: "Mover",
        status: "available",
        vehicleType: "agv",
        slots: "2",
        payloadKg: "none",
        speedKmh: "none",
        refrigerated: "no",
      }),
      edit("warehouse:W001", { assignment: "vehicle:lift" }),
      edit("labstaff:L001", { shift: "night", assignment: "none" }),
      edit("device:bench-a", {
        name: "New bench",
        status: "unavailable",
        lab: "none",
      }),
    );
    const next = acceptChanges(site, changes);
    expect(next.vehicles![2]).toMatchObject({
      type: "agv",
      name: "Mover",
      payloadKg: undefined,
      speedKmh: undefined,
      refrigerated: false,
    });
    expect(next.labDevices![0].labId).toBeUndefined();
    expect(next.teams!.Warehouse![0]).toMatchObject({
      skills: ["train", "lift"],
      assignment: "lift",
    });
    expect(next.teams!.Lab![0]).toMatchObject({
      skills: ["bench-a"],
      assignment: undefined,
    });
    expect(departmentStaff(next).Lab).toEqual({ Früh: 1, Spät: 2, Nacht: 3 });
    expect(resolveResources(next, plan)).toMatchObject({
      vehicles: 3,
      vehicleSlots: 2,
      labSlots: 1,
    });
    const down = applyAssistant(next, [
      edit("vehicle:lift", { status: "maintenance" }),
    ]);
    expect(down.teams).toEqual(next.teams);
    expect(resolveResources(down, plan)).toMatchObject({
      vehicles: 2,
      vehicleSlots: 4,
    });
    const removals = preview(
      down,
      edit("vehicle:lift", { remove: "yes" }),
      edit("device:bench-a", { remove: "yes" }),
    );
    expect(removals[0].review.kind).toBe("remove");
    expect(removals[0].review.impact).toContain("W001 assigned");
    const removed = acceptChanges(down, removals);
    expect(removed.teams!.Warehouse![0].skills).toEqual(["train"]);
    expect(removed.teams!.Warehouse![0].assignment).toBeUndefined();
    expect(removed.teams!.Lab![0].skills).toEqual([]);
    expect(validResources(removed)).toBe(true);
    expect(site).toEqual(example());
  });

  it("creates profiles from planned positions once, retaining explicit zero rosters on retirement", () => {
    const site = emptySite();
    site.departmentStaff = {
      ...departmentStaff(site),
      Warehouse: { Früh: 0, Spät: 1, Nacht: 0 },
    };
    const convert = edit("create:warehouse:1", { profiles: "yes" });
    const proposals = preview(
      site,
      convert,
      edit("create:labstaff:1", { profiles: "yes" }),
    );
    const next = acceptChanges(site, proposals);
    expect(departmentStaff(next)).toEqual(site.departmentStaff);
    expect(next.teams!.Lab).toHaveLength(6);
    expect(next.teams!.Warehouse).toMatchObject([
      { id: "W001", shift: "Spät" },
    ]);
    expect(() => applyAssistant(next, [convert])).toThrow();
    expect(() =>
      applyAssistant(site, [
        convert,
        edit("create:warehouse:2", { shift: "late" }),
      ]),
    ).toThrow();
    const totals = {
      id: departmentTargetId("Warehouse", "Spät"),
      values: [2],
      reason: "shift",
      assumption: false,
    };
    expect(() => applyAssistant(site, [convert, totals])).toThrow();
    expect(() =>
      acceptChanges(applyAssistant(site, [totals]), proposals),
    ).toThrow();
    const retired = acceptChanges(
      next,
      preview(next, edit("warehouse:W001", { remove: "yes" })),
    );
    expect(
      departmentStaff(parseProject(JSON.stringify(retired))).Warehouse,
    ).toEqual({ Früh: 0, Spät: 0, Nacht: 0 });
  });

  it("keeps local identities private, preserves them when editing and rejects a different person behind the same code", () => {
    const site = example();
    for (const team of [site.teams!.Warehouse!, site.teams!.Lab!]) {
      team[0].id = "internal-private-id";
      team[0].name = "Confidential person";
    }
    const catalogue = assistantTargets(site);
    const proposals = preview(
      site,
      edit("warehouse:W001", { shift: "night" }),
      edit("labstaff:L001", { assignment: "none" }),
    );
    const encoded = JSON.stringify([
      resourceTargets(site),
      sharedTargets(catalogue, proposals),
      proposals,
    ]);
    expect(encoded).not.toContain("internal-private-id");
    expect(encoded).not.toContain("Confidential person");
    const next = acceptChanges(site, proposals);
    expect(next.teams!.Warehouse![0]).toMatchObject({
      id: "internal-private-id",
      name: "Confidential person",
      shift: "Nacht",
    });
    expect(next.teams!.Lab![0].assignment).toBeUndefined();
    const disposal = preview(site, edit("vehicle:train", { remove: "yes" }));
    site.teams!.Warehouse![0].id = "other-person";
    expect(
      reviewProposals(assistantTargets(site), proposals)[0].conflict,
    ).toBeTruthy();
    expect(() => acceptChanges(site, disposal)).toThrow();
    expect(() => acceptChanges(site, proposals)).toThrow();
  });

  it("keeps batch changes on the original people when retiring multiple legacy profiles", () => {
    const site = example();
    site.teams!.Warehouse = site
      .teams!.Warehouse!.slice(0, 3)
      .map((person, i) => ({
        ...person,
        id: "legacy-" + i,
        name: "Private " + i,
      }));
    const proposals = preview(
      site,
      edit("warehouse:W001", { remove: "yes" }),
      edit("warehouse:W002", { remove: "yes" }),
      edit("warehouse:W003", { shift: "night" }),
    );
    expect(proposals[0].previewPerson).toBeUndefined();
    expect(proposals[2].previewPerson).toMatchObject({
      id: "W001",
      name: "W001",
      shift: "Nacht",
    });
    const next = acceptChanges(site, proposals);
    expect(next.teams!.Warehouse).toMatchObject([
      { id: "legacy-2", name: "Private 2", shift: "Nacht" },
    ]);
  });

  it("guards stale connections and distinguishes encoded IDs from the other team's inventory", () => {
    const site = example();
    const id = "shared:unit,01%";
    site.vehicles!.push({ ...site.vehicles![0], id, name: "Shared vehicle" });
    site.labDevices!.push({
      ...site.labDevices![0],
      id,
      name: "Shared test station",
    });
    const ref = targetId("vehicle", id);
    const addition = edit("warehouse:W001", { skills: ref, assignment: ref });
    const proposal = preview(site, addition);
    const next = acceptChanges(site, proposal);
    expect(next.teams!.Warehouse![0].assignment).toBe(id);
    const stale = applyAssistant(site, [edit(ref, { status: "unavailable" })]);
    expect(() => acceptChanges(stale, proposal)).toThrow();
    expect(() =>
      applyAssistant(site, [
        edit("warehouse:W001", {
          skills: targetId("device", id),
          assignment: "none",
        }),
      ]),
    ).toThrow();
    expect(() =>
      applyAssistant(site, [addition, edit(ref, { remove: "yes" })]),
    ).toThrow();
  });

  it("rejects links, units, shift overflows and destructive edits outside the People rules atomically", () => {
    const site = example();
    site.assets.push(createAsset("hall", site.assets, "hall"));
    const before = structuredClone(site);
    for (const bad of [
      edit("device:bench-a", { lab: "location:hall" }),
      edit("device:bench-a", { name: "test bench b" }),
      edit("vehicle:train", { slots: "1.2" }),
      edit("vehicle:train", { speedKmh: "200.01" }),
      edit("vehicle:train", { payloadKg: "0" }),
      edit("vehicle:train", { refrigerated: "true" }),
      edit("warehouse:W001", { skills: "none" }),
      edit("warehouse:W001", { assignment: "vehicle:shuttle" }),
      edit("warehouse:W001", { name: "Employee" }),
      edit("labstaff:L001", { skills: "device:missing" }),
      edit("labstaff:L001", { remove: "yes", shift: "late" }),
      { ...edit("labstaff:L001", { remove: "yes" }), assumption: true },
      edit("create:device:1", { name: "No status" }),
      edit("create:vehicle:2", { remove: "yes" }),
      edit("create:warehouse:2", { profiles: "yes" }),
    ])
      expect(() => applyAssistant(site, [addTruck, bad])).toThrow();
    expect(site).toEqual(before);
    const full = emptySite();
    full.departmentStaff = {
      ...departmentStaff(full),
      Lab: { Früh: 99, Spät: 0, Nacht: 0 },
    };
    const converted = applyAssistant(full, [
      edit("create:labstaff:1", { profiles: "yes" }),
    ]);
    expect(() =>
      applyAssistant(converted, [
        edit("create:labstaff:1", { shift: "early" }),
      ]),
    ).toThrow();
  });
});

it("shows both personal rates locally while keeping them out of the follow-up context", () => {
  const id = "operator:P001";
  const site = applyAssistant(werkSite(), [edit(id, { absencePct: "6.2" })]);
  const proposals = preview(
    site,
    edit(id, { absencePct: "4.3", shift: "late" }),
  );
  expect(proposals[0].review.before).toContain("6.2% absence");
  expect(proposals[0].review.after).toContain("4.3% absence");
  const shared = sharedTargets(assistantTargets(site), proposals).find(
    (t) => t.id === id,
  );
  expect(shared?.pending).toContain("late");
  expect(JSON.stringify(shared)).not.toMatch(/6\.2|4\.3|absencePct/);
});

it("keeps personal absence private and guards the training list across profile proposals", () => {
  const site = example();
  const next = applyAssistant(site, [
    edit("warehouse:W002", {
      training: "vehicle:lift",
      assignment: "vehicle:lift",
      absencePct: "6.2",
    }),
  ]);
  const p = next.teams!.Warehouse!.find((p) => p.id === "W002")!;
  expect(p.absence?.params).toEqual([6.2]);
  expect(p.training).toEqual(["lift"]);
  expect(p.skills).not.toContain("lift");
  const targets = sharedTargets(
    assistantTargets(next),
    [],
    undefined,
    undefined,
    "Warehouse",
  );
  expect(targets.find((t) => t.id === "warehouse:W002")?.current).not.toContain(
    "6.2",
  );
  expect(() =>
    applyAssistant(next, [edit("warehouse:W002", { skills: "vehicle:lift" })]),
  ).toThrow();
  expect(() =>
    applyAssistant(next, [
      edit("warehouse:W002", { training: "device:bench-a" }),
    ]),
  ).toThrow();
  const reset = applyAssistant(next, [
    edit("warehouse:W002", { absencePct: "inherit" }),
  ]);
  expect(
    reset.teams!.Warehouse!.find((p) => p.id === "W002")?.absence,
  ).toBeUndefined();
});
