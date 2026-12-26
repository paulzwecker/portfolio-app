import {
  canExchange,
  endpointKey,
  streamItems,
  type StreamItem,
} from "./flows";
import {
  names,
  type Endpoint,
  type Flow,
  type Product,
  type Site,
} from "./model";
import type { ProcessBlock, ProcessGraph } from "./process-v7";

// Model-local resources have no plant identity. Keep them out of saved product
// handovers, even when a role happens to have exactly the same display name.
type End = Endpoint | { resourceId: string };
export function stationKey(end: End) {
  return "resourceId" in end ? "resource:" + end.resourceId : endpointKey(end);
}

type BlockLeg = Pick<Flow, "id" | "kind" | "name" | "minutes" | "people"> & {
  from: End;
  to: End;
  materialId?: string;
  blockId: string;
  group?: string;
};
export type StationItem = { flow: Flow | BlockLeg; sampleStepId?: string };

// productionModel uses stable IDs for route legs. Hide only a generated leg
// covered by the same plan. A new copy in the diagram always gets its own ID.
const sampleMoves = new Set([
  "resinQcMove",
  "topMove",
  "bottomMove",
  "masterQcMove",
  "slitQcMove",
]);
const transfers = new Set([
  "load",
  "unload",
  "direct",
  "crate",
  "store",
  "retrieve",
  "feed",
  "topOff",
  "bottomOff",
  "topRoll",
  "bottomRoll",
  "master",
  "send",
]);
function coveredByPlan(block: ProcessBlock, plans: StreamItem[]) {
  const sample = sampleMoves.has(block.id);
  if (block.kind !== "transport" || (!sample && !transfers.has(block.id)))
    return false;
  return plans.some(
    ({ flow, sampleStepId }) =>
      flow.kind === "material" &&
      "assetId" in flow.from &&
      flow.from.assetId === block.from &&
      "assetId" in flow.to &&
      flow.to.assetId === block.to &&
      (sample
        ? !!sampleStepId
        : !sampleStepId && flow.materialId === block.materialId),
  );
}

export function stations(
  site: Site,
  product: Product,
  model: ProcessGraph,
  picked?: string,
) {
  const assets = site.assets.filter(canExchange);
  const machines = new Map(site.assets.map((a) => [a.id, a]));
  const resources = new Map(model.resources?.map((r) => [r.id, r]));
  const groups = new Map(model.groups.map((g) => [g.id, g.name]));
  const resolve = (id: string): End =>
    machines.has(id)
      ? { assetId: id }
      : resources.has(id)
        ? { resourceId: id }
        : { role: id.trim() };
  const plans = streamItems(product, site);
  const items: StationItem[] = [...plans];
  for (const b of model.blocks) {
    if (
      (b.kind !== "message" && b.kind !== "transport") ||
      !b.from?.trim() ||
      !b.to?.trim() ||
      coveredByPlan(b, plans)
    )
      continue;
    const from = resolve(b.from),
      to = resolve(b.to);
    if (stationKey(from) === stationKey(to)) continue;
    items.push({
      flow: {
        id: b.id,
        blockId: b.id,
        name: b.name,
        from,
        to,
        kind: b.kind === "transport" ? "material" : "information",
        minutes: b.times?.length ? undefined : b.minutes,
        people: b.times?.length ? undefined : b.people,
        materialId: b.materialId,
        group: b.groupId ? groups.get(b.groupId) : undefined,
      },
    });
  }
  const ends = new Map<string, End>();
  const counts = new Map<string, number>();
  for (const a of assets)
    ends.set(stationKey({ assetId: a.id }), { assetId: a.id });
  for (const { flow } of items)
    for (const e of [flow.from, flow.to]) {
      const id = stationKey(e);
      ends.set(id, e);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  const machine = (e: End) =>
    "assetId" in e ? machines.get(e.assetId) : undefined;
  const label = (e: End) =>
    "role" in e
      ? e.role
      : "resourceId" in e
        ? resources.get(e.resourceId)?.name
        : machine(e)?.name;
  const kind = (e: End) =>
    "role" in e
      ? "Role"
      : "resourceId" in e
        ? "Model resource"
        : names[machine(e)!.kind];
  const focus = picked
    ? (ends.get(picked) ?? items[0]?.flow.to ?? ends.values().next().value)
    : undefined;
  return { assets, items, ends, counts, machine, label, kind, focus };
}
