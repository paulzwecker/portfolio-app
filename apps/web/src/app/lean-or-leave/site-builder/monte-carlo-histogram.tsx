import { memo, useMemo, useState } from "react";
import {
  metrics,
  outcomeBins,
  type MetricKey,
  type TrialSummary,
} from "./monte-carlo-stats";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 3,
});

function frequency(count: number | undefined, total: number) {
  if (count === undefined || !total) return "No readings";
  const rate = percent.format(count / total);
  return rate + " (" + number.format(count) + "/" + number.format(total) + ")";
}

function BoxPlot({
  side,
  name,
  scale,
  unit,
}: {
  side: TrialSummary["b"];
  name: string;
  scale: (v: number) => number;
  unit: string;
}) {
  const { p5, p25, p50, p75, p95 } = side;
  if (
    p5 === undefined ||
    p25 === undefined ||
    p50 === undefined ||
    p75 === undefined ||
    p95 === undefined
  )
    return null;
  const label =
    name +
    " · " +
    unit +
    " · " +
    [p5, p25, p50, p75, p95]
      .map((x, i) => "P" + [5, 25, 50, 75, 95][i] + " " + number.format(x))
      .join(", ");
  function interval(start: number, end: number) {
    return { left: scale(start) + "%", width: scale(end) - scale(start) + "%" };
  }
  return (
    <div
      className={
        name === "Baseline"
          ? "mc-whiskers mc-baseline"
          : "mc-whiskers mc-variant"
      }
      role="img"
      aria-label={label}
      title={label}
    >
      <span style={interval(p5, p95)} />
      <i style={interval(p25, p75)} />
      <b style={{ left: scale(p50) + "%" }} />
    </div>
  );
}

export const OutcomeHistogram = memo(function OutcomeHistogram({
  data,
  metric,
  identical,
}: {
  data: TrialSummary;
  metric: MetricKey;
  identical: boolean;
}) {
  const [paired, setPaired] = useState(false);
  const [focus, setFocus] = useState<number>();
  const canCompare = !identical && data.delta.count > 0;
  const delta = paired && canCompare;
  const a = identical || delta ? undefined : data.a;
  const b = delta ? data.delta : data.b;
  const left = a?.values;
  const bins = useMemo(
    () => outcomeBins(left ?? [], b.values),
    [left, b.values],
  );
  if (!bins.length) return null;
  const unit =
    delta && metrics[metric].unit === "%" ? "pp" : metrics[metric].unit;
  const label = delta ? "Paired change" : identical ? "Plan" : "Variant";
  const first = bins[0].low;
  const last = bins[bins.length - 1].high;
  const exact = first === bins[0].high;
  const scale = (x: number) =>
    (100 * (x - first + (exact ? 0.5 : 0))) / (last - first + (exact ? 1 : 0));
  const size = bins.map((bin) =>
    Math.max(
      a?.count ? (bin.a ?? 0) / a.count : 0,
      b.count ? (bin.b ?? 0) / b.count : 0,
    ),
  );
  const peak = Math.max(...size);
  const ceiling = Math.ceil(peak * 5) / 5;
  const selected =
    focus !== undefined && bins[focus] ? focus : size.indexOf(peak);
  const current = bins[selected];
  const amount = (v: number) =>
    number.format(v) + (unit === "%" ? "" : " ") + unit;
  function range(i: number) {
    const { low, high } = bins[i];
    const end = i === bins.length - 1 ? " to " : " to <";
    return amount(low) + (low === high ? "" : end + amount(high));
  }
  function bar(count: number | undefined, total: number) {
    return {
      height: (count ? (100 * count) / (total * ceiling) : 0) + "%",
      minHeight: count ? 1 : 0,
    };
  }
  return (
    <figure className="mc-hist" aria-label="Outcome frequencies">
      <figcaption>
        <b>Outcome frequencies</b>
        {canCompare && (
          <label>
            <input
              type="checkbox"
              checked={delta}
              onChange={(e) => {
                setPaired(e.target.checked);
                setFocus(undefined);
              }}
            />{" "}
            Paired change
          </label>
        )}
      </figcaption>
      <div className="mc-graph">
        <div className="mc-y-axis" aria-hidden="true">
          <span>{percent.format(ceiling)}</span>
          <span>{percent.format(ceiling / 2)}</span>
          <span>0%</span>
        </div>
        <div className="mc-plot">
          {bins.map((bin, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={selected === i}
              aria-label={
                range(i) +
                (a ? " · Baseline " + frequency(bin.a, a.count) : "") +
                " · " +
                label +
                " " +
                frequency(bin.b, b.count)
              }
              onPointerEnter={() => setFocus(i)}
              onFocus={() => setFocus(i)}
              onClick={() => setFocus(i)}
            >
              {a && (
                <span className="mc-baseline" style={bar(bin.a, a.count)} />
              )}
              <span className="mc-variant" style={bar(bin.b, b.count)} />
            </button>
          ))}
        </div>
        <div className="mc-hist-axis">
          {a && <BoxPlot name="Baseline" side={a} scale={scale} unit={unit} />}
          <BoxPlot name={label} side={b} scale={scale} unit={unit} />
          <div className="mc-hist-limits">
            <span>{amount(first)}</span>
            {last !== first && <span>{amount(last)}</span>}
          </div>
        </div>
      </div>
      <p className="mc-bin-reading">
        <b>{range(selected)}</b>
        {a && (
          <span className="mc-baseline">
            Baseline {frequency(current.a, a.count)}
          </span>
        )}
        <span className="mc-variant">
          {label} {frequency(current.b, b.count)}
        </span>
      </p>
      <p>
        Whiskers span P5–P95. Boxes span P25–P75 with a line at the median.
        {delta && " Change is variant minus baseline for each matched seed."}
      </p>
    </figure>
  );
});
