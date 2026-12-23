import { describe, expect, it } from "vitest";
import { batchRoutes } from "./batch-routes";
import { exampleSite } from "./example";
import { copyRecipe } from "./recipes";
import { withoutAsset, type Flow } from "./model";

function fixture() {
  const site = exampleSite(),
    product = site.products[0];
  return {
    site,
    product,
    asset: (id: string) => site.assets.find((a) => a.id === id)!,
    run: () => batchRoutes(site, product),
  };
}

describe("batch route resolution", () => {
  it("uses the directed approved material chain only and respects explicit zero minutes", () => {
    const { site, product, run } = fixture();
    const before = structuredClone(site);
    const { routes, issues } = run();
    expect(issues).toEqual([]);
    expect(routes.map((r) => r.filmStep.id)).toEqual(["upper", "lower"]);
    expect(routes[0]).toMatchObject({
      mixer: { id: "M3" },
      outbound: { id: "AB1" },
      freezer: { id: "TK" },
      thaw: { id: "RT" },
      film: { id: "F1" },
      kg: 500,
      demand: 40,
      sample: { people: 2 },
      lab: { id: "lab" },
      unload: 0,
      inbound: 60,
      outboundMinutes: 60,
      feed: 0,
    });
    expect(routes[0].id).not.toBe(routes[1].id);
    expect(run().routes).toEqual(routes);
    expect(site).toEqual(before);
    for (const f of product.flows!) f.minutes = 0;
    expect(run().routes[0]).toMatchObject({ inbound: 0, outboundMinutes: 0 });
    expect(batchRoutes(site, site.products[1]).routes).toHaveLength(0);
  });

  it("works after remapping asset IDs and names and returns alternatives for parallel edges", () => {
    const { site, product, run } = fixture();
    const freeze = product.flows!.find((f) => f.id === "freeze")!;
    product.flows!.push({
      ...structuredClone(freeze),
      id: "priority",
      minutes: 17,
    });
    for (const a of site.assets) {
      a.id = "new-" + a.id;
      a.name = "test";
      if (a.place?.machineId) a.place.machineId = "new-" + a.place.machineId;
    }
    for (const s of product.steps) {
      s.machines = s.machines.map((id) => "new-" + id);
      if (s.sample?.labId) s.sample.labId = "new-" + s.sample.labId;
    }
    for (const link of product.links)
      link.pairs = link.pairs.map(([a, b]) => ["new-" + a, "new-" + b]);
    for (const f of product.flows!)
      for (const e of [f.from, f.to])
        if ("assetId" in e) e.assetId = "new-" + e.assetId;
    const { routes } = run();
    expect(routes.map((r) => r.inbound)).toEqual([60, 60, 17, 17]);
    expect(new Set(routes.map((r) => r.id)).size).toBe(4);
  });

  it("requires the same declared material on all legs and the correct pickup assignment", () => {
    const { asset, product, run } = fixture();
    const pickup = asset("AB1").place!;
    pickup.machineId = "M2";
    expect(run().issues.join(" ")).toMatch(/AB1.*M3/);
    pickup.machineId = "M3";
    const thaw = product.flows!.find((f) => f.id === "thaw") as Extract<
      Flow,
      { kind: "material" }
    >;
    thaw.materialId = "h2";
    expect(run().routes).toHaveLength(0);
    expect(run().issues.join(" ")).toMatch(
      /Resin H1.*Freezer.*room temperature/,
    );
  });

  it("never substitutes a connected, unqualified film line", () => {
    const { product, run } = fixture();
    for (const l of product.links)
      l.pairs = l.pairs.filter(([m]) => m !== "M3");
    expect(run().routes).toHaveLength(0);
    expect(run().issues.join(" ")).toMatch(/delivery route M3 → F1/);
  });

  it("honors machine overrides including partial batches, phases and summed resin needs", () => {
    const { asset, product, run } = fixture();
    const mixer = asset("M3"),
      film = asset("F1");
    mixer.capacity = 320;
    expect(run().routes[0].kg).toBe(320);
    const [mixStep, filmStep] = product.steps;
    const mix = copyRecipe(mixer, product.id, mixStep);
    mixer.recipes = [mix];
    mix.inputs = [{ ...mix.inputs[0], amount: 200 }];
    const recipe = copyRecipe(film, product.id, filmStep);
    film.recipes = [recipe];
    recipe.inputs.push({ ...recipe.inputs[0], amount: 15 });
    expect(run().routes.map((r) => [r.kg, r.demand])).toEqual([
      [200, 55],
      [200, 40],
    ]);
    recipe.inputs[0].amount = 200;
    expect(run().routes.map((r) => r.filmStep.id)).toEqual(["lower"]);
    mix.inputs[0].amount = 0.3;
    recipe.inputs[0].amount = 0.1;
    recipe.inputs.at(-1)!.amount = 0.2;
    expect(run().routes[0]).toMatchObject({ kg: 0.3, demand: 0.3 });
    mix.inputs[0].amount = 400;
    expect(run().issues.join(" ")).toMatch(/usable capacity of M3/);
    mix.phases = [];
    expect(run().issues.join(" ")).toMatch(/phase with a positive duration/);
  });

  it("rejects absent outtime and a dangling sample lab but allows a process with no sample", () => {
    const { site, product, run } = fixture();
    const material = site.materials!.find((m) => m.id === "h1")!;
    delete material.outtime;
    expect(run().issues.join(" ")).toMatch(/outtime/);
    material.outtime = 100;
    const noLab = withoutAsset(site, "lab");
    expect(batchRoutes(noLab, noLab.products[0]).issues.join(" ")).toMatch(
      /destination lab/,
    );
    delete product.steps[0].sample;
    expect(run().routes[0].sample).toBeUndefined();
  });
});
