import { describe, expect, it } from "vitest";
import { comparisonChanges } from "./comparison-inputs";
import { departmentStaff, departments } from "./department-staff";
import { personalKey, staffKey } from "./distribution-keys";
import { bindDraws } from "./event-draws";
import { distributionCatalog } from "./distribution-catalog";
import { profilesFromPositions } from "./resources";
import { differences, normalizeDocument } from "./project-model";
import {
  simulateProcess,
  type ProcessBlock,
  type ProcessGraph,
} from "./process-v7";
import { defaultShiftPolicy } from "./shift-policy";
import { parseProject } from "./storage";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import type { WeekPlan } from "./week-model";
import { shiftLog } from "./week-review";
import { weekExample } from "./week-routes";

function job(id: string, attrs: Partial<ProcessBlock> = {}): ProcessBlock {
  return { id, name: id, kind: "activity", people: 1, minutes: 10, ...attrs };
}

function graph(...blocks: ProcessBlock[]): ProcessGraph {
  return { groups: [], edges: [], blocks };
}

describe("Department staffing", () => {
  it("runs each department and production independently and queues competing jobs for the same planner", () => {
    const site = weekExample();
    const model = graph(
      ...departments.map((owner) => job(owner, { owner })),
      job("line", { assetId: "M1" }),
      job("second plan", { owner: "Planning" }),
    );
    const run = simulateProcess(site, model, { crewLimit: 1 });
    expect(run.issues).toEqual([]);
    expect(run.duration).toBe(20);
    expect(run.steps.at(-1)).toMatchObject({
      start: 10,
      blockedBy: ["Planning"],
    });
    expect(run.steps.slice(0, -1).every((step) => step.start === 0)).toBe(true);
    const ids = new Set(site.people.map((p) => p.id));
    for (const step of run.steps)
      expect(ids.has(step.crew[0])).toBe(step.blockId === "line");
    expect(run.ownerMinutes).toMatchObject({
      Planning: 20,
      Purchasing: 10,
      Production: 10,
    });
    expect(Object.values(run.ownerMinutes!).reduce((a, b) => a + b, 0)).toBe(
      run.personMinutes,
    );
  });

  it.each(departments)(
    "does not borrow operators, relief or other teams when %s is unstaffed",
    (owner) => {
      const site = weekExample();
      site.departmentStaff = departmentStaff(site);
      site.departmentStaff[owner].Früh = 0;
      const model = graph(job("task", { owner }));
      const run = simulateProcess(site, model, { extraPeople: 10 });
      expect(run.complete).toBe(false);
      expect(run.personMinutes).toBe(0);
      expect(run.issues.join()).toContain(owner + " staffing · 0 of 1 free");
      expect(
        simulateProcess(site, model, { shift: "Spät", crewLimit: 0 }).duration,
      ).toBe(10);
    },
  );

  it("uses Warehouse for a generic transfer and Production for a machine-qualified drop-off", () => {
    const site = weekExample();
    site.departmentStaff = departmentStaff(site);
    site.departmentStaff.Warehouse.Früh = 0;
    const move = job("move", { kind: "transport", from: "M1", to: "F1" });
    expect(simulateProcess(site, graph(move)).issues.join()).toContain(
      "Warehouse staffing",
    );
    expect(
      simulateProcess(site, graph({ ...move, skillId: "M1" })).ownerMinutes,
    ).toEqual({ Production: 10 });
  });

  it("checks the selected owner's availability and chooses a feasible crew size in that team", () => {
    const site = weekExample();
    const model = graph(
      {
        id: "gate",
        name: "Team",
        kind: "decision",
        owner: "Lab",
        condition: "crew",
        value: "2",
      },
      job("yes", {
        owner: "Lab",
        times: [
          { people: 2, minutes: 8 },
          { people: 1, minutes: 15 },
        ],
      }),
      job("no", { owner: "Lab", minutes: 20 }),
    );
    model.edges = [
      { from: "gate", to: "yes", when: "yes" },
      { from: "gate", to: "no", when: "no" },
    ];
    expect(simulateProcess(site, model, { crewLimit: 0 }).duration).toBe(8);
    site.departmentStaff = departmentStaff(site);
    site.departmentStaff.Lab.Früh = 1;
    expect(simulateProcess(site, model, { extraPeople: 4 }).duration).toBe(20);
    model.blocks[0].value = "1";
    expect(simulateProcess(site, model, { extraPeople: 4 }).duration).toBe(15);
  });

  it.each(["Lab", "Warehouse"] as const)(
    "applies personal, team and shift absence in order to %s process work",
    (owner) => {
      const site = weekExample();
      const absent = {
        kind: "binomial" as const,
        origin: "assumption" as const,
        params: [100],
      };
      const present = { ...absent, params: [0] };
      const team = profilesFromPositions(owner, { Früh: 1, Spät: 1, Nacht: 1 });
      const plan: WeekPlan = {
        campaign: 1,
        orders: [
          {
            id: "A",
            routeId: "",
            batches: 1,
            release: 0,
            priority: 1,
            due: 1200,
            process: { modelId: "jobs", stage: "delivery", releaseId: "job" },
          },
        ],
      };
      site.workflows = [
        { id: "jobs", name: "Jobs", graph: graph(job("job", { owner })) },
      ];
      const run = () => {
        const values = Object.fromEntries(
          distributionCatalog(site).flatMap((v) =>
            v.value ? [[v.id, v.value]] : [],
          ),
        );
        bindDraws(site, 5, values);
        return simulateWeek(site, plan, standardWeek()).lots[0].end;
      };
      site.uncertainty = { [staffKey("Früh")]: absent };
      expect(run()).toBe(490);
      site.teams = { [owner]: team };
      expect(run()).toBe(490);
      const defaults = structuredClone(site);
      site.uncertainty[staffKey("Früh", owner)] = present;
      expect(differences({ site: defaults }, { site })).toContain(
        "Shift or team absence changed",
      );
      expect(run()).toBe(10);
      team[0].absence = absent;
      expect(
        distributionCatalog(site).find(
          (v) => v.id === personalKey(owner, team[0].id),
        )?.value,
      ).toEqual(absent);
      expect(run()).toBe(490);
      team[0].absence = undefined;
      expect(run()).toBe(10);
      delete site.uncertainty[staffKey("Früh", owner)];
      expect(run()).toBe(490);
    },
  );

  it("uses one staffed calendar across weekly lots even with operator absence and breaks", () => {
    const site = weekExample();
    site.shiftPolicy = {
      ...defaultShiftPolicy(),
      enabled: true,
      mode: "fixed",
    };
    site.departmentStaff = departmentStaff(site);
    site.departmentStaff.Purchasing = { Früh: 1, Spät: 0, Nacht: 1 };
    bindDraws(site, 1, {
      [staffKey("Früh")]: {
        kind: "binomial",
        origin: "assumption",
        params: [100],
      },
    });
    site.workflows = [
      {
        id: "orders",
        name: "Orders",
        graph: graph(job("buy", { owner: "Purchasing", minutes: 300 })),
      },
    ];
    const plan: WeekPlan = {
      campaign: 1,
      orders: [
        {
          id: "A",
          routeId: "",
          batches: 2,
          release: 0,
          priority: 1,
          due: 1200,
          process: { modelId: "orders", stage: "delivery", releaseId: "buy" },
        },
      ],
    };
    const result = simulateWeek(site, plan, {
      ...standardWeek(),
      crewBonus: 2,
    });
    expect(result.issues).toEqual([]);
    expect(result.lots.map((lot) => lot.end)).toEqual([300, 1080]);
    expect(result.lots.map((lot) => lot.process!.result.personMinutes)).toEqual(
      [300, 300],
    );
    expect(shiftLog(site, result, 0, "purchasing").minutes).toBe(480);
    expect(shiftLog(site, result, 1, "purchasing").minutes).toBe(0);
    expect(shiftLog(site, result, 2, "purchasing").minutes).toBe(120);
    expect(result.events.find((event) => event.start === 960)?.crew).toEqual([
      "Purchasing · Night 1",
    ]);
  });

  it("validates saved coverage, preserves it in project copies and exposes changes against the effective default", () => {
    const site = weekExample();
    const staff = departmentStaff(site);
    staff.Planning.Nacht = 0;
    const changed = { ...site, departmentStaff: staff };
    expect(normalizeDocument({ site: changed }).site.departmentStaff).toEqual(
      staff,
    );
    expect(differences({ site }, { site: changed })).toContain(
      "Department staffing changed",
    );
    const baseline = {
      site,
      plan: { campaign: 1, orders: [] },
      options: standardWeek(),
    };
    expect(
      comparisonChanges({ baseline, variant: { ...baseline, site: changed } })
        .rows,
    ).toContainEqual({
      name: "Department staffing · Planning · Night",
      before: "1",
      after: "0",
    });
    for (const bad of [
      null,
      {},
      { ...staff, Production: staff.Lab },
      { ...staff, Lab: null },
      ...[-1, 0.1, 100, "1"].map((Früh) => ({
        ...staff,
        Lab: { ...staff.Lab, Früh },
      })),
    ]) {
      expect(() =>
        parseProject(JSON.stringify({ ...site, departmentStaff: bad })),
      ).toThrow("Department staffing");
    }
  });
});
