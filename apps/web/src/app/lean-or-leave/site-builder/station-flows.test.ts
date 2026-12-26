import { describe, expect, it } from "vitest";
import { flowBlock } from "./process-library";
import { startProduct } from "./product-starter";
import { stations, stationKey } from "./station-flows";
import { weekRoutes } from "./week-routes";
import { productionModel } from "./werk-process";
import { werkSite } from "./werk-v7";

function comet() {
  const site = werkSite();
  const route = weekRoutes(site).routes.find(
    (r) => r.upper.product.id === "h1-a-c",
  )!;
  const product = route.upper.product;
  return { site, product, route, model: productionModel(site, route) };
}

describe("Station handovers", () => {
  it("counts each Comet lab connection once and leaves the product plan editable", () => {
    const { site, product, model } = comet();
    const lens = stations(site, product, model, "asset:lab");
    expect(lens.counts.get("asset:lab")).toBe(22);
    expect(lens.items.some(({ flow }) => flow.name === "Stage resin")).toBe(
      true,
    );
    expect(
      lens.items.some(
        ({ flow }) => "blockId" in flow && flow.blockId === "feed",
      ),
    ).toBe(false);
  });

  it("keeps explicitly added model copies even on the same lane as a plan", () => {
    const { site, product, model } = comet();
    const plan = product.flows!.find((f) => f.name === "Stage resin")!;
    const transfer = flowBlock(plan);
    const sample = {
      ...model.blocks.find((b) => b.id === "resinQcMove")!,
      id: "extra",
      minutes: 7,
    };
    model.blocks.push(transfer, sample);
    const lens = stations(site, product, model);
    expect(lens.counts.get("asset:lab")).toBe(23);
    expect(
      lens.items.some(
        ({ flow }) => "blockId" in flow && flow.blockId === transfer.id,
      ),
    ).toBe(true);
    expect(
      lens.items.some(
        ({ flow }) =>
          "blockId" in flow && flow.blockId === "extra" && flow.minutes === 7,
      ),
    ).toBe(true);
    expect(product.flows).toContain(plan);
  });

  it("follows a new receipt from a local dock through testing to a QA role", () => {
    const { site, product, route } = comet();
    const result = startProduct(site, "Apollo", {
      kind: "prepreg",
      productId: product.id,
      routeId: route.id,
    });
    if (typeof result === "string") throw new Error(result);
    const model = result.site.workflows!.find(
      (w) => w.id === result.modelId,
    )!.graph;
    const created = result.site.products.find(
      (p) => p.id === result.productId,
    )!;
    const lens = stations(result.site, created, model);
    const request = lens.items.find(
      ({ flow }) => flow.id === "inspection0Notice",
    )!.flow;
    expect(request).toMatchObject({
      kind: "information",
      name: "Request lab test",
      blockId: "inspection0Notice",
    });
    expect(lens.label(request.from)).toBe("Receiving dock");
    expect(lens.kind(request.from)).toBe("Model resource");
    expect(lens.label(request.to)).toBe("Test lab");
    const report = lens.items.find(
      ({ flow }) => flow.id === "inspection0Report",
    )!.flow;
    expect(stationKey(report.from)).toBe("asset:lab");
    expect(stationKey(report.to)).toBe("role:qa");
    expect(lens.kind(report.to)).toBe("Role");
    expect(
      lens.items.some(
        ({ flow }) => flow.id === "putAway" && flow.kind === "material",
      ),
    ).toBe(true);
  });

  it("distinguishes model resources from roles and excludes unfinished messages", () => {
    const { site, product, model } = comet();
    model.resources!.push({ id: "desk", name: "Planning", capacity: 1 });
    model.blocks.push(
      {
        id: "status",
        kind: "message",
        name: "Status",
        from: "desk",
        to: "Planning",
      },
      { id: "draft", kind: "message", name: "New message", from: "lab" },
    );
    const lens = stations(site, product, model);
    expect(lens.counts.get("resource:desk")).toBe(1);
    expect(lens.counts.get("role:planning")).toBe(1);
    expect(lens.items.some(({ flow }) => flow.id === "draft")).toBe(false);
  });
});
