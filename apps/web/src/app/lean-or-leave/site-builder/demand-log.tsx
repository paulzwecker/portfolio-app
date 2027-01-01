import { MixerTrialPanel } from "./mixer-trial-panel";
import {
  cargoStockAt,
  validDemand,
  deliveryPoints,
  type CargoStockRow,
} from "./cargo-stock";
import { demandReached, DemandTotal } from "./demand-quantity";
import type { Site } from "./model";
import type {
  ProcessBlock,
  ProcessResult,
  ProcessGraph,
  ProcessEvent,
  ProcessStep,
} from "./process-v7";
import { PreparationLog } from "./preparation-log";
import "./demand-log.css";

type Outlook = {
  id: string;
  plan: { end?: number };
  forecast: { end?: number };
};

// A stock event names the action handling the pack. Two requests for
// the same material can therefore never claim each other's deliveries.
function amountsByRequest(
  stock: CargoStockRow[],
  result: ProcessResult,
  minute: number,
) {
  const totals = new Map<
    string,
    {
      delivered: DemandTotal;
      moving: DemandTotal;
      reserved: DemandTotal;
      staged: DemandTotal;
      slots: Set<string>;
    }
  >();
  function entryFor(id: string) {
    const entry = totals.get(id) ?? {
      delivered: DemandTotal.zero,
      moving: DemandTotal.zero,
      reserved: DemandTotal.zero,
      staged: DemandTotal.zero,
      slots: new Set<string>(),
    };
    totals.set(id, entry);
    return entry;
  }
  // Delivery is historical. A later weighing or reissue must never erase
  // a completed order or credit a second order for the full initial pack.
  for (const event of result.stock ?? []) {
    if (event.at > minute || event.delivered === undefined) continue;
    const entry = entryFor(event.blockId);
    entry.delivered = entry.delivered.plus(event.delivered);
  }
  for (const row of stock) {
    if (!row.reserved && !row.deliveryPointId) continue;
    const entry = entryFor(row.blockId);
    const amount = row.remaining ?? row.actual;
    if (row.deliveryPointId) {
      entry.slots.add(JSON.stringify([row.sourceId, row.carrierId.trim()]));
      if (row.state === "issued") entry.staged = entry.staged.plus(amount);
    }
    if (row.reserved) {
      const field = row.awaitingPickup ? "reserved" : "moving";
      entry[field] = entry[field].plus(amount);
    }
  }
  return totals;
}

// Read only elapsed events. The final step summary includes later waits,
// cancelled work and the final outcome regardless of the replay minute.
function requestAt(result: ProcessResult, id: string, minute: number) {
  let ready: number | undefined;
  let waitingSince: number | undefined;
  let waited = 0;
  let current: ProcessEvent | undefined;
  for (const event of result.events) {
    if (event.at > minute || event.blockId !== id) continue;
    if (event.state === "ready") ready ??= event.at;
    if (
      ready === undefined &&
      event.state !== "skipped" &&
      event.state !== "blocked"
    )
      continue;
    if (event.state === "waiting") waitingSince ??= event.at;
    else if (waitingSince !== undefined) {
      waited += event.at - waitingSince;
      waitingSince = undefined;
    }
    current = event;
  }
  if (waitingSince !== undefined) waited += minute - waitingSince;
  return { current, ready, waited };
}

function isDemand(
  block: ProcessBlock,
): block is ProcessBlock & { demandQuantity: number } {
  return block.cargoAction === "supply" && validDemand(block.demandQuantity);
}

