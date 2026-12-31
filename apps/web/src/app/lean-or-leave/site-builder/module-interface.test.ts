import { describe, expect, it } from "vitest";
import {
  fieldLabel,
  parameterFields,
  validInterface,
} from "./module-interface";
import {
  simulateProcess,
  type ModulePort,
  type ProcessComponent,
  type ProcessGraph,
} from "./process-v7";
import {
  bindStep,
  insertShared,
  linkIssue,
  receivingExample,
  updateShared,
  validLinks,
} from "./shared-process";
import { parseProject } from "./storage";
import { processIssues } from "./week-process";
import { weekExample, weekRoutes } from "./week-routes";
import { WEEK } from "./week-model";

function ok<T>(value: T | string): T {
  if (typeof value === "string") throw Error(value);
  return value;
}
const empty: ProcessGraph = { blocks: [], groups: [], edges: [] };
function fixture() {
  const site = weekExample();
  const definition: ProcessComponent = {
    id: "register",
    name: "Reception",
    visit: "truck",
    parameters: [
      { key: "inspect", field: "minutes" },
      { key: "inspect", field: "assetId" },
    ],
    ports: [
      { key: "arrival", name: "Enter", direction: "in", kind: "control" },
      { key: "release", name: "Admit", direction: "out", kind: "information" },
    ],
    graph: {
      resources: [
        { id: "test-north", name: "North", capacity: 1 },
        { id: "test-south", name: "South", capacity: 1 },
      ],
      groups: [],
      blocks: [
        { id: "arrival", kind: "event", name: "Arrival" },
        {
          id: "inspect",
          kind: "activity",
          name: "Check",
          minutes: 8,
          assetId: "test-north",
        },
        { id: "release", kind: "message", name: "Admitted", signal: "ok" },
      ],
      edges: [
        { from: "arrival", to: "inspect" },
        { from: "inspect", to: "release", kind: "information" },
      ],
    },
  };
  site.processComponents = [definition];
  const workflows = ["A", "B"].map((name) => {
    const { graph, root } = ok(insertShared(empty, definition));
    const instance = graph.groups.find((g) => g.id === root)!;
    const id = (key: string) =>
      instance.shared!.members.find((m) => m.key === key)!.id;
    graph.blocks.push(
      { id: "start", name: "At entrance", kind: "event" },
      { id: "end", name: "Proceed", kind: "event" },
    );
    graph.edges.push(
      { from: "start", to: id("arrival") },
      { from: id("release"), to: "end", kind: "information" },
    );
    return { name, id: name, graph };
  });
  site.workflows = workflows;
  return { site, definition, workflows };
}

