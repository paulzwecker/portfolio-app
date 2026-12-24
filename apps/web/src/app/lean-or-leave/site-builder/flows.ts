import { flowOwners } from "./model";
import { activeProductionSample } from "./sample-plan";
import type { Asset, Endpoint, Flow, Product, Site } from "./model";

export function canExchange(a: Asset) {
  return !["hall", "wall", "road"].includes(a.kind);
}
export function endpointKey(e: Endpoint) {
  return "assetId" in e
    ? "asset:" + e.assetId
    : "role:" + e.role.trim().toLowerCase();
}
function validEndpoint(e: Endpoint, site: Site) {
  if (!e || typeof e !== "object" || Array.isArray(e)) return false;
  return "assetId" in e
    ? !("role" in e) &&
        site.assets.some((a) => a.id === e.assetId && canExchange(a))
    : typeof e.role === "string" && !!e.role.trim();
}
export function validFlow(f: Flow, site: Site): boolean {
  if (
    !f ||
    (f.owner !== undefined && !flowOwners.includes(f.owner)) ||
    typeof f.id !== "string" ||
    !f.id.trim() ||
    typeof f.name !== "string" ||
    !f.name.trim() ||
    !validEndpoint(f.from, site) ||
    !validEndpoint(f.to, site) ||
    endpointKey(f.from) === endpointKey(f.to) ||
    (f.minutes !== undefined &&
      (!Number.isFinite(f.minutes) ||
        f.minutes < 0 ||
        f.minutes > 1_000_000)) ||
    (f.people !== undefined &&
      (!Number.isInteger(f.people) || f.people < 0 || f.people > 30))
  )
    return false;
  if (f.kind === "information")
    return (
      !("materialId" in f) &&
      (f.channel === "analog" || f.channel === "digital")
    );
  return (
    f.kind === "material" &&
    ["direct", "jit", "kanban"].includes(f.method) &&
    (f.materialId === undefined ||
      !!site.materials?.some((m) => m.id === f.materialId))
  );
}
export type StreamItem = { flow: Flow; sampleStepId?: string };
// Sample times live in the step. The map only projects them to its authorized stations.
export function streamItems(p: Product, site: Site): StreamItem[] {
  const items: StreamItem[] = (p.flows ?? []).map((flow) => ({ flow }));
  for (const s of p.steps) {
    const plan = activeProductionSample(site, s);
    if (!plan?.labId) continue;
    const lab = { assetId: plan.labId };
    for (const assetId of s.machines) {
      const machine = { assetId };
      const id = JSON.stringify([s.id, assetId]);
      const add = (flow: Flow) => items.push({ flow, sampleStepId: s.id });
      add({
        id: "sample:" + id,
        kind: "material",
        from: machine,
        to: lab,
        name: "Sample transport",
        method: "direct",
        minutes: plan.transport,
      });
      add({
        id: "notice:" + id,
        kind: "information",
        from: machine,
        to: { role: plan.recipients },
        name: "Sample notification",
        channel: plan.channel,
        minutes: plan.notification,
      });
      add({
        id: "result:" + id,
        kind: "information",
        from: lab,
        to: machine,
        name: "Result · Release or resample",
        channel: plan.feedbackChannel ?? "analog",
        minutes: plan.feedback,
      });
    }
  }
  return items;
}
