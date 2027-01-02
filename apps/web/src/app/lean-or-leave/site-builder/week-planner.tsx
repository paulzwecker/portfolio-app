import { FilmRunPanel } from "./film-run-panel";
import { ResinReviewPanel } from "./resin-review-panel";
import { ResinSupplyPanel } from "./resin-supply-panel";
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
import { Moment, days } from "./week-moment";
import type { Site } from "./model";
import {
  OrderChecks,
  stageName,
  WeekProcessEditor,
} from "./week-process-editor";
import { CommitmentPanel, OrderSizing } from "./commitment-editor";
import {
  inTolerance,
  nominalQuantity,
  routeForOrder,
  setOrders,
  TOLERANCE,
} from "./commitment";
import { qty } from "./packaging";
import { pruneBookings } from "./week-bookings";
import { weekPlan } from "./week-defaults";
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
  site: Site;
  initialOrder?: string;
  initialModel?: { id: string; seed: number };
  routes: ProductionRoute[];
  plan: WeekPlan;
  run?: WeekResult;
  onChange: (plan: WeekPlan) => void;
  inspect?: (lotId: string, minute: number) => void;
};

const priority = ["High", "Normal", "Low"];
const counts = [1, 2, 3, 4, 5, 6, 7, 8];
const states = {
  open: "Open",
  complete: "Complete",
  partial: "Partial handover",
  blocked: "Blocked",
  expired: "Outtime exceeded",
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
  const pending =
    order.due > WEEK &&
    last === undefined &&
    lots.every((l) => l.status === "complete" || l.status === "open");
  const late =
    !pending &&
    lots.length > 0 &&
    (last === undefined || last > order.due || !matching);
  const result = !lots.length
    ? "Planned"
    : lots.some((l) => l.status === "partial")
      ? "Partial handover"
      : last === undefined
        ? lots.filter((l) => l.status === "complete").length +
          " of " +
          order.batches +
          " complete"
        : (!matching
            ? "Quantity outside tolerance"
            : late
              ? "Late"
              : "Complete") +
          " · " +
          clock(last);
  const pitch = lots.length > 1 ? 7 : 13;
  const label = clock(order.release) + " – " + clock(order.due);
  return (
    <button
      type="button"
      className="wplan-track"
      aria-expanded={open}
      aria-label={"Schedule " + order.id + " · " + label + " · " + result}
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
                  (l.end === undefined ? "open" : clock(l.end))
                }
                style={{
                  ...interval(l.start, l.end ?? WEEK),
                  top: 15 + pitch * i,
                  height: pitch - 1,
                }}
              />
            ),
        )}
        {order.due <= WEEK && (
          <i
            className="wplan-deadline"
            style={{ left: "min(" + position(order.due) + "%, 100% - 2px)" }}
          />
        )}
      </span>
      <small>
        <span>{label}</span>
        <span data-late={late}>{result}</span>
      </small>
    </button>
  );
}

type EditProps = Pick<Props, "site" | "plan" | "routes" | "inspect"> & {
  order: WeekOrder;
  lots: WeekLot[];
  route?: ProductionRoute;
  max: number;
  frozen?: boolean;
  update: (patch: Partial<WeekOrder>) => void;
  remove?: () => void;
};

