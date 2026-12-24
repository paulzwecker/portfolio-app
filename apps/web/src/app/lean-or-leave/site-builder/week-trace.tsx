import { useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  FlaskConical,
  GitFork,
  ListTree,
  MapPin,
  Pencil,
  Timer,
} from "lucide-react";
import { clock, duration } from "./batch-engine";
import { qty } from "./packaging";
import type { Site } from "./model";
import { inspectProcess } from "./week-process";
import {
  WEEK,
  type WeekEvent,
  type WeekItem,
  type WeekLot,
  type WeekPlan,
  type WeekResult,
  productionStages,
  type ProductionRoute,
} from "./week-model";
import "./week-trace.css";

type TraceProps = {
  site: Site;
  plan: WeekPlan;
  edit?: (modelId: string, blockId?: string) => void;
  run: WeekResult;
  routes: ProductionRoute[];
  lotId: string;
  initialEvent?: WeekEvent;
  select: (id: string) => void;
  jump: (minute: number, station?: string) => void;
  experiment: (event: WeekEvent) => void;
};
const status = {
  complete: "Complete",
  blocked: "Blocked",
  expired: "Outtime exceeded",
  open: "Open",
};
const itemName = {
  upper: "Top film",
  lower: "Bottom film",
  tape: "Master roll",
  slit: "Slit Tapes",
};
const stamp = (at?: number) => (at === undefined ? "–" : clock(at));
const waiting = (e: WeekEvent) =>
  ["wait", "staff", "closed", "blocked", "loss"].includes(e.kind);
const elapsed = (e: WeekEvent) => e.end - e.start;

