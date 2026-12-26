import { memo, useId, useMemo, useState, type ReactNode } from "react";
import type { TrialPair } from "./monte-carlo-engine";
import { OutcomeHistogram } from "./monte-carlo-histogram";
import {
  chanceCurve,
  metrics,
  parseTarget,
  summarizeTrials,
  withTrialTarget,
  targetScale,
  type MetricKey,
  type TrialSummary,
} from "./monte-carlo-stats";
import "./monte-carlo-results.css";

type Props = {
  rows: readonly TrialPair[];
  identical: boolean;
  metric: MetricKey;
  target: string;
  onMetric: (value: MetricKey) => void;
  onTarget: (value: string) => void;
  children?: ReactNode;
};

const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const share = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 3,
});
function amount(x: number | undefined, unit: string, change = false) {
  if (x === undefined || !Number.isFinite(x)) return "—";
  const label = change && unit === "%" ? "pp" : unit;
  const sign = x < 0 ? "−" : change && x > 0 ? "+" : "";
  const value = x && Math.abs(x) < 0.01 ? "<0.01" : format.format(Math.abs(x));
  return sign + value + (label === "%" ? "" : " ") + label;
}

function Hits({
  result,
  title,
  baseline,
}: {
  result: TrialSummary["b"];
  title: string;
  baseline?: boolean;
}) {
  const { count, hits } = result;
  return (
    <div className={baseline ? "mc-baseline" : "mc-variant"}>
      <span>{title} · Target hit rate</span>
      <strong>{count ? share.format(hits / count) : "—"}</strong>
      <span>{count ? `${hits} of ${count} met target` : "No readings"}</span>
    </div>
  );
}

function Curve({
  data,
  metric,
  identical,
  threshold,
  onTarget,
}: Pick<Props, "metric" | "identical" | "onTarget"> & {
  data: TrialSummary;
  threshold?: number;
}) {
  const { unit, lower } = metrics[metric];
  const { min, max, step } = targetScale(metric, data);
  const variant = useMemo(
    () => chanceCurve(data.b.values, lower, min, max),
    [data.b.values, lower, min, max],
  );
  const baseline = useMemo(
    () => (identical ? "" : chanceCurve(data.a.values, lower, min, max)),
    [data.a.values, identical, lower, min, max],
  );
  const marker =
    threshold !== undefined && threshold >= min && threshold <= max
      ? (100 * (threshold - min)) / (max - min)
      : undefined;
  const same = data.ties === data.a.count && data.ties === data.b.count;
  return (
    <figure className="mc-curve">
      <figcaption>
        <b>Share meeting each target</b>
        {!identical && <span className="mc-baseline">Baseline</span>}
        <span className="mc-variant">{identical ? "Plan" : "Variant"}</span>
      </figcaption>
      <div className="mc-graph">
        <div className="mc-y-axis" aria-hidden="true">
          <span>100%</span>
          <span>50%</span>
          <span>0%</span>
        </div>
        <div className="mc-plot">
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <path vectorEffect="non-scaling-stroke" d={variant} />
            {!identical && (
              <path vectorEffect="non-scaling-stroke" d={baseline} />
            )}
          </svg>
          {marker !== undefined && (
            <div
              aria-hidden="true"
              className="mc-marker"
              style={{ left: marker + "%" }}
            >
              {!identical && data.a.count > 0 && (
                <i
                  className="mc-baseline"
                  style={{ bottom: (100 * data.a.hits) / data.a.count + "%" }}
                />
              )}
              {data.b.count > 0 && (
                <i
                  className="mc-variant"
                  style={{ bottom: (100 * data.b.hits) / data.b.count + "%" }}
                />
              )}
            </div>
          )}
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={threshold ?? min}
            aria-label="Explore target"
            aria-valuetext={amount(threshold, unit)}
            onChange={(e) => onTarget(e.target.value)}
          />
          <div className="mc-x-axis">
            <span>{amount(min, unit)}</span>
            <span>{amount(max, unit)}</span>
          </div>
        </div>
      </div>
      <p>
        {threshold !== undefined && (
          <b>
            {lower ? "≤" : "≥"} {amount(threshold, unit)} ·{" "}
          </b>
        )}
        Drag across the chart to change the target.
        {marker === undefined &&
          threshold !== undefined &&
          " The target is outside the chart range."}
        {!identical && same && " Both curves match."}
      </p>
    </figure>
  );
}

