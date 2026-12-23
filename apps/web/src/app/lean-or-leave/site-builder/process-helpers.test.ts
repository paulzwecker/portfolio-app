import { it, expect } from "vitest";
import {
  assignMachines,
  connect,
  copyProduct,
  layout,
  mixerProjection,
} from "./process-helpers";
import { exampleSite } from "./example";
import type { Product, Step } from "./model";

function step(id: string, machines: string[]): Step {
  return {
    id,
    name: id,
    kind: "film",
    machines,
    inputs: [],
    phases: [],
    rework: [],
  };
}

const product: Product = {
  name: "A",
  id: "a",
  steps: [
    step("a", ["m"]),
    step("b", ["x", "y"]),
    step("c", ["z"]),
    step("d", ["t"]),
  ],
  links: [
    {
      from: "a",
      to: "b",
      pairs: [
        ["m", "x"],
        ["m", "y"],
      ],
    },
    { from: "b", to: "d", pairs: [["y", "t"]] },
    { from: "a", to: "c", pairs: [["m", "z"]] },
    { from: "c", to: "d", pairs: [["z", "t"]] },
  ],
};

it("removes both incoming and outgoing permissions for a deselected machine without granting new ones", () => {
  const changed = assignMachines(product, product.steps[1], ["x", "new"]);
  expect(changed.links[0].pairs).toEqual([["m", "x"]]);
  expect(changed.links[1].pairs).toEqual([]);
  expect(changed.links.slice(2)).toEqual(product.links.slice(2));
  expect(product.links[1].pairs).toEqual([["y", "t"]]);
});
it("blocks cycles and duplicate links; a new route starts without permissions", () => {
  expect(connect(product, "d", "a")).toMatch(/create a loop/);
  expect(connect(product, "b", "b")).toMatch(/different operation/);
  expect(connect(product, "a", "b")).toMatch(/already exists/);
  expect(connect(product, "b", "c")).toMatchObject({
    links: [...product.links, { from: "b", to: "c", pairs: [] }],
  });
});
it("puts a joining step after both predecessors, retaining manual placements on desktop", () => {
  const moved = {
    ...product,
    steps: product.steps.map((s) =>
      s.id === "b" ? { ...s, position: { x: 52, y: 78 } } : s,
    ),
  };
  expect(layout(moved, false).points.get("b")).toEqual({ x: 52, y: 78 });
  const { points } = layout(moved, true);
  expect(points.get("b")!.y).toBe(points.get("c")!.y);
  expect(points.get("d")!.y).toBeGreaterThan(points.get("b")!.y);
});
it("copies a product with independent step identities and the same machine references", () => {
  const cloned = copyProduct(product, "B");
  expect(cloned.id).not.toBe(product.id);
  expect(cloned.links[0]).toEqual({
    from: cloned.steps[0].id,
    to: cloned.steps[1].id,
    pairs: product.links[0].pairs,
  });
  expect(cloned.steps[0].id).not.toBe(product.steps[0].id);
  cloned.steps[0].machines.length = 0;
  expect(product.steps[0].machines).toEqual(["m"]);
});

it("scales every material by each authorised mixer's capacity without changing the product", () => {
  const site = exampleSite();
  const recipe = site.products[0].steps[0];
  const before = structuredClone(recipe);
  const result = mixerProjection(recipe, site.assets)!;
  expect(result.baseline).toEqual(500);
  expect(result.mixers[0].amounts).toEqual([202.5, 40, 7.5]);
  for (const mixer of result.mixers) {
    expect(mixer.amounts.reduce((sum, amount) => sum + amount, 0)).toBeCloseTo(
      mixer.capacity,
    );
  }
  expect(recipe).toEqual(before);
  expect(
    mixerProjection(site.products[1].steps[0], site.assets)?.mixers.map(
      (m) => m.id,
    ),
  ).toEqual(["M2", "M3"]);
});
it("never scales non-mixers or missing, invalid or mixed-unit inputs", () => {
  const site = exampleSite();
  const [recipe, film] = site.products[0].steps;
  expect(
    mixerProjection({ ...film, inputs: recipe.inputs }, site.assets),
  ).toBeNull();
  expect(mixerProjection({ ...recipe, inputs: [] }, site.assets)).toBeNull();
  for (const patch of [
    { unit: "l" },
    { amount: 0 },
    { amount: -1 },
    { amount: Infinity },
  ]) {
    const inputs = [recipe.inputs[0], { ...recipe.inputs[1], ...patch }];
    expect(mixerProjection({ ...recipe, inputs }, site.assets)).toBeNull();
  }
});
