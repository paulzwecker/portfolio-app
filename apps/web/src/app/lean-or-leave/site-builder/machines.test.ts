import { describe, expect, it } from "vitest";
import { createAsset, emptySite, exampleSite } from "./example";
import { contained } from "./geometry";
import { assignQualification, positionMachine } from "./machines";
import { copyRecipe } from "./recipes";

describe("machine editor", () => {
  it("finds space inside a hall without covering an existing footprint", () => {
    const site = exampleSite();
    const placed = positionMachine(site, createAsset("mixer", site.assets))!;
    expect(
      site.assets.some((a) => a.kind === "hall" && contained(placed, a)),
    ).toBe(true);
    for (const a of site.assets.filter((a) => a.kind !== "hall")) {
      expect(
        placed.x + placed.width <= a.x ||
          placed.y + placed.height <= a.y ||
          a.x + a.width <= placed.x ||
          a.y + a.height <= placed.y,
      ).toBe(true);
    }
  });
  it("accepts an exact fit but never overlaps or silently shrinks a machine", () => {
    const first = createAsset("film", []),
      next = createAsset("film", [first]);
    const site = {
      ...emptySite(),
      width: first.width * 2,
      height: first.height,
      assets: [first],
    };
    expect(positionMachine(site, next)).toMatchObject({
      x: first.width,
      y: 0,
      width: first.width,
    });
    expect(
      positionMachine({ ...site, width: site.width - 1 }, next),
    ).toBeUndefined();
  });
  it("retracts only the affected recipe and route approvals and never reauthorizes deliveries implicitly", () => {
    const site = exampleSite();
    const mixer = site.assets.find((a) => a.id === "M3")!;
    mixer.recipes = site.products.map((p) =>
      copyRecipe(mixer, p.id, p.steps[0]),
    );
    const edited = assignQualification(
      site,
      "M3",
      "a",
      "resin",
      "machines",
      false,
    );
    expect(edited.products[0].steps[0].machines).not.toContain("M3");
    expect(edited.products[1]).toEqual(site.products[1]);
    expect(edited.assets.find((a) => a.id === "M3")!.recipes).toEqual(
      mixer.recipes.slice(1),
    );
    expect(mixer.recipes).toHaveLength(2);
    const restored = assignQualification(
      edited,
      "M3",
      "a",
      "resin",
      "machines",
      true,
    );
    expect(restored.products[0].steps[0].machines).toContain("M3");
    for (const link of restored.products[0].links)
      expect(link.pairs.flat()).not.toContain("M3");
  });
  it("keeps rework independent and prohibits rework at or after mixing", () => {
    const site = exampleSite();
    expect(assignQualification(site, "U2", "a", "resin", "rework", true)).toBe(
      site,
    );
    expect(assignQualification(site, "M1", "a", "upper", "rework", true)).toBe(
      site,
    );
    expect(
      assignQualification(site, "U2", "a", "upper", "machines", true),
    ).toBe(site);
    const next = assignQualification(site, "U2", "a", "upper", "rework", true);
    expect(next.products[0].steps[1].rework).toContain("U2");
    expect(next.products[0].steps[1].machines).toEqual(
      site.products[0].steps[1].machines,
    );
  });
});
