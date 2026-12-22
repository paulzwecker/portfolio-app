import { useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  FlaskConical,
  GitFork,
  ListTree,
  MapPin,
  Timer,
} from "lucide-react";
import { clock, duration } from "./batch-engine";
import { qty } from "./packaging";
import {
  WEEK,
  type WeekEvent,
  type WeekItem,
  type WeekLot,
  type WeekResult,
  isSale,
  productionStages,
  type ProductionRoute,
} from "./week-model";
import "./week-trace.css";

type TraceProps = {
  run: WeekResult;
  routes: ProductionRoute[];
  lotId: string;
  initialEvent?: WeekEvent;
  select: (id: string) => void;
  jump: (minute: number, station?: string) => void;
  experiment: (event: WeekEvent) => void;
};
const status = {
  complete: "Abgeschlossen",
  blocked: "Blockiert",
  expired: "Outtime überschritten",
  open: "Offen",
};
const itemName = {
  upper: "Oberfilm",
  lower: "Unterfilm",
  tape: "Mutterrolle",
  slit: "Slit Tapes",
};
const stamp = (at?: number) => (at === undefined ? "–" : clock(at));
const waiting = (e: WeekEvent) =>
  ["wait", "staff", "closed", "blocked", "loss"].includes(e.kind);
const elapsed = (e: WeekEvent) => e.end - e.start;

