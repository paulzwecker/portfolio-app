import { acceptsMaterial } from "./places";
import { useState, useRef, useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  FlaskConical,
  MapPin,
  MessageSquare,
  Package,
  Pencil,
  Plus,
  UserRound,
} from "lucide-react";
import {
  canExchange,
  endpointKey,
  streamItems,
  type StreamItem,
} from "./flows";
import { FlowDialog } from "./flow-dialog";
import {
  isMachine,
  names,
  uid,
  type Flow,
  type Endpoint,
  type Site,
  type Product,
} from "./model";
import { icons } from "./symbols";
import "./value-stream.css";

type Props = {
  site: Site;
  product: Product;
  save: (p: Product) => void;
  selectProduct: (id: string) => void;
  back: () => void;
  onSample: (id: string) => void;
  onLocate: (id: string) => void;
  preferred?: string;
  picked?: string;
  choose: (key?: string) => void;
};

export function ValueStream({
  site,
  product,
  save,
  selectProduct,
  back,
  onSample,
  onLocate,
  preferred,
  picked,
  choose,
}: Props) {
  const [dialog, open] = useState<{ flow: Flow; existing: boolean }>();
  const [filter, show] = useState<"all" | Flow["kind"]>("all");
  const items = streamItems(product);
  const assets = site.assets.filter(canExchange);
  const ends = new Map<string, Endpoint>();
  for (const a of assets)
    ends.set(endpointKey({ assetId: a.id }), { assetId: a.id });
  for (const { flow: f } of items)
    for (const e of [f.from, f.to]) ends.set(endpointKey(e), e);
  const machine = (e: Endpoint) =>
    "assetId" in e ? assets.find((a) => a.id === e.assetId) : undefined;
  const label = (e: Endpoint) => ("role" in e ? e.role : machine(e)?.name);
  const focus =
    ends.get(picked ?? "") ??
    (preferred ? ends.get("asset:" + preferred) : undefined) ??
    items[0]?.flow.to ??
    ends.values().next().value;
  const station = focus && machine(focus);
  const Icon = station ? icons[station.kind] : UserRound;
  const key = focus && endpointKey(focus);
  const flows = product.flows ?? [];
  const counts = new Map<string, number>();
  for (const { flow } of items)
    for (const e of [flow.from, flow.to]) {
      const id = endpointKey(e);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  function add(kind: Flow["kind"]) {
    const from = focus ?? { role: "" };
    const other = assets.find((a) => endpointKey({ assetId: a.id }) !== key);
    const to = other ? { assetId: other.id } : { role: "" };
    const base = { id: uid(), name: "", from, to };
    open({
      existing: false,
      flow:
        kind === "material"
          ? { ...base, kind, method: "direct" }
          : { ...base, kind, channel: "analog" },
    });
  }
  function commit(flow: Flow) {
    save({
      ...product,
      flows: dialog?.existing
        ? flows.map((f) => (f.id === flow.id ? flow : f))
        : [...flows, flow],
    });
    choose(endpointKey(flow.to) === key ? key : endpointKey(flow.from));
    show("all");
    open(undefined);
  }
  function card({ flow: f, sampleStepId }: StreamItem, incoming: boolean) {
    const peer = incoming ? f.from : f.to;
    const asset = machine(peer);
    const PartnerIcon = asset ? icons[asset.kind] : UserRound;
    const material =
      f.kind === "material"
        ? site.materials?.find((m) => m.id === f.materialId)
        : undefined;
    const mode =
      f.kind === "material"
        ? { direct: "Direkt", jit: "JIT", kanban: "Kanban" }[f.method]
        : f.channel === "digital"
          ? "Digital"
          : "Analog";
    const note = [
      material?.name,
      mode,
      f.minutes !== undefined
        ? f.minutes.toLocaleString("de-DE") + " min"
        : undefined,
      f.people !== undefined ? f.people + " Pers." : undefined,
    ]
      .filter(Boolean)
      .join(" · ");
    const step = product.steps.find((s) => s.id === sampleStepId);
    const conflict =
      material &&
      [asset, station].some(
        (a) => a?.place?.materialId && !acceptsMaterial(a.place, material.id),
      );
    return (
      <article data-kind={f.kind} key={JSON.stringify([sampleStepId, f.id])}>
        <button
          className="sv-peer"
          title="In den Fokus nehmen"
          onClick={() => choose(endpointKey(peer))}
          aria-label={label(peer) + " in den Fokus nehmen · " + f.name}
        >
          <PartnerIcon size={16} />
          <span>
            <span className="sv-direction">{incoming ? "Von " : "An "}</span>
            {label(peer)}
          </span>
          <ArrowUpRight size={14} />
        </button>
        <button
          className="sv-edge"
          aria-label={
            (step ? "Probenablauf öffnen" : "Fluss bearbeiten") +
            " · " +
            f.name +
            " · " +
            label(f.from) +
            " → " +
            label(f.to)
          }
          onClick={() =>
            step ? onSample(step.id) : open({ flow: f, existing: true })
          }
        >
          {f.kind === "material" ? (
            <Package size={17} />
          ) : (
            <MessageSquare size={17} />
          )}
          <span>
            <b>{f.name}</b>
            <small>{note}</small>
            {step && <small>Probe · {step.name}</small>}
            {conflict && (
              <small className="sv-conflict">
                Anderes Material am Platz hinterlegt
              </small>
            )}
          </span>
          {step ? <FlaskConical size={15} /> : <Pencil size={14} />}
        </button>
        <i aria-hidden="true">
          <ArrowRight size={16} />
        </i>
      </article>
    );
  }
  function lane(incoming: boolean) {
    const visible = items.filter(
      ({ flow: f }) =>
        endpointKey(incoming ? f.to : f.from) === key &&
        (filter === "all" || filter === f.kind),
    );
    return (
      <section className={incoming ? "sv-in" : "sv-out"}>
        <h3>
          {incoming ? "Eingänge" : "Ausgänge"} · {visible.length}
        </h3>
        {visible.map((item) => card(item, incoming))}
        {!visible.length && (
          <p>Keine {incoming ? "Eingänge" : "Ausgänge"} in dieser Ansicht.</p>
        )}
      </section>
    );
  }
  const eligible =
    station && isMachine(station)
      ? product.steps.filter(
          (s) =>
            s.machines.includes(station.id) || s.rework.includes(station.id),
        )
      : undefined;
  return (
    <div className="sv-map">
      <div className="sv-tools">
        <button onClick={back}>
          <ArrowLeft size={16} /> Arbeitsplan
        </button>
        <h2>Wertstrom</h2>
        <select
          aria-label="Produkt im Wertstrom"
          value={product.id}
          onChange={(e) => selectProduct(e.target.value)}
        >
          {site.products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <div>
          <button onClick={() => add("material")}>
            <Plus size={15} />
            Materialfluss
          </button>
          <button onClick={() => add("information")}>
            <Plus size={15} />
            Informationsfluss
          </button>
        </div>
      </div>
      <div className="sv-scroll" key={JSON.stringify([product.id, key])}>
        <div className="sv-filters">
          <label>
            Fokus
            <select
              aria-label="Station im Fokus"
              value={key ?? ""}
              onChange={(e) => choose(e.target.value)}
              disabled={!focus}
            >
              {!focus && <option value="">Noch keine Station</option>}
              {[...ends].map(([id, e]) => (
                <option key={id} value={id}>
                  {label(e)} · {"role" in e ? "Rolle" : names[machine(e)!.kind]}{" "}
                  ({counts.get(id) ?? 0})
                </option>
              ))}
            </select>
          </label>
          <div>
            {(["all", "material", "information"] as const).map((k) => (
              <button
                key={k}
                aria-pressed={filter === k}
                onClick={() => show(k)}
              >
                {k === "material" ? (
                  <Package size={14} />
                ) : k === "information" ? (
                  <MessageSquare size={14} />
                ) : null}
                {
                  {
                    all: "Alle",
                    material: "Material",
                    information: "Information",
                  }[k]
                }
              </button>
            ))}
          </div>
        </div>
        {focus ? (
          <div className="sv-board">
            <Connectors
              key={JSON.stringify([
                key,
                filter,
                items.map(({ flow }) => [
                  flow.id,
                  flow.kind,
                  flow.from,
                  flow.to,
                ]),
              ])}
            />
            {lane(true)}
            <section className="sv-focus">
              <div>
                <Icon size={24} />
              </div>
              <div>
                <small>{station ? names[station.kind] : "Rolle"}</small>
                <h3>{label(focus)}</h3>
                {eligible && (
                  <p>
                    {eligible.length
                      ? eligible.map((s) => s.name).join(" · ")
                      : "Keine Produktfreigabe"}
                  </p>
                )}
                {station?.place && (
                  <p>
                    {station.place.material || "Material offen"} ·{" "}
                    {station.place.occupied}/{station.capacity} belegt
                  </p>
                )}
              </div>
              {station && (
                <button onClick={() => onLocate(station.id)}>
                  <MapPin size={14} /> Zur Karte
                </button>
              )}
            </section>
            {lane(false)}
          </div>
        ) : (
          <div className="sv-empty">
            <Boxes size={30} />
            <p>
              Lege einen Fluss zwischen zwei Rollen an oder platziere eine
              Anlage auf der Werkskarte.
            </p>
          </div>
        )}
        <p className="sv-help">
          Station wählen, um ihrem Weg zu folgen. Einen Fluss anklicken, um ihn
          zu bearbeiten. Die Karte beschreibt geplante Übergaben.
          Lieferfreigaben und Laufzeiten prüfst du separat.
        </p>
      </div>
      {dialog && (
        <FlowDialog
          site={site}
          initial={dialog.flow}
          existing={dialog.existing}
          onSave={commit}
          onClose={() => open(undefined)}
          onDelete={() => {
            save({
              ...product,
              flows: flows.filter((f) => f.id !== dialog.flow.id),
            });
            open(undefined);
          }}
        />
      )}
    </div>
  );
}

// The two columns can have different row heights. Join the measured card edges
// rather than assuming a fixed amount of text per station.
type Curve = {
  x: number;
  y: number;
  endX: number;
  endY: number;
  info: boolean;
};
function Connectors() {
  const ref = useRef<SVGSVGElement>(null);
  const [lines, setLines] = useState<Curve[]>([]);
  useEffect(() => {
    const board = ref.current!.parentElement!;
    const center = board.querySelector<HTMLElement>(".sv-focus")!;
    const rows = [...board.querySelectorAll("article")];
    const observer = new ResizeObserver(() => {
      const origin = board.getBoundingClientRect();
      const hub = center.getBoundingClientRect();
      const curves: Curve[] = [];
      for (const inbound of [true, false]) {
        const side = rows.filter((el) => !!el.closest(".sv-in") === inbound);
        side.forEach((row, i) => {
          const card = row.getBoundingClientRect();
          const cy = card.top + card.height / 2;
          const port = hub.top + (hub.height * (i + 1)) / (side.length + 1);
          curves.push({
            x: (inbound ? card.right : hub.right) - origin.left,
            endX: (inbound ? hub.left : card.left) - origin.left - 3,
            y: (inbound ? cy : port) - origin.top,
            endY: (inbound ? port : cy) - origin.top,
            info: row.dataset.kind === "information",
          });
        });
      }
      setLines(curves);
    });
    for (const el of [board, center, ...rows]) observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <svg
      ref={ref}
      aria-hidden="true"
      className="sv-curves"
      fill="none"
      strokeWidth="1.7"
    >
      {lines.map(({ x, y, endX, endY, info }, i) => {
        const middle = (x + endX) / 2;
        return (
          <g key={i} stroke={info ? "#b94c21" : "#0b766b"}>
            <path
              d={`M${x} ${y} C${middle} ${y} ${middle} ${endY} ${endX} ${endY}`}
              strokeDasharray={info ? "5 3" : undefined}
            />
            <path d={`M${endX - 6} ${endY - 4} l6 4 -6 4`} />
          </g>
        );
      })}
    </svg>
  );
}
