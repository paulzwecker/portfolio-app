import { useMemo, useState } from "react";
import { Activity, CheckCircle2 } from "lucide-react";
import { settingLabel } from "./experiment-design";
import { metrics, type MetricKey } from "./monte-carlo-stats";
import { trialLimit, type MonteForm, type MonteOutput } from "./monte-carlo";
import {
  meetsPrecision,
  MIN_READINGS,
  tracePoints,
  type Point,
  type Reading,
  type Snapshot,
  type Trace,
} from "./convergence";
import "./convergence.css";

const f = (x: number) =>
  x.toLocaleString("en-US", { maximumFractionDigits: 3 });
const percent = (x?: number) => (x === undefined ? "—" : f(x) + "%");
const unitSuffix = (unit: string) => (unit === "%" ? unit : " " + unit);
const interval = (low?: number, high?: number, unit = "%") =>
  low === undefined || high === undefined
    ? "—"
    : f(low) + " – " + f(high) + unitSuffix(unit);
const options = Object.entries(metrics).map(([key, m]) => (
  <option key={key} value={key}>
    {m.label}
  </option>
));

type Parallel = { workers: number; setWorkers: (n: number) => void };
export function WorkerChoice({ workers, setWorkers }: Parallel) {
  return (
    <label>
      Parallel workers
      <select
        value={workers}
        onChange={(e) => setWorkers(Number(e.target.value))}
      >
        <option value="0">Auto · up to 4</option>
        <option value="1">1 · serial</option>
        {[2, 3, 4].map((n) => (
          <option key={n} value={n}>
            {n} workers
          </option>
        ))}
      </select>
    </label>
  );
}

export function PrecisionSetup({
  form,
  update,
  settings,
  workers,
  setWorkers,
}: Parallel & {
  form: MonteForm;
  update: (patch: Partial<MonteForm>) => void;
  settings: number;
}) {
  const m = form.monitor;
  const patch = (part: Partial<typeof m>) =>
    update({ monitor: { ...m, ...part } });
  const goal = form.goals.length;
  const { unit, lower } = metrics[m.metric];
  return (
    <section className="cv-setup" aria-label="Precision and parallelism">
      <strong>Live convergence</strong>
      <p>
        {goal
          ? "Monitor the hit rate for every objective" +
            (goal > 1 ? " and for all targets together" : "") +
            ", across every setting."
          : "Choose the event to track. Adding objectives above will track those instead."}
      </p>
      <div className="cv-fields">
        {!goal && (
          <>
            <label>
              Track during run
              <select
                value={m.metric}
                onChange={(e) => {
                  const metric = e.target.value as MetricKey;
                  patch({
                    metric,
                    target: metrics[metric].unit === "%" ? "90" : "",
                  });
                }}
              >
                {options}
              </select>
            </label>
            <label>
              {lower ? "At most" : "At least"} · {unit}
              <input
                aria-label="Convergence threshold"
                inputMode="decimal"
                maxLength={28}
                value={m.target}
                onChange={(e) => patch({ target: e.target.value })}
              />
            </label>
          </>
        )}
        <label>
          Precision · ± pp
          <input
            aria-label="Precision in percentage points"
            inputMode="decimal"
            maxLength={12}
            value={m.precision}
            onChange={(e) => patch({ precision: e.target.value })}
          />
        </label>
        <WorkerChoice {...{ workers, setWorkers }} />
      </div>
      <label className="mc-check">
        <input
          type="checkbox"
          checked={m.early}
          onChange={(e) => patch({ early: e.target.checked })}
        />{" "}
        Stop early when every hit rate reaches this precision
      </label>
      <p>
        Each 95% band must stay within the chosen percentage points of its
        estimate at a checkpoint. At least {MIN_READINGS} complete trials per
        setting. The trial count is the upper limit. Precision can be reached
        even if a target is missed.
      </p>
      <small>
        Up to {f(trialLimit(settings))} trials per setting here. Computation
        stays in this tab. Auto uses one worker for short runs and reserves a
        core when possible.
      </small>
    </section>
  );
}

