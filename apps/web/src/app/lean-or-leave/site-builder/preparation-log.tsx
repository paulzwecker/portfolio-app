import { preparationSupply, type CargoStockEvent } from "./cargo-stock";
import { DemandTotal } from "./demand-quantity";
import type { Site } from "./model";
import type { ProcessGraph, ProcessResult } from "./process-v7";
import { visitLabels } from "./process-visits";
import { sourceId } from "./storage-uses";

type Props = {
  site: Site;
  graph: ProcessGraph;
  result: ProcessResult;
  minute: number;
  format: (at: number) => string;
};

function total(
  rows: CargoStockEvent[],
  key: "remaining" | "weighed" | "returned",
) {
  return rows.reduce((sum, row) => sum.plus(row[key] ?? 0), DemandTotal.zero)
    .value;
}

// Replay from observed outcomes only. In particular a planned quantity
// is not evidence that a specific drum has been opened or put back.
export function PreparationLog({ site, graph, result, minute, format }: Props) {
  const steps = new Map(result.steps.map((step) => [step.blockId, step]));
  const scales = graph.blocks.filter(
    (b) => b.cargoAction === "weigh" && steps.has(b.id),
  );
  if (!scales.length) return null;
  const events = (result.stock ?? []).filter((e) => e.at <= minute);
  const completed = new Set(
    events.filter((e) => e.weighed !== undefined).map((e) => e.blockId),
  );
  const names = new Map(
    [...site.assets, ...(graph.resources ?? [])].map((a) => [a.id, a.name]),
  );
  const visits = visitLabels(site, graph);
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  const receipts = new Map(
    (result.cargo ?? [])
      .filter((c) => c.at <= minute)
      .map((c) => [JSON.stringify([c.blockId, c.id]), c]),
  );
  const latest = new Map(
    result.events.filter((e) => e.at <= minute).map((e) => [e.blockId, e]),
  );
  return (
    <details className="demand-log preparation-log">
      <summary>
        Material preparation · {completed.size} of {scales.length} weighed
      </summary>
      {scales.map((scale) => {
        const demand = preparationSupply(graph, scale);
        if (!demand) return null;
        const material = site.materials?.find(
          (m) => m.id === demand.materialId,
        );
        const amount = (n: number) =>
          Number(n.toPrecision(14)) + " " + (material?.unit ?? "");
        const prior = blocks.get(
          graph.edges.find((e) => e.to === scale.id && e.kind === "material")
            ?.from ?? "",
        );
        const oven =
          prior?.cargoAction === "preheat" ? steps.get(prior.id) : undefined;
        const back = graph.blocks.find(
          (b) =>
            b.cargoAction === "return" &&
            graph.edges.some(
              (e) =>
                e.to === b.id && e.from === scale.id && e.kind === "material",
            ),
        );
        const portions = events.filter(
          (e) => e.blockId === scale.id && e.weighed !== undefined,
        );
        const remainder = total(portions, "remaining");
        const returned = back
          ? events.filter(
              (e) => e.blockId === back.id && e.returned !== undefined,
            )
          : [];
        const returnedAt = returned[0]?.at;
        const state = latest.get(scale.id);
        const status = portions.length
          ? "Weighed at " + format(portions[0].at)
          : state?.state === "active"
            ? "Weighing"
            : state?.state === "skipped" || state?.state === "blocked"
              ? "Not weighed"
              : "Waiting";
        const destination = returned[0]?.locationId;
        const returnStep = back && latest.get(back.id);
        return (
          <div
            key={scale.id}
            role="region"
            aria-label={scale.name}
            data-state={portions.length ? "Filled" : status}
          >
            <div className="demand-heading">
              <strong>
                {scale.name} · {material?.name}
              </strong>
              <b>{status}</b>
            </div>
            {oven && (
              <p>
                {prior?.name} ·{" "}
                {oven.start === undefined || oven.start > minute
                  ? "Not started"
                  : format(oven.start) +
                    " – " +
                    (oven.end !== undefined && oven.end <= minute
                      ? format(oven.end)
                      : "In progress")}
              </p>
            )}
            <div className="demand-totals">
              <span>
                Required <strong>{amount(demand.demandQuantity!)}</strong>
              </span>
              <span>
                Weighed{" "}
                <strong>
                  {portions.length ? amount(total(portions, "weighed")) : "—"}
                </strong>
              </span>
              <span>
                Remaining{" "}
                <strong>{portions.length ? amount(remainder) : "—"}</strong>
              </span>
              <span>
                Returned to storage{" "}
                <strong>
                  {returned.length ? amount(total(returned, "returned")) : "—"}
                </strong>
              </span>
            </div>
            {!portions.length &&
              state &&
              (state.state === "waiting" || state.state === "blocked") && (
                <p>{state.reason}</p>
              )}
            {remainder > 0 && (
              <p>
                {returnedAt !== undefined
                  ? "Returned at " +
                    format(returnedAt) +
                    " · " +
                    (destination &&
                      (names.get(destination) ??
                        names.get(sourceId(destination))))
                  : !back
                    ? "Held at preparation · No return step"
                    : returnStep?.state === "active"
                      ? "Returning to storage · Not available yet"
                      : (returnStep?.reason ?? "Awaiting return")}
              </p>
            )}
            {!!portions.length && (
              <details className="portion-list">
                <summary>
                  Trace {portions.length}{" "}
                  {portions.length === 1 ? "pack" : "packs"}
                </summary>
                {portions.map((e) => {
                  const key = JSON.stringify([e.sourceId, e.unitId]);
                  const pack = receipts.get(key);
                  return (
                    <p key={key}>
                      {visits.get(e.sourceId) ?? blocks.get(e.sourceId)?.name} ·
                      Lot {pack?.lot} · {pack?.carrierId} · {e.unitId}
                      <br />
                      Weighed {amount(e.weighed!)} · Remaining{" "}
                      {amount(e.remaining!)}
                    </p>
                  );
                })}
              </details>
            )}
          </div>
        );
      })}
    </details>
  );
}
