import { useState } from "react";
import { PanelTopOpen, PanelTopClose, Wrench } from "lucide-react";
import { clock, duration } from "./batch-engine";
import type { WeekResult } from "./week-model";
import type { Site } from "./model";
import type { KanbanEvent } from "./kanban-runtime";
import "./operating-log.css";

const format = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 4 })
  .format;
const labels: Record<KanbanEvent["kind"], string> = {
  signal: "Reorder signal",
  consume: "Consumed",
  wait: "Waiting for stock",
  trip: "Loaded trip",
  delivery: "Delivered",
};

type Props = {
  site: Site;
  run: WeekResult;
  inspect: (lotId: string, at: number, assetId: string) => void;
};

export function OperatingLog({ run, site, inspect }: Props) {
  const [expanded, toggle] = useState(false);
  const [machine, choose] = useState("");
  const [limit, more] = useState(12);
  const { maintenance, kanban } = run;
  if (!maintenance && !kanban) return null;
  const assets = new Map(site.assets.map((a) => [a.id, a.name]));
  const machines = [
    ...new Set([
      ...(maintenance?.counters.map((c) => c.assetId) ?? []),
      ...(kanban?.locations.map((b) => b.machineId) ?? []),
    ]),
  ];
  const selected = machines.includes(machine) ? machine : "";
  const counters =
    maintenance?.counters.filter((c) => !selected || selected === c.assetId) ??
    [];
  const orders =
    maintenance?.orders.filter((o) => !selected || selected === o.assetId) ??
    [];
  const bins =
    kanban?.locations.filter((b) => !selected || selected === b.machineId) ??
    [];
  const places = new Map(bins.map((b) => [b.placeId, b]));
  const issues = kanban?.locations.filter((b) => b.issue) ?? [];
  const events = expanded
    ? (kanban?.events.filter((e) => places.has(e.placeId)) ?? [])
    : [];
  const totals = [
    maintenance &&
      format(maintenance.completed) +
        " / " +
        format(maintenance.orders.length) +
        " services complete · " +
        duration(maintenance.blockedMinutes) +
        " blocked",
    kanban &&
      format(kanban.signals) +
        " Kanban signals · " +
        format(kanban.deliveries) +
        " deliveries · " +
        duration(kanban.waitMinutes) +
        " waiting for stock",
  ].filter(Boolean);
  function lotLink(id: string | undefined, at: number, station: string) {
    return id && run.lots.some((l) => l.id === id) ? (
      <button
        type="button"
        className="op-lot"
        aria-label={"Inspect lot " + id + " at " + clock(at)}
        onClick={() => inspect(id, at, station)}
      >
        {id} ↗
      </button>
    ) : null;
  }
  return (
    <section className="ft-oplog" aria-label="Maintenance and Kanban log">
      <div className="op-heading">
        <div>
          <strong>
            <Wrench size={15} />{" "}
            {maintenance && kanban
              ? "Maintenance and Kanban"
              : maintenance
                ? "Maintenance"
                : "Kanban"}
          </strong>
          <p>{totals.join(" · ")}</p>
          {issues.map((b) => (
            <p role="alert" key={b.placeId}>
              {b.placeId} · {b.issue}
            </p>
          ))}
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => toggle(!expanded)}
        >
          {expanded ? "Close operations" : "Review operations"}{" "}
          {expanded ? <PanelTopClose size={16} /> : <PanelTopOpen size={16} />}
        </button>
      </div>
      {expanded && (
        <>
          {machines.length > 1 && (
            <label>
              Machine
              <select
                value={selected}
                onChange={(e) => {
                  choose(e.target.value);
                  more(12);
                }}
              >
                <option value="">All machines</option>
                {machines.map((id) => (
                  <option key={id} value={id}>
                    {assets.get(id) ?? id}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!!counters.length && (
            <>
              <h4>Operating hours</h4>
              {counters.map((c) => (
                <p key={c.assetId + "-" + c.partIndex}>
                  <b>
                    {c.assetId} · {c.component}
                  </b>{" "}
                  · {duration(c.startMinutes)} at opening ·{" "}
                  {duration(c.workedMinutes)} run · {duration(c.endMinutes)}{" "}
                  since service · every {duration(c.intervalMinutes)}
                </p>
              ))}
              {!orders.length && <p>No maintenance due during this plan.</p>}
              {orders.slice(0, limit).map((o, i) => (
                <article key={i}>
                  <div>
                    <b>Due {clock(o.due)}</b>
                    <span>
                      {o.assetId} · {o.component}
                    </span>
                  </div>
                  <div>
                    {o.queued === undefined
                      ? "Waiting for machine release"
                      : "Machine released " + clock(o.queued)}
                    <span>
                      {o.start === undefined
                        ? o.queued === undefined
                          ? "Service pending"
                          : "Waiting for a service window"
                        : o.technician +
                          " · " +
                          clock(o.start) +
                          " – " +
                          (o.end === undefined ? "in progress" : clock(o.end))}
                    </span>
                  </div>
                  <div>
                    {duration(o.duration)} planned
                    {o.staff > 1 && " · " + o.staff + " staff required"}
                    {o.requiresStop === false && " · No stop"}
                    {o.requiresCleaning && " · Clean first"}
                    {lotLink(o.lotId, o.due, o.assetId)}
                  </div>
                </article>
              ))}
            </>
          )}
          {!!bins.length && (
            <>
              <h4>Kanban balances</h4>
              {bins.map((b) => (
                <div key={b.placeId} className="op-stock">
                  <b>
                    {b.placeId} ·{" "}
                    {site.materials?.find((m) => m.id === b.materialId)?.name ??
                      b.name}{" "}
                    → {b.machineId}
                  </b>
                  <p>
                    {format(b.initial)} opening + {format(b.received)} delivered
                    − {format(b.consumed)} consumed ={" "}
                    <strong>
                      {format(b.remaining)} {b.unit} remaining
                    </strong>
                  </p>
                  <p>
                    Reorder at {format(b.reorder)} {b.unit} ·{" "}
                    {format(b.pending)} {b.unit} pending
                    {b.sourceId
                      ? " · From " + (assets.get(b.sourceId) ?? b.sourceId)
                      : ""}
                  </p>
                </div>
              ))}
              {!events.length && <p>No movements during this plan.</p>}
              {events.slice(0, limit).map((e, i) => {
                const b = places.get(e.placeId)!;
                return (
                  <article key={i}>
                    <div>
                      <b>{clock(e.start)}</b>
                      <span>
                        {e.placeId}{" "}
                        {e.end > e.start && " · " + duration(e.end - e.start)}
                      </span>
                    </div>
                    <div>
                      <b>
                        {labels[e.kind]} · {format(e.quantity)} {b.unit}
                      </b>
                      <span>
                        {[e.reason, e.resource, e.driverId]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                    <div>
                      {format(e.balance)} {b.unit} in stock
                      {lotLink(e.lotId, e.start, b.machineId)}
                    </div>
                  </article>
                );
              })}
            </>
          )}
          {(orders.length > limit || events.length > limit) && (
            <button type="button" onClick={() => more(limit + 24)}>
              Show more events
            </button>
          )}
        </>
      )}
    </section>
  );
}
