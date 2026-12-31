import { isMachine, type Asset, type Site } from "./model";
import type { ProcessGraph, ProcessBlock } from "./process-v7";
import { retryPaths } from "./process-results";
import { defaultOwner } from "./department-staff";

// A stock balance is owned by physical transfers. Taking an equipment slot
// from that balance would make a pallet disappear or make a full rack usable.
export function reservableAsset(a: Asset): boolean {
  return (
    !a.place &&
    (a.kind === "hall" || a.kind === "room" || a.kind === "lab" || isMachine(a))
  );
}

function neighbours(graph: ProcessGraph, reverse = false) {
  const links = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edge.retryLimit) continue;
    const source = reverse ? edge.to : edge.from;
    if (!links.has(source)) links.set(source, []);
    links.get(source)!.push(reverse ? edge.from : edge.to);
  }
  return links;
}

function reachable(links: Map<string, string[]>, id: string) {
  const ids = new Set([id]);
  for (const x of ids) for (const to of links.get(x) ?? []) ids.add(to);
  return ids;
}

export function upstreamSteps(graph: ProcessGraph, id: string) {
  const prior = reachable(neighbours(graph, true), id);
  return graph.blocks.filter((b) => b.id !== id && prior.has(b.id));
}

export function downstreamSteps(
  graph: ProcessGraph,
  id: string,
): ProcessBlock[] {
  const next = reachable(neighbours(graph), id);
  return graph.blocks.filter((b) => b.id !== id && next.has(b.id));
}

export function reservationIssues(site: Site, graph: ProcessGraph): string[] {
  const requests = graph.blocks.filter(
    (b) => b.holdUntil !== undefined || b.alternatives?.length,
  );
  if (!requests.length) return [];
  const assets = new Map(site.assets.map((a) => [a.id, a]));
  const local = new Set(graph.resources?.map((r) => r.id));
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  const links = neighbours(graph);
  const reverse = neighbours(graph, true);
  const owners = new Map<string, string>();
  for (const group of graph.groups)
    for (const m of group.shared?.members ?? []) owners.set(m.id, group.id);
  const retries = new Set(
    [...retryPaths(graph, []).values()].flatMap((r) => r.members),
  );
  const issues: string[] = [];
  for (const b of requests) {
    const issue = (s: string) => issues.push(b.name + " · " + s);
    if (b.kind !== "activity" || b.read || !b.assetId) {
      issue(
        "Choose a preferred resource on an activity before adding alternatives or a reservation.",
      );
      continue;
    }
    const ids = [b.assetId, ...(b.alternatives ?? [])];
    const choices = new Set(ids);
    if (ids.length > 129 || choices.size !== ids.length)
      issue(
        "Choose up to 128 distinct alternatives, excluding the preferred resource.",
      );
    for (const id of choices) {
      const asset = assets.get(id);
      if (!asset && !local.has(id))
        issue(
          "A reservation resource is missing. Check the preferred resource and alternatives.",
        );
      if (asset && !reservableAsset(asset))
        issue(
          asset.name +
            " cannot be reserved. Choose equipment, a room, a building or a process resource.",
        );
      const owner = b.owner ?? defaultOwner(b, asset);
      if (asset && isMachine(asset) && owner !== "Production")
        issue("Production equipment requires a production activity.");
      if (b.skillId && owner !== "Production")
        issue(
          "Machine qualifications require Production for every alternative.",
        );
    }
    if (b.holdUntil === undefined) continue;
    const release = blocks.get(b.holdUntil);
    const downstream = reachable(links, b.id);
    if (!release || release === b || !downstream.has(b.holdUntil)) {
      issue("Choose a downstream release step in the same process.");
      continue;
    }
    if (owners.get(release.id) !== owners.get(b.id))
      issue(
        "Keep the reservation and its release in the same linked module or outside it.",
      );
    // Include the end step. The resource is still held while that step runs.
    const beforeRelease = reachable(reverse, release.id);
    for (const id of downstream) {
      if (!beforeRelease.has(id)) continue;
      if (retries.has(id)) {
        issue(
          "Keep a reservation outside repeated checks. Release it before the retry or request it afterwards.",
        );
        break;
      }
      const step = blocks.get(id);
      if (!step || step === b) continue;
      if (
        (step.assetId && choices.has(step.assetId)) ||
        step.alternatives?.some((x) => choices.has(x))
      ) {
        issue(
          step.name +
            " requests the reserved resource again before release. Remove the second request or release it earlier.",
        );
        break;
      }
    }
  }
  return [...new Set(issues)];
}