describe("Reusable module boundaries and local parameters", () => {
  it("keeps local zero, independent resource and shared default across update and reload, then resets", () => {
    const { site, definition, workflows } = fixture();
    const [first, second] = workflows;
    first.graph = ok(
      bindStep(first.graph, first.graph.groups[0], definition, {
        key: "inspect",
        minutes: 0,
        assetId: "test-south",
      }),
    );
    const changed = structuredClone(definition);
    changed.graph.blocks[1].minutes = 14;
    const updated = parseProject(
      JSON.stringify(ok(updateShared(site, changed))),
    );
    expect(updated.processComponents![0]).toEqual(changed);
    const [local, inherited] = updated.workflows!;
    expect(local.graph.blocks[1]).toMatchObject({
      assetId: "test-south",
      minutes: 0,
    });
    expect(inherited.graph.blocks[1]).toMatchObject({
      assetId: "test-north",
      minutes: 14,
    });
    expect(second.graph.blocks[1].minutes).toBe(8);
    expect(simulateProcess(updated, inherited.graph).issues).toEqual([]);
    expect(simulateProcess(updated, local.graph).duration).toBe(0);
    expect(simulateProcess(updated, inherited.graph).duration).toBe(14);
    const restored = ok(
      bindStep(local.graph, local.graph.groups[0], changed, { key: "inspect" }),
    );
    expect(restored.blocks[1]).toMatchObject({
      assetId: "test-north",
      minutes: 14,
    });
    expect(restored.groups[0].shared!.bindings).toEqual([]);
  });
  it("prevents removing used parameters and ports, even if the first use has no override", () => {
    const { site, definition, workflows } = fixture();
    const second = workflows[1];
    second.graph = ok(
      bindStep(second.graph, second.graph.groups[0], definition, {
        key: "inspect",
        minutes: 11,
      }),
    );
    const original = structuredClone(site);
    expect(updateShared(site, { ...definition, parameters: [] })).toMatch(
      /B · Check.*Reset/,
    );
    expect(updateShared(site, { ...definition, ports: [] })).toMatch(
      /control input/,
    );
    expect(
      updateShared(site, {
        ...definition,
        ports: definition.ports!.slice(0, 1),
      }),
    ).toMatch(/information output/);
    expect(site).toEqual(original);
  });
  it("rejects private, misdirected and mistyped connections", () => {
    const { definition, workflows } = fixture();
    const { graph } = workflows[0];
    const defs = [definition];
    expect(validLinks(graph, defs)).toBe(true);
    graph.edges.at(-1)!.kind = "control";
    expect(linkIssue(graph, defs)).toMatch(/control output/);
    graph.edges.at(-1)!.kind = "information";
    graph.edges.at(-1)!.from = graph.blocks[1].id;
    expect(linkIssue(graph, defs)).toMatch(/Check.*information output/);
    graph.edges.at(-1)!.from = graph.blocks[0].id;
    expect(validLinks(graph, defs)).toBe(false);
  });
  it("addresses a decision output by its branch and rejects bypasses", () => {
    const port: ModulePort = {
      key: "choice",
      direction: "out",
      kind: "control",
      when: "yes",
      name: "Proceed",
    };
    const def: ProcessComponent = {
      id: "decide",
      name: "Rule",
      ports: [port],
      graph: {
        ...empty,
        blocks: [
          {
            id: "choice",
            name: "Decision",
            kind: "decision",
            condition: "suspect",
          },
        ],
      },
    };
    const { graph } = ok(insertShared(empty, def));
    graph.blocks.push({ id: "continue", kind: "event", name: "Next" });
    graph.edges.push({ from: graph.blocks[0].id, to: "continue", when: "yes" });
    expect(validLinks(graph, [def])).toBe(true);
    graph.edges[0].when = "no";
    expect(validLinks(graph, [def])).toBe(false);
    expect(
      validInterface({ ...def, ports: [{ ...port, when: "invalid" }] }),
    ).toBe(false);
    expect(
      validInterface({ ...def, ports: [{ ...port, kind: "material" }] }),
    ).toBe(false);
  });
  it("validates unused definitions, local data and resource references on import", () => {
    const { site, definition, workflows } = fixture();
    const p = definition.ports![0];
    for (const bad of [
      { ports: [p, p] },
      { ports: [{ ...p, key: "missing" }] },
      { ports: [null] },
      { parameters: [{ key: "inspect", field: "from" }] },
      { parameters: [null] },
      { visit: "private" },
    ]) {
      const raw = {
        ...site,
        workflows: [],
        processComponents: [{ ...definition, ...bad }],
      };
      expect(() => parseProject(JSON.stringify(raw))).toThrow(
        /Shared process definition/,
      );
    }
    const a = workflows[0];
    a.graph = ok(
      bindStep(a.graph, a.graph.groups[0], definition, {
        key: "inspect",
        assetId: "missing",
      }),
    );
    expect(() => parseProject(JSON.stringify(site))).toThrow(/Function blocks/);
    a.graph = ok(
      bindStep(a.graph, a.graph.groups[0], definition, {
        key: "inspect",
        minutes: 7,
      }),
    );
    definition.parameters = [];
    expect(() => parseProject(JSON.stringify(site))).toThrow(/Function blocks/);
  });
  it("accepts only selected parameters and respects timing rules", () => {
    const { definition, workflows } = fixture();
    const { graph } = workflows[0];
    expect(
      bindStep(graph, graph.groups[0], definition, {
        key: "arrival",
        minutes: 5,
      }),
    ).toMatch(/local setting/);
    definition.graph.blocks[1].maxMinutes = 12;
    for (const minutes of [13, 0.1, -1, NaN]) {
      expect(
        bindStep(graph, graph.groups[0], definition, {
          key: "inspect",
          minutes,
        }),
      ).toMatch(/duration/);
    }
    definition.graph.blocks[1].times = [{ people: 1, minutes: 20 }];
    expect(validInterface(definition)).toBe(false);
  });
  it("labels a local duration as a minimum, keeps the maximum central and guards a smaller limit", () => {
    const { site, definition, workflows } = fixture();
    const step = definition.graph.blocks[1];
    expect(fieldLabel("minutes", step)).toBe("Duration (min)");
    step.maxMinutes = 18;
    expect(fieldLabel("minutes", step)).toBe(
      "Minimum duration (min) · Maximum 18 min",
    );
    for (const w of workflows) w.graph.blocks[1].maxMinutes = 18;
    const first = workflows[0];
    first.graph = ok(
      bindStep(first.graph, first.graph.groups[0], definition, {
        key: "inspect",
        minutes: 18,
      }),
    );
    expect(first.graph.blocks[1]).toMatchObject({
      minutes: 18,
      maxMinutes: 18,
    });
    expect(simulateProcess(site, first.graph).duration).toBe(18);
    const changed = structuredClone(definition);
    changed.graph.blocks[1].maxMinutes = 15;
    expect(updateShared(site, changed)).toMatch(
      /minimum duration between 0 and 15/,
    );
    expect(step.maxMinutes).toBe(18);
    changed.graph.blocks[1].maxMinutes = 7;
    expect(validInterface(changed)).toBe(false);
  });
  it("preserves legacy transport overrides and permits an explicit pickup", () => {
    const def = receivingExample(weekExample());
    const b = def.graph.blocks.find((block) => block.kind === "transport")!;
    expect(parameterFields(def, b)).toEqual(["materialId", "to"]);
    const { graph } = ok(insertShared(empty, def));
    expect(
      bindStep(graph, graph.groups[0], def, { key: b.id, from: "somewhere" }),
    ).toMatch(/local setting/);
    def.parameters = [{ key: b.id, field: "from" }];
    expect(
      bindStep(graph, graph.groups[0], def, { key: b.id, from: b.to }),
    ).toMatch(/different/);
    const changed = ok(
      bindStep(graph, graph.groups[0], def, { key: b.id, from: "new-pickup" }),
    );
    expect(changed.blocks.find((step) => step.kind === "transport")?.from).toBe(
      "new-pickup",
    );
  });
  it("never reuses a receiving run across two incompatible instance settings", () => {
    const site = weekExample();
    const routeId = weekRoutes(site).routes[0].id;
    const def = receivingExample(site);
    def.parameters = [{ key: "check", field: "minutes" }];
    site.processComponents = [def];
    site.workflows = [];
    const orders = ["a", "b"].map((id) => {
      const { graph, root } = ok(insertShared(empty, def));
      const releaseId = graph.groups[0].shared!.members.find(
        (m) => m.key === "store",
      )!.id;
      site.workflows!.push({ id, name: id, graph });
      return {
        id,
        routeId,
        batches: 1,
        priority: 1,
        release: 0,
        due: WEEK,
        process: {
          stage: "receiving" as const,
          modelId: id,
          groupId: root,
          releaseId,
          deliveryId: "lot-X",
        },
      };
    });
    const plan = { campaign: 1, orders, commitments: [] };
    expect(processIssues(site, plan)).toEqual([]);
    const later = site.workflows[1];
    later.graph = ok(
      bindStep(later.graph, later.graph.groups[0], def, {
        key: "check",
        minutes: 31,
      }),
    );
    expect(processIssues(site, plan).join(" ")).toContain("lot-X");
  });
});
