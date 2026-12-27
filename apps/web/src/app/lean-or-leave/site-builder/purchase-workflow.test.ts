import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { materialFlow } from "./material-flow";
import { processCoverage } from "./process-coverage";
import { simulateProcess, type ProcessBlock } from "./process-v7";
import { purchasePath } from "./purchase-workflow";
import { simulateWeek } from "./week-engine";
import { inspectProcess } from "./week-process";

function example() {
  const { site, plan, options } = baselineV7Study();
  const graph = materialFlow(site, site.products[0]);
  const stock = graph.blocks.find((b) => b.flowRole === "inventory")!;
  stock.materialId = "base";
  stock.to = "stock";
  site.materials!.find((m) => m.id === "base")!.deliveryLeadDays = 0;
  plan.orders = [{ ...plan.orders[0], batches: 1 }];
  const lab = graph.blocks.find((b) => b.outcomes)!;
  lab.minutes = lab.maxMinutes = 30;
  lab.outcomes!.forEach((r, i) => (r.probability = i ? 0 : 100));
  site.workflows!.push({ id: "goods", name: "Material flow", graph });
  const binding = {
    stage: "receiving" as const,
    modelId: "goods",
    groupId: "receiving",
    releaseId: "",
  };
  const exit = inspectProcess(site, binding).exits.find((e) => !e.hold)!;
  site.inventory = [
    {
      ...binding,
      releaseId: exit.id,
      inventoryId: stock.id,
      materialId: "base",
      locationId: "stock",
      opening: 0,
    },
  ];
  const trigger = graph.edges.find(
    (e) => e.from === "open" && e.when === "no",
  )!;
  const trial = () => simulateProcess(site, graph);
  const week = () => simulateWeek(site, plan, options);
  return { graph, trigger, site, plan, trial, week };
}

function withReview() {
  const test = example();
  const { graph, trigger } = test;
  trigger.to = "review";
  const review: ProcessBlock = {
    id: "review",
    name: "Review offer",
    kind: "activity",
    people: 1,
    minutes: 40,
    outcomes: [
      { id: "accept", name: "Accepted", probability: 100 },
      { id: "decline", name: "Declined", probability: 0 },
    ],
  };
  const hold: ProcessBlock = {
    id: "deny",
    kind: "message",
    name: "Do not buy",
    hold: true,
  };
  graph.blocks.push(
    review,
    { id: "decision", kind: "decision", name: "Offer approved?" },
    hold,
  );
  graph.edges.push(
    { from: "review", to: "decision", kind: "information" },
    { from: "decision", to: "purchase", when: "accept", kind: "control" },
    { from: "decision", to: "deny", when: "decline", kind: "control" },
  );
  return { ...test, review, hold };
}

