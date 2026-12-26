import {
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  GripVertical,
  MapPin,
  MessageSquare,
  Package,
  Plus,
  RotateCcw,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { DiagramViewport } from "./diagram-viewport";
import { canExchange } from "./flows";
import type { ProcessGraph } from "./process-v7";
import { stations, stationKey, type StationItem } from "./station-flows";
import { FlowDialog } from "./flow-dialog";
import {
  isMachine,
  uid,
  type Box,
  type Flow,
  type Point,
  type Product,
  type Site,
} from "./model";
import { acceptsMaterial } from "./places";
import { icons } from "./symbols";
import "./value-stream.css";

type StationProps = {
  site: Site;
  product: Product;
  model: ProcessGraph;
  picked?: string;
  choose: (key?: string) => void;
};

type Props = StationProps & {
  save: (p: Product) => void;
  onSample: (id: string) => void;
  onBlock: (id: string) => void;
  onLocate: (id: string) => void;
};

export function StationPicker({
  site,
  product,
  model,
  picked,
  choose,
}: StationProps) {
  const { ends, counts, kind, label, focus } = stations(
    site,
    product,
    model,
    picked,
  );
  return (
    <select
      className="sv-stations"
      aria-label="Station in focus"
      value={focus ? stationKey(focus) : ""}
      onChange={(e) => choose(e.target.value || undefined)}
    >
      <option value="">Focus on a station…</option>
      {[...ends].map(([id, e]) => (
        <option key={id} value={id}>
          {label(e)} · {kind(e)} ({counts.get(id) ?? 0})
        </option>
      ))}
    </select>
  );
}

const card = { width: 354, height: 50 };
const hub = { width: 212, height: 210 };
const gap = 104;
const pitch = card.height + 7;
const top = 26;
type Node = Box & { id: string };
type Row = Node & { item: StationItem; incoming: boolean; port: number };

function arrange(
  items: StationItem[],
  key: string,
  positions: Record<string, Point>,
) {
  const inputs = items.filter(({ flow }) => stationKey(flow.to) === key);
  const outputs = items.filter(({ flow }) => stationKey(flow.from) === key);
  const side = card.width + gap;
  const width =
    hub.width + (inputs.length ? side : 0) + (outputs.length ? side : 0);
  const height =
    top +
    Math.max(hub.height, Math.max(inputs.length, outputs.length) * pitch - 7);
  function node(id: string, box: Box): Node {
    return { ...box, id, ...positions[id] };
  }
  const focus = node("hub", {
    ...hub,
    x: inputs.length ? side : 0,
    y: (height + top - hub.height) / 2,
  });
  const lane = (list: StationItem[], incoming: boolean): Row[] =>
    list.map((item, index) => ({
      ...node(
        JSON.stringify([
          "blockId" in item.flow ? "model" : "plan",
          item.sampleStepId,
          item.flow.id,
        ]),
        {
          ...card,
          x: incoming ? 0 : width - card.width,
          y: top + index * pitch,
        },
      ),
      item,
      incoming,
      port: focus.y + (focus.height * (index + 1)) / (list.length + 1),
    }));
  const left = lane(inputs, true);
  const right = lane(outputs, false);
  const nodes = [focus, ...left, ...right];
  const x = Math.min(0, ...nodes.map((n) => n.x));
  const y = Math.min(0, ...nodes.map((n) => n.y));
  const bounds = {
    x,
    y,
    width: Math.max(width, ...nodes.map((n) => n.x + n.width)) - x,
    height: Math.max(height, ...nodes.map((n) => n.y + n.height)) - y,
  };
  return { width, bounds, focus, left, right };
}

function Connectors({ board }: { board: ReturnType<typeof arrange> }) {
  const { focus, left, right } = board;
  return (
    <svg aria-hidden="true" className="sv-curves" fill="none" strokeWidth="1.8">
      {[...left, ...right].map((row) => {
        const { item, incoming, port } = row;
        const info = item.flow.kind === "information";
        const rowOnLeft = row.x + row.width / 2 < focus.x + focus.width / 2;
        const edge = row.x + (rowOnLeft ? row.width : 0);
        const center = focus.x + (rowOnLeft ? 0 : focus.width);
        const midY = row.y + row.height / 2;
        const [x, y, endX, endY] = incoming
          ? [edge, midY, center, port]
          : [center, port, edge, midY];
        const middle = (x + endX) / 2;
        const arrow = endX + (x < endX ? -7 : 7);
        return (
          <g
            key={row.id}
            stroke={info ? "var(--action)" : "var(--positive-signal)"}
          >
            <path
              d={`M${x} ${y} C${middle} ${y} ${middle} ${endY} ${endX} ${endY}`}
              strokeDasharray={info ? "5 3" : undefined}
            />
            <path
              d={`M${arrow} ${endY - 4} L${endX} ${endY} ${arrow} ${endY + 4}`}
            />
          </g>
        );
      })}
    </svg>
  );
}

const filters = {
  all: "All",
  material: "Material",
  information: "Information",
};

export function ValueStream(props: Props) {
  const { site, product, picked } = props;
  const info = stations(site, product, props.model, picked);
  const key = info.focus && stationKey(info.focus);
  return (
    <Station key={JSON.stringify([product.id, key])} {...props} info={info} />
  );
}

function Station({
  site,
  product,
  save,
  onSample,
  onBlock,
  onLocate,
  choose,
  info,
}: Props & { info: ReturnType<typeof stations> }) {
  const [filter, show] = useState<keyof typeof filters>("all");
  const [dialog, open] = useState<{ flow: Flow; existing: boolean }>();
  const [layout, reset] = useState(0);
  const [positions, place] = useState<Record<string, Point>>({});
  const drag = useRef<{
    pointerId: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const { assets, items, machine, label, focus } = info;
  const station = focus && machine(focus);
  const local = focus && "resourceId" in focus;
  const restricted = local || (station && !canExchange(station));
  const addHint = restricted
    ? "Connect this resource in the process diagram."
    : "Add a product handover";
  const Icon = station ? icons[station.kind] : local ? Boxes : UserRound;
  const key = focus ? stationKey(focus) : "";
  const flows = product.flows ?? [];
  const board = arrange(
    items.filter(({ flow }) => filter === "all" || filter === flow.kind),
    key,
    positions,
  );
  const eligible =
    station && isMachine(station)
      ? product.steps.filter(
          (s) =>
            s.machines.includes(station.id) || s.rework.includes(station.id),
        )
      : undefined;
  const detail = eligible
    ? eligible.map((s) => s.name).join(" · ") || "No product approval"
    : station?.place &&
      `${station.place.material || "Material unspecified"} · ${station.place.occupied}/${station.capacity} occupied`;

  function add(kind: Flow["kind"]) {
    if (restricted) return;
    const from = focus ?? { role: "" };
    const other = assets.find((a) => stationKey({ assetId: a.id }) !== key);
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
    choose(stationKey(flow.to) === key ? key : stationKey(flow.from));
    show("all");
    open(undefined);
  }

  function movable(node: Node, scale: number) {
    const move = (x: number, y: number) =>
      place((old) => ({ ...old, [node.id]: { x, y } }));
    return {
      style: {
        left: node.x,
        top: node.y,
        width: node.width,
        height: node.height,
      },
      "data-diagram-free": "",
      onPointerDown(event: PointerEvent) {
        if (event.button !== 0 || !event.isPrimary) return;
        const target =
          (event.target as Element).closest("button") ?? event.currentTarget;
        target.setPointerCapture(event.pointerId);
        drag.current = {
          pointerId: event.pointerId,
          x: event.clientX - node.x * scale,
          y: event.clientY - node.y * scale,
          moved: false,
        };
      },
      onPointerMove(event: PointerEvent) {
        const start = drag.current;
        if (start?.pointerId !== event.pointerId || !event.buttons) return;
        const x = event.clientX - start.x,
          y = event.clientY - start.y;
        if (
          !start.moved &&
          Math.hypot(x - node.x * scale, y - node.y * scale) < 4
        )
          return;
        start.moved = true;
        move(x / scale, y / scale);
      },
      onLostPointerCapture() {
        if (drag.current) drag.current.pointerId = -1;
      },
      onClickCapture(event: MouseEvent) {
        if (event.detail && drag.current?.moved) event.stopPropagation();
        drag.current = null;
      },
      onKeyDown(event: KeyboardEvent) {
        const steps: Record<string, Point> = {
          ArrowLeft: { x: -12, y: 0 },
          ArrowRight: { x: 12, y: 0 },
          ArrowUp: { x: 0, y: -12 },
          ArrowDown: { x: 0, y: 12 },
        };
        const delta = steps[event.key];
        if (!delta || event.altKey || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        move(node.x + delta.x, node.y + delta.y);
      },
    };
  }

  function entry(row: Row, scale: number) {
    const { flow: f, sampleStepId } = row.item;
    const peer = row.incoming ? f.from : f.to;
    const asset = machine(peer);
    const PartnerIcon = asset
      ? icons[asset.kind]
      : "resourceId" in peer
        ? Boxes
        : UserRound;
    const material =
      f.kind === "material"
        ? site.materials?.find((m) => m.id === f.materialId)
        : undefined;
    const mode =
      "blockId" in f
        ? "Model block"
        : f.kind === "material"
          ? { direct: "Direct", jit: "JIT", kanban: "Kanban" }[f.method]
          : f.channel === "digital"
            ? "Digital"
            : "Analogue";
    const step = product.steps.find((s) => s.id === sampleStepId);
    const conflict =
      material &&
      [asset, station].some(
        (a) => a?.place?.materialId && !acceptsMaterial(a.place, material.id),
      );
    const note = [
      "blockId" in f && mode,
      f.minutes !== undefined && f.minutes.toLocaleString("en-GB") + " min",
      !("blockId" in f) && mode,
      step?.name ?? material?.name ?? ("blockId" in f && f.group),
      f.people !== undefined &&
        f.people + (f.people === 1 ? " person" : " people"),
    ]
      .filter(Boolean)
      .join(" · ");
    const action =
      ("blockId" in f
        ? "Open model block"
        : step
          ? "Open sample flow"
          : "Edit flow") +
      " · " +
      f.name +
      " · " +
      label(f.from) +
      " → " +
      label(f.to);
    return (
      <article key={row.id} data-kind={f.kind} {...movable(row, scale)}>
        <GripVertical size={14} aria-hidden="true" />
        <button
          className="sv-peer"
          data-long={(label(peer)?.length ?? 0) > 5}
          title={"Focus on " + label(peer)}
          onClick={() => choose(stationKey(peer))}
          aria-label={label(peer) + " · Focus on · " + f.name}
        >
          <PartnerIcon size={15} />
          <span>{label(peer)}</span>
          <ArrowUpRight size={12} />
        </button>
        <button
          className="sv-edge"
          title={action + "\n" + note}
          aria-label={action}
          data-model-block-id={"blockId" in f ? f.blockId : undefined}
          onClick={() => {
            if ("blockId" in f) onBlock(f.blockId);
            else if (step) onSample(step.id);
            else open({ flow: f, existing: true });
          }}
        >
          {f.kind === "material" ? (
            <Package size={16} />
          ) : (
            <MessageSquare size={16} />
          )}
          <span>
            <b>{f.name}</b>
            <small>{note}</small>
          </span>
          {conflict && (
            <span
              className="sv-conflict"
              role="img"
              aria-label="Different material assigned at this location"
              title="Different material assigned at this location"
            >
              <TriangleAlert size={16} />
            </span>
          )}
        </button>
      </article>
    );
  }
  return (
    <div className="sv-map">
      <div className="sv-tools">
        <button onClick={() => choose(undefined)}>
          <ArrowLeft size={16} /> Whole process
        </button>
        <div className="sv-filters" role="group" aria-label="Flow type">
          {(["all", "material", "information"] as const).map((k) => (
            <button
              key={k}
              aria-label={filters[k]}
              title={filters[k]}
              aria-pressed={filter === k}
              onClick={() => {
                if (k !== filter) place({});
                show(k);
              }}
            >
              {k === "material" ? (
                <Package size={15} />
              ) : k === "information" ? (
                <MessageSquare size={15} />
              ) : null}
              {k === "all" ? "All" : <span>{filters[k]}</span>}
            </button>
          ))}
        </div>
        <div className="sv-add">
          <button
            onClick={() => {
              place({});
              reset(layout + 1);
            }}
            aria-label="Reset layout"
            title="Reset layout"
            disabled={!Object.keys(positions).length}
          >
            <RotateCcw size={15} />
          </button>
          <button
            disabled={restricted}
            title={addHint}
            onClick={() => add("material")}
          >
            <Plus size={15} /> Material flow
          </button>
          <button
            disabled={restricted}
            title={addHint}
            onClick={() => add("information")}
          >
            <Plus size={15} /> Information flow
          </button>
        </div>
      </div>
      {focus ? (
        <DiagramViewport
          {...board.bounds}
          fitKey={JSON.stringify([key, filter, layout])}
          label="Station flows"
        >
          {(scale) => (
            <>
              <Connectors board={board} />
              <section className="sv-in">
                {!!board.left.length && <h3>Inputs · {board.left.length}</h3>}
                {board.left.map((row) => entry(row, scale))}
              </section>
              <section className="sv-focus" {...movable(board.focus, scale)}>
                <Icon size={24} />
                <small>{info.kind(focus)}</small>

                <h3 title={label(focus)}>{label(focus)}</h3>
                {detail && <p title={detail}>{detail}</p>}
                {restricted && <p>{addHint}</p>}
                {!board.left.length && !board.right.length && (
                  <p>No flows in this view.</p>
                )}
                {station && (
                  <button onClick={() => onLocate(station.id)}>
                    <MapPin size={14} /> Go to map
                  </button>
                )}
              </section>
              <section className="sv-out">
                {!!board.right.length && (
                  <h3 style={{ left: board.width - card.width }}>
                    Outputs · {board.right.length}
                  </h3>
                )}
                {board.right.map((row) => entry(row, scale))}
              </section>
            </>
          )}
        </DiagramViewport>
      ) : (
        <div className="sv-empty">
          <Boxes size={30} />
          <p>
            Connect two roles with a flow or place a machine on the plant map.
          </p>
        </div>
      )}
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
