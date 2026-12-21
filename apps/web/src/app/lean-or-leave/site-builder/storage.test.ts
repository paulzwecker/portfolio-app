import { describe, expect, it, vi } from "vitest";
import { exampleSite, emptySite } from "./example";
import { withoutAsset } from "./model";
import { parseProject, readProject, saveProject } from "./storage";

describe("site files", () => {
  it("round-trips an empty site and the example, including shared step IDs", () => {
    for (const site of [emptySite(), exampleSite()]) {
      expect(parseProject(JSON.stringify(site))).toEqual(site);
    }
  });

  it("allows unfinished processes after removing every machine", () => {
    const site = exampleSite();
    const draft = site.assets.reduce((s, a) => withoutAsset(s, a.id), site);
    draft.products.push({
      id: "pending",
      name: "In Arbeit",
      steps: [],
      links: [],
    });
    expect(parseProject(JSON.stringify(draft))).toEqual(draft);
  });

  it("retains a valid saved file when invalid edits cannot be saved", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    expect(readProject()).toBeNull();
    const site = exampleSite();
    saveProject(site);
    expect([...storage.keys()]).toEqual(["lean-or-leave.builder.v1"]);
    expect(() => saveProject({ ...site, width: NaN })).toThrow();
    expect(readProject()).toEqual(site);
    storage.set("lean-or-leave.builder.v1", "{");
    expect(() => readProject()).toThrow(/JSON/);
  });

  it("rejects malformed or out-of-bounds maps", () => {
    const site = exampleSite();
    const asset = site.assets.find((a) => a.kind === "mixer")!;
    for (const patch of [
      { width: -1 },
      { x: site.width },
      { kind: "unknown" },
      { kind: "constructor" },
      { crew: 2.5 },
      { parts: [{ name: "Teil", hours: 0 }] },
      { ports: [{ ...asset.ports[0], offset: 105 }] },
    ]) {
      expect(() =>
        parseProject(
          JSON.stringify({
            ...site,
            assets: site.assets.map((a) =>
              a === asset ? { ...a, ...patch } : a,
            ),
          }),
        ),
      ).toThrow();
    }
    expect(() => parseProject("null")).toThrow();
    expect(() =>
      parseProject(
        JSON.stringify({ ...site, assets: [...site.assets, asset] }),
      ),
    ).toThrow();
  });

  it("checks machine, personnel, rework and product assignments", () => {
    const site = exampleSite();
    const row = site.people[0];
    const product = site.products[0];
    const [resin, film] = product.steps;
    for (const patch of [{ skills: ["unknown"] }, { shift: "off" }]) {
      expect(() =>
        parseProject(
          JSON.stringify({ ...site, people: [{ ...row, ...patch }] }),
        ),
      ).toThrow();
    }
    for (const patch of [
      { inputs: [{ name: "Papier", amount: -1, unit: "m" }] },
      { phases: [{ name: "Reinigen", minutes: 0 }] },
      { position: { x: -1, y: 0 } },
      { machines: resin.machines },
      { rework: resin.machines },
    ]) {
      expect(() =>
        parseProject(
          JSON.stringify({
            ...site,
            products: [
              {
                ...product,
                steps: product.steps.map((s) =>
                  s === film ? { ...s, ...patch } : s,
                ),
              },
            ],
          }),
        ),
      ).toThrow();
    }
    film.rework = [...film.machines];
    expect(parseProject(JSON.stringify(site))).toEqual(site);
    resin.rework = film.rework;
    expect(() => parseProject(JSON.stringify(site))).toThrow(/Nacharbeit/);
  });

  it("rejects broken, duplicate and cyclical process routes", () => {
    const site = exampleSite();
    const [product] = site.products;
    const [edge] = product.links;
    for (const links of [
      [{ ...edge, from: "missing" }],
      [{ ...edge, pairs: [["M1", "S2"]] }],
      [{ ...edge, pairs: [edge.pairs[0], edge.pairs[0]] }],
      [edge, edge],
      [edge, { from: edge.to, to: edge.from, pairs: [] }],
    ]) {
      expect(() =>
        parseProject(
          JSON.stringify({ ...site, products: [{ ...product, links }] }),
        ),
      ).toThrow();
    }
  });
});
