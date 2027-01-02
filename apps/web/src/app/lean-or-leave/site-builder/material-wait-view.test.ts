import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { departmentStaff } from "./department-staff";
import { materialWaitStudy } from "./material-wait.fixture";
import { materialWaits } from "./material-wait";
import { waitHighlights } from "./material-wait-highlight";
import { MaterialWaitView } from "./material-wait-view";
import { WeekTrace } from "./week-trace";
import { planningRoutes } from "./week-defaults";
import { simulateWeek } from "./week-engine";

function render(props: ComponentProps<typeof MaterialWaitView>) {
  return renderToStaticMarkup(createElement(MaterialWaitView, props));
}

describe("Material waits in the schedule and lot trace", () => {
  it.each([
    [
      "approval",
      "Purchase approval",
      "Purchasing",
      "Mon 07:00 – Mon 10:00",
      "2 h past target",
    ],
    ["unload", "Unload truck", "Warehouse", "Mon 09:05 – Mon 12:05", "3 h"],
    ["inspection", "Laboratory test", "Lab", "Mon 10:10 – Mon 13:10", "3 h"],
  ] as const)(
    "identifies the observed %s step and leaves issue and oven time separate",
    (delay, label, owner, interval, observed) => {
      const { site, plan, options } = materialWaitStudy(delay);
      const run = simulateWeek(site, plan, options);
      const html = render({
        site,
        run,
        editModel: () => {},
        materialId: "base",
        shares: [{ operation: "A01-1-mix" }],
      });
      const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      expect(text).toContain("4 h 20 min");
      expect(text).toContain("A01-1");
      expect(text).toContain("Mon 09:00 – Mon 13:20");
      expect(text).toContain("IN-base-A01-1-mix");
      expect(text).toContain("Check first · " + label + " (" + observed + ")");
      expect(text).toContain(owner);
      expect(text).toContain(interval);
      expect(html).toContain('aria-label="Open step · ' + label + '"');
      expect(html).not.toContain("Issue material");
    },
  );
  it("limits the trace to the selected batch, demand and material and keeps copies read-only", () => {
    const { site, plan, options } = materialWaitStudy("inspection");
    const run = simulateWeek(site, plan, options);
    const html = render({ site, run, lotId: "A01-1" });
    expect(html).toContain("Laboratory test");
    expect(html).not.toContain("Open step");
    expect(render({ site, run, lotId: "B01-1" })).toBe("");
    expect(render({ site, run, materialId: "paper" })).toBe("");
    expect(render({ site, run, shares: [{ operation: "B01-1-mix" }] })).toBe(
      "",
    );
    expect(render({ site, run: { ...run, issues: ["Invalid"] } })).toBe("");
  });
  it("keeps a tie and excludes longer work outside the critical path", () => {
    const { site, plan, options } = materialWaitStudy();
    const [wait] = materialWaits(site, simulateWeek(site, plan, options));
    const [input] = wait.supplies;
    const parallel = {
      ...input.reasons[0],
      critical: false,
      start: 0,
      end: 500,
      overrun: undefined,
    };
    input.reasons.push(parallel);
    wait.supplies.push({
      ...input,
      critical: false,
      reasons: [{ ...parallel, critical: true }],
    });
    expect(
      waitHighlights(wait)
        .map((step) => step.label)
        .sort(),
    ).toEqual(["Laboratory test", "Unload truck"]);
  });

  it("explains a hold instead of ranking completed work by duration", () => {
    const { site, plan, options } = materialWaitStudy();
    const lab = site
      .workflows!.find((f) => f.id === "goods")!
      .graph.blocks.find((b) => b.id === "inspection")!;
    lab.outcomes!.forEach((o, i) => (o.probability = i === 1 ? 100 : 0));
    const run = simulateWeek(site, plan, options);
    const html = render({ site, run });
    expect(html).toContain("Release stopped");
    expect(html).toContain(materialWaits(site, run)[0].supplies[0].stopReason);
    expect(html).not.toContain("Check first");
  });

  it("reports elapsed time through cutoff without implying receipt or release", () => {
    const { site, plan, options } = materialWaitStudy();
    site.departmentStaff = departmentStaff(site);
    site.departmentStaff.Purchasing = { Früh: 0, Spät: 0, Nacht: 0 };
    const run = simulateWeek(site, plan, options);
    const html = render({ site, run });
    expect(html).toContain("Elapsed at cutoff");
    expect(html).toContain("Purchase approval");
    expect(html).not.toContain("Released");
  });

  it("uses the material trace for a selected input wait instead of a generic improvement", () => {
    const { site, plan, options } = materialWaitStudy("inspection");
    const run = simulateWeek(site, plan, options);
    const html = renderToStaticMarkup(
      createElement(WeekTrace, {
        site,
        plan,
        run,
        routes: planningRoutes(site).routes,
        lotId: run.lots[0].id,
        initialEvent: run.events.find((e) => e.materialWait),
        select: () => {},
        jump: () => {},
        experiment: () => {},
        edit: () => {},
      }),
    );
    expect(html).toContain("See Material waits");
    expect(html).toContain("Open step · Laboratory test");
    expect(html).not.toContain("Simulate improvement");
  });
});
