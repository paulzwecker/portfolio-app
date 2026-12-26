import { useId, useState, type ReactNode } from "react";
import type { TrialPair } from "./monte-carlo-engine";
import {
  chanceCurve,
  metrics,
  parseTarget,
  startingTarget,
  summarizeTrials,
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
  maximumFractionDigits: 1,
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
            <path
              vectorEffect="non-scaling-stroke"
              d={chanceCurve(data.b.values, lower, min, max)}
            />
            {!identical && (
              <path
                vectorEffect="non-scaling-stroke"
                d={chanceCurve(data.a.values, lower, min, max)}
              />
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
          {(["p10", "p50", "p90", "mean"] as const).map((key) => (
            <tr key={key}>
              <th scope="row">{key === "mean" ? "Mean" : key.toUpperCase()}</th>
              {!identical && <td>{amount(data.a[key], unit)}</td>}
              <td>{amount(data.b[key], unit)}</td>
              {!identical && <td>{amount(data.delta[key], unit, true)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        P50 is the median. P10 and P90 mark the lower and upper ends of the
        middle 80% of runs.
        {!identical && " Change is calculated within each pair before ranking."}
        {!identical && unit === "%" && " pp means percentage points."}
      </p>
    </div>
  );
}

function InspectRuns({
  rows,
  metric,
  identical,
  data,
}: Pick<Props, "rows" | "metric" | "identical"> & { data: TrialSummary }) {
  const [selection, select] = useState("worst");
  const { unit, lower } = metrics[metric];
  const range = data.b.values;
  const ranks = {
    worst: lower ? range.at(-1) : range[0],
    median: data.b.p50,
    best: lower ? range[0] : range.at(-1),
  };
  const index = Math.max(
    0,
    Object.hasOwn(ranks, selection)
      ? rows.findIndex(
          ({ b }) => b[metric] === ranks[selection as keyof typeof ranks],
        )
      : rows[Number(selection)]
        ? Number(selection)
        : 0,
  );
  const { seed, draw, a, b } = rows[index];
  return (
    <details className="mc-inspect">
      <summary>Inspect individual runs</summary>
      <label>
        Show run
        <select
          value={range.length ? selection : String(index)}
          onChange={(e) => select(e.target.value)}
        >
          {range.length > 0 && (
            <optgroup label={identical ? "Plan" : "Variant"}>
              <option value="worst">Worst outcome</option>
              <option value="median">Median outcome</option>
              <option value="best">Best outcome</option>
            </optgroup>
          )}
          <optgroup label="All runs">
            {rows.map((r, i) => (
              <option key={i} value={i}>
                Run {i + 1} · {amount(r.b[metric], unit)}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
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
    </details>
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
  const data = summarizeTrials(rows, metric, threshold);
  const { unit, lower, description } = metrics[metric];
  const available = !!(data.b.count || (!identical && data.a.count));
  function changeMetric(next: MetricKey) {
    onMetric(next);
    onTarget(startingTarget(rows, next));
  }
  return (
    <section aria-label="Monte Carlo results" className="mc-results">
      <div className="mc-criteria">
        <label>
          Outcome
          <select
            value={metric}
            onChange={(event) => changeMetric(event.target.value as MetricKey)}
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
          {description} The target starts at the baseline median when available.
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
            <Curve {...{ data, metric, identical, threshold, onTarget }} />
            <Distribution {...{ data, metric, identical }} />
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
        <InspectRuns key={metric} {...{ rows, metric, identical, data }} />
      )}
    </section>
  );
}
