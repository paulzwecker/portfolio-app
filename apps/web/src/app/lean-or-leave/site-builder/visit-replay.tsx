import { Truck, UserRound } from "lucide-react";
import type { Site } from "./model";
import type { ProcessGraph, ProcessResult } from "./process-v7";
import { visitsAt } from "./process-visits";
import "./visit-replay.css";

export function VisitReplay({
  site,
  graph,
  result,
  minute,
}: {
  site: Site;
  graph: ProcessGraph;
  result: ProcessResult;
  minute: number;
}) {
  const visits = visitsAt(site, graph, result, minute);
  if (!visits.length) return null;
  const traced = new Set(
    graph.groups
      .filter((g) => visits.some((v) => v.id === g.id))
      .flatMap((g) => g.shared!.members.map((m) => m.id)),
  );
  const sources = new Set(
    graph.blocks
      .filter((b) => traced.has(b.id))
      .flatMap((b) => [b.assetId, ...(b.alternatives ?? [])]),
  );
  const mapped = site.assets.filter((a) => sources.has(a.id));
  return (
    <section className="vr-visits" aria-label="Temporary visits">
      <h4>
        Temporary visits{" "}
        <span>
          {visits.filter((v) => v.present).length} active · {visits.length}{" "}
          scheduled
        </span>
      </h4>
      <div className="vr-board">
        {visits.map((v) => {
          const Icon = v.kind === "visitor" ? UserRound : Truck;
          return (
            <div key={v.id} data-present={v.present} data-wait={v.waiting}>
              <strong>
                <Icon size={16} />
                {v.name}
                {v.when !== undefined && (
                  <small>
                    {v.present ? "Since " : "At "}+{v.when} min
                  </small>
                )}
              </strong>
              <span>{v.status}</span>
              {v.location && <b>{v.location}</b>}
              {v.equipment && <span>{v.equipment}</span>}
              {v.cargo && (
                <div className="vr-cargo">
                  <progress
                    aria-label={v.name + " · Units checked"}
                    value={v.cargo.checked}
                    max={v.cargo.total}
                  />
                  <span>
                    {v.cargo.checked} of {v.cargo.total} checked · Handling{" "}
                    {v.cargo.id} · Lot {v.cargo.lot}
                  </span>
                </div>
              )}
              {v.requested && !v.status.includes(v.requested) && (
                <small>Requested · {v.requested}</small>
              )}
            </div>
          );
        })}
      </div>
      {mapped.length > 0 && (
        <div className="vr-map">
          <svg
            role="img"
            aria-label="Plant map with active visits"
            viewBox={`0 0 ${site.width} ${site.height}`}
          >
            {site.assets.map((a) => (
              <rect
                key={a.id}
                x={a.x}
                y={a.y}
                width={a.width}
                height={a.height}
                data-linked={sources.has(a.id)}
              />
            ))}
            {mapped.map((a, i) => {
              const active = visits.some((v) => v.occupied.includes(a.id));
              const size = Math.max(site.width, site.height) / 42;
              return (
                <g
                  key={a.id}
                  transform={`translate(${Math.min(site.width - size, Math.max(size, a.x + a.width / 2))} ${Math.min(site.height - size, Math.max(size, a.y + a.height / 2))})`}
                  data-present={active}
                >
                  <circle r={size} />
                  <text textAnchor="middle" y={size * 0.36} fontSize={size}>
                    {i + 1}
                  </text>
                </g>
              );
            })}
          </svg>
          <ol>
            {mapped.map((a) => (
              <li key={a.id}>
                <strong>{a.name}</strong> ·{" "}
                {visits
                  .filter((v) => v.occupied.includes(a.id))
                  .map((v) => v.name)
                  .join(", ") || "No active visit"}
              </li>
            ))}
          </ol>
        </div>
      )}
      <p>
        {mapped.length
          ? "Only mapped resources are shown on the plant map."
          : "These visits use process resources. Choose a plant location in the linked settings to show it on the map."}{" "}
        Tracking ends at the module exit.
      </p>
    </section>
  );
}