function TracePlot({
  points,
  unit,
  size,
  required,
}: {
  points: Point[];
  unit: string;
  size: number;
  required?: number;
}) {
  const [focus, setFocus] = useState<number>();
  const current = points[focus ?? -1] ?? points.at(-1);
  if (!current)
    return (
      <div className="cv-blank">
        {size
          ? "No valid readings yet"
          : "Waiting for the first complete trial…"}
      </div>
    );
  const last = points.at(-1)!;
  const bottom = Math.min(
    ...points.flatMap((p) => [p.value, p.low ?? p.value]),
    required ?? Infinity,
  );
  const top = Math.max(
    ...points.flatMap((p) => [p.value, p.high ?? p.value]),
    required ?? -Infinity,
  );
  const margin = Math.max(0.01, (top - bottom) * 0.07);
  const min = unit === "%" ? Math.max(0, bottom - margin) : bottom - margin;
  const max = unit === "%" ? Math.min(100, top + margin) : top + margin;
  const first = points[0].n;
  const x = (n: number) => (100 * (n - first)) / Math.max(size - first, 1);
  const y = (v: number) => 100 - (100 * (v - min)) / (max - min || 1);
  const coords = (p: Point, key: "low" | "high" | "value") =>
    x(p.n) + "," + y(p[key] ?? p.value);
  const band = points.filter(
    (p) => p.low !== undefined && p.high !== undefined,
  );
  const format = (v: number) => f(v) + unitSuffix(unit);
  return (
    <figure className="cv-chart">
      <div className="cv-chart-grid">
        <div className="cv-scale">
          <span>{f(max)}</span>
          <span>{f((max + min) / 2)}</span>
          <span>{f(min)}</span>
        </div>
        <div className="cv-graph" onPointerLeave={() => setFocus(undefined)}>
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {[0, 25, 50, 75, 100].map((v) => (
              <line key={v} x1={0} x2={100} y1={v} y2={v} />
            ))}
            {band.length > 1 && (
              <polygon
                points={[
                  ...band.map((p) => coords(p, "high")),
                  ...band
                    .slice()
                    .reverse()
                    .map((p) => coords(p, "low")),
                ].join(" ")}
              />
            )}
            {required !== undefined && (
              <line
                className="cv-required"
                x1={0}
                x2={100}
                y1={y(required)}
                y2={y(required)}
              />
            )}
            <polyline
              points={points.map((p) => coords(p, "value")).join(" ")}
            />
            <line
              className="cv-guide"
              x1={x(current.n)}
              x2={x(current.n)}
              y1={0}
              y2={100}
            />
          </svg>
          <i
            style={{ left: x(current.n) + "%", top: y(current.value) + "%" }}
          />
          <input
            type="range"
            min={0}
            max={points.length - 1}
            aria-label="Inspect convergence"
            aria-valuetext={
              "Trial " + current.n + " · " + format(current.value)
            }
            value={points.indexOf(current)}
            onChange={(e) => setFocus(e.target.valueAsNumber)}
            onBlur={() => setFocus(undefined)}
          />
        </div>
        <div className="cv-index">
          <span>{f(first)}</span>
          <span>Completed trials</span>
          <span>{f(last.n)}</span>
        </div>
      </div>
      <figcaption>
        Trial {f(current.n)} · <b>{format(current.value)}</b>
        {current.low !== undefined && (
          <> · 95% band {interval(current.low, current.high, unit)}</>
        )}
        {required !== undefined && <span>Required ≥ {percent(required)}</span>}
      </figcaption>
    </figure>
  );
}

function assessment(r: Reading, required?: number) {
  if (!r.count) return "No readings";
  if (required === undefined) return "No required share";
  if (r.low >= required) return "Meets requirement";
  if (r.high < required) return "Below requirement";
  return "Still undecided";
}

