import { useLegacyResinPacks } from "./legacy-schedule.fixture";
import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { comparisonChanges } from "./comparison-inputs";
import { checkIntake } from "./intake-summary";
import { currentScenario } from "./plant-process";
import { normalizeDocument } from "./project-model";
import { fleetSettings, stationSettings } from "./resource-capacity";
import { exampleResources } from "./resource-example";
import {
  plantDefaults,
  resolveResources,
  resourceSources,
} from "./resource-sources";
import { assessReadiness } from "./simulation-readiness";
import { siteWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import {
  parseStudy,
  planningIssue,
  serializeStudy,
  validOptions,
} from "./week-study";

function fixture() {
  const initial = baselineV7Study();
  const site = { ...initial.site, ...exampleResources() };
  const plan = { ...initial.plan, orders: initial.plan.orders.slice(0, 2) };
  const options = plantDefaults(site, {
    ...initial.options,
    dynamicLogistics: true,
  });
  return { site, plan, options };
}

describe("Plant capacity and deliberate scenario values", () => {
  it("uses the same model for a new plan, processes, comparisons, readiness, saves, and standalone exports", () => {
    const study = fixture();
    const { site, plan, options } = study;
    const pinned = structuredClone(study);
    expect(siteWeek(site)).toMatchObject({
      plantFleet: true,
      plantStations: true,
      vehicles: 2,
      vehicleSlots: 4,
      labSlots: 2,
    });
    site.vehicles![2].status = "available";
    site.labDevices![0].status = "maintenance";
    const live = resolveResources(site, options);
    expect(live).toMatchObject({
      vehicles: 3,
      vehicleSlots: 1,
      labSlots: 1,
      drivers: 2,
    });
    expect(resolveResources(site, live)).toBe(live);
    expect(currentScenario(site, study).options).toEqual(live);
    const saved = normalizeDocument({ site, study: { plan, options, pinned } });
    expect(saved.study?.options).toEqual(live);
    expect(saved.study?.pinned?.options).toEqual(options);
    expect(parseStudy(serializeStudy(study)).options).toEqual(live);
    expect(
      comparisonChanges({ baseline: pinned, variant: study }).rows.map(
        (r) => r.name,
      ),
    ).toEqual(
      expect.arrayContaining([
        "Vehicles",
        "Slots per vehicle",
        "Test stations per lab",
      ]),
    );
    expect(
      assessReadiness(study, "production").checks.some(
        (c) => c.label === "Shift coverage" && c.detail.includes("2/3"),
      ),
    ).toBe(true);
    expect(
      checkIntake(site).findings.filter((row) => row.team === "Warehouse"),
    ).toHaveLength(3);
    const manual = stationSettings(fleetSettings(options, 3, 1), 1);
    expect(simulateWeek(site, plan, options).events).toEqual(
      simulateWeek(site, plan, manual).events,
    );
    expect(options.vehicles).toBe(2);
  });
  it("holds the last capacity on lock, then follows the plant again on unlock", () => {
    const { site, plan, options } = fixture();
    for (const item of site.vehicles!) item.status = "maintenance";
    for (const item of site.labDevices!) item.status = "maintenance";
    expect(resourceSources(site, options, true).differences).toHaveLength(2);
    expect(
      planningIssue(site, { ...plan, frozen: true }, options),
    ).toBeUndefined();
    expect(
      simulateWeek(site, { ...plan, frozen: true }, options).events.length,
    ).toBeGreaterThan(0);
    expect(planningIssue(site, plan, options)).toMatch(/No vehicles/);
    const run = simulateWeek(site, plan, options);
    expect(run.events).toEqual([]);
    expect(run.issues.join(" ")).toMatch(/No vehicles.*No devices/);
    expect(assessReadiness({ site, plan, options }, "production").blocked).toBe(
      true,
    );
    expect(() => serializeStudy({ site, plan, options })).toThrow(
      /No vehicles/,
    );
    expect(
      normalizeDocument({ site, study: { plan, options } }).study?.options,
    ).toEqual(options);
    const fixed = fleetSettings(options, 1);
    expect(resourceSources(site, fixed).blocking).toHaveLength(1);
    expect(
      resourceSources(site, stationSettings(fixed, 2)).blocking,
    ).toHaveLength(0);
  });
  it("rejects ambiguous device assignments and preserves independent legacy scenarios", () => {
    const { site, plan, options } = fixture();
    site.labDevices = site.labDevices!.map((d) => ({ ...d, labId: undefined }));
    const manual = stationSettings(fleetSettings(options, 5), 3);
    expect(planningIssue(site, plan, options)).toMatch(
      /Assign an available device/,
    );
    expect(resolveResources(site, manual)).toBe(manual);
    expect(resourceSources(site, manual).differences).toHaveLength(2);
    expect(
      assessReadiness(
        { site, plan, options: manual },
        "production",
      ).checks.filter((c) => c.label === "Scenario capacity"),
    ).toHaveLength(2);
    useLegacyResinPacks(site);
    const data = JSON.parse(serializeStudy({ site, plan, options: manual }));
    data.engine = 12;
    expect(parseStudy(JSON.stringify(data)).options).toEqual(manual);
    data.options.plantFleet = true;
    expect(() => parseStudy(JSON.stringify(data))).toThrow(
      /newer production week/,
    );
    for (const key of ["plantFleet", "plantStations"])
      expect(validOptions({ ...options, [key]: 1 })).toBe(false);
  });
});
