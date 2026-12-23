import { describe, it, expect } from "vitest";
import { exampleSite } from "./example";
import { streamItems, validFlow, endpointKey } from "./flows";
import { withoutAsset, type Flow } from "./model";
import { parseProject } from "./storage";
import { removeMaterial } from "./materials";
import { duplicateProduct } from "./process-helpers";

describe("product value stream", () => {
  it("supports parallel flows and feedback without introducing production cycles", () => {
    const site = exampleSite();
    const p = site.products[0];
    const loop: Flow = {
      id: "feedback",
      name: "Feedback",
      kind: "information",
      channel: "digital",
      from: { assetId: "AB1" },
      to: { assetId: "M3" },
      minutes: 0,
      people: 0,
    };
    p.flows!.push(loop);
    expect(parseProject(JSON.stringify(site))).toEqual(site);
    expect(validFlow({ ...loop, to: { assetId: "AB1" } }, site)).toBe(false);
    expect(validFlow({ ...loop, to: { assetId: "prod" } }, site)).toBe(false);
    expect(validFlow({ ...loop, to: { role: "   " } }, site)).toBe(false);
    expect(validFlow({ ...loop, minutes: -2 }, site)).toBe(false);
    expect(validFlow({ ...loop, people: 1.5 }, site)).toBe(false);
    expect(
      validFlow(
        { ...loop, from: { role: " Lab " }, to: { role: "lab" } },
        site,
      ),
    ).toBe(false);
    expect(endpointKey({ role: "M3" })).not.toBe(
      endpointKey({ assetId: "M3" }),
    );
    p.flows!.push(loop);
    expect(() => parseProject(JSON.stringify(site))).toThrow(/Value stream/);
  });
  it("renders current sample settings without persisting duplicate values", () => {
    const site = exampleSite(),
      p = site.products[0];
    const projected = () => streamItems(p, site).filter((x) => x.sampleStepId);
    expect(projected()).toHaveLength(9);
    p.steps[0].sample!.notification = 7;
    expect(projected().filter((x) => x.flow.minutes === 7)).toHaveLength(3);
    const remainder = withoutAsset(site, "lab");
    expect(
      streamItems(remainder.products[0], remainder).some((x) => x.sampleStepId),
    ).toBe(false);
    expect(remainder.products[0].flows).toEqual(p.flows);
  });
  it("copies flows per product and protects the last linked catalog item", () => {
    const site = exampleSite(),
      p = site.products[0];
    const copy = duplicateProduct(site, p, "Alternative");
    expect(copy.products.at(-1)?.flows?.[0].id).not.toBe(p.flows![0].id);
    expect(removeMaterial(site, "slit")).toBe(site);
    const free = withoutAsset(site, "ship");
    expect(
      removeMaterial(free, "slit").materials?.some((m) => m.id === "slit"),
    ).toBe(false);
    p.flows!.push({
      id: "bad",
      name: "Fehler",
      kind: "material",
      method: "kanban",
      materialId: "unknown",
      from: { role: "Fahrer" },
      to: { assetId: "AB1" },
    });
    expect(() => parseProject(JSON.stringify(site))).toThrow(
      /Material or information flow/,
    );
  });
});