export function Convergence({
  snapshot: s,
  output,
  form,
  selected,
  select,
  live,
}: {
  snapshot: Snapshot;
  output: MonteOutput;
  form: MonteForm;
  selected: number;
  select: (index: number) => void;
  live: boolean;
}) {
  const [watch, choose] = useState(s.watches.length - 1);
  const [kind, show] = useState<Trace["kind"]>("rate");
  const [metric, measure] = useState<MetricKey>(s.watches[0].metric!);
  const test = s.watches[watch];
  const r = s.readings[selected][watch];
  const points = useMemo(
    () =>
      tracePoints(
        output.rows[selected],
        s,
        kind === "rate" ? { kind, watch } : { kind, metric },
        selected,
      ),
    [output, selected, s, kind, watch, metric],
  );
  const last = points.at(-1);
  const unit =
    kind === "rate"
      ? "%"
      : kind === "change" && metrics[metric].unit === "%"
        ? "pp"
        : metrics[metric].unit;
  const enough = s.ready === s.comparisons;
  const { setting: slow, watch: limiting } = s.worst;
  const label = (index: number) => settingLabel(output.gaps[index], form);
  const limit = trialLimit(output.gaps.length);
  const title = s.missing
    ? "Missing readings"
    : s.size < MIN_READINGS && live
      ? "Collecting samples"
      : enough
        ? "Precision reached"
        : "More samples needed";
  const tip = s.missing
    ? "Check missing outcomes. Automatic stopping is disabled for this series."
    : s.size < MIN_READINGS
      ? live
        ? "First precision check at 30 trials per setting."
        : "Add at least " +
          (MIN_READINGS - s.size) +
          " more per setting for a precision check."
      : enough
        ? "All monitored rates are within ±" + f(s.tolerance) + " pp."
        : s.projected === undefined || s.projected > limit
          ? "Estimated sample size exceeds the current browser limit. Reduce the number of settings or relax precision."
          : "About " +
            f(Math.max(1, s.projected - s.size)) +
            " more trials per setting if the current hit rate holds.";
  return (
    <section
      className="cv-panel"
      aria-label={live ? "Live convergence" : "Convergence analysis"}
    >
      <header>
        <strong>
          <Activity size={18} />
          {live ? "Live convergence" : "Convergence analysis"}
        </strong>
        <span data-ready={enough}>
          {enough && <CheckCircle2 size={15} />}
          {title}
        </span>
      </header>
      <div className="cv-note">
        <b>
          {s.ready} / {s.comparisons} {s.comparisons === 1 ? "rate" : "rates"}{" "}
          within ±{f(s.tolerance)} pp
        </b>{" "}
        · {tip}
        {!enough && s.size >= MIN_READINGS && !s.missing && (
          <small>
            Widest band · {label(slow)} · {s.watches[limiting].label}
          </small>
        )}
      </div>
      <div className="cv-fields">
        {output.gaps.length > 1 && (
          <label>
            Setting
            <select
              aria-label="Setting"
              value={selected}
              onChange={(e) => select(Number(e.target.value))}
            >
              {output.gaps.map((_, i) => (
                <option key={i} value={i}>
                  {label(i)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Statistic
          <select
            value={kind}
            onChange={(e) => show(e.target.value as Trace["kind"])}
          >
            <option value="rate">Target hit rate</option>
            <option value="mean">Mean outcome</option>
            <option value="change">Mean paired change</option>
          </select>
        </label>
        {kind === "rate" ? (
          <label>
            Monitored event
            <select
              value={watch}
              onChange={(e) => choose(Number(e.target.value))}
            >
              {s.watches.map((t, i) => (
                <option key={i} value={i}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Measure
            <select
              value={metric}
              onChange={(e) => measure(e.target.value as MetricKey)}
            >
              {options}
            </select>
          </label>
        )}
      </div>
      <div className="cv-overview">
        <div>
          <small>
            {kind === "rate"
              ? "Hit rate"
              : kind === "mean"
                ? "Mean outcome"
                : "Mean change"}
          </small>
          <b>{last ? f(last.value) + unitSuffix(unit) : "—"}</b>
          <small>
            {kind === "rate"
              ? f(r.hits) +
                " of " +
                f(r.count) +
                (r.count === 1 ? " hit" : " hits")
              : f(last?.count ?? 0) + " valid readings"}
          </small>
        </div>
        <div>
          <small>
            {kind === "rate" ? "95% sequential band" : "Approx. 95% interval"}
          </small>
          <b>{interval(last?.low, last?.high, unit)}</b>
          <small>
            {kind === "rate"
              ? r.count
                ? "Max. error " + f(r.error) + " pp"
                : "Waiting for readings"
              : "At this sample size"}
          </small>
        </div>
        <div>
          <small>
            {kind === "rate" && test.required !== undefined
              ? "Required ≥ " + percent(test.required)
              : "Completed per setting"}
          </small>
          <b>
            {kind === "rate" && test.required !== undefined
              ? assessment(r, test.required)
              : f(s.size) + (s.size === 1 ? " trial" : " trials")}
          </b>
          <small>
            {kind === "rate"
              ? f(s.size - r.count) + " missing"
              : kind === "change"
                ? "Variant minus baseline"
                : "Variant readings"}
          </small>
        </div>
      </div>
      <TracePlot
        points={points}
        size={s.size}
        unit={unit}
        required={kind === "rate" ? test.required : undefined}
      />
      {kind !== "rate" && (
        <p>
          Mean intervals are pointwise estimates. They can be unreliable with
          skewed or small samples. Ties alone cannot estimate uncertainty. Only
          the preselected hit rates control stopping.
        </p>
      )}
      {output.gaps.length > 1 && kind === "rate" && (
        <details className="cv-comparison">
          <summary>Compare precision across settings</summary>
          {s.readings.map((row, i) => {
            const value = row[watch];
            return (
              <button
                key={i}
                aria-pressed={i === selected}
                onClick={() => select(i)}
              >
                <b>{label(i)}</b>
                <span>
                  {percent(value.rate)} · {interval(value.low, value.high)}
                </span>
                <span>
                  {test.required !== undefined
                    ? assessment(value, test.required)
                    : f(value.count) + " readings"}{" "}
                  ·{" "}
                  {meetsPrecision(value, s.size, s.tolerance)
                    ? "Within precision"
                    : value.count < s.size
                      ? "Missing readings"
                      : "More samples needed"}
                </span>
              </button>
            );
          })}
        </details>
      )}
      <details className="cv-guide-text">
        <summary>How to read this analysis</summary>
        <p>
          The shaded band shows uncertainty in the estimate. The distribution
          below describes variation between individual trials. Required shares
          and precision are separate. A precise estimate can still lie close to
          the required share.
        </p>
        <p>
          Hit rates use 95% confidence sequences with a beta-binomial mixture,
          adjusted across all monitored events and settings. Repeated checks
          assume independent trials from unchanged inputs. Missing outcomes are
          excluded and prevent early stopping. Changing a report target leaves
          these preselected events unchanged.
        </p>
        <p>
          Only complete trials in seed order are shown. Sample projections
          assume the current share persists. They cannot rule out unmodelled
          failures or guarantee that rare events have been sampled.
        </p>
      </details>
    </section>
  );
}
