import { describe, expect, it } from "vitest";
import { breaksTarget, editBreaks, policyValues } from "./assistant-breaks";
import { applyAssistant, assistantTargets } from "./assistant-model";
import {
  acceptChanges,
  previewChanges,
  reviewProposals,
} from "./assistant-review";
import type { ObjectChange } from "./assistant-types";
import { emptySite } from "./example";
import {
  breakModes,
  defaultShiftPolicy,
  effectiveShiftPolicy,
  maxBreakSeed,
} from "./shift-policy";
import { parseProject } from "./storage";
import { standardWeek } from "./week-defaults";

const change = (values: Record<string, string>): ObjectChange => ({
  id: "breaks:policy",
  fields: Object.entries(values).map(([key, value]) => ({ key, value })),
  reason: "Adjust shift breaks",
  assumption: false,
});

describe("Assistant break settings", () => {
  it("uses the People defaults and round-trips the full policy for every strategy", () => {
    const site = emptySite();
    expect(breaksTarget(site).current).toContain("Disabled");
    for (const mode of breakModes) {
      const policy = {
        ...defaultShiftPolicy(),
        enabled: true,
        mode,
        seed: maxBreakSeed,
        regular: { earliest: 90, latest: 140, duration: 20 },
        flexible: { earliest: 160, latest: 465, duration: 15 },
        walkMinutes: 0,
        handoverMinutes: 8,
        relief: false,
        interruptSetup: false,
        autonomousMixing: false,
      };
      const next = editBreaks(
        site,
        new Map(Object.entries(policyValues(policy))),
      );
      expect(parseProject(JSON.stringify(next)).shiftPolicy).toEqual(policy);
      expect(breaksTarget(next).current).toContain("Regular 90–140 min");
      expect(effectiveShiftPolicy(next, standardWeek())).toEqual(policy);
    }
    expect(site.shiftPolicy).toBeUndefined();
  });

  it("validates each partial patch against both saved windows and the shift end", () => {
    const site = { ...emptySite(), shiftPolicy: defaultShiftPolicy() };
    for (const [key, value] of [
      ["enabled", "on"],
      ["relief", "true"],
      ["mode", "other"],
      ["walkMinutes", "1.5"],
      ["handoverMinutes", "481"],
      ["seed", "0"],
      ["seed", String(maxBreakSeed + 1)],
      ["regularEarliest", "271"],
      ["regularLatest", "286"],
      ["regularDuration", "0"],
      ["flexibleEarliest", "299"],
      ["flexibleLatest", "466"],
      ["flexibleDuration", "61"],
      ["remove", "yes"],
      ["__proto__", "bad"],
    ])
      expect(() => editBreaks(site, new Map([[key, value]]))).toThrow();
    expect(site.shiftPolicy).toEqual(defaultShiftPolicy());
  });

  it("reviews linked window changes together, rejects stale proposals and respects plan overrides", () => {
    const site = emptySite();
    const catalogue = assistantTargets(site);
    expect(catalogue.filter((t) => t.id === "breaks:policy")).toHaveLength(1);
    const patch = change({
      enabled: "yes",
      mode: "adaptive",
      regularLatest: "310",
      flexibleEarliest: "340",
      seed: "23",
    });
    const proposals = previewChanges(site, catalogue, [patch]);
    expect(proposals[0].review.after).toContain("Adaptive");
    expect(site.shiftPolicy).toBeUndefined();
    const changed = applyAssistant(site, [change({ walkMinutes: "6" })]);
    expect(
      reviewProposals(assistantTargets(changed), proposals)[0].conflict,
    ).toBeTruthy();
    expect(() => acceptChanges(changed, proposals)).toThrow();
    const accepted = acceptChanges(site, proposals);
    expect(accepted.shiftPolicy).toMatchObject({
      enabled: true,
      mode: "adaptive",
      regular: { latest: 310 },
      flexible: { earliest: 340 },
    });
    const disabled = applyAssistant(accepted, [change({ enabled: "no" })]);
    expect(effectiveShiftPolicy(disabled, standardWeek())).toBeUndefined();
    expect(
      effectiveShiftPolicy(disabled, {
        ...standardWeek(),
        breakMode: "random",
      }),
    ).toEqual({
      ...accepted.shiftPolicy,
      mode: "random",
    });
    expect(() => applyAssistant(site, [change({ remove: "yes" })])).toThrow();
  });
});