export function WeekTrace({
  site,
  plan,
  edit,
  run,
  routes,
  lotId,
  initialEvent,
  select,
  jump,
  experiment,
}: TraceProps) {
  const lot = run.lots.find((l) => l.id === lotId) ?? run.lots[0];
  if (!lot) return <p>Lot tracking needs an order that can run.</p>;
  const route = routes.find((r) => r.id === lot.routeId);
  const binding = plan.orders.find((o) => o.id === lot.orderId)?.process;
  const delivery = binding?.stage === "delivery";
  const check = binding && inspectProcess(site, binding);
  const graph = check?.graph;
  const model = site.workflows?.find((m) => m.id === binding?.modelId);
  const process = lot.process;
  const a = route?.upper;
  const stages = route ? productionStages(route) : [];
  const labels = new Map<string, string>();
  for (const resource of graph?.resources ?? [])
    labels.set(resource.id, resource.name);
  for (const asset of site.assets) labels.set(asset.id, asset.name);
  const events = run.events.filter((e) => e.lotId === lot.id);
  const name = (assetId: string) => labels.get(assetId) ?? assetId;
  return (
    <section className="wtrace" aria-label="Lot tracking">
      <div className="wtrace-head">
        <h3>
          <ListTree size={18} />
          Lot tracking
        </h3>
        <select
          aria-label="Select lot"
          value={lot.id}
          onChange={(e) => select(e.target.value)}
        >
          {run.lots.map((l) => (
            <option key={l.id} value={l.id}>
              {l.id} · {l.product} · {status[l.status]}
            </option>
          ))}
        </select>
      </div>
      <div className="wtrace-overview">
        <div className="wtrace-balance">
          <h4>
            {lot.id} · {lot.product}
          </h4>
          <p>
            {delivery ? "Delivery" : stages.map((m) => m.name).join(" → ")} ·{" "}
            {status[lot.status]}
          </p>
          <div className="wtrace-values">
            {delivery ? (
              <>
                <div>
                  <small>Release</small>
                  <strong>
                    {lot.status === "complete"
                      ? stamp(lot.end)
                      : status[lot.status]}
                  </strong>
                </div>
                <div>
                  <small>Start</small>
                  <strong>{stamp(process?.started)}</strong>
                </div>
                <div>
                  <small>Elapsed time</small>
                  <strong>
                    {process ? duration(process.result.duration) : "–"}
                  </strong>
                </div>
              </>
            ) : lot.saleKg !== undefined ? (
              <>
                <div>
                  <small>Direct sale</small>
                  <strong>{qty(lot.saleKg)} kg</strong>
                  <small>of {qty(lot.kg)} kg handed over</small>
                </div>
                <div>
                  <small>Lab release</small>
                  <strong>{stamp(lot.labEnd)}</strong>
                  <small>
                    Handover ·{" "}
                    {stamp(lot.status === "complete" ? lot.end : undefined)}
                  </small>
                </div>
              </>
            ) : (
              <>
                <div>
                  <small>Approved</small>
                  <strong>{qty(lot.area)} m²</strong>
                  <small>of {qty(lot.plannedArea)} m²</small>
                </div>
                <div>
                  <small>Resin used</small>
                  <strong>{qty(lot.usedKg)} kg</strong>
                  <small>of {qty(lot.kg)} kg planned</small>
                </div>
              </>
            )}
            {!delivery && (
              <div>
                <small>Remaining in lot</small>
                <strong>
                  {lot.batchEnd === undefined
                    ? "–"
                    : qty(Math.max(0, lot.kg - lot.usedKg)) + " kg"}
                </strong>
                <small>{lot.packs}</small>
              </div>
            )}
          </div>
          {lot.reason && <p>{lot.reason}</p>}
        </div>
        <Delays
          key={lot.id}
          initialEvent={initialEvent}
          events={events}
          schedule={run.events}
          lots={run.lots}
          select={select}
          name={name}
          jump={jump}
          experiment={experiment}
          editStep={
            edit && model ? (blockId) => edit(model.id, blockId) : undefined
          }
          assets={site.assets}
        />
      </div>
      {binding && model && (
        <section className="wtrace-box" aria-label="Process run">
          <div className="wtrace-head">
            <h4>
              <GitFork size={16} />
              {model.name}
              {binding.groupId &&
                " · " +
                  model.graph.groups.find((g) => g.id === binding.groupId)
                    ?.name}
            </h4>
            {edit && (
              <button className="wtrace-related" onClick={() => edit(model.id)}>
                Open process →
              </button>
            )}
          </div>
          <p>
            {delivery
              ? "Delivery"
              : binding.stage === "resin"
                ? "Resin test"
                : "Receiving"}
            {binding.deliveryId && " · " + binding.deliveryId}
            {" · Release via " +
              check?.exits.find((x) => x.id === binding.releaseId)?.name}
          </p>
          {process?.sharedWith ? (
            <button
              className="wtrace-related"
              onClick={() => select(process.sharedWith!)}
            >
              Checked once · View {process.sharedWith} →
            </button>
          ) : process ? (
            <>
              <p>
                <b>
                  {process.released === undefined
                    ? lot.status === "expired"
                      ? "Interrupted"
                      : "In progress"
                    : process.released
                      ? "Released"
                      : "Held"}
                </b>
                {" · " +
                  stamp(process.started) +
                  " · " +
                  duration(process.result.duration) +
                  " · " +
                  process.result.personMinutes +
                  " person-min · Seed " +
                  process.seed}
              </p>
              {process.result.ownerMinutes && (
                <p>
                  {Object.entries(process.result.ownerMinutes)
                    .map(([owner, n]) => owner + " · " + n + " person-min")
                    .join(" / ")}
                </p>
              )}
              {process.result.events.map((event, i) => {
                if (!event.outcome) return null;
                const block = graph?.blocks.find((b) => b.id === event.blockId);
                return (
                  <p key={i}>
                    {stamp(process.started + event.at)} · {block?.name} ·{" "}
                    <b>{event.reason}</b>
                  </p>
                );
              })}
            </>
          ) : (
            <p>Process has not started yet.</p>
          )}
        </section>
      )}
      {!delivery && (
        <History
          key={lot.id}
          lot={lot}
          pickup={a?.outbound.id}
          limit={a?.material.outtime}
          name={name}
          jump={jump}
        />
      )}
      <details key={"events-" + lot.id} className="wtrace-box" open={!!process}>
        <summary>
          <ListTree size={16} /> Event sequence · {lot.id}
          <ChevronDown size={16} />
        </summary>
        <div className="wtrace-log">
          {events.map((e, i) => {
            const step =
              e.blockId && model?.graph.blocks.find((b) => b.id === e.blockId);
            const openStep =
              edit && step && model ? () => edit(model.id, step.id) : undefined;
            const station = site.assets.some((a) => a.id === e.assetId);
            return (
              <button
                key={i}
                onClick={openStep ?? (() => jump(e.start, e.assetId))}
                disabled={!openStep && !station}
                title={
                  openStep
                    ? "Open step in Processes"
                    : station
                      ? "Show in plant"
                      : undefined
                }
                data-wait={waiting(e)}
              >
                <b>{clock(e.start)}</b>
                <span>
                  {labels.get(e.assetId) ??
                    (!e.blockId ? e.assetId : "Process")}{" "}
                  · {e.label}
                  {(e.itemId || e.crew?.length || e.resource) && (
                    <small>
                      {[e.itemId, e.crew?.join(", "), e.resource]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  )}
                </span>
                <span>{duration(elapsed(e))}</span>
                {openStep ? (
                  <Pencil size={14} />
                ) : (
                  station && <MapPin size={14} />
                )}
              </button>
            );
          })}
          {!events.length && <p>No events for this lot yet.</p>}
        </div>
      </details>
    </section>
  );
}

type EventProps = {
  editStep?: (blockId: string) => void;
  assets: Site["assets"];
  initialEvent?: WeekEvent;
  events: WeekEvent[];
  schedule: WeekEvent[];
  lots: WeekLot[];
  select: TraceProps["select"];
  name: (assetId: string) => string;
  jump: TraceProps["jump"];
  experiment: TraceProps["experiment"];
};

function Delays({
  assets,
  editStep,
  initialEvent,
  events,
  schedule,
  lots,
  select,
  name,
  jump,
  experiment,
}: EventProps) {
  const [picked, setPicked] = useState<WeekEvent | undefined>(initialEvent);
  const delays = events.filter(waiting).sort((a, b) => elapsed(b) - elapsed(a));
  const e = picked && delays.includes(picked) ? picked : delays[0];
  if (!e)
    return (
      <div className="wtrace-cause">
        <h4>
          <Timer size={16} />
          Causes of waiting
        </h4>
        <p>No waits or holds recorded for this lot.</p>
      </div>
    );
  const next = events.find(
    (t) =>
      t.start >= e.end &&
      t.assetId === e.assetId &&
      (!e.itemId || e.itemId === t.itemId) &&
      !waiting(t) &&
      t.end > t.start,
  );
  // Recover a preceding reservation only where the actual intervals touch.
  // Concurrent work at a different station is not a cause for this wait.
  const prior =
    e.kind === "wait" &&
    schedule.find(
      (t) =>
        t.lotId !== e.lotId &&
        t.end === e.end &&
        t.start < e.end &&
        (next?.resource
          ? next.resource === t.resource && next.start === e.end
          : t.assetId === e.assetId &&
            (t.kind === "work" || t.kind === "setup")),
    );
  return (
    <div className="wtrace-cause">
      <h4>
        <Timer size={16} />
        Causes of waiting · {delays.length}
      </h4>
      <select
        aria-label="Select wait event"
        value={delays.indexOf(e)}
        onChange={(ev) => setPicked(delays[Number(ev.target.value)])}
      >
        {delays.map((d, i) => (
          <option key={i} value={i}>
            {duration(elapsed(d))} · {name(d.assetId)} · {d.label} ·{" "}
            {clock(d.start)}
          </option>
        ))}
      </select>
      <p>
        <b>
          {clock(e.start)} – {clock(e.end)}
        </b>{" "}
        · {name(e.assetId)} · {e.label}
        {e.itemId ? " · " + e.itemId : ""}
      </p>
      {prior &&
        (lots.some((l) => l.id === prior.lotId) ? (
          <button
            className="wtrace-related"
            onClick={() => select(prior.lotId)}
          >
            {prior.lotId} used {prior.resource ?? name(prior.assetId)} until{" "}
            {clock(prior.end)} · View lot →
          </button>
        ) : (
          <button
            className="wtrace-related"
            onClick={() => jump(prior.start, prior.assetId)}
          >
            {prior.resource ?? name(prior.assetId)} until {clock(prior.end)} by
            rework {prior.lotId} occupied · Show on map →
          </button>
        ))}
      {next && (
        <p>
          Next at {name(e.assetId)} · {next.label} from {clock(next.start)}
        </p>
      )}
      <div className="wtrace-actions">
        {assets.some((a) => a.id === e.assetId) && (
          <button onClick={() => jump(e.start, e.assetId)}>
            <MapPin size={14} />
            Show in plant
          </button>
        )}
        {e.blockId ? (
          editStep && (
            <button onClick={() => editStep(e.blockId!)}>
              <Pencil size={14} /> Open step
            </button>
          )
        ) : (
          <button onClick={() => experiment(e)}>
            <FlaskConical size={14} />
            Simulate improvement
          </button>
        )}
      </div>
      <small>
        Waits can overlap. The comparison run shows how they affect released
        output.
      </small>
    </div>
  );
}

// Walk only actual parent IDs. A partially consumed pallet can be the source of several films.
function ancestry(item: WeekItem | undefined, index: Map<string, WeekItem>) {
  const found = new Set<string>();
  function visit(id: string) {
    if (found.has(id)) return;
    found.add(id);
    index.get(id)?.parents.forEach(visit);
  }
  if (item) visit(item.id);
  return found;
}

function History({
  lot,
  limit,
  pickup,
  name,
  jump,
}: {
  lot: WeekLot;
  limit?: number;
  pickup?: string;
  name: EventProps["name"];
  jump: TraceProps["jump"];
}) {
  const direct = lot.saleKg !== undefined;
  const [itemId, pick] = useState("");
  const index = new Map(lot.items.map((i) => [i.id, i]));
  const item =
    index.get(itemId) ??
    lot.items.find((i) => i.kind === "slit" && i.release !== undefined) ??
    lot.items.at(-1);
  const parents = ancestry(item, index);
  const units = lot.units.filter((u) => parents.has(u.id));
  const stages = [["upper", "lower"], ["tape"], ["slit"]]
    .map((kinds) =>
      lot.items.filter((i) => kinds.includes(i.kind) && parents.has(i.id)),
    )
    .filter((s) => s.length > 0);
  return (
    <div className="wtrace-box">
      <div className="wtrace-head">
        <h4>
          <GitFork size={16} />
          Material origins
        </h4>
        {item && (
          <select
            aria-label="Select output"
            value={item.id}
            onChange={(ev) => pick(ev.target.value)}
          >
            {(["slit", "tape", "upper", "lower"] as const).map((kind) => {
              const choices = lot.items.filter((i) => i.kind === kind);
              return choices.length ? (
                <optgroup key={kind} label={itemName[kind]}>
                  {choices.map((i) => (
                    <option key={i.id} value={i.id}>
                      {itemName[kind]} · {i.id}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        )}
      </div>
      {item ? (
        <>
          <div className="wtrace-chain">
            <div>
              {units.map((u) => (
                <button
                  key={u.id}
                  onClick={() => jump(u.pickup ?? lot.batchEnd ?? 0, pickup)}
                >
                  <strong>{u.id}</strong>
                  <span>Resin · {qty(u.kg)} kg</span>
                  <small>Pickup · {stamp(u.pickup)}</small>
                </button>
              ))}
            </div>
            {stages.map((stage) => (
              <div key={stage[0].kind}>
                <ArrowRight size={14} />
                {stage.map((i) => (
                  <button
                    key={i.id}
                    onClick={() => jump(i.at, i.assetId)}
                    data-chosen={i.id === item.id}
                  >
                    <strong>
                      {itemName[i.kind]} · {name(i.assetId)}
                    </strong>
                    <span>{i.id}</span>
                    <small>
                      {clock(i.at)}
                      {i.release !== undefined
                        ? " · Free " + clock(i.release)
                        : " · Awaiting release"}
                    </small>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <p>
            Select a row to open the plant map at that time. The trace shows the
            total contents of all load units involved.
          </p>
          <p>
            <b>{item.id}</b> ·{" "}
            {item.release !== undefined
              ? "Outtime left at release " +
                duration(Math.max(0, item.expires - item.release))
              : item.expires <= WEEK
                ? "Outtime expired"
                : "Outtime ends " + clock(item.expires)}
          </p>
        </>
      ) : direct ? (
        <p>
          After lab release and the minimum storage time, load units go straight
          from the freezer to shipping. Handover is complete when the last load
          unit arrives.
        </p>
      ) : (
        <p>No film made yet. Load units are listed below.</p>
      )}
      <details className="wtrace-stock" open={!item}>
        <summary>
          Load units · {lot.units.length}
          <ChevronDown size={16} />
        </summary>
        <p>
          Outtime starts when mixing ends ({stamp(lot.batchEnd)}) and pauses in
          the freezer.{" "}
          {item && "Highlighted rows belong to the selected output."}
        </p>
        <div className="wtrace-units">
          {lot.units.map((u) => {
            const remaining =
              limit !== undefined &&
              u.frozen !== undefined &&
              lot.batchEnd !== undefined
                ? Math.max(0, limit * 60 - (u.frozen - lot.batchEnd))
                : undefined;
            return (
              <div key={u.id} data-parent={parents.has(u.id)}>
                <span>
                  <b>{u.id}</b>
                  {qty(u.kg)} kg · {u.slots} {u.slots === 1 ? "slot" : "slots"}
                </span>
                <span>
                  <small>{direct ? "Handed over" : "Withdrawn"}</small>
                  {qty(u.usedKg)} kg
                </span>
                <span>
                  <small>Pickup</small>
                  {stamp(u.pickup)}
                </span>
                <span>
                  <small>Into freezer</small>
                  {stamp(u.frozen)}
                </span>
                <span>
                  <small>Out of freezer</small>
                  {stamp(u.exit)}
                </span>
                <span>
                  <small>{direct ? "Shipping" : "Thawing area"}</small>
                  {stamp(u.arrived)}
                </span>
                <span>
                  <small>Remaining at retrieval</small>
                  {remaining !== undefined && u.exit !== undefined
                    ? duration(remaining)
                    : "–"}
                </span>
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
}
