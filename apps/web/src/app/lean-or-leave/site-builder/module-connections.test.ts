import { describe, it, expect } from "vitest";
import { arrivalModule } from "./arrival-module";
import { portTargets, wirePort } from "./module-connections";
import { emptySite } from "./example";
import { insertShared, validLinks } from "./shared-process";
import type { ProcessGraph } from "./process-v7";

function ok<T>(value: T | string) {
  if (typeof value === "string") throw Error(value);
  return value;
}
function fixture() {
  const initial: ProcessGraph = {
    groups: [],
    edges: [],
    blocks: [
      { id: "start", kind: "event", name: "Scheduled" },
      { id: "end", kind: "event", name: "Received" },
    ],
  };
  const entry = arrivalModule();
  const next = arrivalModule("Security");
  next.ports![0].kind = "information";
  const a = ok(insertShared(initial, entry));
  const b = ok(insertShared(a.graph, next));
  const site = { ...emptySite(), processComponents: [entry, next] };
  return {
    graph: b.graph,
    site,
    root: b.graph.groups.find((g) => g.id === a.root)!,
    other: b.graph.groups.find((g) => g.id === b.root)!,
    input: entry.ports![0],
    output: entry.ports![1],
    incoming: next.ports![0],
  };
}
describe("Wiring named ports", () => {
  it("selects outside steps, preserves the type and refuses duplicate edges and cycles", () => {
    const { site, graph, root, input, output } = fixture();
    const target = portTargets(site, graph, root, input).find(
      (t) => t.id === "start",
    )!;
    const linked = ok(wirePort(site, graph, root, input, target));
    expect(linked.edges.at(-1)).toMatchObject({
      from: "start",
      kind: "control",
    });
    expect(typeof wirePort(site, linked, root, input, target)).toBe("string");
    expect(typeof wirePort(site, linked, root, output, target)).toBe("string");
    const connected = ok(
      wirePort(site, linked, root, output, { id: "end", name: "Received" }),
    );
    expect(connected.edges.at(-1)).toMatchObject({
      to: "end",
      kind: "information",
    });
    expect(validLinks(connected, site.processComponents)).toBe(true);
    expect(graph.edges).toHaveLength(connected.edges.length - 2);
  });
  it("shows compatible named endpoints of another use and hides its internal steps", () => {
    const { site, graph, root, other, input, output, incoming } = fixture();
    const targets = portTargets(site, graph, root, output);
    const id = other.shared!.members.find((m) => m.key === "papers")!.id;
    expect(targets.map((t) => t.id)).toEqual(["start", "end", id]);
    expect(targets.at(-1)?.name).toContain("Truck 2 › Vehicle arrived");
    expect(portTargets(site, graph, root, input).map((t) => t.id)).toEqual([
      "start",
      "end",
    ]);
    const connected = ok(wirePort(site, graph, root, output, targets.at(-1)!));
    expect(validLinks(connected, site.processComponents)).toBe(true);
    expect(
      portTargets(site, connected, other, incoming).some(
        (t) => t.id === connected.edges.at(-1)?.from,
      ),
    ).toBe(false);
  });
});
