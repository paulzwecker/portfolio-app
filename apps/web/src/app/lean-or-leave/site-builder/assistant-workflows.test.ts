import { describe, it, expect } from "vitest";
import {
  assistantReply,
  assistantRequest,
} from "@/app/api/lean-or-leave/assistant-contract";
import { previewReply } from "./assistant-local";
import { assistantTargets, applyAssistant } from "./assistant-model";
import { resolveRequest } from "./assistant-resolution";
import {
  sharedTargets,
  acceptChanges,
  previewChanges,
  reviewProposals,
} from "./assistant-review";
import { baselineV7Study } from "./baseline-v7";
import { parseProject } from "./storage";
import { defaultSupport } from "./support";
import { editPlantWorkflows, workflowIds } from "./support-workflows";
import { simulateWeek } from "./week-engine";
import { workflowSettings } from "./workflow-fields";
import { werkSite } from "./werk-v7";

const change = (id: string, v: number) => ({
  id,
  values: [v],
  reason: "Adjust plant setting",
  assumption: false,
});
const catalog = (site: ReturnType<typeof werkSite>) =>
  assistantTargets(site, new Set());
describe("Plant workflow coverage in chat and editor", () => {
  it("covers every standard setting and sends only relevant workflow values", () => {
    const site = werkSite();
    const settings = defaultSupport();
    const ids = [
      "workflow:enabled",
      ...workflowIds.flatMap((group) =>
        Object.keys(settings[group]).map(
          (key) => "workflow:" + group + ":" + key,
        ),
      ),
    ];
    const rows = catalog(site);
    expect(ids).toHaveLength(34);
    expect(
      rows
        .filter((t) => t.field === "workflow")
        .map((t) => t.id)
        .sort(),
    ).toEqual(ids.sort());
    const targets = sharedTargets(
      rows,
      [],
      undefined,
      undefined,
      undefined,
      "Ändere die Anzahl der Ofenplätze",
      "Processes",
    );
    expect(
      targets
        .filter((t) => t.id.startsWith("workflow:"))
        .map((t) => t.id)
        .sort(),
    ).toEqual(
      ids.filter(
        (id) => id.startsWith("workflow:oven:") || id === "workflow:enabled",
      ),
    );
  });
  it.each([...workflowSettings])(
    "checks limits, review, persistence and conflicts for %s",
    (id, spec) => {
      const site = werkSite();
      const snapshot = JSON.stringify(site);
      const targets = catalog(site);
      const row = targets.find((t) => t.id === id)!;
      const valid =
        row.current === (spec.choices?.[spec.min] ?? String(spec.min))
          ? id === "workflow:creel:delayedStation"
            ? site.support!.creel.slots
            : spec.max
          : spec.min;
      const shown = spec.choices?.[valid] ?? String(valid);
      const message =
        "Set " +
        row.label +
        " to " +
        shown +
        (row.unit ? " " + row.unit : "") +
        ".";
      const request = assistantRequest({
        context: "Processes",
        history: [],
        message,
        targets: sharedTargets([row], []),
      });
      const result = previewReply(request);
      expect(result.changes).toMatchObject([{ id, values: [valid] }]);
      const preview = previewChanges(site, targets, result.changes);
      expect(preview[0].review.after).toContain(shown);
      const accepted = acceptChanges(site, preview);
      const manual = structuredClone(site.support!);
      const section = spec.group ? manual[spec.group] : manual;
      Object.assign(section, {
        [spec.key]:
          spec.key === "enabled"
            ? !!valid
            : spec.key === "source"
              ? ["both", "tape", "slitter"][valid]
              : valid,
      });
      expect(accepted).toEqual(editPlantWorkflows(site, manual));
      expect(parseProject(JSON.stringify(accepted)).support).toEqual(manual);
      expect(
        reviewProposals(catalog(accepted), preview)[0].conflict,
      ).toBeTruthy();
      expect(() => acceptChanges(accepted, preview)).toThrow(/plant changed/);
      for (const invalid of [spec.min - 1, spec.max + 1, spec.min + 0.5]) {
        const bad = change(id, invalid);
        expect(() =>
          assistantReply({ ...result, changes: [bad] }, request.targets),
        ).toThrow();
        expect(() => applyAssistant(site, [bad])).toThrow();
      }
      expect(JSON.stringify(site)).toEqual(snapshot);
    },
  );
  it("rejects a missing station and reviews the linked capacity and delay together", () => {
    const site = werkSite();
    const delay = change("workflow:creel:delay", 90);
    const station = change("workflow:creel:delayedStation", 3);
    const slots = change("workflow:creel:slots", 3);
    expect(() => applyAssistant(site, [station])).toThrow(/workflow settings/);
    const draft = previewChanges(site, catalog(site), [delay, station, slots]);
    const next = acceptChanges(site, draft);
    expect(next.support?.creel).toMatchObject({
      slots: 3,
      delayedStation: 3,
      delay: 90,
    });
    expect(() =>
      applyAssistant(next, [change("workflow:creel:slots", 2)]),
    ).toThrow(/workflow settings/);
    expect(() =>
      acceptChanges(next, previewChanges(site, catalog(site), [delay])),
    ).toThrow(/plant changed/);
  });
  it("reviews a station-specific request and rejects incorrect station and timing values", () => {
    const site = werkSite();
    const targets = catalog(site);
    const request = (text: string) => resolveRequest(site, targets, text);
    for (const text of [
      "Setze die Verzögerung an Creeler 1 auf 90 Minuten.",
      "Set the delay at creeler 1 to 90 min",
    ]) {
      const result = request(text);
      if (result?.kind !== "review") throw Error("Missing proposal");
      const draft = previewChanges(site, targets, result.proposal.changes);
      expect(draft).toHaveLength(2);
      expect(site.support!.creel.delay).toBe(0);
      expect(acceptChanges(site, draft).support?.creel).toEqual({
        ...site.support!.creel,
        delayedStation: 1,
        delay: 90,
      });
    }
    for (const text of [
      "Setze die Verzögerung an Creeler 0 auf 90 Minuten",
      "Setze die Verzögerung an Creeler 3 auf 90 Minuten",
      "Setze die Verzögerung an Creeler 1 auf 10081 Minuten",
      "Setze die Verzögerung an Creeler 1 auf 10 Minuten?",
    ])
      expect(request(text)?.kind).not.toBe("review");
  });
  it("applies plant settings to weekly work after approval and preserves product overrides", () => {
    const { site, plan, options } = baselineV7Study();
    plan.orders = plan.orders.slice(0, 1);
    site.support!.enabled = true;
    site.support!.rework.enabled = true;
    site.support!.rework.daily = 0;
    const model = site.workflows![0].graph;
    const override = 16 + site.support!.supply.travel;
    model.blocks.find((b) => b.id === "unload")!.minutes = override;
    const draft = previewChanges(site, catalog(site), [
      change("workflow:oven:unload", 16),
      change("workflow:supply:travel", 20),
      change("workflow:rework:daily", 2),
    ]);
    const before = simulateWeek(site, plan, options);
    const accepted = parseProject(JSON.stringify(acceptChanges(site, draft)));
    expect(
      accepted.workflows![0].graph.blocks.find((b) => b.id === "unload")
        ?.minutes,
    ).toBe(override);
    expect(
      accepted.workflows![0].graph.blocks.find((b) => b.id === "direct")
        ?.minutes,
    ).toBe(20);
    const after = simulateWeek(accepted, plan, options);
    expect(after.issues).toEqual([]);
    expect(before.support?.reworkPlanned).toBe(0);
    expect(after.support?.reworkPlanned).toBe(14);
  });
});
