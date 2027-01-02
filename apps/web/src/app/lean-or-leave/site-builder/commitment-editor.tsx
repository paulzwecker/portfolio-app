import { useMemo, useState } from "react";
import { CalendarPlus, Lock, LockOpen, Shuffle } from "lucide-react";
import { clock } from "./batch-engine";
import { Field } from "./fields";
import { qty } from "./packaging";
import { isMachine } from "./model";
import {
  isSale,
  MAX_BATCHES,
  productionStages,
  type ProductionRoute,
  type WeekOrder,
  type WeekPlan,
} from "./week-model";
import {
  assignCommitment,
  DEFAULT_SEED,
  freezePlanning,
  inTolerance,
  lengthLimits,
  nominalQuantity,
  plannedQuantity,
  proposeOrder,
  regenerate,
  routeForOrder,
  TOLERANCE,
  unplanned,
} from "./commitment";
import "./commitment.css";

type Props = {
  plan: WeekPlan;
  routes: ProductionRoute[];
  onChange: (p: WeekPlan) => void;
  open: (id: string) => void;
};

function Campaigns({ plan, routes, onChange }: Props) {
  const machines = new Map(
    routes
      .flatMap(productionStages)
      .filter(isMachine)
      .map((a) => [a.id, a]),
  );
  return (
    <details className="wc-campaigns">
      <summary>
        Campaigns by machine · {Object.keys(plan.campaigns ?? {}).length}{" "}
        overrides
      </summary>
      <p>
        At equal priority, favour matching resins up to the operation limit. By
        default mixers use the general campaign size and downstream equipment
        uses arrival order.
      </p>
      <div>
        {[...machines.values()].map((a) => (
          <label key={a.id}>
            {a.name}
            <select
              aria-label={"Campaign " + a.name}
              value={plan.campaigns?.[a.id] ?? ""}
              disabled={plan.frozen}
              onChange={(e) => {
                const campaigns = { ...plan.campaigns };
                if (e.target.value) campaigns[a.id] = Number(e.target.value);
                else delete campaigns[a.id];
                onChange({ ...plan, campaigns });
              }}
            >
              <option value="">
                {a.kind === "mixer"
                  ? "Default · " + plan.campaign
                  : "Arrival order"}
              </option>
              {Array.from({ length: 8 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </details>
  );
}

function Pool({ plan, routes, onChange, open }: Props) {
  const [week, choose] = useState(2);
  const [selected, select] = useState("");
  const pool = useMemo(() => unplanned(routes, plan), [routes, plan]);
  const rows = pool.filter((c) => c.week === week);
  const current = rows.find((c) => c.id === selected) ?? rows[0];
  const products = new Map(routes.map((r) => [r.upper.product.id, r]));
  const product = current && products.get(current.productId);
  const unit = product && isSale(product) ? "kg" : "m";
  const remaining =
    MAX_BATCHES - plan.orders.reduce((n, o) => n + o.batches, 0);
  const proposal = current && proposeOrder(routes, current, remaining);
  const choice = proposal && routes.find((r) => r.id === proposal.routeId);
  const seed = plan.seed ?? DEFAULT_SEED;
  return (
    <details className="wc-pool">
      <summary>Long-term commitments · {qty(pool.length)} unscheduled</summary>
      <p>
        Generate customer orders for weeks 2 to 52. With the same seed and
        product mix, demand is repeatable. A new draw replaces open commitments
        only.
      </p>
      <div className="wc-row">
        <Field
          label="Seed"
          value={seed}
          min={1}
          max={1_000_000}
          integer
          save={(n) => onChange(regenerate(routes, plan, n))}
        />
        <button
          type="button"
          className="wc-button"
          onClick={() =>
            onChange(regenerate(routes, plan, (seed % 1_000_000) + 1))
          }
        >
          <Shuffle size={15} /> Redraw
        </button>
      </div>
      <div className="wc-row">
        <label>
          Delivery week
          <select value={week} onChange={(e) => choose(Number(e.target.value))}>
            {Array.from({ length: 51 }, (_, i) => (
              <option key={i} value={i + 2}>
                Week {i + 2}
              </option>
            ))}
          </select>
        </label>
        <label>
          Open commitment
          <select
            value={current?.id ?? ""}
            disabled={!current}
            onChange={(e) => select(e.target.value)}
          >
            {!current && <option value="">No open commitments</option>}
            {rows.map((c) => {
              const route = products.get(c.productId);
              return (
                <option key={c.id} value={c.id}>
                  {c.id} · {route?.upper.product.name ?? "Missing route"} ·{" "}
                  {qty(c.target)} {route && isSale(route) ? "kg" : "m"}
                </option>
              );
            })}
          </select>
        </label>
      </div>
      {current && (
        <div className="wc-proposal">
          <b>
            {current.id} · {product?.upper.product.name ?? "No qualified route"}
          </b>
          <span>
            {qty(current.target)} {unit} ± {current.tolerance} % · Week {week},{" "}
            {clock(current.due)}
          </span>
          {choice && proposal ? (
            <p>
              Suggested this week ·{" "}
              {productionStages(choice)
                .map((a) => a.name)
                .join(" → ")}{" "}
              · {proposal.batches}{" "}
              {proposal.batches === 1 ? "Batch" : "batches"} ·{" "}
              {qty(plannedQuantity(choice, proposal))} {unit}
            </p>
          ) : (
            <p>
              {!remaining
                ? "All batch slots for this week are full."
                : "Check delivery approvals for this product."}
            </p>
          )}
          <button
            className="wplan-add"
            type="button"
            disabled={
              !proposal ||
              plan.frozen ||
              plan.orders.some((o) => o.id === current.id)
            }
            onClick={() => {
              const next = assignCommitment(routes, plan, current.id);
              if (next === plan) return;
              onChange(next);
              open(current.id);
            }}
          >
            <CalendarPlus size={16} /> Move into this week
          </button>
          {plan.frozen && <p>Unlock the week to schedule orders.</p>}
        </div>
      )}
    </details>
  );
}

export function CommitmentPanel(props: Props) {
  const { plan, onChange } = props;
  return (
    <div className="wc-panel">
      <button
        className="wc-button"
        type="button"
        aria-pressed={!!plan.frozen}
        onClick={() =>
          onChange(
            plan.frozen
              ? { ...plan, frozen: false }
              : freezePlanning(props.routes, plan),
          )
        }
      >
        {plan.frozen ? <Lock size={15} /> : <LockOpen size={15} />}{" "}
        {plan.frozen ? "Unlock week" : "Lock week"}
      </button>
      <Pool {...props} />
      <Campaigns {...props} />
    </div>
  );
}

export function OrderSizing({
  route,
  order,
  update,
}: {
  route: ProductionRoute;
  order: WeekOrder;
  update: (p: Partial<WeekOrder>) => void;
}) {
  const sale = isSale(route);
  const unit = sale ? "kg" : "m";
  const sizes = !sale && lengthLimits(route);
  const selected = routeForOrder(route, order);
  const planned = selected && plannedQuantity(selected, order);
  // An untargeted roll trial uses its own nominal yield, as on week lock.
  const target =
    order.target ??
    (order.filmRolls && planned !== undefined
      ? planned
      : nominalQuantity(route) * order.batches);
  const tolerance = order.tolerance ?? TOLERANCE;
  const patch = (p: Partial<WeekOrder>) => update({ target, tolerance, ...p });
  const fits =
    planned !== undefined && inTolerance({ target, tolerance }, planned);
  return (
    <div className="wc-sizing">
      <div>
        <Field
          label={sale ? "Customer quantity" : "Customer length"}
          value={target}
          min={0.01}
          max={1_000_000_000}
          unit={unit}
          save={(target) => patch({ target })}
        />
        <Field
          label="Tolerance ±"
          integer
          value={tolerance}
          min={0}
          max={99}
          unit="%"
          save={(tolerance) => patch({ tolerance })}
        />
        {sizes && (
          <div
            style={{ display: "contents" }}
            data-process-fields={JSON.stringify([
              order.id,
              order.routeId,
              order.filmRolls,
              order.filmReuse,
              order.filmCampaign,
              order.filmM,
              order.tapeM,
            ])}
          >
            <Field
              label="Top and bottom film"
              value={order.filmM ?? sizes.filmM}
              min={
                order.filmRolls ? Math.max(1000, sizes.minFilm) : sizes.minFilm
              }
              max={
                order.filmRolls ? Math.min(2500, sizes.maxFilm) : sizes.maxFilm
              }
              unit="m"
              save={(filmM) => patch({ filmM })}
            />
            <Field
              label="Tape per roll"
              value={order.tapeM ?? sizes.tapeM}
              min={sizes.minTape}
              max={sizes.maxTape}
              unit="m"
              save={(tapeM) => patch({ tapeM })}
            />
          </div>
        )}
      </div>
      <p aria-live="polite" data-alert={!fits}>
        {planned === undefined ? (
          order.filmCampaign?.crossBatch ? (
            "Check lengths and batch count. The order needs a top and a bottom film for at least one tape roll."
          ) : (
            "Check lengths. The batch must yield both films and the pair must cover at least one master roll."
          )
        ) : (
          <>
            Planned {qty(planned)} {unit} · target range{" "}
            {qty((target * (100 - tolerance)) / 100)}–
            {qty((target * (100 + tolerance)) / 100)} {unit} ·{" "}
            {fits ? "within tolerance" : "outside tolerance"}
          </>
        )}
      </p>
      {!sale && (
        <p>
          The target applies to the full length before slitting. Roll lengths
          apply only to this order.
        </p>
      )}
    </div>
  );
}
