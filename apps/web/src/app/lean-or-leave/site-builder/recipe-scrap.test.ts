import { describe, expect, it } from "vitest";
import { assistantTargets, applyAssistant } from "./assistant-model";
import {
  acceptChanges,
  previewChanges,
  reviseProposals,
  sharedTargets,
} from "./assistant-review";
import { resolveRequest } from "./assistant-resolution";
import { draftAnswer } from "./assistant-lookup";
import { conversationStarters } from "./assistant-starters";
import { werkSite } from "./werk-v7";
import { parseProject } from "./storage";
import { isProductionPhase } from "./model";
import { productionRecipe } from "./web-scrap";
import { scrapBasis, scrapIssue, scrapMinutes } from "./recipe-scrap";
import type { Recipe, Site } from "./model";

function recipeAt(site: Site, id: string) {
  return site.assets.find((a) => a.id === id)!.recipes![0];
}
function message(r: Recipe, id: string, unit: string) {
  return (
    "Setze für Rezept „" +
    r.name +
    "“ auf " +
    id +
    " den Anfahr-Scrap auf 5,5 " +
    unit +
    " und den Changeover-Scrap auf 2 " +
    unit +
    "."
  );
}

describe("Fixed startup and post-production losses", () => {
  it.each(["F1", "T1", "M1", "S1"])(
    "edits %s in its physical unit and round-trips the reviewed values",
    (id) => {
      const site = werkSite();
      const before = recipeAt(site, id);
      const kind = site.assets.find((a) => a.id === id)!.kind;
      const unit = kind === "mixer" ? "kg" : "m";
      const target = {
        ...before,
        name:
          id === "T1"
            ? "Master roll H1-A Carbon"
            : id === "S1"
              ? "Slit Tapes H1-A Carbon"
              : before.name,
      };
      const catalogue = assistantTargets(site);
      const requested = resolveRequest(
        site,
        catalogue,
        message(target, id, unit),
      );
      if (requested?.kind !== "review")
        throw Error("Expected an editable proposal");
      const drafts = previewChanges(
        site,
        catalogue,
        requested.proposal.changes,
      );
      const label = "Startup scrap 5.5 " + unit;
      expect(drafts[0].review.after).toContain(label);
      const saved = parseProject(JSON.stringify(acceptChanges(site, drafts)));
      const after = recipeAt(saved, id);
      const { fields, net, gross } = scrapBasis(after, kind)!;
      expect(after[fields[0]]).toBe(5.5);
      expect(after[fields[1]]).toBe(2);
      expect(before[fields[0]]).toBeUndefined();
      expect(before[fields[1]]).toBeUndefined();
      expect(after.inputs).toEqual(before.inputs);
      expect(after.web).toEqual(before.web);
      expect(gross - net).toBeCloseTo(7.5);
      const ref = scrapBasis(before, kind)!;
      if (before.web) expect(net).toBe(ref.net);
      else expect(gross).toBe(ref.gross);
      const rows = assistantTargets(saved);
      const context = sharedTargets(
        rows,
        [],
        id,
        undefined,
        undefined,
        "Check scrap in recipe " + target.name,
      );
      expect(
        context.find((t) => t.id === "equipment:" + id)?.current,
      ).toContain(label);
      expect(
        JSON.stringify(draftAnswer(saved, "Show recipes for " + id)),
      ).toContain(label);
      expect(
        resolveRequest(
          site,
          catalogue,
          message(target, id, unit === "m" ? "kg" : "m"),
        )?.kind,
      ).toBe("ask");
    },
  );
  it("resolves the visible film output for both a model response and a local edit, refusing label collisions", () => {
    const site = werkSite();
    const catalogue = assistantTargets(site);
    const request = {
      id: "equipment:F2",
      fields: [
        { key: "recipe", value: "Film H1-A" },
        { key: "startupScrapM", value: "20" },
        { key: "changeoverScrapM", value: "10" },
      ],
      reason: "Ends",
      assumption: false,
    };
    const drafts = reviseProposals(site, catalogue, [], [request]);
    const saved = acceptChanges(site, drafts);
    const before = recipeAt(site, "F2");
    expect(recipeAt(saved, "F2")).toMatchObject({
      name: before.name,
      web: before.web,
      startupScrapM: 20,
      changeoverScrapM: 10,
    });
    const text = message({ ...before, name: "Film H1-A" }, "F2", "m");
    expect(resolveRequest(site, catalogue, text)?.kind).toBe("review");
    site.assets.find((a) => a.id === "F2")!.recipes![1].name = "Film H1-A";
    expect(resolveRequest(site, assistantTargets(site), text)?.kind).toBe(
      "ask",
    );
    expect(() =>
      reviseProposals(site, assistantTargets(site), [], [request]),
    ).toThrow(/unique recipe/);
  });
  it("keeps the same gross duration when switching from speed to manual minutes", () => {
    const site = werkSite();
    const before = recipeAt(site, "F1");
    before.speedMPerMinute = 10;
    before.startupScrapM = 25;
    before.changeoverScrapM = 5;
    const updated = applyAssistant(site, [
      {
        id: "equipment:F1",
        fields: [
          { key: "recipe", value: before.name },
          { key: "webSpeed", value: "none" },
        ],
        reason: "Switch to manual production time",
        assumption: false,
      },
    ]);
    const manual = recipeAt(updated, "F1");
    expect(manual.speedMPerMinute).toBeUndefined();
    expect(manual.phases.find(isProductionPhase)?.minutes).toBe(100);
    expect(scrapMinutes(before)).toBe(3);
    expect(scrapMinutes(manual)).toBe(3);
    expect(
      productionRecipe(manual).phases.find(isProductionPhase)?.minutes,
    ).toBeCloseTo(103);
  });
  it("uses the same editable example in the disconnected preview", () => {
    const site = werkSite();
    const catalogue = assistantTargets(site);
    const starter = conversationStarters(
      site,
      sharedTargets(catalogue, []),
      "F1",
      true,
      "Equipment",
      "Recipes & BOM",
    ).find((s) => s.title === "Try startup and changeover scrap");
    const request = resolveRequest(site, catalogue, starter!.message);
    expect(request?.kind).toBe("review");
    if (request?.kind !== "review") return;
    const saved = acceptChanges(
      site,
      previewChanges(site, catalogue, request.proposal.changes),
    );
    expect(recipeAt(saved, "F1")).toMatchObject({
      startupScrapM: 20,
      changeoverScrapM: 10,
    });
    const recipe = recipeAt(saved, "F1");
    saved.assets.find((a) => a.id === "F1")!.recipes!.push({ ...recipe });
    expect(
      resolveRequest(saved, assistantTargets(saved), starter!.message)?.kind,
    ).toBe("ask");
  });
  it("rejects incompatible, negative, oversized or non-finite losses on import", () => {
    const site = werkSite();
    const film = recipeAt(site, "F1");
    for (const value of [-1, 1_000_001, 0.001, NaN, Infinity]) {
      film.startupScrapM = value;
      expect(scrapIssue(film, "film")).toBeTruthy();
      expect(() => parseProject(JSON.stringify(site))).toThrow();
    }
    delete film.startupScrapM;
    film.changeoverScrapKg = 1;
    expect(() => parseProject(JSON.stringify(site))).toThrow();
  });
  it.each(["M1", "S1"])("does not consume the entire input on %s", (id) => {
    const site = werkSite();
    const r = recipeAt(site, id);
    const { fields, gross } = scrapBasis(r, id === "M1" ? "mixer" : "slitter")!;
    r[fields[0]] = gross - 1;
    r[fields[1]] = 1;
    expect(() => parseProject(JSON.stringify(site))).toThrow();
    r[fields[1]] = 0.99;
    expect(() => parseProject(JSON.stringify(site))).not.toThrow();
  });
});
