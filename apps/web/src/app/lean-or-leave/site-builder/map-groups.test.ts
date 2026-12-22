import { describe, expect, it } from "vitest";
import { exampleSite } from "./example";
import { assembly, contained, replaceAsset } from "./geometry";
import { copySelection, groupSelection, withGroup } from "./map-groups";
import type { Site } from "./model";
import { parseProject } from "./storage";
import { weekExample } from "./week-routes";

const get = (site: Site, id: string) => site.assets.find((a) => a.id === id)!;

describe("Werkskarte · Gruppen", () => {
  it("persists the selection, clamps the whole group to the site, and allows ungrouping", () => {
    const initial = exampleSite();
    const site = groupSelection(initial, ["F1", "T1"]);
    expect(get(initial, "F1").groupId).toBeUndefined();
    const reload = parseProject(JSON.stringify(site));
    const film = get(reload, "F1"),
      tape = get(reload, "T1");
    expect(film.groupId).toBeTruthy();
    expect(withGroup(reload, ["T1"])).toEqual([film, tape]);
    const moved = replaceAsset(reload, film, {
      ...film,
      x: site.width - film.width,
      y: 0,
    });
    expect(get(moved, "T1").x + tape.width).toBe(site.width);
    expect(get(moved, "T1").x - get(moved, "F1").x).toBe(tape.x - film.x);
    expect(get(moved, "T1").y).toBe(0);
    expect(get(moved, "S1")).toBe(get(reload, "S1"));
    const resized = replaceAsset(reload, film, {
      ...film,
      width: film.width + 1,
    });
    expect(get(resized, "T1")).toBe(tape);
    expect(groupSelection(site, ["F1"], true)).toEqual(initial);
    film.groupId = " ";
    expect(() => parseProject(JSON.stringify(reload))).toThrow("Gruppe");
  });

  it("moves each hall member and its linked neighbours once and keeps nested groups independent in a copy", () => {
    const site = groupSelection(exampleSite(), ["F1", "T1"]);
    const selection = assembly(site, ["prod", "T1"]);
    expect(selection.filter((a) => a.id === "F1")).toHaveLength(1);
    const hall = get(site, "prod");
    const moved = replaceAsset(site, hall, { ...hall, x: hall.x + 3 });
    expect(get(moved, "F1").x).toBe(get(site, "F1").x + 3);
    const result = copySelection(site, ["prod"])!;
    const duplicate = result.copies.find((a) => a.kind === "hall")!;
    expect(result.copies).toHaveLength(selection.length);
    expect(result.copies.every((a) => contained(a, duplicate))).toBe(true);
    const film = result.copies.find((a) => a.name === "F1 · 2")!;
    expect(film.groupId).not.toBe(get(site, "F1").groupId);
    expect(withGroup(result.site, [film.id]).map((a) => a.name)).toEqual([
      "F1 · 2",
      "T1 · 2",
    ]);
    expect(parseProject(JSON.stringify(result.site))).toEqual(result.site);
  });

  it("copies a line including supply permissions, rework, recipes and value streams only by request", () => {
    const site = groupSelection(weekExample(), [
      "M2",
      "AB2",
      "F2",
      "T2",
      "S2",
      "U2",
    ]);
    get(site, "M2").provenance = {
      capacity: { status: "verified", value: 350 },
    };
    const plain = copySelection(site, ["F2"])!;
    expect(plain.copies).toHaveLength(6);
    expect(plain.site.products).toBe(site.products);
    expect(plain.copies.every((a) => !a.recipes && !a.provenance)).toBe(true);
    const result = copySelection(site, ["T2"], true)!;
    const find = (id: string) =>
      result.copies.find((a) => a.name === get(site, id).name + " · 2")!;
    const mixer = find("M2"),
      place = find("AB2");
    expect(mixer.id).not.toBe("M2");
    expect(mixer.recipes).toEqual(get(site, "M2").recipes);
    expect(mixer.recipes).not.toBe(get(site, "M2").recipes);
    expect(mixer.provenance).toBeUndefined();
    expect(place.place).toMatchObject({
      machineId: mixer.id,
      occupied: 0,
      incoming: 0,
    });
    expect(result.site.people).toEqual(site.people);
    const product = result.site.products[0];
    expect(product.steps[0].machines).toContain(mixer.id);
    expect(product.steps.flatMap((step) => step.rework)).toContain(
      find("U2").id,
    );
    expect(product.links.flatMap((link) => link.pairs)).toContainEqual([
      find("F2").id,
      find("T2").id,
    ]);
    expect(product.flows).toContainEqual(
      expect.objectContaining({
        from: { assetId: mixer.id },
        to: { assetId: place.id },
      }),
    );
    expect(product.flows).toContainEqual(
      expect.objectContaining({
        from: { assetId: place.id },
        to: { assetId: "TK" },
      }),
    );
    expect(parseProject(JSON.stringify(result.site))).toEqual(result.site);
  });

  it("does not create partial copies on a full site", () => {
    const site = exampleSite();
    site.assets = [
      {
        ...get(site, "M1"),
        x: 0,
        y: 0,
        width: site.width,
        height: site.height,
      },
    ];
    expect(copySelection(site, ["M1"])).toBeUndefined();
  });
});
