import { cargoDestinations, preparationSupply } from "./cargo-stock";
import type { Site } from "./model";
import type { ProcessBlock, ProcessGraph } from "./process-v7";

export function usesManifest(action?: string) {
  return (
    action === "store" ||
    action === "inspect" ||
    action === "issue" ||
    action === "remove"
  );
}

export function hasStockDestination(action?: string) {
  return action === "store" || action === "supply" || action === "return";
}

export function returnDestinations(
  site: Site,
  graph: ProcessGraph,
  block: ProcessBlock,
) {
  const materialId = preparationSupply(graph, block)?.materialId;
  return materialId
    ? cargoDestinations(site, graph, [{ materialId }])
    : (graph.resources ?? []);
}
