import { Boxes, ChevronDown } from "lucide-react";
import { clock, duration } from "./batch-engine";
import type { Site } from "./model";
import type { WeekLot, WeekProcessRun, WeekResult } from "./week-model";

function stamp(at: number) {
  return at < 0 ? duration(-at) + " before week start" : clock(at);
}

export function Visits({
  site,
  visit,
  approval,
}: {
  site: Site;
  visit: WeekProcessRun;
  approval?: boolean;
}) {
  const model = site.workflows?.find((m) => m.id === visit.modelId);
  const names = new Map(model?.graph.blocks.map((b) => [b.id, b.name]));
  const longestWait = visit.result.steps.reduce<
    (typeof visit.result.steps)[number] | undefined
  >(
    (current, step) => (step.wait > (current?.wait ?? 0) ? step : current),
    undefined,
  );
  return (
    <details>
      <summary>
        {approval
          ? "Purchase approval"
          : visit.stage === "receiving"
            ? "Incoming inspection"
            : "Picking and issue"}{" "}
        · {duration(visit.result.duration)}
        <ChevronDown size={16} />
      </summary>
      {longestWait && (
        <p>
          Longest wait before work ·{" "}
          {names.get(longestWait.blockId) ?? "Handover"} ·{" "}
          {duration(longestWait.wait)}
        </p>
      )}
      {visit.result.events.map((e, i) =>
        e.state === "done" && names.has(e.blockId) ? (
          <p key={i}>
            {stamp(visit.started + e.at)} · {names.get(e.blockId)}{" "}
            {(e.outcome ||
              model?.graph.blocks.find((b) => b.id === e.blockId)?.read) && (
              <b> · {e.reason}</b>
            )}
          </p>
        ) : null,
      )}
      <small>
        Seed {visit.seed} · {visit.result.personMinutes} person-min
      </small>
    </details>
  );
}

export function InventoryTrace({
  site,
  lot,
  run,
}: {
  site: Site;
  lot: WeekLot;
  run: WeekResult;
}) {
  if (!lot.stockUses?.length) return null;
  const ids = new Set(lot.stockUses.map((u) => u.lotId));
  const records = run.inventory?.filter((r) => ids.has(r.id));
  if (!records?.length) return null;
  const consumers = new Map<string, Set<string>>();
  for (const batch of run.lots)
    for (const { lotId } of batch.stockUses ?? []) {
      if (!ids.has(lotId)) continue;
      const batches = consumers.get(lotId) ?? new Set<string>();
      batches.add(batch.id);
      consumers.set(lotId, batches);
    }
  return (
    <section className="wtrace-box" aria-label="Material supply">
      <h4>
        <Boxes size={16} /> Material supply
      </h4>
      {records.map((row) => {
        const mat = site.materials?.find((m) => m.id === row.materialId);
        const policy = site.inventory?.find(
          (p) => p.materialId === row.materialId,
        );
        const store = site.assets.find((a) => a.id === policy?.locationId);
        const count = consumers.get(row.id)?.size ?? 0;
        const amount = (n: number) =>
          n.toLocaleString("en-GB", { maximumFractionDigits: 4 }) +
          " " +
          (mat?.unit ?? "");
        return (
          <article className="inv-source" key={row.id}>
            <strong>
              {mat?.name} · {row.id}
            </strong>
            <p>
              {store?.name} · {amount(row.quantity)} · {row.status}
              {count > 1 && " · Shared by " + count + " batches"}
            </p>
            <p>
              {row.source === "stock"
                ? "Opening stock"
                : (row.status === "due" ? "Expected " : "Arrival ") +
                  stamp(row.arrival)}
              {row.readyAt !== undefined &&
                row.source !== "stock" &&
                " · Released " + stamp(row.readyAt)}
              {row.expires !== undefined && " · Expires " + stamp(row.expires)}
            </p>
            {row.deliveryNumber !== undefined && (
              <p>
                {row.supplierId ?? "Default supplier"} · Receipt{" "}
                {row.deliveryNumber}
                {row.inspectionDue !== undefined &&
                  (row.inspectionDue
                    ? " · Inspection due"
                    : " · Outside sample")}
              </p>
            )}
            {row.reason && <p>{row.reason}</p>}
            {row.approval && (
              <Visits site={site} visit={row.approval} approval />
            )}
            {row.inspection && <Visits site={site} visit={row.inspection} />}
            {lot.stockUses
              ?.filter((u) => u.lotId === row.id)
              .map((u, i) => (
                <p key={i}>
                  {u.operation} · {amount(u.amount)} ·{" "}
                  <b>
                    {u.issuedAt === undefined
                      ? "Reserved"
                      : "Issued " + stamp(u.issuedAt)}
                  </b>
                </p>
              ))}
          </article>
        );
      })}
      {lot.stockRuns?.map((visit, i) => (
        <div className="inv-source" key={i}>
          <small>{visit.itemId}</small>
          <Visits visit={visit} site={site} />
        </div>
      ))}
    </section>
  );
}
