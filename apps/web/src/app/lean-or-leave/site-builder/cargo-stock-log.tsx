import { cargoStockAt, type CargoStockRow } from "./cargo-stock";
import type { Site } from "./model";
import type { ProcessGraph, ProcessResult } from "./process-v7";
import { visitLabels } from "./process-visits";
import { asLocation, sourceId, sourceScope, usageAt } from "./storage-uses";
import "./cargo-log.css";

const states = {
  dock: "At receiving",
  moving: "In transit",
  stored: "Stored",
  issued: "Issued",
  removed: "Removed",
  consumed: "Weighed",
  remaining: "Awaiting return",
};
const qualities = {
  unchecked: "Unchecked",
  testing: "Testing",
  released: "Released",
  blocked: "Blocked",
};

type MaterialBalance = Pick<
  CargoStockRow,
  "materialId" | "unit" | "available"
> & {
  stored: number;
};

function stockSummary(rows: CargoStockRow[]) {
  const occupied = new Map<string, Set<string>>();
  const reserved = new Set<string>();
  const totals = new Map<string, MaterialBalance>();
  const balances = new Map<
    string,
    {
      stored: number;
      available: number;
      pending: number;
      blocked: number;
      issuing: number;
    }
  >();
  for (const row of rows) {
    // Repeated visits can carry different pallets with identical labels.
    const carrier = JSON.stringify([row.sourceId, row.carrierId.trim()]);
    if (row.state === "stored" && row.locationId) {
      const area = occupied.get(row.locationId) ?? new Set<string>();
      area.add(carrier);
      occupied.set(row.locationId, area);
    }
    if (row.state === "moving") reserved.add(carrier);
    const { materialId, unit } = row;
    const key = JSON.stringify([materialId, unit]);
    const total = totals.get(key) ?? {
      materialId,
      unit,
      stored: 0,
      available: 0,
    };
    if (row.state === "stored") {
      total.stored += row.remaining ?? row.actual;
      const byUnit = balances.get(unit) ?? {
        stored: 0,
        available: 0,
        pending: 0,
        blocked: 0,
        issuing: 0,
      };
      byUnit.stored += row.remaining ?? row.actual;
      byUnit.available += row.available;
      if (row.quality === "blocked")
        byUnit.blocked += row.remaining ?? row.actual;
      if (row.quality === "released" && row.reserved)
        byUnit.issuing += row.remaining ?? row.actual;
      if (row.quality === "testing" || row.quality === "unchecked")
        byUnit.pending += row.remaining ?? row.actual;
      balances.set(unit, byUnit);
    }
    total.available += row.available;
    totals.set(key, total);
  }
  return { occupied, reserved: reserved.size, totals, balances };
}

