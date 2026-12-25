import { useMemo } from "react";
import { clock, duration } from "./batch-engine";
import { qty } from "./packaging";
import { WEEK, type WeekResult } from "./week-model";
import { stockHistory, type PairMargin } from "./buffer-history";

const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function StockChart({
  run,
  control,
  asset,
  week,
  capacity,
  minute,
  seek,
  stored,
  counts,
}: {
  run: WeekResult;
  control: WeekResult;
  asset: string;
  week: number;
  capacity: number;
  minute: number;
  seek: (m: number) => void;
  stored: number;
  counts: { film: number; tape: number; finished: number };
}) {
  const { spans, peak, peakAt, average } = useMemo(
    () => stockHistory(run, asset, week),
    [run, asset, week],
  );
  const comparison = useMemo(
    () => (run === control ? undefined : stockHistory(control, asset, week)),
    [run, control, asset, week],
  );
  const max = Math.max(1, Math.min(capacity, Math.ceil(peak / 5) * 5));
  const stock = [
    ["resin", "Resin", stored - counts.film - counts.tape - counts.finished],
    ["film", "Film", counts.film],
    ["tape", "Master rolls", counts.tape],
    ["finished", "Finished goods", counts.finished],
  ] as const;
  return (
    <section className="pp-history" aria-label="Physical freezer stock">
      <div className="pp-heading">
        <b>Physical stock · {qty(stored)} slots</b>
        <span>
          Weekly average {qty(Math.round(average * 10) / 10)}
          <button className="pp-link" onClick={() => seek(peakAt)}>
            Peak {peak} at {clock((week - 1) * WEEK + peakAt)}
          </button>
        </span>
      </div>
      {comparison && (
        <p className="pp-caption">
          Same deadlines without machine targets · Average{" "}
          {qty(Math.round(comparison.average * 10) / 10)} · Peak{" "}
          {comparison.peak} slots
        </p>
      )}
      <div className="pp-legend">
        {stock.map(([kind, label, n]) => (
          <span key={kind}>
            <i data-stock={kind} />
            {label} <b>{n}</b>
          </span>
        ))}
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
          aria-label="Inspect physical stock"
          value={minute}
          aria-valuetext={clock((week - 1) * WEEK + minute)}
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
      <small>
        Scale 0–{max} slots · Move across the chart to inspect stock. Opening
        reservations and loads still in transit are excluded.
      </small>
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
