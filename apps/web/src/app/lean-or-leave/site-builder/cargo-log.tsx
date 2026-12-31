import { CargoStockLog } from "./cargo-stock-log";
import type { Site } from "./model";
import type { CargoTransfer } from "./process-cargo";
import type { ProcessGraph, ProcessResult } from "./process-v7";
import { visitLabels } from "./process-visits";
import "./cargo-log.css";

type Total = Pick<
  CargoTransfer,
  "materialId" | "lot" | "unit" | "expected" | "actual"
> & { count: number; exceptions: number };

function totals(rows: CargoTransfer[]) {
  const sums = new Map<string, Total>();
  for (const row of rows) {
    const { materialId, lot, unit } = row;
    const key = JSON.stringify([materialId, lot, unit]);
    const sum = sums.get(key) ?? {
      materialId,
      lot,
      unit,
      count: 0,
      expected: 0,
      actual: 0,
      exceptions: 0,
    };
    sum.expected += row.expected;
    sum.actual += row.actual;
    sum.count++;
    if (row.status !== "matched") sum.exceptions++;
    sums.set(key, sum);
  }
  return sums;
}

const labels = {
  matched: "Matched",
  damaged: "Damaged",
  variance: "Quantity variance",
  missing: "Missing",
};

function quantities(row: Pick<Total, "expected" | "actual" | "unit">) {
  const actual = Number(row.actual.toPrecision(14));
  const expected = Number(row.expected.toPrecision(14));
  const delta = Number((actual - expected).toPrecision(12));
  return (
    <div>
      <strong>
        {actual} / {expected} {row.unit}
      </strong>
      {delta !== 0 && (
        <span data-issue="true">
          {delta > 0 ? "+" : ""}
          {delta} {row.unit}
        </span>
      )}
    </div>
  );
}

// Only checks already observed at this instant contribute to quantities or
// exception counts. Skipped and interrupted work cannot create new receipts.
export function CargoLog({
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
  const cargo = graph.blocks.filter((b) => b.cargo?.length);
  if (!cargo.length) return null;
  const steps = new Set(result.steps.map((step) => step.blockId));
  if (!cargo.some((b) => steps.has(b.id))) return null;
  const rows = (result.cargo ?? []).filter((row) => row.at <= minute);
  const exceptions = rows.filter((row) => row.status !== "matched").length;
  const materials = new Map(site.materials?.map((m) => [m.id, m.name]));
  const visits = visitLabels(site, graph);
  const names = new Map(graph.blocks.map((b) => [b.id, b.name]));
  const stock = graph.blocks.some((b) => b.cargoAction && steps.has(b.id));
  return (
    <>
      <details className="cargo-log">
        <summary>
          Cargo checks · {rows.length} checked · {exceptions}{" "}
          {exceptions === 1 ? "exception" : "exceptions"}
        </summary>
        <section aria-label="Cargo checks">
          {!rows.length ? (
            <p>No units checked yet.</p>
          ) : (
            <>
              <p>
                Actual / expected for checked units. Exceptions need review.{" "}
                {stock
                  ? "See Storage & quality for the current balances."
                  : "No stock or quality release is recorded."}
              </p>
              <h4>Lot totals</h4>
              <ul aria-label="Lot totals">
                {Array.from(totals(rows), ([key, lot]) => (
                  <li key={key}>
                    <div>
                      <strong>
                        {materials.get(lot.materialId) ?? lot.materialId}
                      </strong>
                      <span>
                        Lot {lot.lot} · {lot.count}{" "}
                        {lot.count === 1 ? "unit" : "units"}
                      </span>
                    </div>
                    {quantities(lot)}
                    <strong data-issue={lot.exceptions > 0}>
                      {lot.exceptions
                        ? lot.exceptions + " to review"
                        : "Matched"}
                    </strong>
                  </li>
                ))}
              </ul>
              <h4>Checked units</h4>
              <ol aria-label="Checked units">
                {rows.map((row) => (
                  <li key={JSON.stringify([row.blockId, row.id])}>
                    <div>
                      <strong>
                        {row.id} ·{" "}
                        {materials.get(row.materialId) ?? row.materialId}
                      </strong>
                      <span>
                        Lot {row.lot} · {row.container} · {row.carrierId}
                      </span>
                      <span>
                        {[
                          visits.get(row.blockId),
                          names.get(row.blockId),
                          format(row.at),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                    {quantities(row)}
                    <strong data-issue={row.status !== "matched"}>
                      {labels[row.status]}
                      {row.damaged && row.status === "missing" && " · Damaged"}
                      {row.status === "damaged" &&
                        row.actual !== row.expected &&
                        " · Quantity variance"}
                    </strong>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      </details>
      {stock && (
        <CargoStockLog
          site={site}
          graph={graph}
          result={result}
          minute={minute}
          format={format}
        />
      )}
    </>
  );
}