export function CargoStockLog({
  site,
  graph,
  result,
  minute,
  format = (at) => "+" + at + " min",
}: {
  site: Site;
  graph: ProcessGraph;
  result: ProcessResult;
  minute: number;
  format?: (at: number) => string;
}) {
  const rows = cargoStockAt(result, minute);
  const { occupied, reserved, totals, balances } = stockSummary(rows);
  const slots = [...occupied.values()].reduce(
    (sum, area) => sum + area.size,
    0,
  );
  const available = rows.filter((row) => row.available > 0).length;
  const materials = new Map(site.materials?.map((m) => [m.id, m.name]));
  const visits = visitLabels(site, graph);
  const sources = new Map(graph.blocks.map((b) => [b.id, b.name]));
  const locations = new Map(
    [...site.assets, ...(graph.resources ?? [])].map((a) => [a.id, a.name]),
  );
  function location(id: string) {
    if (!locations.has(id)) {
      const asset = site.assets.find((a) => a.id === sourceId(id));
      if (!asset) return id;
      const scope = sourceScope({ ...asset, id });
      locations.set(
        id,
        asLocation(asset, usageAt(asset, scope), asset.capacity).name,
      );
    }
    return locations.get(id);
  }
  return (
    <details className="cargo-stock-log">
      <summary>
        Storage &amp; quality · {slots} occupied{" "}
        {slots === 1 ? "slot" : "slots"} · {available}{" "}
        {available === 1 ? "unit" : "units"} available
      </summary>
      <section aria-label="Storage & quality">
        {!rows.length ? (
          <p>No cargo received yet.</p>
        ) : (
          <>
            <p>
              Each stored carrier occupies one slot in this run. Only released
              units in storage are available.
              {reserved > 0 &&
                " In transit · " +
                  reserved +
                  (reserved === 1 ? " slot reserved." : " slots reserved.")}
            </p>
            {graph.resources?.map((resource) => {
              const count = occupied.get(resource.id)?.size;
              return (
                count && (
                  <p key={resource.id}>
                    <strong>{resource.name}</strong> · {count} of{" "}
                    {resource.capacity}{" "}
                    {resource.capacity === 1 ? "slot" : "slots"} occupied
                  </p>
                )
              );
            })}
            {Array.from(balances, ([unit, amounts]) => {
              const label = (n: number) =>
                Number(n.toPrecision(14)) + " " + unit;
              return (
                <div key={unit} className="cargo-balance">
                  <span>
                    In storage <strong>{label(amounts.stored)}</strong>
                  </span>
                  <span>
                    Available <strong>{label(amounts.available)}</strong>
                  </span>
                  <span>
                    Awaiting result <strong>{label(amounts.pending)}</strong>
                  </span>
                  <span>
                    Blocked <strong>{label(amounts.blocked)}</strong>
                  </span>
                  {amounts.issuing > 0 && (
                    <span>
                      Reserved for issue{" "}
                      <strong>{label(amounts.issuing)}</strong>
                    </span>
                  )}
                </div>
              );
            })}
            <h4>Stock by material</h4>
            <ul aria-label="Stock by material">
              {Array.from(totals, ([key, total]) => (
                <li key={key}>
                  <div>
                    <strong>
                      {materials.get(total.materialId) ?? total.materialId}
                    </strong>
                  </div>
                  <strong>
                    Stored {Number(total.stored.toPrecision(14))} {total.unit}
                  </strong>
                  <strong data-issue={total.available ? false : undefined}>
                    Available {Number(total.available.toPrecision(14))}{" "}
                    {total.unit}
                  </strong>
                </li>
              ))}
            </ul>
            <h4>Stock by unit</h4>
            <ol aria-label="Stock by unit">
              {rows.map((row) => {
                const place = row.locationId ?? row.deliveryPointId;
                const name = place && location(place);
                return (
                  <li key={JSON.stringify([row.sourceId, row.unitId])}>
                    <div>
                      <strong>
                        {row.unitId} ·{" "}
                        {materials.get(row.materialId) ?? row.materialId}
                      </strong>
                      <span>
                        Lot {row.lot} · Carrier {row.carrierId}
                      </span>
                      <span>
                        {visits.get(row.sourceId) ?? sources.get(row.sourceId)}{" "}
                        · {format(row.at)}
                      </span>
                    </div>
                    <div>
                      <strong>
                        {row.state === "issued" && row.deliveryPointId
                          ? "At delivery point"
                          : states[row.state]}
                        {name && " · " + name}
                      </strong>
                      <span
                        data-issue={
                          row.quality === "blocked"
                            ? true
                            : row.quality === "released"
                              ? false
                              : undefined
                        }
                      >
                        {qualities[row.quality]}
                        {row.awaitingPickup
                          ? " · Reserved in storage"
                          : row.reserved && " · Reserved for withdrawal"}
                        {row.reserved &&
                          row.deliveryPointId &&
                          " · In transit to " + location(row.deliveryPointId)}
                      </span>
                    </div>
                    <div>
                      <span>
                        Actual {row.actual} {row.unit}
                      </span>
                      {row.remaining !== undefined &&
                        row.remaining !== row.actual && (
                          <span>
                            Remaining {Number(row.remaining.toPrecision(14))}{" "}
                            {row.unit}
                          </span>
                        )}
                      <strong>
                        Available {Number(row.available.toPrecision(14))}{" "}
                        {row.unit}
                      </strong>
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </section>
    </details>
  );
}