describe("Editable purchasing decisions", () => {
  it("uses the chosen output in both clocks, also after reversing the approved route", () => {
    const { graph, trial, week, site, hold, plan } = withReview();
    expect(processCoverage(site, graph, "goods", hold, plan)).toMatchObject({
      label: "Linked to week",
      hint: expect.stringContaining("New purchases only"),
    });
    const direct = trial();
    expect(direct.issues).toEqual([]);
    expect(direct.steps.find((s) => s.blockId === "issue")?.end).toBe(105);
    const first = week();
    expect(first.issues).toEqual([]);
    expect(first.lots[0].stockUses![0].issuedAt).toBe(105);
    expect(first.inventory![0].approval?.result.ownerMinutes).toEqual({
      Purchasing: 40,
    });

    for (const e of graph.edges.filter((e) => e.from === "decision"))
      e.to = e.to === "purchase" ? "deny" : "purchase";
    const declined = trial();
    expect(declined.issues).toEqual([]);
    expect(declined.steps.find((s) => s.blockId === "deny")?.state).toBe(
      "done",
    );
    for (const id of ["purchase", "receipt", "issue"])
      expect(declined.steps.find((s) => s.blockId === id)?.state).toBe(
        "skipped",
      );
    const result = week();
    expect(result.issues).toEqual([]);
    expect(result.inventory![0]).toMatchObject({
      status: "held",
      issued: 0,
      approval: { released: false },
    });
    expect(result.inventory![0].inspection).toBeUndefined();
    expect(result.lots[0].start).toBeUndefined();
    expect(result.events.some((e) => e.blockId === "receipt")).toBe(false);
  });

  it("accounts for the entry handover and waits for both parallel approvals before deciding", () => {
    const { graph, trigger, trial, week, site } = withReview();
    Object.assign(trigger, {
      to: "split",
      minutes: 5,
      people: 1,
      owner: "Planning",
    });
    graph.blocks.push(
      { id: "split", name: "Ask both departments", kind: "split" },
      {
        id: "price",
        name: "Check price",
        kind: "activity",
        minutes: 20,
        people: 1,
      },
      {
        id: "quality",
        name: "Check certificate",
        kind: "activity",
        minutes: 30,
        people: 1,
        owner: "Quality",
      },
      { id: "join", name: "All replies received", kind: "join" },
    );
    graph.edges.push(
      { from: "split", to: "price" },
      { from: "split", to: "quality" },
      { from: "price", to: "join" },
      { from: "quality", to: "join" },
      { from: "join", to: "review" },
    );
    const direct = trial();
    expect(direct.issues).toEqual([]);
    expect(direct.steps.find((s) => s.blockId === "issue")?.end).toBe(140);
    const result = week();
    expect(result.issues).toEqual([]);
    expect(result.lots[0].stockUses![0].issuedAt).toBe(140);
    const approval = result.inventory![0].approval!;
    expect(approval.result.ownerMinutes).toEqual({
      Planning: 5,
      Purchasing: 60,
      Quality: 30,
    });
    expect(
      approval.result.steps.find((s) => s.blockId === "review")?.start,
    ).toBe(35);

    site.inventory![0].confirmed = [{ id: "PO-15", quantity: 300, arrival: 0 }];
    expect(trial().steps.find((s) => s.blockId === "review")?.state).toBe(
      "skipped",
    );
    expect(week().inventory![0].approval).toBeUndefined();
  });

  it("respects the same retry limit before a purchase and never receives a refused order", () => {
    const { graph, trial, week, review } = withReview();
    review.outcomes![0].probability = 0;
    review.outcomes!.push({
      id: "retry",
      name: "Clarify details",
      probability: 100,
    });
    graph.edges.push({
      from: "decision",
      to: "review",
      when: "retry",
      retryLimit: 1,
    });
    const direct = trial();
    expect(direct.issues.join()).toContain("Retry limit reached");
    const result = week();
    expect(result.issues).toEqual([]);
    const [order] = result.inventory!;
    expect(order.approval?.result.issues.join()).toContain(
      "Retry limit reached",
    );
    expect(order.status).toBe("held");
    expect(order.inspection).toBeUndefined();
    expect(order.issued).toBe(0);
    expect(order.approval?.result.duration).toBe(80);
  });

  it("rejects a disconnected input, parallel hold, accidental dead end, or bypass", () => {
    const { graph, trial, week, hold, trigger } = withReview();
    function check(message: string) {
      expect(trial().issues.join()).toContain(message);
      const result = week();
      expect(result.issues.join()).toContain(message);
      expect(result.lots).toEqual([]);
    }
    graph.edges.push({ from: "order", to: "purchase" });
    check("Connect Order planned");
    graph.edges.pop();
    graph.blocks.push({
      id: "external",
      kind: "event",
      name: "Unlinked request",
    });
    graph.edges.push({ from: "external", to: "review" });
    check("Connect every approval input");
    graph.edges.pop();
    graph.blocks.pop();
    graph.edges.push({ from: "review", to: "deny" });
    check("Join parallel approvals");
    graph.edges.pop();
    delete hold.hold;
    check("mark this exit as a hold");
    hold.hold = true;
    trigger.to = "deny";
    check("Connect No to Purchase order");
  });

  it("retains input order for comparisons even when block creation order differs", () => {
    const { graph, trigger, trial, week, site, plan } = example();
    trigger.to = "split";
    graph.blocks.push(
      { id: "split", name: "Read both values", kind: "split" },
      {
        id: "needed",
        kind: "activity",
        name: "Need",
        read: "demand",
        materialId: "base",
      },
      {
        id: "on-hand",
        kind: "activity",
        name: "Stock",
        read: "inventory",
        materialId: "base",
      },
      {
        id: "compare",
        kind: "decision",
        name: "Shortage?",
        predicate: { operator: "lt" },
      },
      { id: "deny", kind: "message", name: "Do not buy", hold: true },
    );
    graph.edges.push(
      { from: "split", to: "needed" },
      { from: "split", to: "on-hand" },
      { from: "on-hand", to: "compare", kind: "information" },
      { from: "needed", to: "compare", kind: "information" },
      { from: "compare", to: "purchase", when: "yes" },
      { from: "compare", to: "deny", when: "no" },
    );
    const initial = structuredClone(graph);
    const { approval, issue } = purchasePath(graph, "inventory");
    expect(issue).toBeUndefined();
    expect(
      approval!.graph.edges
        .filter((e) => e.to === "compare")
        .map((e) => e.from),
    ).toEqual(["on-hand", "needed"]);
    expect(approval!.graph.blocks.find((b) => b.read)?.owner).toBeUndefined();
    expect(graph).toEqual(initial);
    const before = trial();
    expect(before.issues).toEqual([]);
    expect(before.steps.find((s) => s.blockId === "issue")?.end).toBe(65);
    const beforeWeek = week();
    expect(beforeWeek.issues).toEqual([]);
    expect(beforeWeek.lots[0].stockUses![0].issuedAt).toBe(65);
    // Reserving just the missing 45 kg against an incoming purchase does
    // not reduce the 125 kg required by the recipe to a 45 kg demand.
    site.inventory![0].opening = 80;
    const partial = week();
    expect(partial.issues).toEqual([]);
    expect(
      partial.lots[0].stockUses!.map((use) => use.amount).sort((a, b) => a - b),
    ).toEqual([45, 80]);
    expect(
      partial.inventory!.find((row) => row.source === "purchase")?.issued,
    ).toBe(45);
    expect(trial().steps.find((s) => s.blockId === "issue")?.end).toBe(65);
    const [a, b] = graph.edges.filter((e) => e.to === "compare");
    [a.from, b.from] = [b.from, a.from];
    const swapped = trial();
    expect(swapped.issues).toEqual([]);
    expect(swapped.steps.find((s) => s.blockId === "issue")?.state).toBe(
      "skipped",
    );
    const rejected = week();
    expect(
      rejected.inventory!.find((row) => row.source === "purchase"),
    ).toMatchObject({ status: "held", issued: 0 });
    expect(rejected.inventory!.every((row) => row.issued === 0)).toBe(true);
    const unassigned: ProcessBlock = {
      id: "other",
      name: "Separate read",
      groupId: "flow",
      kind: "activity",
      read: "demand",
    };
    graph.blocks.push(unassigned);
    expect(processCoverage(site, graph, "goods", unassigned, plan).label).toBe(
      "Process test",
    );
  });
});