function Distribution({
  data,
  metric,
  identical,
}: Pick<Props, "metric" | "identical"> & { data: TrialSummary }) {
  const { unit } = metrics[metric];
  return (
    <div className="mc-distribution">
      <table aria-label="Outcome distribution">
        <thead>
          <tr>
            <th scope="col">Stat</th>
            {!identical && <th scope="col">Baseline</th>}
            <th scope="col">{identical ? "Plan" : "Variant"}</th>
            {!identical && <th scope="col">Change</th>}
          </tr>
        </thead>
        <tbody>
          {(
            [
              "min",
              "p5",
              "p10",
              "p25",
              "p50",
              "p75",
              "p90",
              "p95",
              "max",
              "mean",
            ] as const
          ).map((key) => (
            <tr key={key} className={key === "p50" ? "mc-median" : undefined}>
              <th scope="row">{key[0].toUpperCase() + key.slice(1)}</th>
              {!identical && <td>{amount(data.a[key], unit)}</td>}
              <td>{amount(data.b[key], unit)}</td>
              {!identical && <td>{amount(data.delta[key], unit, true)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        P50 is the median. P5 and P95 describe the spread of simulated results.
        Percentiles use the nearest rank.
        {!identical && " Change is calculated within each pair before ranking."}
        {!identical && unit === "%" && " pp means percentage points."}
      </p>
    </div>
  );
}

const InspectRuns = memo(function InspectRuns({
  rows,
  metric,
  identical,
  data,
}: Pick<Props, "rows" | "metric" | "identical"> & { data: TrialSummary }) {
  const [selection, select] = useState("worst");
  const [number, setNumber] = useState("1");
  const direct = rows.length > 200;
  const { unit, lower } = metrics[metric];
  const range = data.b.values;
  const ranks = {
    worst: lower ? range.at(-1) : range[0],
    median: data.b.p50,
    best: lower ? range[0] : range.at(-1),
  };
  const named = range.length > 0 && Object.hasOwn(ranks, selection);
  const index = named
    ? rows.findIndex(
        ({ b }) => b[metric] === ranks[selection as keyof typeof ranks],
      )
    : direct
      ? Number(number) - 1
      : Number(selection) || 0;
  const row = rows[index];
  return (
    <details className="mc-inspect">
      <summary>Inspect individual runs</summary>
      {(!direct || range.length > 0) && (
        <label>
          Show run
          <select
            value={named ? selection : direct ? "number" : String(index)}
            onChange={(e) => select(e.target.value)}
          >
            {range.length > 0 && (
              <optgroup label={identical ? "Plan" : "Variant"}>
                <option value="worst">Worst outcome</option>
                <option value="median">Median outcome</option>
                <option value="best">Best outcome</option>
              </optgroup>
            )}
            {direct ? (
              <option value="number">Enter run number</option>
            ) : (
              <optgroup label="All runs">
                {rows.map((r, i) => (
                  <option key={i} value={i}>
                    Run {i + 1} · {amount(r.b[metric], unit)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      )}
      {direct && (
        <label>
          Run number (1–{rows.length})
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={rows.length}
            value={named ? String(index + 1) : number}
            aria-invalid={!row}
            onChange={(e) => {
              select("number");
              setNumber(e.target.value);
            }}
          />
        </label>
      )}
      {row ? (
        <RunDetails
          row={row}
          index={index}
          metric={metric}
          identical={identical}
        />
      ) : (
        <p role="alert">Enter a whole run number from 1 to {rows.length}.</p>
      )}
    </details>
  );
});

function RunDetails({
  row: { seed, draw, a, b },
  index,
  metric,
  identical,
}: Pick<Props, "metric" | "identical"> & { row: TrialPair; index: number }) {
  const { unit } = metrics[metric];
  return (
    <dl>
      <div>
        <dt>Run {index + 1}</dt>
        <dd>Seed {seed}</dd>
      </div>
      {!identical && (
        <div>
          <dt>Baseline</dt>
          <dd>{amount(a[metric], unit)}</dd>
        </div>
      )}
      <div>
        <dt>{identical ? "Plan" : "Variant"}</dt>
        <dd>{amount(b[metric], unit)}</dd>
      </div>
      <div>
        <dt>Extra delay</dt>
        <dd>{amount(draw.receiptDelayHours, "h", true)}</dd>
      </div>
      <div>
        <dt>Lab time</dt>
        <dd>
          {draw.labPercent > 0 ? "+" : ""}
          {amount(draw.labPercent, "%")}
        </dd>
      </div>
      <div>
        <dt>Changeover time</dt>
        <dd>
          {draw.changeoverPercent > 0 ? "+" : ""}
          {amount(draw.changeoverPercent, "%")}
        </dd>
      </div>
    </dl>
  );
}

export function MonteCarloResults({
  rows,
  identical,
  metric,
  target,
  onMetric,
  onTarget,
  children,
}: Props) {
  const error = useId();
  const direction = useId();
  const threshold = parseTarget(metric, target);
  const summary = useMemo(() => summarizeTrials(rows, metric), [rows, metric]);
  const data = withTrialTarget(summary, metric, threshold);
  const { unit, lower, description } = metrics[metric];
  const available = !!(data.b.count || (!identical && data.a.count));
  return (
    <section aria-label="Monte Carlo results" className="mc-results">
      <div className="mc-criteria">
        <label>
          Outcome
          <select
            value={metric}
            onChange={(event) => onMetric(event.target.value as MetricKey)}
          >
            {Object.entries(metrics).map(([key, m]) => (
              <option key={key} value={key}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span id={direction}>
            Target · {lower ? "at most" : "at least"} ({unit})
          </span>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Target"
            value={target}
            onChange={(e) => onTarget(e.target.value)}
            aria-invalid={available && threshold === undefined}
            aria-describedby={
              available && threshold === undefined
                ? direction + " " + error
                : direction
            }
          />
        </label>
        <p>
          {description} Adjust the target to see hit rates for these trials.
        </p>
      </div>
      {available && threshold === undefined && (
        <p id={error} role="alert">
          {unit === "%"
            ? "Enter a percentage from 0 to 100."
            : "Enter a non-negative number."}
        </p>
      )}
      {children}
      {!available ? (
        <p role="status">
          No readings for this outcome. Choose another measure.
        </p>
      ) : (
        <>
          <div className="mc-rate" role="status">
            {threshold !== undefined && (
              <>
                {!identical && (
                  <Hits result={data.a} title="Baseline" baseline />
                )}
                <Hits result={data.b} title={identical ? "Plan" : "Variant"} />
              </>
            )}
            {identical && (
              <div>
                <b>Same plan as the baseline</b>
                <span>
                  {data.b.values[0] === data.b.values.at(-1)
                    ? "Every reading was " +
                      amount(data.b.values[0], unit) +
                      "."
                    : "Range from " +
                      amount(data.b.values[0], unit) +
                      " to " +
                      amount(data.b.values.at(-1), unit) +
                      "."}
                </span>
                <span>Test a different setting to compare plans.</span>
              </div>
            )}
            {!identical && data.delta.count > 0 && (
              <div>
                <b>Variant vs baseline</b>
                <span>
                  {data.wins} better · {data.ties} equal · {data.losses} worse
                </span>
                <span>{data.delta.count} matched pairs</span>
              </div>
            )}
          </div>
          {data.delta.count < rows.length && (
            <p>
              Missing readings are excluded.{" "}
              {identical
                ? data.b.count + " runs have readings."
                : `${data.a.count} baseline runs and ${data.b.count} variant runs have readings. Only complete pairs count toward change.`}
            </p>
          )}
          <div className="mc-breakdown">
            <div className="mc-charts">
              <OutcomeHistogram
                key={metric}
                data={summary}
                {...{ metric, identical }}
              />
              <Curve {...{ data, metric, identical, threshold, onTarget }} />
            </div>
            <Distribution data={summary} {...{ metric, identical }} />
          </div>
          <p>
            {rows.length} simulated {rows.length === 1 ? "run" : "runs"}.{" "}
            {rows.length < 100
              ? "Small samples can miss rare delays. Repeat with more runs to check stability."
              : "These shares describe the simulated inputs. Rare delays may be underrepresented."}
          </p>
        </>
      )}
      {rows.length > 0 && (
        <InspectRuns
          key={metric}
          data={summary}
          {...{ rows, metric, identical }}
        />
      )}
    </section>
  );
}