export function WeekTrace({
  run,
  routes,
  lotId,
  initialEvent,
  select,
  jump,
  experiment,
}: TraceProps) {
  const lot = run.lots.find((l) => l.id === lotId) ?? run.lots[0];
  if (!lot) return <p>Für die Losverfolgung fehlt ein ausführbarer Auftrag.</p>;
  const route = routes.find((r) => r.id === lot.routeId);
  const a = route?.upper;
  const stages = route ? productionStages(route) : [];
  const labels = new Map<string, string>();
  for (const asset of [
    ...stages,
    a?.outbound,
    a?.freezer,
    a?.lab,
    route && !isSale(route) ? route.upper.thaw : undefined,
  ])
    if (asset) labels.set(asset.id, asset.name);
  const events = run.events.filter((e) => e.lotId === lot.id);
  const name = (assetId: string) => labels.get(assetId) ?? assetId;
  return (
    <section className="wtrace" aria-label="Losverfolgung">
      <div className="wtrace-head">
        <h3>
          <ListTree size={18} />
          Losverfolgung
        </h3>
        <select
          aria-label="Los auswählen"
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
            {stages.map((m) => m.name).join(" → ")} · {status[lot.status]}
          </p>
          <div className="wtrace-values">
            {lot.saleKg !== undefined ? (
              <>
                <div>
                  <small>Direktverkauf</small>
                  <strong>{qty(lot.saleKg)} kg</strong>
                  <small>von {qty(lot.kg)} kg übergeben</small>
                </div>
                <div>
                  <small>Laborfreigabe</small>
                  <strong>{stamp(lot.labEnd)}</strong>
                  <small>
                    Übergabe ·{" "}
                    {stamp(lot.status === "complete" ? lot.end : undefined)}
                  </small>
                </div>
              </>
            ) : (
              <>
                <div>
                  <small>Freigegeben</small>
                  <strong>{qty(lot.area)} m²</strong>
                  <small>von {qty(lot.plannedArea)} m²</small>
                </div>
                <div>
                  <small>Harz eingesetzt</small>
                  <strong>{qty(lot.usedKg)} kg</strong>
                  <small>von {qty(lot.kg)} kg geplant</small>
                </div>
              </>
            )}
            <div>
              <small>Rest im Los</small>
              <strong>
                {lot.batchEnd === undefined
                  ? "–"
                  : qty(Math.max(0, lot.kg - lot.usedKg)) + " kg"}
              </strong>
              <small>{lot.packs}</small>
            </div>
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
        />
      </div>
      <History
        key={lot.id}
        lot={lot}
        pickup={a?.outbound.id}
        limit={a?.material.outtime}
        name={name}
        jump={jump}
      />
      <details className="wtrace-box">
        <summary>
          <ListTree size={16} /> Ereignisfolge · {lot.id}
          <ChevronDown size={16} />
        </summary>
        <div className="wtrace-log">
          {events.map((e, i) => (
            <button
              key={i}
              onClick={() => jump(e.start, e.assetId)}
              data-wait={waiting(e)}
            >
              <b>{clock(e.start)}</b>
              <span>
                {name(e.assetId)} · {e.label}
                {(e.itemId || e.crew?.length || e.resource) && (
                  <small>
                    {[e.itemId, e.crew?.join(", "), e.resource]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                )}
              </span>
              <span>{duration(elapsed(e))}</span>
              <MapPin size={14} />
            </button>
          ))}
          {!events.length && (
            <p>Für dieses Los ist noch kein Ereignis eingetreten.</p>
          )}
        </div>
      </details>
    </section>
  );
}

type EventProps = {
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
          Warteursachen
        </h4>
        <p>Keine Wartezeiten oder Sperren für dieses Los protokolliert.</p>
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
        Warteursachen · {delays.length}
      </h4>
      <select
        aria-label="Warteereignis auswählen"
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
            {prior.resource ?? name(prior.assetId)} bis {clock(prior.end)}{" "}
            belegt · {prior.lotId} ansehen →
          </button>
        ) : (
          <button
            className="wtrace-related"
            onClick={() => jump(prior.start, prior.assetId)}
          >
            {prior.resource ?? name(prior.assetId)} bis {clock(prior.end)} durch
            Nacharbeit {prior.lotId} belegt · Auf der Karte anzeigen →
          </button>
        ))}
      {next && (
        <p>
          Danach an {name(e.assetId)} · {next.label} ab {clock(next.start)}
        </p>
      )}
      <div className="wtrace-actions">
        <button onClick={() => jump(e.start, e.assetId)}>
          <MapPin size={14} />
          Im Werk anzeigen
        </button>
        <button onClick={() => experiment(e)}>
          <FlaskConical size={14} />
          Verbesserung simulieren
        </button>
      </div>
      <small>
        Wartezeiten können sich überlappen. Ihre Wirkung auf die Gutmenge zeigt
        der Vergleichslauf.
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
          Materialherkunft
        </h4>
        {item && (
          <select
            aria-label="Erzeugnis auswählen"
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
                  <span>Harz · {qty(u.kg)} kg</span>
                  <small>Abholung · {stamp(u.pickup)}</small>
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
                        ? " · frei " + clock(i.release)
                        : " · ohne Freigabe"}
                    </small>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <p>
            Antippen öffnet die Werkskarte zum jeweiligen Zeitpunkt. Die
            Herkunft zeigt die gesamte Füllmenge der beteiligten Ladeeinheiten.
          </p>
          <p>
            <b>{item.id}</b> ·{" "}
            {item.release !== undefined
              ? "Rest-Outtime bei Freigabe " +
                duration(Math.max(0, item.expires - item.release))
              : item.expires <= WEEK
                ? "Outtime abgelaufen"
                : "Outtime endet " + clock(item.expires)}
          </p>
        </>
      ) : direct ? (
        <p>
          Nach Laborfreigabe und Mindestlagerzeit gehen die Ladeeinheiten direkt
          aus dem Freezer in den Versand. Das gesamte Los zählt bei Ankunft der
          letzten Ladeeinheit als übergeben.
        </p>
      ) : (
        <p>
          Noch kein Film hergestellt. Die Ladeeinheiten sind unten aufgeführt.
        </p>
      )}
      <details className="wtrace-stock" open={!item}>
        <summary>
          Ladeeinheiten · {lot.units.length}
          <ChevronDown size={16} />
        </summary>
        <p>
          Die Outtime beginnt am Mischende ({stamp(lot.batchEnd)}) und pausiert
          im Freezer.{" "}
          {item && "Markierte Zeilen gehören zum gewählten Erzeugnis."}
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
                  {qty(u.kg)} kg · {u.slots}{" "}
                  {u.slots === 1 ? "Platz" : "Plätze"}
                </span>
                <span>
                  <small>{direct ? "Übergeben" : "Entnommen"}</small>
                  {qty(u.usedKg)} kg
                </span>
                <span>
                  <small>Abholung</small>
                  {stamp(u.pickup)}
                </span>
                <span>
                  <small>Freezer ein</small>
                  {stamp(u.frozen)}
                </span>
                <span>
                  <small>Freezer aus</small>
                  {stamp(u.exit)}
                </span>
                <span>
                  <small>{direct ? "Versand" : "Auftaufläche"}</small>
                  {stamp(u.arrived)}
                </span>
                <span>
                  <small>Rest bei Auslagerung</small>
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