function OrderDetails({
  site,
  plan,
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
  const delivery = order.process?.stage === "delivery";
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
        bookings: undefined,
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
          {!delivery && (
            <>
              <label>
                Product
                <select
                  aria-label="Product"
                  disabled={!!order.commitmentId}
                  value={product?.id ?? ""}
                  onChange={(e) => chooseProduct(e.target.value)}
                >
                  {!product && (
                    <option value="" disabled>
                      Select product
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
                Production route
                <select
                  aria-label="Production route"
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
            </>
          )}
          <label>
            {delivery ? "Deliveries" : "batches"}
            <select
              aria-label={delivery ? "Deliveries" : "batches"}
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
            Priority
            <select
              aria-label="Priority"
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
            name="Earliest start"
            value={order.release}
            min={0}
            max={Math.min(order.due, WEEK) - 1}
            save={(release) => update({ release })}
          />
          <Moment
            name="Due date"
            value={order.due}
            min={order.release + 1}
            max={52 * WEEK}
            save={(due) => update({ due })}
          />
        </div>
        {route && <OrderSizing route={route} order={order} update={update} />}
        {!!order.bookings?.length && (
          <div className="wplan-actions">
            <p>
              {order.bookings.length} planned{" "}
              {order.bookings.length === 1 ? "start" : "starts"} · Changing the
              product clears all starts. Route and quantity changes keep
              matching operations.
            </p>
            <button
              type="button"
              className="wplan-link"
              onClick={() => update({ bookings: undefined })}
            >
              Clear planned starts
            </button>
          </div>
        )}
        {order.resinReview && !route?.upper.mixRecipe.filling && (
          <button
            type="button"
            className="wplan-link"
            onClick={() => update({ resinReview: undefined })}
          >
            Reset quality trial
          </button>
        )}
        {route?.upper.mixRecipe.filling && (
          <ResinReviewPanel
            order={order}
            frozen={frozen}
            save={(resinReview) => update({ resinReview })}
          />
        )}
        {route && !isSale(route) && (
          <ResinSupplyPanel
            key={"supply-" + order.routeId}
            route={route}
            order={order}
            frozen={frozen}
            save={(resinSupply) => update({ resinSupply })}
          />
        )}
        {route && !isSale(route) && (
          <FilmRunPanel
            key={"production-" + order.routeId}
            route={route}
            order={order}
            frozen={frozen}
            save={(filmTrial) => update({ filmTrial })}
            saveRolls={(filmRolls) => update({ filmRolls })}
            saveCampaign={(filmCampaign) => update({ filmCampaign })}
            saveReuse={(filmReuse) => update({ filmReuse })}
          />
        )}
        <OrderChecks
          key={order.routeId}
          {...{ site, plan, order, routes, update }}
        />
        <div className="wplan-actions">
          <p>
            {!lots.length ? (
              "Planned quantity · " + order.batches
            ) : delivery ? (
              <>
                {lots.filter((lot) => lot.status === "complete").length} of{" "}
                {lots.length} released
              </>
            ) : route && isSale(route) ? (
              <>
                Direct sale ·{" "}
                {qty(lots.reduce((sum, l) => sum + (l.saleKg ?? 0), 0))} of{" "}
                {qty(route.upper.kg * order.batches)} kg handed over
              </>
            ) : (
              <>
                {route &&
                  qty(route.upper.kg * order.batches) + " kg of resin · "}
                {qty(lots.reduce((sum, l) => sum + l.area, 0))} of{" "}
                {qty(lots.reduce((sum, l) => sum + l.plannedArea, 0))} m²
                released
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
                ? "Remove order"
                : "At least one order must remain in the plan."
            }
          >
            <Trash2 size={15} />
            {order.commitmentId ? "Back to open commitments" : "Remove order"}
          </button>
        </div>
      </fieldset>
      <div className="wplan-lots">
        {lots.map((l) => (
          <button
            type="button"
            key={l.id}
            onClick={() => inspect?.(l.id, l.start ?? order.release)}
            title={l.reason || "View lot in plant"}
          >
            <span>
              <b>{l.id}</b> · {states[l.status]}
              <ArrowUpRight size={14} />
            </span>
            <small>
              {l.start !== undefined
                ? clock(l.start) +
                  " – " +
                  (l.end === undefined ? "open" : clock(l.end))
                : l.process?.preparedInAdvance
                  ? stageName[l.process.stage] + " · Prepared before week start"
                  : l.process
                    ? stageName[l.process.stage] +
                      " · " +
                      clock(l.process.started) +
                      " – " +
                      (l.process.released === undefined
                        ? "open"
                        : clock(l.process.started + l.process.result.duration))
                    : "Awaiting start"}
            </small>
            <small>
              {delivery
                ? l.process &&
                  duration(l.process.result.duration) +
                    " · Seed " +
                    l.process.seed
                : l.saleKg !== undefined
                  ? qty(l.saleKg) + " kg handed over"
                  : qty(l.area) + " m² released"}
            </small>
            {l.status !== "complete" && l.reason && <small>{l.reason}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

export function WeekPlanner({
  site,
  initialModel,
  initialOrder,
  routes,
  plan,
  run,
  onChange,
  inspect,
}: Props) {
  const [opened, open] = useState<string | undefined>(
    initialOrder ??
      (plan.orders.length === 1 && plan.orders[0].process?.stage === "delivery"
        ? plan.orders[0].id
        : undefined),
  );
  const [adding, addDelivery] = useState(!!initialModel && !plan.orders.length);
  const expanded = useRef<HTMLLIElement>(null);
  useEffect(() => {
    expanded.current?.scrollIntoView({ block: "nearest" });
  }, [opened]);
  const [drag, dragging] = useState<number>();
  const [hover, over] = useState<number>();
  const { orders } = plan;
  const batches = orders.reduce((sum, o) => sum + o.batches, 0);
  const canAdd = !plan.frozen && batches < MAX_BATCHES;
  function save(next: WeekOrder[]) {
    if (!plan.frozen) onChange(setOrders(plan, next));
  }
  function newOrder(prefix: string, routeId: string): WeekOrder {
    let n = 1;
    const code = () => prefix + String(n).padStart(2, "0");
    while (orders.some((o) => o.id === code())) n++;
    return {
      id: code(),
      routeId,
      batches: 1,
      release: 0,
      due: WEEK,
      priority: 2,
    };
  }
  const delivery = newOrder("D", "");
  function add(order: WeekOrder) {
    if (!canAdd) return;
    save([...orders, order]);
    open(order.id);
    addDelivery(false);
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
    <section className="wplan" aria-label="Production plan">
      <div className="wplan-toolbar">
        <h3>
          <ChartGantt size={18} />
          Production plan
        </h3>
        <div className="wplan-buttons">
          {!!routes.length && !!orders.length && (
            <>
              {run && (
                <div className="wplan-setup" aria-live="polite">
                  <small>Simulated changeover time</small>
                  <strong>{duration(run.setup)}</strong>
                </div>
              )}
              <label>
                Campaign size
                <select
                  aria-label="Campaign size"
                  disabled={plan.frozen}
                  value={plan.campaign}
                  onChange={(e) =>
                    onChange({ ...plan, campaign: Number(e.target.value) })
                  }
                >
                  {counts.map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "Batch" : "batches"}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {!!routes.length && !adding && (
            <button
              type="button"
              className="wplan-add"
              disabled={!canAdd}
              onClick={() => add(newOrder("A", routes[0].id))}
            >
              <Plus size={16} />
              Add order
            </button>
          )}
          {!!routes.length &&
            !orders.length &&
            !adding &&
            !plan.commitments?.length && (
              <button
                type="button"
                className="wplan-add wplan-example"
                disabled={!canAdd}
                onClick={() => save(weekPlan(routes).orders)}
              >
                Add example orders for week 1
              </button>
            )}
          {!!site.workflows?.length && !adding && (
            <button
              type="button"
              className="wplan-add"
              disabled={!canAdd}
              onClick={() => {
                open(undefined);
                addDelivery(true);
              }}
            >
              <Plus size={16} /> Add delivery
            </button>
          )}
        </div>
      </div>
      <p>
        {orders.length} {orders.length === 1 ? "Order" : "Orders"} · {batches}{" "}
        of {MAX_BATCHES} batches · Monday at 06:00 to the next Monday at 06:00
        {orders.some((o) => o.due > WEEK) &&
          ". Bars show week 1 only. Use Schedule to follow later work."}
      </p>
      {canAdd && adding && (
        <WeekProcessEditor
          site={site}
          plan={plan}
          order={delivery}
          routes={routes}
          initialModel={initialModel}
          cancel={() => addDelivery(false)}
          apply={(process) => add({ ...delivery, process })}
        />
      )}
      {!!orders.length && (
        <>
          <CommitmentPanel
            routes={routes}
            plan={plan}
            onChange={onChange}
            open={open}
          />
          <div className="wplan-legend">
            <span>
              <i className="wplan-window" />
              Planning window
            </span>
            {run && (
              <span>
                <i className="wplan-run" />
                Simulated lot lead time
              </span>
            )}
            <span>
              <i className="wplan-deadline" />
              Due date
            </span>
          </div>
          <div className="wplan-head" aria-hidden="true">
            <span>Order and route</span>
            <Axis />
            <span>Sequence</span>
          </div>
        </>
      )}
      <ol>
        {orders.map((order, index) => {
          const selected = opened === order.id;
          const toggle = () => open(selected ? undefined : order.id);
          const route = routes.find((r) => r.id === order.routeId);
          const lots = run?.lots.filter((l) => l.orderId === order.id) ?? [];
          const model = site.workflows?.find(
            (m) => m.id === order.process?.modelId,
          );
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
                    title="Move order"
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
                      {order.id} ·{" "}
                      {route?.upper.product.name ??
                        model?.name ??
                        "Missing route"}
                    </b>
                    <small>{route ? routeName(route) : "Delivery"}</small>
                    {order.resinReview && route?.upper.mixRecipe.filling && (
                      <small>Resin quality trial</small>
                    )}
                    {order.resinSupply && route && !isSale(route) && (
                      <small>Film supply trial</small>
                    )}
                    {(order.filmTrial || order.filmRolls) &&
                      route &&
                      !isSale(route) && <small>Film production trial</small>}
                    {order.process && route && (
                      <small>
                        {order.additionalProcesses?.length
                          ? order.additionalProcesses.length +
                            1 +
                            " process checks"
                          : (model?.name ?? "Missing process")}
                      </small>
                    )}
                    <small>
                      {order.batches}{" "}
                      {order.batches === 1 ? "Batch" : "batches"} ·{" "}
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
                    aria-label={order.id + " up"}
                    title="Move up"
                    disabled={plan.frozen || index === 0}
                    onClick={() => move(index, index - 1)}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={order.id + " down"}
                    title="Move down"
                    disabled={plan.frozen || index === orders.length - 1}
                    onClick={() => move(index, index + 1)}
                  >
                    <ArrowDown size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={
                      "Order " + order.id + (selected ? " close" : " · Edit")
                    }
                    title={selected ? "Close" : "Edit"}
                    aria-expanded={selected}
                    onClick={toggle}
                  >
                    {selected ? <Check size={17} /> : <Pencil size={15} />}
                  </button>
                </div>
              </div>
              {selected && (
                <OrderDetails
                  site={site}
                  plan={plan}
                  routes={routes}
                  route={route}
                  lots={lots}
                  inspect={inspect}
                  order={order}
                  frozen={plan.frozen}
                  max={MAX_BATCHES - batches + order.batches}
                  update={(patch) => {
                    let next = { ...order, ...patch };
                    if (next.routeId !== order.routeId || !next.resinReview)
                      delete next.resinReview;
                    if (next.routeId !== order.routeId || !next.resinSupply)
                      delete next.resinSupply;
                    if (next.routeId !== order.routeId || !next.filmTrial)
                      delete next.filmTrial;
                    if (next.routeId !== order.routeId || !next.filmRolls)
                      delete next.filmRolls;
                    if (!next.filmRolls || !next.filmCampaign)
                      delete next.filmCampaign;
                    if (!next.filmCampaign || !next.filmReuse)
                      delete next.filmReuse;
                    if (
                      next.bookings?.length &&
                      (next.routeId !== order.routeId ||
                        next.batches !== order.batches ||
                        next.filmM !== order.filmM ||
                        next.tapeM !== order.tapeM ||
                        next.target !== order.target ||
                        ((next.filmRolls !== order.filmRolls ||
                          !!next.filmCampaign?.crossBatch !==
                            !!order.filmCampaign?.crossBatch) &&
                          route &&
                          routeForOrder(route, next)))
                    )
                      next = pruneBookings(
                        next,
                        routes.find((r) => r.id === next.routeId),
                      );
                    save(orders.map((o) => (o.id === order.id ? next : o)));
                  }}
                  remove={
                    orders.length > 1 || plan.commitments?.length === 0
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
      {!!orders.length && (
        <p className="wplan-note">
          {plan.frozen
            ? "This weekly plan is locked. Unlock it to make changes."
            : "Select an order or bar to edit the plan. Use the arrows to move orders."}{" "}
          {orders.some((o) => o.routeId) &&
            "Each mixer runs higher-priority orders first. At equal priority it favours the current resin system up to the campaign size, then switches if possible. Earliest start comes next, with the order sequence breaking ties."}
        </p>
      )}
    </section>
  );
}