export function DemandLog({
  site,
  graph,
  result,
  minute,
  format = (at) => "+" + at + " min",
  outlook,
  trial,
}: {
  site: Site;
  graph: ProcessGraph;
  result: ProcessResult;
  minute: number;
  format?: (at: number) => string;
  outlook?: Outlook[];
  trial?: boolean;
}) {
  const requests = graph.blocks.filter(isDemand);
  if (!requests.length) return null;
  const steps = new Map(result.steps.map((step) => [step.blockId, step]));
  const included = requests.filter((b) => steps.has(b.id));
  if (!included.length) return null;
  const stock = cargoStockAt(result, minute);
  const totals = amountsByRequest(stock, result, minute);
  const occupied = new Map<string, Set<string>>();
  for (const row of stock)
    if (row.deliveryPointId) {
      const ids = occupied.get(row.deliveryPointId) ?? new Set<string>();
      ids.add(JSON.stringify([row.sourceId, row.carrierId.trim()]));
      occupied.set(row.deliveryPointId, ids);
    }
  const rows = included.map((block) => {
    const total = totals.get(block.id);
    const delivered = total?.delivered.value ?? 0;
    const moving = total?.moving.value ?? 0;
    const point =
      block.to &&
      deliveryPoints(site, graph, block).find((p) => p.id === block.to);
    const target = block.demandQuantity;
    const filled = demandReached(delivered, target);
    const surplus = !demandReached(target, delivered) ? delivered - target : 0;
    const { current, ready, waited } = requestAt(result, block.id, minute);
    return {
      block,
      point,
      total,
      target,
      delivered,
      moving,
      filled,
      surplus,
      current,
      ready,
      waited,
    };
  });
  const count = rows.filter((row) => row.filled).length;
  return (
    <>
      <details className="demand-log">
        <summary>
          Production demand · {count} of {rows.length} filled
        </summary>
        {rows.map(
          ({
            block,
            point,
            total,
            target,
            delivered,
            moving,
            filled,
            surplus,
            current,
            ready,
            waited,
          }) => {
            const material = site.materials?.find(
              (m) => m.id === block.materialId,
            );
            const amount = (n: number) =>
              Number(n.toPrecision(14)) + " " + (material?.unit ?? "");
            const skipped = current?.state === "skipped";
            const blocked = current?.state === "blocked";
            const status = skipped
              ? "Skipped"
              : blocked
                ? "Blocked"
                : filled
                  ? "Filled"
                  : moving
                    ? "In transit"
                    : ready === undefined
                      ? "Not requested yet"
                      : "Waiting";
            const timing = outlook?.find((row) => row.id === block.id);
            const completed =
              current?.state === "done" ? current.at : undefined;
            const forecast = timing?.forecast.end;
            const planned = timing?.plan.end;
            const observed = completed ?? minute;
            return (
              <div
                role="region"
                key={block.id}
                aria-label={block.name}
                data-state={status}
              >
                <div className="demand-heading">
                  <strong>
                    {block.name} · {material?.name ?? "Missing material"}
                  </strong>
                  <b>
                    {status}
                    {completed !== undefined && " at " + format(completed)}
                  </b>
                </div>
                <div className="demand-totals">
                  <span>
                    Requested <strong>{amount(target)}</strong>
                  </span>
                  <span>
                    Delivered <strong>{amount(delivered)}</strong>
                  </span>
                  <span>
                    In transit <strong>{amount(moving)}</strong>
                  </span>
                  {surplus > 0 ? (
                    <span>
                      Surplus <strong>{amount(surplus)}</strong>
                    </span>
                  ) : (
                    <span>
                      Outstanding{" "}
                      <strong>{amount(filled ? 0 : target - delivered)}</strong>
                    </span>
                  )}
                </div>
                {point && (
                  <p>
                    <strong>{point.name}</strong> ·{" "}
                    {occupied.get(point.id)?.size ?? 0}/{point.capacity} slots
                    held by this process · {total?.slots.size ?? 0} for this
                    order
                    <br />
                    Reserved in storage{" "}
                    <strong>{amount(total?.reserved.value ?? 0)}</strong> · At
                    delivery point{" "}
                    <strong>{amount(total?.staged.value ?? 0)}</strong>
                  </p>
                )}
                {ready !== undefined && (
                  <p>
                    Requested at {format(ready)} · Waited {waited} min
                    {moving > 0 &&
                      " · In transit counts toward outstanding until delivery."}
                  </p>
                )}
                {current && (blocked || current.state === "waiting") && (
                  <p>{current.reason}</p>
                )}
                {!skipped && planned !== undefined && (
                  <p>
                    Planned delivery {format(planned)}
                    {completed === undefined &&
                      forecast !== undefined &&
                      " · Forecast " + format(forecast)}
                    {observed > planned &&
                      " · " + (observed - planned) + " min late"}
                  </p>
                )}
                {!skipped && (
                  <FollowingWork
                    graph={graph}
                    request={block.id}
                    steps={steps}
                    deliveredAt={completed}
                    minute={minute}
                    format={format}
                  />
                )}
              </div>
            );
          },
        )}
      </details>
      <PreparationLog {...{ site, graph, result, minute, format }} />
      {trial && <MixerTrialPanel {...{ site, graph, result, minute }} />}
    </>
  );
}

// A scheduled start can be earlier than the model's forecast start. Only
// compare against observed completion of the other mandatory inputs. Time
// spent later queuing for a machine is separate from the material delay.
function FollowingWork({
  request,
  graph,
  steps,
  deliveredAt,
  minute,
  format,
}: {
  request: string;
  graph: ProcessGraph;
  steps: Map<string, ProcessStep>;
  deliveredAt?: number;
  minute: number;
  format: (at: number) => string;
}) {
  const outputs = new Set(
    graph.edges
      .filter(
        (edge) =>
          edge.from === request && edge.kind === "material" && !edge.minutes,
      )
      .map((edge) => edge.to),
  );
  return graph.blocks
    .filter((b) => outputs.has(b.id) && b.kind === "activity")
    .map((b) => {
      const start = steps.get(b.id)?.start;
      const prerequisites = graph.edges.filter(
        (e) => e.to === b.id && e.from !== request,
      );
      const times = prerequisites.map((edge) => {
        const source = steps.get(edge.from);
        return !edge.minutes &&
          source?.state === "done" &&
          source.end !== undefined &&
          source.end <= minute
          ? source.end
          : undefined;
      });
      const ready =
        b.inputRequired && times.length && times.every((t) => t !== undefined)
          ? Math.max(...times)
          : undefined;
      if (deliveredAt === undefined && ready !== undefined)
        return (
          <p key={b.id}>
            {b.name} waiting for material since {format(ready)}.
          </p>
        );
      const started = start !== undefined && start <= minute;
      const delay =
        ready !== undefined && deliveredAt !== undefined
          ? deliveredAt - ready
          : 0;
      if (!started && delay <= 0) return null;
      return (
        <p key={b.id}>
          {b.name}
          {started && " started at " + format(start)}
          {delay > 0 &&
            " · Material arrived " + delay + " min after the other inputs."}
        </p>
      );
    });
}