describe("Inventory service boundaries", () => {
  it("counts nested work and an internal handover once, and rejects an accidental external shortcut", () => {
    const { graph, trial, week } = example();
    graph.groups.push({
      id: "records",
      name: "Record keeping",
      parentId: "receiving",
    });
    const report: ProcessBlock = {
      id: "certificate",
      name: "Sign certificate",
      owner: "Quality",
      people: 1,
      kind: "activity",
      minutes: 23,
      groupId: "records",
    };
    graph.blocks.push(report);
    graph.edges.find((e) => e.to === "putaway")!.to = report.id;
    graph.edges.push({
      from: report.id,
      to: "putaway",
      kind: "information",
      minutes: 7,
      people: 1,
      owner: "Warehouse",
    });
    expect(trial().steps.find((s) => s.blockId === "issue")?.end).toBe(95);
    expect(week().lots[0].stockUses![0].issuedAt).toBe(95);
    report.groupId = "flow";
    expect(trial().issues.join()).toContain("inside");
    const result = week();
    expect(result.issues.length).toBeGreaterThan(0);
    expect(result.lots).toEqual([]);
  });

  it.each([
    ["operator", "released"],
    ["ready", "station"],
  ])(
    "refuses to drop a timed handover from %s to %s at the group boundary",
    (from, to) => {
      const { graph, trial, week } = example();
      graph.blocks.push(
        { id: "operator", kind: "event", name: "Order released" },
        { id: "station", kind: "event", name: "Station ready" },
      );
      graph.edges.push({
        from,
        to,
        kind: "information",
        owner: "Planning",
        people: 1,
        minutes: 20,
      });
      expect(trial().issues.join()).toContain("handover");
      expect(week().issues.join()).toMatch(/handover|boundary|inside/i);
      expect(week().lots).toEqual([]);
    },
  );

  it.each([
    ["receipt", "putaway"],
    ["reserve", "pick"],
    ["released", "issue"],
    ["pick", "ready"],
  ])(
    "refuses a %s → %s shortcut that bypasses an explicit prerequisite",
    (from, to) => {
      const { graph, trial, week } = example();
      graph.edges.push({ from, to, kind: "control" });
      expect(trial().issues.join()).toContain("Keep every path");
      expect(week().issues.join()).toContain("Keep every path");
    },
  );

  it("does not execute an unconnected receiving activity at time zero", () => {
    const { graph, trial, week } = example();
    graph.blocks.push({
      id: "labour",
      kind: "activity",
      minutes: 120,
      name: "Inspection",
      groupId: "receiving",
    });
    expect(trial().issues.join()).toContain("Connect this step");
    expect(week().issues.join()).toContain("Connect this step");
  });

  it("keeps picking before issue even when the path still touches both steps", () => {
    const { graph, trial, week } = example();
    graph.edges.find((e) => e.from === "released")!.to = "issue";
    graph.edges.find((e) => e.from === "issue")!.to = "pick";
    graph.edges.find((e) => e.from === "pick")!.to = "ready";
    expect(trial().issues.join()).toContain("Issue material");
    expect(week().issues.join()).toContain("Issue material");
  });
  it("refuses conflicting release and quarantine on parallel paths", () => {
    const { graph, trial, week } = example();
    graph.blocks.push({
      id: "hold",
      kind: "message",
      name: "Freeze delivery",
      hold: true,
      groupId: "receiving",
    });
    graph.edges.push({ from: "receipt", to: "hold", kind: "information" });
    expect(trial().issues.join()).toContain("release and hold");
    expect(week().issues.join()).toContain("release and hold");
  });
});
