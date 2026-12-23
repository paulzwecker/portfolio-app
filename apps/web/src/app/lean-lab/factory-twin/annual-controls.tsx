"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { balance } from "./annual-model";
import type { AnnualPlan } from "./annual-plan";
import trial from "./film-trial.module.css";
import styles from "./annual.module.css";

function duration(minutes: number) {
  const value = Math.abs(minutes);
  const hours = value === 0 || value >= 60;
  return (
    (hours ? value / 60 : value).toLocaleString("en-GB", {
      maximumFractionDigits: 1,
    }) + (hours ? " h" : " min")
  );
}

function percent(n: number) {
  if (n > 100 && n < 100.05) return ">100%";
  if (n < 100 && n > 99.95) return "<100%";
  return n.toFixed(1) + "%";
}

type ControlProps = {
  label: string;
  value: number;
  max: number;
  target: number;
  saved: number;
  onChange: (value: number) => void;
  orders?: boolean;
};

function Control({
  label,
  value,
  max,
  target,
  saved,
  onChange,
  orders,
}: ControlProps) {
  const id = orders ? "transfer-orders" : "cut-changeover";
  const unit = orders ? (target === 1 ? " order" : " orders") : "%";
  return (
    <div className={styles.control}>
      <div>
        <label htmlFor={id}>{label}</label>
        <b>
          {value}
          {orders ? " / year" : "%"}
        </b>
      </div>
      <div className={styles.range}>
        <input
          type="range"
          id={id}
          min={0}
          max={max}
          value={value}
          aria-valuetext={
            orders ? value + " orders per year" : value + "% reduction"
          }
          style={{ backgroundSize: (value / max) * 100 + "% 5px,100% 5px" }}
          onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
        />
      </div>
      <div>
        <span>{duration(saved)} freed</span>
        <button
          type="button"
          className={styles.goal}
          aria-label={
            "Set " +
            (orders ? "annual H2 orders" : "time reduction") +
            " to " +
            target +
            unit
          }
          onClick={() => onChange(target)}
        >
          Target{" "}
          <b>
            {target}
            {unit}
          </b>
        </button>
      </div>
    </div>
  );
}

export function AnnualControls({ plan }: { plan: AnnualPlan }) {
  const [moved, setMoved] = useState(0);
  const [cut, setCut] = useState(0);
  const start = balance(plan, 0, 0);
  const result = balance(plan, moved, cut);
  const { source, target } = plan;
  const {
    load,
    shortfall,
    receivingLoad,
    orderEquivalent,
    transfer,
    saving,
    neededOrders,
    neededCut,
  } = result;
  const clear = shortfall <= 0;
  const extra = neededOrders - moved;
  const share = (minutes: number) => (minutes * 100) / plan.gap;
  return (
    <div className={trial.trial}>
      <div className={trial.header}>
        <h3>Mixer 2 · annual plan</h3>
        <button
          type="button"
          title="Reset annual plan"
          aria-label="Reset annual plan"
          onClick={() => {
            setMoved(0);
            setCut(0);
          }}
        >
          <RotateCcw size={17} aria-hidden="true" />
        </button>
      </div>
      <div className={styles.lead} role="status" aria-atomic="true">
        <strong>
          {percent(load)}
          <span> booked</span>
        </strong>
        <div>
          <b>
            {duration(shortfall)} {clear ? "spare" : "short"}
          </b>
          <span>
            {clear
              ? "Annual plan fits"
              : orderEquivalent < 1
                ? "Less than one order short"
                : "≈ " + Number(orderEquivalent.toFixed(1)) + " H2 orders"}
          </span>
        </div>
      </div>
      <div className={styles.bar} aria-hidden="true">
        <i style={{ width: share(transfer) + "%" }} />
        <i style={{ width: share(saving) + "%" }} />
      </div>
      <div className={styles.meta}>
        <span>
          {Math.min(100, Math.floor(share(transfer + saving)))}% recovered
        </span>
        <span>Goal · {Math.round(plan.gap / 60)} h</span>
      </div>
      <Control
        orders
        label="H2 orders to Mixer 1"
        value={moved}
        max={start.neededOrders}
        target={neededOrders}
        saved={transfer}
        onChange={setMoved}
      />
      <Control
        label="Cut changeover and cleaning time"
        value={cut}
        max={Math.ceil(start.neededCut / 5) * 5}
        target={neededCut}
        saved={saving}
        onChange={setCut}
      />
      <p className={styles.result}>
        {clear
          ? "The plan fits. Mixer 1 is " + percent(receivingLoad) + " booked."
          : moved === 0 && cut === 0
            ? "Pick a target to close the gap with one change, or split the work."
            : "Move " +
              extra +
              " more " +
              (extra === 1 ? "order" : "orders") +
              " or reduce changeover and cleaning time by " +
              neededCut +
              "% in total."}
      </p>
      <details className={trial.notes}>
        <summary>How the annual plan works</summary>
        <p>
          The {plan.weeks}-week example books {duration(source.booked)} against{" "}
          {duration(source.capacity)} on Mixer 2. That includes{" "}
          {duration(source.booked - plan.stoppage)} of batch work and{" "}
          {duration(plan.stoppage)} of cleaning and changeovers across{" "}
          {source.cycles.toLocaleString("en-GB")} batches.
        </p>
        <p>
          Dividing productive time by booked time gives an illustrative OEE of{" "}
          {percent(plan.illustrativeOee * 100)}. The initial gap is equivalent
          to about {Math.round(start.orderEquivalent)} standard H2 orders at{" "}
          {duration(source.batch - source.cleaning)} of productive work each.
          Actual customer orders can span multiple batches.
        </p>
        <p>
          Moving a repeat H2 order frees {source.batch - source.cleaning} min of
          batch work, {source.cleaning} min of cleaning and {source.change} min
          for the batch change. Major resin changes still take place. This is
          why a transfer alone needs {start.neededOrders} orders. Time savings
          apply only to work left on Mixer 2.
        </p>
        <p>
          Only qualified H2 work moves. Mixer 1 needs {result.m1Batches} batches
          to cover {(source.kg * moved).toLocaleString("en-GB")} kg at{" "}
          {target.kg} kg per batch. Its annual load is {percent(receivingLoad)}.
          The targets assume spare slots in existing campaigns. Check scheduling
          and cleaning requirements before applying changes.
        </p>
      </details>
    </div>
  );
}
