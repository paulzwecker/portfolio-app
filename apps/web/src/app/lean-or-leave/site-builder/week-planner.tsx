import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ChartGantt,
  Check,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { clock, duration } from "./batch-engine";
import { CommitmentPanel, OrderSizing } from "./commitment-editor";
import {
  inTolerance,
  nominalQuantity,
  setOrders,
  TOLERANCE,
} from "./commitment";
import { qty } from "./packaging";
import {
  MAX_BATCHES,
  WEEK,
  type WeekLot,
  type WeekOrder,
  type WeekPlan,
  type WeekResult,
  productionStages,
  isSale,
  type ProductionRoute,
} from "./week-model";
import "./week-planner.css";

type Props = {
  routes: ProductionRoute[];
  plan: WeekPlan;
  run: WeekResult;
  onChange: (plan: WeekPlan) => void;
  inspect: (lotId: string, minute: number) => void;
};

const priority = ["Hoch", "Normal", "Niedrig"];
const days = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const counts = [1, 2, 3, 4, 5, 6, 7, 8];
const states = {
  open: "Offen",
  complete: "Fertig",
  blocked: "Blockiert",
  expired: "Outtime überschritten",
};

function routeName(r: ProductionRoute) {
  return productionStages(r)
    .map((a) => a.name)
    .join(" → ");
}

function Axis() {
  return (
    <span className="wplan-axis" aria-hidden="true">
      {days.map((day) => (
        <span key={day}>{day}</span>
      ))}
    </span>
  );
}

function position(minute: number) {
  return Math.min(1, Math.max(0, minute / WEEK)) * 100;
}

function interval(start: number, end: number) {
  return {
    left: position(start) + "%",
    width: Math.max(0, position(end) - position(start)) + "%",
  };
}

// Stagger the lot bars vertically to preserve overlaps within one order.
function LeadTimes({
  order,
  lots,
  open,
  toggle,
}: {
  order: WeekOrder;
  lots: WeekLot[];
  open: boolean;
  toggle: () => void;
}) {
  const done =
    lots.length === order.batches &&
    lots.every((l) => l.status === "complete" && l.end !== undefined);
  const last = done ? Math.max(...lots.map((l) => l.end!)) : undefined;
  const matching = inTolerance(
    order,
    lots.reduce((n, l) => n + (l.saleKg ?? l.lengthM ?? 0), 0),
  );
  const late = last === undefined || last > order.due || !matching;
  const result = !lots.length
    ? "Noch kein Lauf"
    : last === undefined
      ? lots.filter((l) => l.status === "complete").length +
        " von " +
        order.batches +
        " fertig"
      : (!matching
          ? "Menge außerhalb Toleranz"
          : late
            ? "Verspätet"
            : "Fertig") +
        " · " +
        clock(last);
  const pitch = lots.length > 1 ? 7 : 13;
  const label = clock(order.release) + " – " + clock(order.due);
  return (
    <button
      type="button"
      className="wplan-track"
      aria-expanded={open}
      aria-label={"Zeitplan " + order.id + " · " + label + " · " + result}
      onClick={toggle}
    >
      <Axis />
      <span
        className="wplan-chart"
        aria-hidden="true"
        style={{ height: 19 + pitch * Math.max(lots.length, 1) }}
      >
        <i
          className="wplan-window"
          style={interval(order.release, order.due)}
        />
        {lots.map(
          (l, i) =>
            l.start !== undefined &&
            (l.end !== undefined || l.status === "open") && (
              <i
                key={l.id}
                className="wplan-run"
                title={
                  l.id +
                  " · " +
                  clock(l.start) +
                  " – " +
                  (l.end === undefined ? "offen" : clock(l.end))
                }
                style={{
                  ...interval(l.start, l.end ?? WEEK),
                  top: 15 + pitch * i,
                  height: pitch - 1,
                }}
              />
            ),
        )}
        <i
          className="wplan-deadline"
          style={{ left: "min(" + position(order.due) + "%, 100% - 2px)" }}
        />
      </span>
      <small>
        <span>{label}</span>
        <span data-late={late}>{result}</span>
      </small>
    </button>
  );
}

