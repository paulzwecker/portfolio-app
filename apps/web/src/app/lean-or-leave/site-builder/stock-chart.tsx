import { useMemo } from "react";
import { ArrowRight, Check } from "lucide-react";
import { clock, duration } from "./batch-engine";
import { qty } from "./packaging";
import { WEEK, type WeekResult } from "./week-model";
import { stockHistory, type PairMargin } from "./buffer-history";
import type { storageReport } from "./production-plan";
import "./freezer.css";

const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function StockChart({
  run,
  control,
  store,
  week,
  minute,
  seek,
  showLots,
}: {
  run: WeekResult;
  control: WeekResult;
  store: ReturnType<typeof storageReport>[number];
  week: number;
  minute: number;
  seek: (m: number) => void;
  showLots: () => void;
}) {
  const { asset, stored, counts, capacity, opening, booked, free } = store;
  const { spans, peak, peakAt, average } = useMemo(
    () => stockHistory(run, asset.id, week),
    [run, asset.id, week],
  );
  const comparison = useMemo(
    () => (run === control ? undefined : stockHistory(control, asset.id, week)),
    [run, control, asset.id, week],
  );
  const max = Math.max(1, capacity);
  const resin = stored - counts.film - counts.tape - counts.finished;
  const stock = [
    ["resin", "Resin", resin],
    ["film", "Film", counts.film],
    ["tape", "Master rolls", counts.tape],
    ["finished", "Finished goods", counts.finished],
  ] as const;
  const from = (week - 1) * WEEK;
  const selected = minute === peakAt;
  return (
    <section
      className="pp-history pp-freezer"
      aria-label="Physical freezer stock"
    >
      <div className="pp-heading">
        <div>
          <strong>
            {qty(free)} <span>of {qty(capacity)} slots free</span>
          </strong>
          <small>
            Physical stock · {qty(stored)} slots
            {opening > 0 && <> · {qty(opening)} opening</>}
          </small>
        </div>
        <b>{clock(from + minute)}</b>
      </div>
      <div className="pp-bars">
        <svg
          viewBox={"0 0 " + WEEK + " " + max}
          preserveAspectRatio="none"
          role="img"
          aria-label={
            "Physical freezer stock for week " +
            week +
            " from zero to " +
            max +
            " slots. Peak " +
            peak +
            " slots."
          }
        >
          {spans.map((s) => (
            <g key={s.start}>
              <rect
                x={s.start}
                width={s.end - s.start}
                y={max - s.booked}
                height={s.booked}
                fill="var(--rule)"
              />
              {s.segments
                .filter((k) => k.units > 0)
                .map((k) => (
                  <rect
                    data-stock={k.kind}
                    key={k.kind}
                    x={s.start}
                    width={s.end - s.start}
                    y={max - k.level}
                    height={k.units}
                  />
                ))}
            </g>
          ))}
          <line
            x1={minute}
            x2={minute}
            y1={0}
            y2={max}
            stroke="var(--ink)"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <input
          type="range"
          min={0}
          max={WEEK - 1}
          aria-label="Stock time"
          value={minute}
          aria-valuetext={clock(from + minute) + " · " + qty(stored) + " slots"}
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
      <div className="pp-days">
        {days.map((day, i) => (
          <button key={day} onClick={() => seek(i * 1440)}>
            {day}
          </button>
        ))}
      </div>
      <div className="pp-stock-info">
        <button
          className="pp-peak"
          disabled={!peak}
          aria-pressed={selected}
          onClick={() => seek(peakAt)}
        >
          Peak {qty(peak)} · {clock(from + peakAt)}
          {selected ? <Check size={16} /> : <ArrowRight size={16} />}
        </button>
        <div aria-live="polite">
          <div className="pp-legend">
            {stock.map(([kind, label, n]) => (
              <span key={kind}>
                <i data-stock={kind} />
                {label} <b>{qty(n)}</b>
              </span>
            ))}
          </div>
          <small>
            {qty(booked - stored)} reserved, physically empty
            {opening + booked - stored > 0 &&
              " · Grey includes opening stock and reservations"}
          </small>
          {store.kg > 0 && (
            <small>
              {qty(resin)} {resin === 1 ? "slot" : "slots"} · {qty(store.kg)} kg
              {resin < stored ? " resin" : ""}
            </small>
          )}
          {counts.film > 0 && <small>1 film per slot in this run</small>}
        </div>
      </div>
      <button className="pp-link" disabled={!stored} onClick={showLots}>
        {stored
          ? selected
            ? "Show lots at peak"
            : "Show lots at this time"
          : "No plan lots in the freezer"}
        {!!stored && <ArrowRight size={15} />}
      </button>
      <details>
        <summary>Stock details · Scale 0–{max} slots</summary>
        <p>
          Move across the chart to inspect stock. Colours show plan lots inside
          the freezer. Grey shows opening stock and reservations awaiting
          arrival. Each film occupies one slot in this model.
        </p>
        <p>
          Weekly average {qty(Math.round(average * 10) / 10)} slots · Peak
          including reservations across the full run {qty(store.peak)} slots
        </p>
        {comparison && (
          <p>
            Same deadlines without machine targets · Average{" "}
            {qty(Math.round(comparison.average * 10) / 10)} · Peak{" "}
            {comparison.peak} slots
          </p>
        )}
      </details>
    </section>
  );
}

export function PairMargins({ rows }: { rows: PairMargin[] }) {
  return (
    <div className="pp-margins">
      {rows.map((r) => (
        <p key={r.step}>
          <b>
            {r.step} · {clock(r.target)}
          </b>{" "}
          ·{" "}
          {r.release === undefined
            ? "Pair not released"
            : r.release <= r.target
              ? "Both films released " +
                duration(r.target - r.release) +
                " early"
              : "Lead lost · Films released " +
                duration(r.release - r.target) +
                " late"}
          {" · "}
          {r.available === undefined
            ? "Delivery pending"
            : r.available <= r.target
              ? "At line on time"
              : "At line " + duration(r.available - r.target) + " late"}
        </p>
      ))}
    </div>
  );
}
