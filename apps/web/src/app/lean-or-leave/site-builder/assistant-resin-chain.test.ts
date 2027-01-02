import { describe, expect, it } from "vitest";
import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import { assistantTargets, targetId } from "./assistant-model";
import { previewChanges, acceptChanges } from "./assistant-review";
import type { Site } from "./model";
import { chainStudy } from "./week-resin-chain.fixture";
import { weekRoutes } from "./week-routes";
import { simulateWeek } from "./week-engine";
import { resinDecision } from "./resin-balance";
import { parseStudy, serializeStudy } from "./week-study";
import { saveMaterial } from "./materials";
import { replaceAsset } from "./geometry";
import { WEEK } from "./week-model";

function reviewed(site: Site, id: string, values: Record<string, string>) {
  const before = structuredClone(site);
  const targets = assistantTargets(site);
  const reply = assistantReply(
    {
      reply: "Review",
      questions: [],
      changes: [
        {
          id,
          fields: Object.entries(values).map(([key, value]) => ({
            key,
            value,
          })),
          reason: "Match the approved resin trial",
          assumption: false,
        },
      ],
    },
    targets,
  );
  const proposals = previewChanges(site, targets, reply.changes);
  expect(proposals).toHaveLength(1);
  const next = acceptChanges(site, proposals);
  expect(site).toEqual(before);
  return next;
}

describe("Receiving through resin inspection · editor and reviewed changes", () => {
  it("reopens the same material, recipe, lot history, resources and quality decision for both paths", () => {
    const manual = chainStudy();
    const initial = structuredClone(manual.site);
    const { material, mixer } = weekRoutes(initial).routes[0].upper;
    const mixRecipe = initial.assets.find((a) => a.id === mixer.id)!
      .recipes![0];
    const recipe = mixRecipe.name;
    const verify = mixRecipe.phases.find((p) => p.check)!;
    const part = verify.check!.materialId;
    delete material.packVariants;
    delete mixRecipe.filling;
    verify.check!.shortfall = 0;
    const manualPack = weekRoutes(manual.site).routes[0].upper.material;
    const edited = saveMaterial(initial, manualPack);
    const machine = edited.assets.find((a) => a.id === mixer.id)!;
    const saved = replaceAsset(edited, machine, {
      ...machine,
      recipes: manual.site.assets.find((a) => a.id === machine.id)!.recipes,
    });
    const packs = reviewed(initial, targetId("material", material.id), {
      pack: "new",
      container: "Barrel",
      quantity: "80",
      containersPerSlot: "2",
    });
    const equipment = targetId("equipment", mixer.id);
    const checked = reviewed(packs, equipment, {
      recipe,
      phase: verify.name,
      phaseCheck: targetId("material", part),
      shortfall: "2",
      topUpMinutes: "4",
    });
    const accepted = reviewed(checked, equipment, {
      recipe,
      fillPack: "Barrel",
      minutesPerContainer: "4",
      minutesPerSlot: "2",
    });
    for (const [label, review, release] of [
      ["normal", undefined, 0],
      ["late", { hold: false, delayMinutes: 400 }, 0],
      ["held", { hold: true, delayMinutes: 20 }, 0],
      ["boundary", { hold: true, delayMinutes: 400 }, WEEK - 1000],
    ] as const) {
      const order = manual.plan.orders[0];
      order.release = release;
      order.resinReview = review;
      const run = (source: Site) => {
        const { site, plan, options } = parseStudy(
          serializeStudy({ ...manual, site: source }),
        );
        const { material, mixRecipe } = weekRoutes(site).routes[0].upper;
        const result = simulateWeek(site, plan, options);
        return { material, mixRecipe, plan, options, result };
      };
      const expected = run(saved);
      const actual = run(accepted);
      expect(actual, label).toEqual(expected);
      const lot = actual.result.lots[0];
      expect(lot.filling, label).toBeDefined();
      if (label === "boundary") expect(resinDecision(lot)).toBeUndefined();
      else expect(resinDecision(lot)?.held, label).toBe(review?.hold ?? false);
    }
  });
});