// A workday runs 06:00 to 06:00, whereas inputs use local calendar days.
function Moment({
  name,
  value,
  min,
  max,
  save,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  save: (minute: number) => void;
}) {
  const day = (t: number) => Math.floor((t + 360) / 1440);
  const first = (d: number) => d * 1440 - 360;
  const current = day(value);
  const times = [
    ...new Set([
      value,
      ...Array.from({ length: 48 }, (_, i) => first(current) + i * 30),
    ]),
  ]
    .filter((t) => t >= min && t <= max)
    .sort((a, b) => a - b);
  return (
    <div className="wplan-time">
      <label>
        {name}
        <select
          aria-label={name + " · Tag"}
          value={current}
          onChange={(e) => {
            const moved = value + (Number(e.target.value) - current) * 1440;
            const lower = Math.max(first(Number(e.target.value)), min);
            const upper = Math.min(first(Number(e.target.value)) + 1439, max);
            const start = Math.ceil(lower / 30) * 30;
            const end = Math.floor(upper / 30) * 30;
            save(start <= end ? Math.max(start, Math.min(end, moved)) : lower);
          }}
        >
          {[...days, "Mo · W2"].map((d, i) => (
            <option key={d} value={i} disabled={i < day(min) || i > day(max)}>
              {d}
            </option>
          ))}
        </select>
      </label>
      <label>
        Uhrzeit
        <select
          aria-label={name + " · Uhrzeit"}
          value={value}
          onChange={(e) => save(Number(e.target.value))}
        >
          {times.map((t) => (
            <option key={t} value={t}>
              {clock(t).slice(-5)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

type EditProps = Pick<Props, "routes" | "inspect"> & {
  order: WeekOrder;
  lots: WeekLot[];
  route?: ProductionRoute;
  max: number;
  frozen?: boolean;
  update: (patch: Partial<WeekOrder>) => void;
  remove?: () => void;
};

function OrderDetails({
  routes,
  order,
  lots,
  route,
  max,
  frozen,
  update,
  remove,
  inspect,
}: EditProps) {
  const products = Array.from(
    new Map(routes.map((r) => [r.upper.product.id, r.upper.product])).values(),
  );
  const product = route?.upper.product;
  const qualified = routes.filter((r) => r.upper.product.id === product?.id);
  function chooseProduct(id: string) {
    const choices = routes.filter((r) => r.upper.product.id === id);
    const next =
      choices.find(
        (r) =>
          route &&
          r.upper.mixer.id === route.upper.mixer.id &&
          (isSale(r) ||
            isSale(route) ||
            (r.upper.film.id === route.upper.film.id &&
              r.tape.id === route.tape.id &&
              r.slitter.id === route.slitter.id)),
      ) ?? choices[0];
    if (next)
      update({
        routeId: next.id,
        filmM: undefined,
        tapeM: undefined,
        target: undefined,
        tolerance: undefined,
      });
  }
  return (
    <div className="wplan-detail">
      <fieldset disabled={frozen}>
        <div className="wplan-fields">
          <label>
            Produkt
            <select
              aria-label="Produkt"
              disabled={!!order.commitmentId}
              value={product?.id ?? ""}
              onChange={(e) => chooseProduct(e.target.value)}
            >
              {!product && (
                <option value="" disabled>
                  Produkt wählen
                </option>
              )}
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="wplan-route">
            Fertigungsweg
            <select
              aria-label="Fertigungsweg"
              value={order.routeId}
              disabled={!product}
              onChange={(e) =>
                update({
                  routeId: e.target.value,
                  ...(route &&
                    order.target === undefined && {
                      target: nominalQuantity(route) * order.batches,
                      tolerance: TOLERANCE,
                    }),
                })
              }
            >
              {qualified.map((r, i) => (
                <option key={r.id} value={r.id}>
                  {i + 1}. {routeName(r)} · {r.upper.outbound.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Chargen
            <select
              aria-label="Chargen"
              value={order.batches}
              onChange={(e) => update({ batches: Number(e.target.value) })}
            >
              {counts.map((n) => (
                <option key={n} value={n} disabled={n > max}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priorität
            <select
              aria-label="Priorität"
              value={order.priority}
              onChange={(e) => update({ priority: Number(e.target.value) })}
            >
              {priority.map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <Moment
            name="Frühester Start"
            value={order.release}
            min={0}
            max={order.due - 1}
            save={(release) => update({ release })}
          />
          <Moment
            name="Liefertermin"
            value={order.due}
            min={order.release + 1}
            max={WEEK}
            save={(due) => update({ due })}
          />
        </div>
        {route && <OrderSizing route={route} order={order} update={update} />}
        <div className="wplan-actions">
          <p>
            {!lots.length ? (
              "Keine Berechnung verfügbar"
            ) : route && isSale(route) ? (
              <>
                Direktverkauf ·{" "}
                {qty(lots.reduce((sum, l) => sum + (l.saleKg ?? 0), 0))} von{" "}
                {qty(route.upper.kg * order.batches)} kg übergeben
              </>
            ) : (
              <>
                {route && qty(route.upper.kg * order.batches) + " kg Harz · "}
                {qty(lots.reduce((sum, l) => sum + l.area, 0))} von{" "}
                {qty(lots.reduce((sum, l) => sum + l.plannedArea, 0))} m²
                freigegeben
              </>
            )}
          </p>
          <button
            type="button"
            className="wplan-remove"
            disabled={!remove}
            onClick={remove}
            title={
              remove
                ? "Auftrag entfernen"
                : "Mindestens ein Auftrag bleibt im Plan."
            }
          >
            <Trash2 size={15} />
            {order.commitmentId
              ? "Zurück zu offenen Zusagen"
              : "Auftrag entfernen"}
          </button>
        </div>
      </fieldset>
      <div className="wplan-lots">
        {lots.map((l) => (
          <button
            type="button"
            key={l.id}
            onClick={() => inspect(l.id, l.start ?? order.release)}
            title={l.reason || "Los im Werk ansehen"}
          >
            <span>
              <b>{l.id}</b> · {states[l.status]}
              <ArrowUpRight size={14} />
            </span>
            <small>
              {l.start === undefined
                ? "Kein Mischstart"
                : clock(l.start) +
                  " – " +
                  (l.end === undefined ? "offen" : clock(l.end))}
            </small>
            <small>
              {l.saleKg !== undefined
                ? qty(l.saleKg) + " kg übergeben"
                : qty(l.area) + " m² freigegeben"}
            </small>
            {l.status !== "complete" && l.reason && <small>{l.reason}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

export function WeekPlanner({ routes, plan, run, onChange, inspect }: Props) {
  const [opened, open] = useState<string>();
  const expanded = useRef<HTMLLIElement>(null);
  useEffect(() => {
    expanded.current?.scrollIntoView({ block: "nearest" });
  }, [opened]);
  const [drag, dragging] = useState<number>();
  const [hover, over] = useState<number>();
  const { orders } = plan;
  const batches = orders.reduce((sum, o) => sum + o.batches, 0);
  function save(next: WeekOrder[]) {
    if (!plan.frozen) onChange(setOrders(plan, next));
  }
  function add() {
    const route = routes[0];
    if (!route || batches >= MAX_BATCHES) return;
    let n = 1;
    const code = () => "A" + String(n).padStart(2, "0");
    while (orders.some((o) => o.id === code())) n++;
    const id = code();
    save([
      ...orders,
      { id, routeId: route.id, batches: 1, release: 0, due: WEEK, priority: 2 },
    ]);
    open(id);
  }
  function move(from: number, to: number) {
    if (
      from === to ||
      from < 0 ||
      to < 0 ||
      from >= orders.length ||
      to >= orders.length
    )
      return;
    const next = orders.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    save(next);
  }
  function clear() {
    dragging(undefined);
    over(undefined);
  }
  return (
    <section className="wplan" aria-label="Produktionsplan">
      <div className="wplan-toolbar">
        <h3>
          <ChartGantt size={18} />
          Produktionsplan
        </h3>
        <div className="wplan-buttons">
          <div className="wplan-setup" aria-live="polite">
            <small>Wechselzeit im Werk</small>
            <strong>{duration(run.setup)}</strong>
          </div>
          <label>
            Kampagnengröße
            <select
              aria-label="Kampagnengröße"
              disabled={plan.frozen}
              value={plan.campaign}
              onChange={(e) =>
                onChange({ ...plan, campaign: Number(e.target.value) })
              }
            >
              {counts.map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "Charge" : "Chargen"}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="wplan-add"
            disabled={plan.frozen || batches >= MAX_BATCHES || !routes.length}
            onClick={add}
          >
            <Plus size={16} />
            Auftrag hinzufügen
          </button>
        </div>
      </div>
      <p>
        {orders.length} {orders.length === 1 ? "Auftrag" : "Aufträge"} ·{" "}
        {batches} von {MAX_BATCHES} Chargen · Montag 06:00 bis Montag 06:00 der
        Folgewoche
      </p>
      <CommitmentPanel
        routes={routes}
        plan={plan}
        onChange={onChange}
        open={open}
      />
      <div className="wplan-legend">
        <span>
          <i className="wplan-window" />
          Planfenster
        </span>
        <span>
          <i className="wplan-run" />
          Losdurchlauf
        </span>
        <span>
          <i className="wplan-deadline" />
          Liefertermin
        </span>
      </div>
      <div className="wplan-head" aria-hidden="true">
        <span>Auftrag und Route</span>
        <Axis />
        <span>Reihenfolge</span>
      </div>
      <ol>
        {orders.map((order, index) => {
          const selected = opened === order.id;
          const toggle = () => open(selected ? undefined : order.id);
          const route = routes.find((r) => r.id === order.routeId);
          const lots = run.lots.filter((l) => l.orderId === order.id);
          const target =
            hover === index && drag !== undefined && drag !== index;
          return (
            <li
              ref={selected ? expanded : undefined}
              key={order.id}
              data-target={
                target ? (drag < index ? "after" : "before") : undefined
              }
              onDragOver={(e) => {
                if (drag !== undefined) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  over(index);
                }
              }}
              onDrop={(e) => {
                if (drag !== undefined) {
                  e.preventDefault();
                  move(drag, index);
                  clear();
                }
              }}
            >
              <div className="wplan-row">
                <div className="wplan-key">
                  <span
                    className="wplan-grip"
                    title="Auftrag verschieben"
                    draggable={!plan.frozen}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", order.id);
                      dragging(index);
                    }}
                    onDragEnd={clear}
                  >
                    <GripVertical size={17} />
                  </span>
                  <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={selected}
                  >
                    <b>
                      {order.id} · {route?.upper.product.name ?? "Route fehlt"}
                    </b>
                    <small>{route && routeName(route)}</small>
                    <small>
                      {order.batches}{" "}
                      {order.batches === 1 ? "Charge" : "Chargen"} ·{" "}
                      {priority[order.priority - 1]}
                    </small>
                  </button>
                </div>
                <LeadTimes
                  order={order}
                  lots={lots}
                  open={selected}
                  toggle={toggle}
                />
                <div className="wplan-controls">
                  <button
                    type="button"
                    aria-label={order.id + " nach oben"}
                    title="Nach oben"
                    disabled={plan.frozen || index === 0}
                    onClick={() => move(index, index - 1)}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={order.id + " nach unten"}
                    title="Nach unten"
                    disabled={plan.frozen || index === orders.length - 1}
                    onClick={() => move(index, index + 1)}
                  >
                    <ArrowDown size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={
                      "Auftrag " +
                      order.id +
                      (selected ? " schließen" : " bearbeiten")
                    }
                    title={selected ? "Schließen" : "Bearbeiten"}
                    aria-expanded={selected}
                    onClick={toggle}
                  >
                    {selected ? <Check size={17} /> : <Pencil size={15} />}
                  </button>
                </div>
              </div>
              {selected && (
                <OrderDetails
                  routes={routes}
                  route={route}
                  lots={lots}
                  inspect={inspect}
                  order={order}
                  frozen={plan.frozen}
                  max={MAX_BATCHES - batches + order.batches}
                  update={(patch) =>
                    save(
                      orders.map((o) =>
                        o.id === order.id ? { ...o, ...patch } : o,
                      ),
                    )
                  }
                  remove={
                    orders.length > 1
                      ? () => {
                          save(orders.filter((o) => o.id !== order.id));
                          open(undefined);
                        }
                      : undefined
                  }
                />
              )}
            </li>
          );
        })}
      </ol>
      <p className="wplan-note">
        {plan.frozen
          ? "Der Wochenplan ist fixiert. Zum Bearbeiten zuerst entsperren."
          : "Auftrag oder Balken antippen, um den Plan zu ändern. Die Pfeile verschieben Aufträge."}{" "}
        Pro Mischer hat die höhere Priorität Vorrang. Bei gleicher Priorität
        wird das aktuelle Harzsystem bis zur Kampagnengröße bevorzugt, danach
        möglichst gewechselt. Anschließend zählen der früheste Start und bei
        Gleichstand die Reihenfolge.
      </p>
    </section>
  );
}
