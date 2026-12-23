import { describe, expect, it } from "vitest";
import { exampleSite } from "./example";
import { type Flow, withoutAsset } from "./model";
import { copyProduct } from "./process-helpers";
import { copyRecipe } from "./recipes";
import { parseProject } from "./storage";
import { weekExample, weekRoutes } from "./week-routes";

describe("executable film pairs through slitting", () => {
  it.each(["Harz", "Resin"])(
    "preserves the changeover keys of legacy routes labelled %s",
    (prefix) => {
      const site = weekExample();
      for (const material of site.materials!) {
        if (material.id === "h1" || material.id === "h2") {
          delete material.resinSystem;
          material.name = prefix + " " + material.id.toUpperCase();
        }
      }
      const { routes } = weekRoutes(site);
      expect(routes.map((r) => r.resin)).toEqual(["H1", "H1", "H1", "H2"]);
    },
  );

  it("round-trips the week and retains product restrictions, common resources and pack sizes", () => {
    const s = weekExample();
    const saved = JSON.stringify(s);
    expect(parseProject(saved)).toEqual(s);
    const { routes, issues } = weekRoutes(s);
    expect(issues).toEqual([]);
    expect(
      routes.map((r) => [
        r.resin,
        r.upper.mixer.id,
        r.upper.film.id,
        r.tape.id,
        r.slitter.id,
      ]),
    ).toEqual([
      ["H1", "M3", "F1", "T1", "S1"],
      ["H1", "M2", "F1", "T1", "S1"],
      ["H1", "M2", "F2", "T2", "S2"],
      ["H2", "M2", "F2", "T2", "S2"],
    ]);
    expect(new Set(routes.map((r) => r.id)).size).toBe(4);
    for (const r of routes) {
      expect(r.upper.lab).toBe(routes[0].upper.lab);
      expect(r.upper.lab!.id).toBe("lab");
      expect(r.upper.freezer).toBe(routes[0].upper.freezer);
      expect(r.upper.thaw).toBe(routes[0].upper.thaw);
      expect(r.upper.mixer).toBe(r.lower.mixer);
      expect(r.upper.film).toBe(r.lower.film);
      expect(r.upper.filmStep.id).toBe("upper");
      expect(r.lower.filmStep.id).toBe("lower");
      expect(r.rollMaterial.id).toBe("roll");
      expect(r.slitMaterial.id).toBe("slit");
      expect([r.filmMove, r.rollMove]).toEqual([60, 60]);
      for (const a of [r.upper.mixer, r.upper.film, r.tape, r.slitter])
        expect(
          a.changeovers?.some(
            (c) => c.from === "H1" && c.to === "H2" && c.people === a.crew,
          ),
        ).toBe(true);
    }
    expect(routes.map((r) => r.upper.kg)).toEqual([500, 350, 350, 350]);
    expect(routes.map((r) => r.upper.mixRecipe.packaging?.kind)).toEqual([
      undefined,
      "drums",
      "drums",
      "moulds",
    ]);
    expect(JSON.stringify(s)).toEqual(saved);
  });

  it("keeps the existing example unchanged and can resolve a copied product", () => {
    const s = exampleSite();
    const [p] = s.products;
    const clone = copyProduct(p, "Duplicate");
    s.products.push(clone);
    const result = weekRoutes(s);
    expect(result.routes.map((r) => r.upper.product.name)).toEqual([
      p.name,
      clone.name,
    ]);
    expect(result.issues.join(" ")).toContain("Boreal");
    expect(s.assets.some((a) => a.id === "AB2")).toBe(false);
  });

  it.each(["top", "bottom", "slit", "store"])(
    "rejects a missing %s movement independent of product permissions",
    (id) => {
      const site = exampleSite();
      const [p] = site.products;
      p.flows = p.flows!.filter((f) => f.id !== id);
      expect(weekRoutes(site).routes).toEqual([]);
    },
  );

  it.each(["upper", "lower", "impreg"])(
    "requires an approved %s to downstream pair",
    (id) => {
      const site = exampleSite();
      site.products[0].links.find((l) => l.from === id)!.pairs = [];
      expect(weekRoutes(site).routes).toEqual([]);
    },
  );

  it("does not mistake the same film supplied twice for both different inputs", () => {
    const site = exampleSite();
    const [p] = site.products;
    const lower = p.flows!.find((f) => f.id === "bottom") as Extract<
      Flow,
      { kind: "material" }
    >;
    lower.materialId = "upper";
    expect(weekRoutes(site).routes).toEqual([]);
  });

  it("uses the actual station recipes, their combined resin requirement and variable transport times", () => {
    const s = exampleSite();
    const [p] = s.products;
    const film = s.assets.find((a) => a.id === "F1")!;
    const tape = s.assets.find((a) => a.id === "T1")!;
    const cut = s.assets.find((a) => a.id === "S1")!;
    const top = copyRecipe(
      film,
      p.id,
      p.steps.find((x) => x.id === "upper")!,
    );
    const bottom = copyRecipe(
      film,
      p.id,
      p.steps.find((x) => x.id === "lower")!,
    );
    film.recipes = [top, bottom];
    top.inputs[0].amount = 300;
    bottom.inputs[0].amount = 201;
    expect(weekRoutes(s).routes).toEqual([]);
    bottom.inputs[0].amount = 200;
    p.flows!.find((f) => f.id === "top")!.minutes = 10;
    p.flows!.find((f) => f.id === "bottom")!.minutes = 15;
    p.flows!.find((f) => f.id === "slit")!.minutes = 30;
    tape.recipes = [
      copyRecipe(
        tape,
        p.id,
        p.steps.find((x) => x.kind === "tape")!,
      ),
    ];
    cut.recipes = [
      copyRecipe(
        cut,
        p.id,
        p.steps.find((x) => x.kind === "slitter")!,
      ),
    ];
    cut.recipes[0].inputs[0].amount = 360;
    const [r] = weekRoutes(s).routes;
    expect(r.tapeRecipe).toBe(tape.recipes[0]);
    expect(r.slitRecipe).toBe(cut.recipes[0]);
    expect(r.slitRecipe.inputs[0].amount).toBe(360);
    expect([r.upper.demand, r.lower.demand, r.filmMove, r.rollMove]).toEqual([
      300, 200, 15, 30,
    ]);
    expect(weekRoutes(withoutAsset(s, "S1")).routes).toEqual([]);
    cut.recipes[0].phases = [];
    expect(weekRoutes(s).routes).toEqual([]);
  });
});
