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
        Kampagnen je Anlage · {Object.keys(plan.campaigns ?? {}).length} eigene
        Werte
      </summary>
      <p>
        Bei gleicher Priorität bevorzugt die Anlage passende Harze bis zur
        eingestellten Zahl an Arbeitsgängen. Ohne eigenen Wert gilt am Mischer
        die allgemeine Kampagnengröße, danach die Eingangsfolge.
      </p>
      <div>
        {[...machines.values()].map((a) => (
          <label key={a.id}>
            {a.name}
            <select
              aria-label={"Kampagne " + a.name}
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
                  ? "Standard · " + plan.campaign
                  : "Eingangsfolge"}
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
      <summary>Langfristige Zusagen · {qty(pool.length)} ungeplant</summary>
      <p>
        Simulierte Kundenaufträge für Woche 2 bis 52. Derselbe Startwert erzeugt
        bei gleichem Produktsortiment dieselbe Nachfrage. Ein neuer Bestand
        ersetzt nur die offenen Zusagen.
      </p>
      <div className="wc-row">
        <Field
          label="Startwert"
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
          <Shuffle size={15} /> Neu auslosen
        </button>
      </div>
      <div className="wc-row">
        <label>
          Lieferwoche
          <select value={week} onChange={(e) => choose(Number(e.target.value))}>
            {Array.from({ length: 51 }, (_, i) => (
              <option key={i} value={i + 2}>
                Woche {i + 2}
              </option>
            ))}
          </select>
        </label>
        <label>
          Offene Zusage
          <select
            value={current?.id ?? ""}
            disabled={!current}
            onChange={(e) => select(e.target.value)}
          >
            {!current && <option value="">Keine offenen Zusagen</option>}
            {rows.map((c) => {
              const route = products.get(c.productId);
              return (
                <option key={c.id} value={c.id}>
                  {c.id} · {route?.upper.product.name ?? "Route fehlt"} ·{" "}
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
            {current.id} ·{" "}
            {product?.upper.product.name ?? "Keine qualifizierte Route"}
          </b>
          <span>
            {qty(current.target)} {unit} ± {current.tolerance} % · Woche {week},{" "}
            {clock(current.due)}
          </span>
          {choice && proposal ? (
            <p>
              Vorschlag für diese Woche ·{" "}
              {productionStages(choice)
                .map((a) => a.name)
                .join(" → ")}{" "}
              · {proposal.batches}{" "}
              {proposal.batches === 1 ? "Charge" : "Chargen"} ·{" "}
              {qty(plannedQuantity(choice, proposal))} {unit}
            </p>
          ) : (
            <p>
              {!remaining
                ? "Alle Chargenplätze der Woche sind belegt."
                : "Die Lieferfreigaben für dieses Produkt prüfen."}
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
            <CalendarPlus size={16} /> In diese Woche vorziehen
          </button>
          {plan.frozen && <p>Zum Einplanen die Woche entsperren.</p>}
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
        {plan.frozen ? "Wochenplan entsperren" : "Wochenplan fixieren"}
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
  const target = order.target ?? nominalQuantity(route) * order.batches;
  const tolerance = order.tolerance ?? TOLERANCE;
  const patch = (p: Partial<WeekOrder>) => update({ target, tolerance, ...p });
  const fits =
    planned !== undefined && inTolerance({ target, tolerance }, planned);
  return (
    <div className="wc-sizing">
      <div>
        <Field
          label={sale ? "Kundenmenge" : "Kundenlänge"}
          value={target}
          min={0.01}
          max={1_000_000_000}
          unit={unit}
          save={(target) => patch({ target })}
        />
        <Field
          label="Toleranz ±"
          integer
          value={tolerance}
          min={0}
          max={99}
          unit="%"
          save={(tolerance) => patch({ tolerance })}
        />
        {sizes && (
          <>
            <Field
              label="Ober- und Unterfilm"
              value={order.filmM ?? sizes.filmM}
              min={sizes.minFilm}
              max={sizes.maxFilm}
              unit="m"
              save={(filmM) => patch({ filmM })}
            />
            <Field
              label="Tape je Rolle"
              value={order.tapeM ?? sizes.tapeM}
              min={sizes.minTape}
              max={sizes.maxTape}
              unit="m"
              save={(tapeM) => patch({ tapeM })}
            />
          </>
        )}
      </div>
      <p aria-live="polite" data-alert={!fits}>
        {planned === undefined ? (
          "Längen prüfen. Der Batch muss beide Filme ergeben und das Paar für mindestens eine Mutterrolle reichen."
        ) : (
          <>
            Geplant {qty(planned)} {unit} · Zielbereich{" "}
            {qty((target * (100 - tolerance)) / 100)}–
            {qty((target * (100 + tolerance)) / 100)} {unit} ·{" "}
            {fits ? "innerhalb der Toleranz" : "außerhalb der Toleranz"}
          </>
        )}
      </p>
      {!sale && (
        <p>
          Das Ziel gilt für die gesamte Lauflänge vor der Aufteilung in schmale
          Bänder. Die Rollenlängen gelten nur für diesen Auftrag.
        </p>
      )}
    </div>
  );
}
