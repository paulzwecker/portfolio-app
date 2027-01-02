import { TapeSupplyView } from "./tape-supply-view";
import { FilmRunTrace } from "./film-run-panel";
import { mixDescription } from "./mixing-sequence";
import { MaterialWaitView } from "./material-wait-view";
import { InventoryTrace } from "./inventory-trace";
import { carries } from "./week-cargo";
import { useState, type ReactNode } from "react";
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
import { resinDecision } from "./resin-balance";
import { FilmSupplyTrace } from "./resin-supply-panel";
import { resinMinutesLeft } from "./week-outtime";
import type { Site } from "./model";
import { WeekProcessRuns } from "./week-process-runs";
import { stageName } from "./week-process-editor";
import {
  cargoLabel,
  delay as waiting,
  pendingItem,
  traceSources,
  precedingUse,
} from "./week-review";
import {
  isSale,
  orderProcesses,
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
  children?: ReactNode;
  site: Site;
  plan: WeekPlan;
  edit?: (modelId: string, blockId?: string) => void;
  run: WeekResult;
  routes: ProductionRoute[];
  lotId: string;
  initialEvent?: WeekEvent;
  select: (id: string) => void;
  jump: (minute: number, station?: string, event?: WeekEvent) => void;
  experiment: (event: WeekEvent) => void;
};
const status = {
  complete: "Complete",
  partial: "Partial handover",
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
const elapsed = (e: WeekEvent) => e.end - e.start;

function ResinDecision({
  decision,
}: {
  decision: NonNullable<ReturnType<typeof resinDecision>>;
}) {
  const { at, kg, held, disposition } = decision;
  return (
    <section
      className="wtrace-resin"
      aria-label="Resin at quality decision"
      data-held={held}
    >
      <h4>
        <FlaskConical size={16} />
        {held ? "Quality hold" : "Quality release"} · {stamp(at)}
      </h4>
      <dl>
        {(
          [
            ["Mixer", kg.mixer],
            ["At pickup", kg.pickup],
            ["In transit", kg.transit],
            ["In freezer", kg.frozen],
          ] as const
        ).map(([location, mass]) => (
          <div key={location}>
            <dt>{location}</dt>
            <dd>{qty(mass)} kg</dd>
          </div>
        ))}
      </dl>
      <small>
        Quantities at the decision. Mixer includes loads still being packed.
        {held && kg.transit > 0 && " Departed loads continue to the freezer."}
      </small>
      {disposition.map((stock) => (
        <div key={stock.location}>
          <span>
            {stock.location} · {qty(stock.kg)} kg
          </span>
          <b>
            {stock.clearedAt === undefined
              ? "Quarantined"
              : "Scrapped " + stamp(stock.clearedAt)}
          </b>
        </div>
      ))}
    </section>
  );
}

export function WeekTrace({
  children,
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
  const [pickedFilm, pickFilm] = useState<string>();
  const lot = run.lots.find((l) => l.id === lotId) ?? run.lots[0];
  if (!lot) return <p>Lot tracking needs an order that can run.</p>;
  const decision = resinDecision(lot);
  const remaining = Math.max(
    0,
    lot.kg - lot.usedKg - (decision?.scrapped ?? 0),
  );
  const byRoute = new Map(routes.map((r) => [r.id, r]));
  const route = byRoute.get(lot.routeId);
  const order = plan.orders.find((o) => o.id === lot.orderId);
  const bindings = order ? orderProcesses(order) : [];
  const delivery = order?.process?.stage === "delivery";
  const process = lot.process;
  const a = route?.upper;
  const stages = route ? productionStages(route) : [];
  const labels = new Map<string, string>();
  const models = new Map(
    bindings.map((b) => [
      b.stage,
      site.workflows?.find((m) => m.id === b.modelId),
    ]),
  );
  for (const model of models.values()) {
    for (const resource of model?.graph.resources ?? [])
      labels.set(resource.id, resource.name);
  }
  function editStep(e: WeekEvent) {
    if (!edit || !e.blockId || !e.processStage) return;
    const model = models.get(e.processStage);
    if (model?.graph.blocks.some((b) => b.id === e.blockId)) {
      return () => edit(model.id, e.blockId);
    }
  }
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
              {[
                l.id,
                byRoute.get(l.routeId)?.upper.mixer.name,
                l.filling?.container,
                l.product,
                status[l.status],
              ]
                .filter(Boolean)
                .join(" · ")}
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
            {lot.status === "partial" &&
              " · " + qty(lot.handedOverArea!) + " m²"}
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
                  <strong>
                    {decision?.held ? "On hold" : stamp(lot.labEnd)}
                  </strong>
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
                {lot.mixCheck?.skipped ? (
                  <div>
                    <small>Mixing avoided</small>
                    <strong>{qty(lot.mixCheck.resinKg)} kg</strong>
                    <small>{lot.mixCheck.replaced} returned films</small>
                  </div>
                ) : (
                  <div>
                    <small>Resin used</small>
                    <strong>{qty(lot.usedKg)} kg</strong>
                    <small>of {qty(lot.kg)} kg planned</small>
                  </div>
                )}
              </>
            )}
            {lot.mixCheck?.skipped ? (
              <div>
                <small>Paper avoided</small>
                <strong>{qty(lot.mixCheck.paperM)} m</strong>
                <small>Planned coating inputs</small>
              </div>
            ) : (
              !delivery && (
                <div>
                  <small>Remaining in lot</small>
                  <strong>
                    {lot.batchEnd === undefined ? "–" : qty(remaining) + " kg"}
                  </strong>
                  <small>
                    {decision?.held
                      ? qty(decision.scrapped) + " kg scrapped"
                      : lot.packs}
                  </small>
                </div>
              )
            )}
          </div>
          {lot.reason && <p>{lot.reason}</p>}
          {lot.shipReady !== undefined && (
            <p>
              Ready {clock(lot.shipReady)}
              {lot.pickupAt !== undefined &&
                " · Pickup slot " + clock(lot.pickupAt)}
            </p>
          )}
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
          editStep={editStep}
          site={site}
        />
      </div>
      <MaterialWaitView
        key={lot.id}
        site={site}
        run={run}
        lotId={lot.id}
        editModel={edit}
        expanded
      />
      <TapeSupplyView
        key={"supply" + lot.id}
        run={run}
        lotId={lot.id}
        expanded
      />
      {children}
      {lot.mixCheck && (
        <section className="wtrace-box" aria-label="Before mixing">
          <p>
            <b>{lot.mixCheck.skipped ? "Mixing avoided" : "Mixing retained"}</b>{" "}
            · {clock(lot.mixCheck.at)} · {lot.mixCheck.reason}
          </p>
          {lot.mixCheck.skipped && (
            <>
              <p>
                {qty(lot.mixCheck.resinKg)} kg resin ·{" "}
                {qty(lot.mixCheck.paperM)} m paper · {lot.mixCheck.replaced}{" "}
                films reserved
              </p>
              <details>
                <summary>
                  Released requirements <ChevronDown size={16} />
                </summary>
                <p>
                  {run.materialPlan
                    ? "The simulation can reassign reservations and reduce open purchases. Confirmed orders stay in place. See Material reallocation in Results."
                    : "Existing purchase orders and deliveries stay in the plan."}
                </p>
                {lot.mixCheck.released.map((row, i) => (
                  <p key={i}>
                    {row.name} · {qty(row.amount)} {row.unit}
                  </p>
                ))}
              </details>
            </>
          )}
        </section>
      )}
      {a && events.some((e) => e.mix || e.waitingForCharge) && (
        <details className="wtrace-box" key={"charges-" + lot.id} open>
          <summary>
            <ListTree size={16} /> Mixer additions · {a.mixer.name}
            <ChevronDown size={16} />
          </summary>
          <div className="wtrace-log">
            {events
              .filter((e) => e.mix || e.waitingForCharge)
              .map((e, i) => (
                <button
                  key={i}
                  data-wait={!!e.waitingForCharge}
                  onClick={() => jump(e.start, e.assetId, e)}
                >
                  <b>{clock(e.end)}</b>
                  <span>
                    {e.mix ? mixDescription(a.mixRecipe, e.mix) : e.label}
                    <small>
                      {e.mix?.phase ?? "Mixer occupied · Operator free"}
                      {e.crew?.length
                        ? " · " +
                          e.crew
                            .map(
                              (id) =>
                                site.people.find((p) => p.id === id)?.name ??
                                id,
                            )
                            .join(", ")
                        : ""}
                    </small>
                  </span>
                  <span>{e.mix ? "Completed" : duration(elapsed(e))}</span>
                  <MapPin size={14} />
                </button>
              ))}
          </div>
        </details>
      )}
      {a && lot.filling && (
        <details className="wtrace-box" key={"fill-" + lot.id} open>
          <summary>
            <ListTree size={16} /> Filling and release · {a.mixer.name}
            <ChevronDown size={16} />
          </summary>
          <p>
            {decision?.held && "Planned · "}
            {lot.filling.containers} × {lot.filling.container} · Up to{" "}
            {qty(lot.filling.quantity)} kg each · {lot.filling.perSlot} per slot
            · {lot.units.length} load units
          </p>
          <div className="wtrace-values">
            <div>
              <small>Filling complete</small>
              <strong>{stamp(lot.filling.filledAt)}</strong>
              <small>{duration(lot.filling.minutes)} planned</small>
            </div>
            <div>
              <small>Final pickup</small>
              <strong>{stamp(lot.filling.lastPickup)}</strong>
              <small>
                {duration(lot.filling.blockedMinutes)} handover and waits
              </small>
            </div>
            <div>
              <small>Mixer free</small>
              <strong>{stamp(lot.mixerFree)}</strong>
              <small>
                {duration(lot.filling.cleanMinutes)} cleaning planned
              </small>
            </div>
          </div>
          {decision ? (
            <ResinDecision decision={decision} />
          ) : lot.batchEnd !== undefined ? (
            <p>
              {lot.status === "open"
                ? "Awaiting quality decision"
                : "No quality decision recorded"}
            </p>
          ) : null}
          <p>
            Each row represents one slot. Select a started load to see its
            filling time on the mixer.
          </p>
          <div className="wtrace-log">
            {lot.units.map(
              (u) =>
                u.fill && (
                  <button
                    key={u.id}
                    disabled={u.fill.started === undefined}
                    onClick={() => jump(u.fill!.started!, a.mixer.id)}
                  >
                    <b>{u.id}</b>
                    <span>
                      {u.fill.containers} × {lot.filling!.container} ·{" "}
                      {qty(u.kg)} kg
                      <small>
                        Last container {qty(u.fill.lastKg)} kg ·{" "}
                        {u.fill.started === undefined
                          ? "Not started"
                          : stamp(u.fill.started) +
                            " – " +
                            (u.fill.ready === undefined
                              ? lot.status === "open"
                                ? "In progress"
                                : "Stopped"
                              : stamp(u.fill.ready))}
                      </small>
                    </span>
                    <span>
                      {u.pickup === undefined
                        ? lot.status === "open"
                          ? "Pending pickup"
                          : "No pickup"
                        : "Pickup " + stamp(u.pickup)}
                      {u.pickup !== undefined && (
                        <small>
                          {u.frozen === undefined
                            ? "In transit"
                            : "Into freezer " + stamp(u.frozen)}
                        </small>
                      )}
                    </span>
                    <MapPin size={14} />
                  </button>
                ),
            )}
          </div>
        </details>
      )}
      {route && !isSale(route) && lot.supply && (
        <FilmSupplyTrace lot={lot} route={route} key={"supply-" + lot.id} />
      )}
      {route && !isSale(route) && lot.filmRuns && (
        <FilmRunTrace
          key={"production-" + lot.id}
          {...{ lot, route, events, jump }}
          lots={run.lots}
          picked={pickedFilm}
          pick={(lotId, filmId) => {
            if (lot.id !== lotId) select(lotId);
            pickFilm(filmId);
          }}
        />
      )}
      <InventoryTrace
        key={"inventory-" + lot.id}
        site={site}
        lot={lot}
        run={run}
      />
      {bindings.length > 0 && (
        <WeekProcessRuns
          key={lot.id}
          {...{ site, bindings, lot, edit, select }}
          focus={initialEvent?.lotId === lot.id ? initialEvent : undefined}
        />
      )}
      {!delivery && (
        <History
          key={"history-" + lot.id}
          lot={lot}
          lots={run.lots}
          routes={byRoute}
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
            const openStep = editStep(e);
            const station = site.assets.some((a) => a.id === e.assetId);
            return (
              <button
                key={i}
                onClick={openStep ?? (() => jump(e.start, e.assetId, e))}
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
                  {(e.processStage ||
                    e.itemId ||
                    e.crew?.length ||
                    e.resource) && (
                    <small>
                      {[
                        e.processStage && stageName[e.processStage],
                        cargoLabel(e),
                        e.crew?.join(", "),
                        e.resource,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  )}
                </span>
                <span>
                  {e.scrapKg !== undefined
                    ? qty(e.scrapKg) + " kg scrapped"
                    : e.kind === "loss"
                      ? "Expired"
                      : duration(elapsed(e))}
                </span>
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
  editStep: (event: WeekEvent) => (() => void) | undefined;
  site: Site;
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
  site,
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
        <p>No waiting periods recorded for this lot.</p>
      </div>
    );
  const openStep = editStep(e);
  const next = events.find(
    (t) =>
      t.start >= e.end &&
      t.assetId === e.assetId &&
      t.blockId === e.blockId &&
      t.processStage === e.processStage &&
      (!e.itemId || carries(t, e.itemId)) &&
      t.kind !== "loss" &&
      !waiting(t) &&
      t.end > t.start,
  );
  // An extra station cannot shorten the post-inspection delay in a trial.
  const feedback =
    e.resinWait === "feedback" ||
    (e.resinWait === "release" &&
      events.some(
        (t) => t.resinWait === "feedback" && t.start < e.end && t.end > e.start,
      ));
  const prior = precedingUse(e, schedule, site);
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
            {duration(elapsed(d))} ·{" "}
            {d.processStage && stageName[d.processStage] + " · "}
            {d.itemId && cargoLabel(d) + " · "}
            {name(d.assetId)} · {d.label} · {clock(d.start)}
          </option>
        ))}
      </select>
      <p>
        <b>
          {clock(e.start)} – {clock(e.end)}
        </b>{" "}
        · {name(e.assetId)} · {e.label}
        {e.processStage && " · " + stageName[e.processStage]}
        {cargoLabel(e) ? " · " + cargoLabel(e) : ""}
      </p>
      {prior &&
        (lots.some((l) => l.id === prior.lotId) ? (
          <button
            className="wtrace-related"
            onClick={() => select(prior.lotId)}
          >
            {prior.lotId} used{" "}
            {(e.label === "Driver busy" ? prior.driverId : prior.resource) ??
              name(prior.assetId)}{" "}
            until {clock(prior.end)} · View lot →
          </button>
        ) : (
          <button
            className="wtrace-related"
            onClick={() => jump(prior.start, prior.assetId)}
          >
            {prior.resource ?? name(prior.assetId)} occupied by{" "}
            {prior.lotId.startsWith("KB.")
              ? "Kanban"
              : prior.maintenance
                ? "maintenance"
                : "rework"}{" "}
            {prior.lotId} until {clock(prior.end)} · Show on map →
          </button>
        ))}
      {next && (
        <p>
          Next at {name(e.assetId)} · {next.label} from {clock(next.start)}
        </p>
      )}
      <div className="wtrace-actions">
        {site.assets.some((a) => a.id === e.assetId) && (
          <button onClick={() => jump(e.start, e.assetId, e)}>
            <MapPin size={14} />
            Show in plant
          </button>
        )}
        {e.materialWait ? (
          <small>
            See Material waits below for the supply lot, responsible team and
            process steps.
          </small>
        ) : feedback ? (
          <small>
            Check Extra feedback time in Resin quality trial. This delay uses no
            lab station.
          </small>
        ) : e.blockId ? (
          openStep && (
            <button onClick={openStep}>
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
function ancestry(
  item: WeekItem | undefined,
  { items: index, remnants }: ReturnType<typeof traceSources>,
) {
  const found = new Set<string>();
  function visit(id: string) {
    if (found.has(id)) return;
    found.add(id);
    const remnant = remnants.get(id);
    if (remnant) visit(remnant.sourceItem);
    index.get(id)?.parents.forEach(visit);
  }
  if (item) visit(item.id);
  return found;
}

function History({
  lot,
  lots,
  routes,
  name,
  jump,
}: {
  lot: WeekLot;
  lots: WeekLot[];
  routes: Map<string, ProductionRoute>;
  name: EventProps["name"];
  jump: TraceProps["jump"];
}) {
  const direct = lot.saleKg !== undefined;
  const [itemId, pick] = useState("");
  const sourcesById = traceSources(lot, lots);
  const { items: index, donors, remnants } = sourcesById;
  const item =
    index.get(itemId) ??
    index.get(lot.expiredItemId ?? "") ??
    lot.items.find((i) => i.kind === "slit" && i.release !== undefined) ??
    lot.items.at(-1);
  const parents = ancestry(item, sourcesById);
  const sources = [...new Set([lot, ...donors.values()])];
  const rows = sources.flatMap((source) =>
    source.units
      .filter((unit) => source === lot || parents.has(unit.id))
      .map((unit) => ({ unit, source })),
  );
  const units = rows.filter(({ unit }) => parents.has(unit.id));
  const stages = [["upper", "lower"], ["tape"], ["slit"]]
    .map((kinds) =>
      [...index.values()].filter(
        (i) => kinds.includes(i.kind) && parents.has(i.id),
      ),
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
              {units.map(({ unit: u, source }) => (
                <button
                  key={u.id}
                  onClick={() =>
                    jump(
                      u.pickup ?? source.batchEnd ?? 0,
                      routes.get(source.routeId)?.upper.outbound.id,
                    )
                  }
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
                    {i.parents
                      .filter((p) => remnants.has(p))
                      .map((p) => (
                        <small key={p}>Returned film · {p}</small>
                      ))}
                    <small>
                      {clock(i.at)}
                      {i.release !== undefined
                        ? " · Free " + clock(i.release)
                        : " · " + pendingItem(donors.get(i.id) ?? lot, i.id)}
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
            {lot.expiredItemId === item.id
              ? "Outtime expired · " + stamp(lot.end)
              : item.removedAt !== undefined
                ? (lot.rollLosses?.some((l) => l.itemId === item.id)
                    ? "Outtime expired · "
                    : "Paired film excluded · ") + stamp(item.removedAt)
                : lot.status !== "open" && item.release === undefined
                  ? pendingItem(lot, item.id)
                  : !Number.isFinite(item.expires)
                    ? "No outtime limit"
                    : item.parents.some((p) => remnants.has(p))
                      ? "Outtime left at pickup " +
                        duration(Math.max(0, item.expires - item.at))
                      : item.release !== undefined
                        ? "Outtime left at release " +
                          duration(
                            Math.max(
                              0,
                              item.expires -
                                item.release -
                                (item.exit !== undefined &&
                                item.frozen !== undefined
                                  ? item.exit - item.frozen
                                  : 0),
                            ),
                          )
                        : "Outtime ends " + clock(item.expires)}
          </p>
        </>
      ) : lot.filling?.heldAt !== undefined ? (
        <p>Quality hold · No release to production or shipping.</p>
      ) : direct ? (
        <p>
          After lab release and the minimum storage time, load units go straight
          from the freezer to shipping. Handover follows the last arrival and
          any shipping approval.
        </p>
      ) : (
        <p>
          {lot.mixCheck?.skipped
            ? "Awaiting returned film."
            : "No film made yet. Load units are listed below."}
        </p>
      )}
      {rows.length > 0 && (
        <details className="wtrace-stock" open={!item}>
          <summary>
            Load units · {rows.length}
            <ChevronDown size={16} />
          </summary>
          <p>
            {rows.length > lot.units.length
              ? "Outtime starts when mixing ends for each source lot and pauses in the freezer."
              : "Outtime starts when mixing ends (" +
                stamp(lot.batchEnd) +
                ") and pauses in the freezer."}{" "}
            {item && "Highlighted rows belong to the selected output."}
          </p>
          <div className="wtrace-units">
            {rows.map(({ unit: u, source }) => {
              const material = routes.get(source.routeId)?.upper.material;
              const remaining =
                material &&
                u.exit !== undefined &&
                source.batchEnd !== undefined
                  ? resinMinutesLeft(source, u, material, u.exit)
                  : undefined;
              return (
                <div key={u.id} data-parent={parents.has(u.id)}>
                  <span>
                    <b>{u.id}</b>
                    {qty(u.kg)} kg · {u.slots}{" "}
                    {u.slots === 1 ? "slot" : "slots"}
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
                    {remaining === undefined
                      ? "–"
                      : Number.isFinite(remaining)
                        ? duration(remaining)
                        : "No limit"}
                  </span>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
}
