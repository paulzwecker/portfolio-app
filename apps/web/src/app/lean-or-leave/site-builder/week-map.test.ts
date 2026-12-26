import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { standardWeek, weekPlan } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WeekMap } from "./week-map";
import { weekExample, weekRoutes } from "./week-routes";

it("drops the load on arrival and keeps only the empty vehicle on the return leg", () => {
  const site = weekExample();
  const plan = weekPlan(weekRoutes(site).routes);
  const options = standardWeek();
  const run = simulateWeek(site, plan, options);
  const delivery = run.events.find((e) => e.kind === "move" && e.resource)!;
  const back = run.events.find((e) => e.kind === "move" && e.units === 0)!;
  expect(back).toMatchObject({
    from: delivery.to,
    to: delivery.from,
    start: delivery.end,
    end: delivery.end + options.returnMinutes,
    resource: delivery.resource,
  });
  const mapAt = (minute: number) =>
    renderToStaticMarkup(
      createElement(WeekMap, { site, run, minute, seek: () => {} }),
    ).split('class="wmap-legend"')[0];
  const loaded = mapAt(delivery.end - 1);
  const returning = mapAt(delivery.end);
  expect(loaded).toContain('lucide-package"');
  expect(loaded).not.toContain("lucide-forklift");
  expect(returning).not.toContain('lucide-package"');
  expect(returning).toContain("lucide-forklift");
  expect(returning).toContain(
    delivery.resource + " returning empty after delivery to ",
  );
  expect(mapAt(back.end)).not.toContain("lucide-forklift");
});
