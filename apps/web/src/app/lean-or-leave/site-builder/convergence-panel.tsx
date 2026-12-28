import { useMemo, useState } from "react";
import { Activity, CheckCircle2 } from "lucide-react";
import { settingLabel } from "./experiment-design";
import {
  distributionPrecision,
  earliestCheck,
  trackedOutcomes,
  type Stability,
} from "./distribution-convergence";
import { metrics, parseTarget, type MetricKey } from "./monte-carlo-stats";
import {
  automaticLimit,
  initialForm,
  trialLimit,
  type MonteForm,
  type MonteOutput,
} from "./monte-carlo";
import {
  meetsPrecision,
  MIN_READINGS,
  tracePoints,
  validTolerance,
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
  weeks,
  workers,
  setWorkers,
}: Parallel & {
  form: MonteForm;
  update: (patch: Partial<MonteForm>) => void;
  settings: number;
  weeks: number;
}) {
  const m = form.monitor;
  const patch = (part: Partial<typeof m>) =>
    update({ monitor: { ...m, ...part } });
  const goal = form.goals.length;
  const { unit, lower } = metrics[m.metric];
  const target = parseTarget(m.metric, m.target) === undefined ? "" : m.target;
  const automatic = !!m.automatic;
  const distribution = m.mode === "distribution";
  const keys = trackedOutcomes(form);
  const tolerance = parseTarget("otif", m.precision);
  const valid =
    settings > 0 && tolerance !== undefined && validTolerance(m.precision);
  const minimum = valid
    ? earliestCheck(settings * keys.length, tolerance)
    : undefined;
  function changeRunMode(automatic: boolean) {
    // Keep valid edits when switching back. An invalid hidden field must
    // never prevent the user from starting the other kind of run.
    const validCount =
      /^\d+$/.test(form.trials) &&
      Number(form.trials) >= 2 &&
      Number(form.trials) <= trialLimit(settings);
    update({
      trials: validCount ? form.trials : initialForm(weeks).trials,
      monitor: {
        ...m,
        automatic,
        early: automatic,
        inputPrecision: validTolerance(m.inputPrecision)
          ? m.inputPrecision
          : "5",
        ...(automatic && {
          mode: "distribution",
          target,
          precision: distribution ? m.precision : distributionPrecision,
        }),
      },
    });
  }
  return (
    <section className="cv-setup" aria-label="Precision and parallelism">
      <strong>Live convergence</strong>
      <div className="cv-fields">
        <label>
          Run mode
          <select
            value={automatic ? "automatic" : "fixed"}
            onChange={(e) => changeRunMode(e.target.value === "automatic")}
          >
            <option value="automatic">Until convergence</option>
            <option value="fixed">Fixed trial count</option>
          </select>
        </label>
        {!automatic && (
          <label>
            Trials per setting
            <input
              type="number"
              min={2}
              max={trialLimit(settings)}
              value={form.trials}
              onChange={(e) => update({ trials: e.target.value })}
            />
          </label>
        )}
        <WorkerChoice {...{ workers, setWorkers }} />
      </div>
      <p>
        {automatic
          ? "Each trial tests every decision combination with matched draws. We stop when each active input is well sampled and every tracked outcome has settled."
          : distribution
            ? "Check whether the range and frequency of outcomes settle as more trials finish. Delivery targets are evaluated separately."
            : goal
              ? "Monitor the hit rate for every objective" +
                (goal > 1 ? " and for all targets together" : "") +
                ", across every setting."
              : "Choose the event to track. Adding objectives above will track those instead."}
      </p>
      <div className="cv-fields">
        {!automatic && (
          <label>
            Check for
            <select
              aria-label="Convergence method"
              value={m.mode ?? "rate"}
              onChange={(e) => {
                const mode =
                  e.target.value === "distribution" ? "distribution" : "rate";
                patch({
                  mode,
                  target,
                  precision:
                    mode === "distribution" ? distributionPrecision : "2",
                  early: false,
                });
              }}
            >
              <option value="distribution">Stable distributions</option>
              <option value="rate">Target hit rates</option>
            </select>
          </label>
        )}
        {(distribution || !goal) && (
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
        )}
        {automatic && (
          <label>
            Input tolerance · ± pp
            <input
              aria-label="Input tolerance in percentage points"
              inputMode="decimal"
              maxLength={12}
              value={m.inputPrecision ?? "5"}
              onChange={(e) => patch({ inputPrecision: e.target.value })}
            />
          </label>
        )}
        {!distribution && !goal && (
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
        )}
        <label>
          {automatic
            ? "Outcome precision"
            : distribution
              ? "Share accuracy"
              : "Precision"}{" "}
          · ± pp
          <input
            aria-label={
              automatic
                ? "Outcome precision in percentage points"
                : "Precision in percentage points"
            }
            inputMode="decimal"
            maxLength={12}
            value={m.precision}
            onChange={(e) => patch({ precision: e.target.value })}
          />
        </label>
      </div>
      {distribution && (
        <p>
          {keys.map((k) => metrics[k].label).join(" • ")}. Each setting tracks
          the baseline, variant and paired change.
          {valid &&
            (minimum !== undefined && minimum <= trialLimit(settings)
              ? " First possible sign of stability at " +
                f(minimum) +
                " trials per setting."
              : " This accuracy needs more trials than this browser allows.")}
        </p>
      )}
      {!automatic && (
        <label className="mc-check">
          <input
            type="checkbox"
            checked={m.early}
            onChange={(e) => patch({ early: e.target.checked })}
          />{" "}
          {distribution
            ? "Stop early when every distribution is stable"
            : "Stop early when every hit rate reaches this precision"}
        </label>
      )}
      {automatic ? (
        <details className="cv-guide-text">
          <summary>How the stopping rules work</summary>
          <p>
            Each varying input needs at least 30 draws per setting. We split it
            into up to ten ranges, each equally likely for continuous inputs.
            For many discrete values we group rare tails. Every range must
            occur. With a tolerance of 5 percentage points (pp), a 10% range
            must appear in 5% to 15% of draws. Rare combinations of inputs can
            still be missed.
          </p>
          <p>
            For each outcome and every cutoff, we check the share of trials at
            or below it. Two successive changes and the 95% margin of error must
            fit within the chosen precision. Smaller margins usually take more
            trials. Business targets do not affect this check.
          </p>
        </details>
      ) : (
        <p>
          {distribution ? (
            "At any cutoff, the estimated share below it must be accurate to within the chosen percentage points with 95% confidence. This checks the whole distribution. Two successive checks must also show little change."
          ) : (
            <>
              Each 95% band must stay within the chosen percentage points of its
              estimate at a checkpoint. At least {MIN_READINGS} complete trials
              per setting. The trial count is the upper limit. Precision can be
              reached even if a target is missed.
            </>
          )}
        </p>
      )}
      {settings > 0 && (
        <small>
          {automatic
            ? "Keep this tab open. You can pause and resume here. The browser safety limit is " +
              f(automaticLimit(settings)) +
              " trials per setting. Reaching it alone does not establish convergence."
            : "Up to " +
              f(trialLimit(settings)) +
              " trials per setting here. Computation stays in this tab. Auto uses one worker for short runs and reserves a core when possible."}
        </small>
      )}
    </section>
  );
}

