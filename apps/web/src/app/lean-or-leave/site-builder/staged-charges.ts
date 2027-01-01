import { preparationSupply } from "./cargo-stock";
import { holdsLot } from "./process-ports";
import type { ProcessGraph, ProcessResult } from "./process-v7";

// Only explicit, independent, one-to-one material handovers can release
// in stages. A join, a shared truck used by several orders, or a further
// approval must retain the ordinary all-input gate.
export function stagedCharges(graph: ProcessGraph) {
  const calls = graph.blocks.filter((b) => b.cargoAction === "supply");
  if (calls.length < 2) return;
  const outputs = new Map<
    string,
    { weigh: string; exit: string; quantity: number }
  >();
  for (const weigh of graph.blocks) {
    if (weigh.cargoAction !== "weigh") continue;
    const source = preparationSupply(graph, weigh);
    if (
      !source?.materialId ||
      !source.demandQuantity ||
      outputs.has(source.materialId)
    )
      return;
    const next = graph.edges.filter(
      (e) =>
        e.from === weigh.id &&
        e.kind === "material" &&
        graph.blocks.find((b) => b.id === e.to)?.cargoAction !== "return",
    );
    if (next.length !== 1 || next[0].when || next[0].minutes) return;
    const terminal = graph.blocks.find((b) => b.id === next[0].to);
    if (
      !terminal ||
      terminal.kind !== "event" ||
      holdsLot(terminal) ||
      graph.edges.some((e) => e.from === terminal.id) ||
      graph.edges.filter((e) => e.to === terminal.id).length !== 1
    )
      return;
    outputs.set(source.materialId, {
      weigh: weigh.id,
      exit: terminal.id,
      quantity: source.demandQuantity,
    });
  }
  if (outputs.size === calls.length) return outputs;
}
export type StagedCharges = NonNullable<ReturnType<typeof stagedCharges>>;

export function chargeReadyAt(
  result: ProcessResult,
  port: { weigh: string; exit: string },
) {
  const release = result.steps.find((s) => s.blockId === port.exit);
  const weighed = result.steps.find((s) => s.blockId === port.weigh);
  if (release?.state === "done" && weighed?.state === "done")
    return release.end;
}
