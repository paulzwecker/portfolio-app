import type { Site } from "./model";
import type { ModelTarget } from "./assistant-model";
import { linkedBlocks } from "./werk-process";

// Cascading asset removals must be reviewed on the same immutable plant.
// Never put a plant snapshot or raw employee IDs in the shared catalogue.
const revisions = new WeakMap<Site, number>();
let revision = 0;
export function removalRevision(site: Site) {
  if (!revisions.has(site)) revisions.set(site, ++revision);
  return revisions.get(site)!;
}

export function assertRemovalSafe(site: Site, id: string) {
  if (site.inventory?.some((policy) => policy.locationId === id))
    throw Error("Reassign the receiving location in Materials before removal.");
  for (const { graph } of [
    ...(site.workflows ?? []),
    ...(site.processComponents ?? []),
  ]) {
    if (
      graph.groups.some((g) =>
        g.shared?.bindings?.some(
          (b) =>
            b.to === id ||
            b.from === id ||
            b.assetId === id ||
            b.alternatives?.includes(id),
        ),
      ) ||
      (!graph.resources?.some((r) => r.id === id) &&
        linkedBlocks(graph, id).length)
    )
      throw Error(
        "Change the linked resource in Processes before removing this object.",
      );
  }
}

export function removalImpact(site: Site, t: ModelTarget) {
  const id = t.assetId;
  if (!id) {
    if (t.field === "rotation")
      return "Removes the unassigned model and its availability settings.";
    if (t.resourceId) return t.impact;
    return t.materialId
      ? "Removes this material from the catalogue."
      : "Removes this profile, its qualifications and its shift assignment.";
  }
  const asset = site.assets.find((a) => a.id === id);
  const links = [
    ["recipes", asset?.recipes?.length],
    ["components", asset?.parts.length],
    [
      "operator qualifications",
      site.people.filter(
        (p) => p.skills.includes(id) || p.training?.includes(id),
      ).length,
    ],
    ["assignments", site.people.filter((p) => p.assignment === id).length],
    ["lab device links", site.labDevices?.filter((d) => d.labId === id).length],
    [
      "child locations",
      site.assets.filter((a) => a.storage?.parentId === id).length,
    ],
    [
      "handoff assignments",
      site.assets.reduce(
        (n, a) =>
          n +
          Number(a.place?.machineId === id) +
          (a.storage?.uses?.filter((u) => u.place.machineId === id).length ??
            0),
        0,
      ),
    ],
    [
      "affected routes",
      site.products.filter(
        (p) =>
          p.shippingId === id ||
          p.steps.some(
            (s) =>
              s.sample?.labId === id ||
              s.machines.includes(id) ||
              s.rework.includes(id),
          ) ||
          p.links.some((l) => l.pairs.some((pair) => pair.includes(id))) ||
          p.flows?.some((f) =>
            [f.from, f.to].some((e) => "assetId" in e && e.assetId === id),
          ),
      ).length,
    ],
  ] as const;
  const summary = links
    .filter(([, n]) => n)
    .map(([k, n]) => n + " " + k)
    .join(" · ");
  return (
    "Removes the object and clears its links." + (summary ? " " + summary : "")
  );
}