function TracePlot({
  points,
  unit,
  size,
  required,
  shading = "95% band",
}: {
  points: Point[];
  unit: string;
  size: number;
  required?: number;
  shading?: string;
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
          <>
            {" "}
            · {shading} {interval(current.low, current.high, unit)}
          </>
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

type ConvergenceProps = {
  snapshot: Snapshot;
  output: MonteOutput;
  form: MonteForm;
  selected: number;
  select: (index: number) => void;
  live: boolean;
};

export function Convergence(props: ConvergenceProps) {
  const stability = props.snapshot.distribution;
  return stability ? (
    <DistributionAnalysis {...props} stability={stability} />
  ) : (
    <RateAnalysis {...props} />
  );
}

function RateAnalysis({
  snapshot: s,
  output,
  form,
  selected,
  select,
  live,
}: ConvergenceProps) {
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

const sides = {
  baseline: "Baseline",
  variant: "Variant",
  change: "Paired change",
};
type Side = keyof typeof sides;

function SamplingChecks({
  snapshot: s,
  settings,
}: {
  snapshot: Snapshot;
  settings: number;
}) {
  const c = s.coverage;
  const worst = c?.worst;
  return (
    <div className="cv-checks" role="group" aria-label="Convergence criteria">
      <div>
        <small>Matched settings</small>
        <b>
          {s.size ? settings : 0} / {settings}
        </b>
        <small>{f(s.size)} complete trials per setting</small>
      </div>
      <div>
        <small>Input distributions covered</small>
        <b>
          {!c || !s.size
            ? "Checking…"
            : c.total
              ? f(c.ready) + " / " + f(c.total)
              : c.complete
                ? "None active"
                : "Unavailable"}
        </b>
        <small>
          {c?.truncated
            ? "Coverage records incomplete"
            : c?.missing
              ? f(c.missing) + " with no draws yet"
              : c &&
                c.total > 0 &&
                "30+ draws and every range within ±" + f(c.tolerance) + " pp"}
        </small>
      </div>
      <div>
        <small>Stable outcome checks</small>
        <b>
          {s.ready} / {s.comparisons}
        </b>
        <small>Two changes and 95% margin within ±{f(s.tolerance)} pp</small>
      </div>
      {c && worst && (
        <small>
          {c.complete ? "Largest input deviation" : "Check input"} ·{" "}
          {worst.label} · {worst.side} · {f(worst.count)} draws ·{" "}
          {worst.occupied} of {worst.bins} ranges sampled
          {worst.count > 0
            ? " · " + f(worst.error) + " pp deviation"
            : " · Check that this input applies to orders in the chosen period. If it is outside the study, set it to Fixed before restarting."}
        </small>
      )}
    </div>
  );
}

function distributionStatus(
  s: Snapshot,
  automatic: boolean,
  live: boolean,
  limit: number,
) {
  const outcomesReady = s.ready === s.comparisons;
  const enough = automatic ? !!s.autoReady : outcomesReady;
  if (s.missing || s.coverage?.truncated)
    return {
      enough: false,
      title: "Missing readings",
      tip: s.missing
        ? "A tracked outcome is missing. Check which outcomes the model recorded."
        : "Input coverage records are incomplete. Review the selected inputs and settings.",
    };
  if (enough)
    return {
      enough,
      title: automatic ? "Converged" : "Stable at last check",
      tip: automatic
        ? "All settings met the sampling and stability criteria. This does not guarantee a business target will be met."
        : "All monitored distributions met both checks. A stable distribution may still miss a business target.",
    };
  const title = live
    ? "Collecting samples"
    : automatic
      ? "Not converged"
      : "More samples needed";
  const projection = s.projected;
  if (!projection || projection > limit)
    return {
      enough,
      title,
      tip: "No further stability check fits within the trial limit. Review your settings.",
    };
  if (outcomesReady)
    return {
      enough,
      title,
      tip: s.coverage?.complete
        ? "Input coverage and outcome stability must both pass at the same checkpoint."
        : "The monitored outcomes have settled. Input coverage still needs to pass.",
    };
  return {
    enough,
    title,
    tip:
      "At least " +
      f(projection - s.size) +
      " more trials per setting needed. The earliest possible stopping point is " +
      f(projection) +
      ".",
  };
}

function DistributionAnalysis({
  snapshot: s,
  output,
  form,
  selected,
  select,
  live,
  stability: { checks, latest, keys, next },
}: ConvergenceProps & { stability: Stability }) {
  const [watch, choose] = useState(0);
  const [side, inspect] = useState<Side>("change");
  const metric = metrics[keys[watch]];
  const label = (index: number) => settingLabel(output.gaps[index], form);
  const row = latest.rows[selected][watch];
  const unit = (name: Side) =>
    name === "change" && metric.unit === "%" ? "pp" : metric.unit;
  const points: Point[] = [];
  for (const cp of checks) {
    const value = cp.rows[selected][watch][side];
    if (value.median !== undefined)
      points.push({
        n: cp.n,
        count: cp.rows[selected][watch].count,
        value: value.median,
        low: value.p10,
        high: value.p90,
      });
  }
  const automatic = !!form.monitor.automatic;
  const limit = automatic
    ? automaticLimit(output.gaps.length)
    : trialLimit(output.gaps.length);
  const { enough, title, tip } = distributionStatus(s, automatic, live, limit);
  const accuracy = latest.radius;
  const active = latest.n;
  return (
    <section
      className="cv-panel"
      aria-label={live ? "Live convergence" : "Convergence analysis"}
    >
      <header>
        <strong>
          <Activity size={18} />
          {live ? "Live convergence" : "Convergence analysis"} · Distributions
        </strong>
        <span role="status" data-ready={enough}>
          {enough && <CheckCircle2 size={15} />}
          {title}
        </span>
      </header>
      {automatic && (
        <SamplingChecks snapshot={s} settings={output.gaps.length} />
      )}
      <div className="cv-note">
        {!automatic && (
          <>
            <b>
              {s.ready} / {s.comparisons} outcome checks stable
            </b>{" "}
            ·{" "}
          </>
        )}
        {tip}
        <small>
          {accuracy === undefined
            ? "First check at 50 trials. Values below are preliminary."
            : "Last check at " + f(active) + " trials per setting."}
          {s.size !== active &&
            " " +
              f(s.size - active) +
              " newer trials are in the results but await the next check."}
          {accuracy !== undefined &&
            next &&
            next <= limit &&
            (!automatic ||
              (!enough &&
                !s.missing &&
                !s.coverage?.truncated &&
                s.size < limit)) &&
            " Next check at " + f(next) + "."}
        </small>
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
          Tracked outcome
          <select
            value={watch}
            onChange={(e) => choose(Number(e.target.value))}
          >
            {keys.map((key, i) => (
              <option key={key} value={i}>
                {metrics[key].label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="cv-overview">
        <div>
          <small>Complete pairs</small>
          <b>
            {f(row.count)} / {f(active)}
          </b>
          <small>Same seeds on both sides</small>
        </div>
        <div>
          <small>95% share accuracy</small>
          <b>
            {accuracy === undefined || row.count !== active
              ? "—"
              : "±" + f(accuracy) + " pp"}
          </b>
          <small>Requested ±{f(s.tolerance)} pp</small>
        </div>
        <div>
          <small>Largest shift in share</small>
          <b>{row.shift === undefined ? "—" : f(row.shift) + " pp"}</b>
          <small>{Math.min(2, row.steady)} of 2 steady checks</small>
        </div>
      </div>
      <table
        className="cv-ranges"
        aria-label="Distributions at the latest check"
      >
        <thead>
          <tr>
            <th>Outcome</th>
            <th>Mean</th>
            <th>Median</th>
            <th>Middle 80%</th>
          </tr>
        </thead>
        <tbody>
          {(Object.keys(sides) as Side[]).map((name) => {
            const { mean, median, p10, p90 } = row[name];
            return (
              <tr key={name}>
                <th scope="row">
                  {sides[name]} · {unit(name)}
                </th>
                <td>{mean === undefined ? "—" : f(mean)}</td>
                <td>{median === undefined ? "—" : f(median)}</td>
                <td>
                  {p10 === undefined || p90 === undefined
                    ? "—"
                    : f(p10) + " – " + f(p90)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>
        The middle 80% describes individual trials. Paired change subtracts the
        baseline within each trial before ranking.
      </p>
      {points.length >= 2 && (
        <details>
          <summary>Median and spread over time</summary>
          <div className="cv-fields">
            <label>
              Distribution
              <select
                value={side}
                onChange={(e) => inspect(e.target.value as Side)}
              >
                {Object.entries(sides).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <TracePlot
            points={points}
            size={active}
            unit={unit(side)}
            shading="Middle 80%"
          />
        </details>
      )}
      {s.comparisons > 1 && (
        <details className="cv-comparison">
          <summary>Check all outcomes and settings</summary>
          {latest.rows.map((readings, i) =>
            readings.map((value, k) => (
              <button
                key={i + "-" + k}
                aria-pressed={i === selected && k === watch}
                onClick={() => {
                  select(i);
                  choose(k);
                }}
              >
                <b>{label(i)}</b>
                <span>{metrics[keys[k]].label}</span>
                <span>
                  {value.count < active
                    ? "Missing readings"
                    : value.ready
                      ? "Stable"
                      : "More samples needed"}
                  {value.shift !== undefined &&
                    " · " + f(value.shift) + " pp shift"}
                </span>
              </button>
            )),
          )}
        </details>
      )}
      <details className="cv-guide-text">
        <summary>How to read this analysis</summary>
        {automatic && (
          <p>
            Every setting uses the same seeds. Input coverage compares sampled
            frequencies with each input’s own probabilities. This check covers
            individual inputs and cannot rule out unseen combinations or rare
            events.
          </p>
        )}
        <p>
          For each possible cutoff we estimate the share of trials at or below
          it. A shift of 2 percentage points could mean 30% became 32%. We
          compare these shares with the previous checkpoint and take the largest
          shift across the baseline, variant and paired change.
        </p>
        <p>
          Stability requires two successive shifts within {f(s.tolerance)}{" "}
          percentage points and a simultaneous 95% bound within that margin at
          the latest checkpoint. The Dvoretzky–Kiefer–Wolfowitz bound covers
          every cutoff and accounts for all tracked distributions, settings and
          scheduled looks. Seed pairs must be independent draws from unchanged
          assumptions. No normal distribution is assumed.
        </p>
        <p>
          The bound applies to shares. It cannot certify the mean, the size of
          rare losses or the validity of the plant model. Business targets and
          changes to report thresholds do not control this check.
        </p>
      </details>
    </section>
  );
}
