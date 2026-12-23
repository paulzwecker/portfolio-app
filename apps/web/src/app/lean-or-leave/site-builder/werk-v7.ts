import { werkModels } from "./werk-process";
import { campusSite } from "./campus";
import { withExampleSources } from "./intake-provenance";
import { defaultSupport } from "./support";
import type { Site } from "./model";

// Frozen, reproducible public projection. Never read a project, its metadata,
// private notes, operator names or a background plan from the visitor route.
export function werkSite(): Site {
  const site = campusSite();
  site.name = "The Plant";
  site.weekProfile = "v7";
  const product = site.products.find((p) => p.id === "h1-a-c")!;
  for (const link of product.links) {
    if (link.from === "resin")
      link.pairs = link.pairs.filter(([mixer]) => mixer !== "M3");
  }
  site.people.find((p) => p.id === "P007")!.skills.push("M1");
  site.support = defaultSupport();
  site.support.rework.daily = 0;
  return withExampleSources({ ...site, workflows: werkModels(site) });
}
