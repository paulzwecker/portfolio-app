import { describe, expect, it } from "vitest";
import { arrivalCargo } from "./arrival-cargo";
import { arrivalModule } from "./arrival-module";
import { cargoDestinations, cargoSources } from "./cargo-stock";
import { createAsset, emptySite } from "./example";
import { addFragment, splitReservation } from "./process-library";
import { isProcessGraph, validateProcess } from "./process-v7";
import { updateShared } from "./shared-process";
import { syncStorage } from "./storage-layout";
import { inspectProcess } from "./week-process";

function fixture() {
  const initial = emptySite();
  const { materials, manifests } = arrivalCargo(initial);
  const template = arrivalModule("Receipts", manifests[1]);
  const graph = template.graph;
  const site = {
    ...initial,
    materials,
    processComponents: [template],
    workflows: [{ id: "gate", name: "Inbound", graph }],
  };
  const action = (id: string) => graph.blocks.find((b) => b.id === id)!;
  return {
    site,
    template,
    graph,
    store: action("putaway"),
    source: action("unload"),
    test: action("lab"),
  };
}
describe("Manifest references and storage constraints", () => {
  it("validates the upstream source and blocks broken references on copy and publication", () => {
    const { site, graph, source, store } = fixture();
    expect(validateProcess(site, graph)).toEqual([]);
    expect(cargoSources(graph, store)).toEqual([source]);
    expect(splitReservation(graph, new Set([store.id]))).toContain(
      "cargo manifest",
    );
    const orphan = { ...graph, blocks: [store] };
    expect(addFragment(graph, orphan)).toBeUndefined();
    expect(
      isProcessGraph({
        ...orphan,
        blocks: [{ ...store, cargoAction: "publish" }],
      }),
    ).toBe(false);
    expect(
      isProcessGraph({
        ...orphan,
        blocks: [{ ...store, cargoSource: { id: "unload" } }],
      }),
    ).toBe(false);
    store.cargoSource = "lab";
    expect(validateProcess(site, graph)).toContainEqual(
      expect.stringContaining("upstream"),
    );
    store.cargoSource = source.id;
    graph.edges = graph.edges.filter((e) => e.to !== store.id);
    expect(cargoSources(graph, store)).toEqual([]);
    expect(validateProcess(site, graph)).toContainEqual(
      expect.stringContaining("upstream"),
    );
  });
  it("prevents a hidden default from breaking a new linked use", () => {
    const { site, template, store, test, graph } = fixture();
    store.to = store.assetId;
    expect(updateShared({ ...site, workflows: [] }, template)).toContain(
      "handling resource",
    );
    store.to = "missing";
    expect(validateProcess(site, graph)).toContainEqual(
      expect.stringContaining("Choose storage"),
    );
    test.outcomes![0].id = "unknown";
    expect(validateProcess(site, graph)).toContainEqual(
      expect.stringContaining("rejected"),
    );
    test.outcomes = undefined;
    test.minutes = 0;
    expect(validateProcess(site, graph)).toContainEqual(
      expect.stringContaining("timed activity"),
    );
  });
  it("excludes a rack at the wrong temperature and never schedules a second balance over the existing one", () => {
    const { site, source, graph, store } = fixture();
    const room = createAsset("room", [], "room");
    room.storage = { temperatureC: 20 };
    const rack = createAsset("rack", [], "rack");
    rack.storage = {
      parentId: "room",
      layout: { bays: 1, levels: 1, slots: 1 },
    };
    site.assets = [room, rack];
    const place = syncStorage(site);
    const options = () =>
      cargoDestinations(place, graph, source.cargo!).map((a) => a.id);
    expect(options()).toEqual(expect.arrayContaining(["room", "rack"]));
    place.materials!.find(
      (m) => m.id === source.cargo![0].materialId,
    )!.maxTemperatureC = 4;
    expect(options()).not.toContain("room");
    expect(options()).not.toContain("rack");
    const material = place.materials!.find(
      (m) => m.id === source.cargo![0].materialId,
    )!;
    delete material.maxTemperatureC;
    for (const [to, locationId] of [
      ["room", "rack"],
      ["rack", "room"],
      ["rack", "rack"],
    ]) {
      store.to = to;
      const order = {
        stage: "delivery" as const,
        modelId: "gate",
        releaseId: "",
      };
      const inventory = [
        {
          materialId: material.id,
          locationId,
          modelId: "other",
          groupId: "in",
          releaseId: "out",
          opening: 1000,
        },
      ];
      expect(
        inspectProcess(
          { ...place, workflows: site.workflows, inventory },
          order,
        ).issues,
      ).toContainEqual(expect.stringContaining("managed inventory"));
    }
  });
});
