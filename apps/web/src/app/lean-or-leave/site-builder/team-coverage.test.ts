import { describe, expect, it } from "vitest";
import { previewReply } from "./assistant-local";
import { emptySite } from "./example";
import { shiftTemplate, assignTeam } from "./shift-model";
import { exampleResources } from "./resource-example";
import {
  coverageContext,
  coverageAt,
  rosterCoverage,
  teamCoverageGaps,
  teamCoverageNotes,
} from "./team-coverage";

const example = () => ({ ...emptySite(), ...exampleResources() });
const ask = (context: string, message: string) =>
  previewReply({ message, history: [], targets: [], context });

describe("Team coverage from the current plant", () => {
  it("uses the same matches in the matrix, setup gaps, readiness and optional assistant context", () => {
    const site = example();
    const context = () =>
      "People / Warehouse · Early shift · " +
      coverageContext(rosterCoverage(site, "Warehouse"), "Früh");
    expect(teamCoverageGaps(site)).toEqual([]);
    expect(teamCoverageNotes(site)).toEqual([]);
    expect(context()).toContain("2 of 3 vehicles available");
    site.vehicles![2].status = "available";
    const operator = site.teams!.Warehouse![0];
    operator.name = "Private person";
    expect(teamCoverageGaps(site)).toHaveLength(3);
    expect(teamCoverageGaps(site)[0]).toMatchObject({
      team: "Warehouse",
      shift: "Früh",
      tab: 2,
      message: expect.stringContaining("Forklift 01"),
    });
    expect(teamCoverageNotes(site)).toEqual([
      expect.stringContaining("Early 2/3"),
    ]);
    expect(context()).toContain("Early gap · Forklift");
    operator.assignment = "lift";
    const reply = ask(context(), "Check vehicle availability");
    expect(reply.simulation).toBeUndefined();
    expect(reply.reply).toContain("Early gap · Tugger train");
    expect(reply.reply).not.toMatch(/Private person|Tugger 01|W001/);
    expect(teamCoverageGaps(site)[0].message).toContain("Tugger 01");
    site.vehicles![2].status = "maintenance";
    expect(rosterCoverage(site, "Warehouse").coverage[0]).toMatchObject({
      filled: 1,
      required: 2,
    });
    operator.assignment = undefined;
    expect(teamCoverageGaps(site)).toEqual([]);
    expect(teamCoverageNotes(site)).toEqual([]);
  });

  it("checks Monday shift starts without counting a day worker before 09:00 or changing the roster", () => {
    const model = shiftTemplate("8/5", "day");
    const site = { ...example(), shiftModels: [model] };
    const warehouse = site.teams!.Warehouse!;
    const worker = assignTeam(warehouse[0], model, 0);
    warehouse[0] = worker;
    const report = rosterCoverage(site, "Warehouse");
    expect(
      report.coverage.map((row) => row.people.some((p) => p.id === worker.id)),
    ).toEqual([false, true, false]);
    expect(report.coverage[0].filled).toBe(1);
    expect(teamCoverageGaps(site)[0].message).toContain("First Monday");
    expect(coverageContext(report)).toContain("First Monday");
    const snapshot = (at: number) =>
      coverageContext(report, "Früh", {
        at,
        row: coverageAt(site, report.machines, report.roster, at),
      });
    expect(snapshot(179)).toContain(
      "Mon 08:59 · 2 of 3 vehicles available · 1 on duty · 1/2 covered",
    );
    expect(snapshot(180)).toContain(
      "Mon 09:00 · 2 of 3 vehicles available · 2 on duty · 2/2 covered",
    );
    expect(snapshot(180)).not.toContain(worker.name);
    expect(worker.shift).toBe("Früh");
  });

  it("distinguishes assumption-only sites, empty rosters, and zero available resources", () => {
    const site = example();
    site.teams = { Lab: [] };
    expect(coverageContext(rosterCoverage(site, "Warehouse"))).toContain(
      "planned positions",
    );
    expect(teamCoverageGaps(site).map((g) => g.team)).toEqual([
      "Lab",
      "Lab",
      "Lab",
    ]);
    expect(teamCoverageNotes(site)).toEqual(["Lab has no staff on any shift."]);
    site.labDevices = [];
    expect(teamCoverageGaps(site)).toHaveLength(0);
    expect(coverageContext(rosterCoverage(site, "Lab"))).toContain(
      "0 of 0 devices available",
    );
    expect(teamCoverageNotes(emptySite())).toEqual([]);
  });

  it("keeps the lab availability question in People and respects opt-out and explicit experiments", () => {
    const site = example();
    site.labDevices![0].status = "maintenance";
    const context =
      "People / Lab equipment · " +
      coverageContext(rosterCoverage(site, "Lab"));
    const question = "Prüfe die Verfügbarkeit meiner Laborgeräte.";
    const reply = ask(context, question);
    expect(reply.reply).toContain("1 of 2 devices available");
    expect(reply.reply).toContain("1 without a lab");
    expect(reply.simulation).toBeUndefined();
    expect(ask("People", question).reply).toContain("include plant context");
    expect(
      ask("People / Warehouse · Early shift", question).reply,
    ).not.toContain("Warehouse");
    expect(
      ask(context, "Compare Lab availability over 4 weeks").simulation?.weeks,
    ).toBe(4);
  });
});
