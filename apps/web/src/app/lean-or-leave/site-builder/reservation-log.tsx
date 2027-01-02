import type { Site } from "./model";
import type { ProcessGraph, ProcessResult } from "./process-v7";
import { reservationHistory } from "./reservation-history";
import { visitLabels } from "./process-visits";
import "./reservation-log.css";

export function ReservationLog({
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
  if (!graph.blocks.some((b) => b.holdUntil || b.alternatives?.length))
    return null;
  const uses = reservationHistory(graph, result, minute);
  const names = new Map(
    [...site.assets, ...(graph.resources ?? [])].map((a) => [a.id, a.name]),
  );
  const labels = visitLabels(site, graph);
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  const width = Math.max(1, minute);
  return (
    <details className="reservation-log">
      <summary>
        Resource reservations · {uses.filter((u) => u.end === undefined).length}{" "}
        active
      </summary>
      {!uses.length ? (
        <p>No requests granted yet.</p>
      ) : (
        <ol aria-label="Resource reservations">
          {uses.map((row, i) => {
            const block = blocks.get(row.stepId)!;
            const release = block.holdUntil && blocks.get(block.holdUntil);
            const fallback = block.assetId !== row.resourceId;
            const end = row.end ?? minute;
            return (
              <li key={i} data-held={row.end === undefined}>
                <div>
                  <strong>
                    {[labels.get(row.stepId), names.get(row.resourceId)]
                      .filter(Boolean)
                      .join(" · ")}
                  </strong>
                  <span>
                    {block.name}
                    {release && " → " + release.name}
                  </span>
                  {fallback && (
                    <span>Alternative to {names.get(block.assetId!)}</span>
                  )}
                </div>
                <div>
                  <span>
                    {format(row.start)} –{" "}
                    {row.end === undefined ? "now" : format(row.end)}
                  </span>
                  <div className="res-track" aria-hidden="true">
                    <i
                      style={{
                        left: (100 * row.start) / width + "%",
                        width: (100 * (end - row.start)) / width + "%",
                      }}
                    />
                  </div>
                </div>
                <strong>
                  {row.end === undefined
                    ? "Held"
                    : row.cancelled
                      ? "Released on cancellation"
                      : "Released"}{" "}
                  · {end - row.start} min
                </strong>
              </li>
            );
          })}
        </ol>
      )}
    </details>
  );
}
