import { useCallback, useMemo, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Download,
  Square,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { DiagnosticPanel } from "./diagnostic-panel";
import { needsLab, capacityIssue } from "./simulation-draft";
import { assessReadiness } from "./simulation-readiness";
import { sameHorizon } from "./production-plan";
import { comparisonOrders, type HorizonRequest } from "./horizon";
import {
  defaultMonteCarloInputs,
  validMonteCarloInputs,
} from "./monte-carlo-inputs";
import {
  trialCsvParts,
  trialLimit,
  type MonteForm,
  type MonteOutput,
  type MonteRequest,
} from "./monte-carlo";
import { MonteCarloResults } from "./monte-carlo-results";
import {
  metrics,
  startingTarget,
  parseTarget,
  summarizeTrials,
  withTrialTarget,
  type MetricKey,
} from "./monte-carlo-stats";
import { MAX_PROCESS_SEED } from "./week-model";
import { GoalEditor, GoalResults } from "./experiment-goals";
import { Decisions, VariableFields } from "./experiment-fields";
import type { Variable } from "./distribution-catalog";
import {
  experimentRows,
  labelFor,
  settingLabel,
  isOption,
} from "./experiment-design";
import {
  checkExperiment,
  createExperiment,
  detailed,
  fixedRanges,
  hasRanges,
} from "./experiment-file";
import { ExperimentFiles } from "./experiment-files";
import {
  canResume,
  launchSeries,
  type RunResult,
  type LiveRun,
} from "./monte-carlo-run";
import { PrecisionSetup, Convergence, WorkerChoice } from "./convergence-panel";
import { Tradeoffs } from "./monte-carlo-tradeoffs";
import { TrialAnalysis } from "./sensitivity-panel";
import { reveal } from "./trial-replay";
import "./monte-carlo.css";
import "./experiment.css";

export type Series = RunResult & {
  metric: MetricKey;
  target: string;
  selected: number;
};

function sameModel({ input, period }: HorizonRequest, other: HorizonRequest) {
  const a = input.variant,
    b = other.input.variant;
  return (
    input.baseline === other.input.baseline &&
    a.site === b.site &&
    a.plan === b.plan &&
    a.options === b.options &&
    sameHorizon(period, other.period)
  );
}

function exportRows({ request, output }: Series) {
  const url = URL.createObjectURL(
    new Blob(trialCsvParts(request, output), {
      type: "text/csv;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "factory-twin-monte-carlo-" + request.form.seed + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const rangeFields = [
  ["receiptDelayHours", "Extra inbound delay", "h", 8760],
  ["labPercent", "Lab measurement", "%", 100],
  ["changeoverPercent", "Changeovers", "%", 100],
] as const;

function Assumptions({
  form,
  update,
  locked,
}: {
  locked: boolean;
  form: MonteForm;
  update: (patch: Partial<MonteForm>) => void;
}) {
  const { inputs } = form;
  const invalidSeed =
    !/^\d+$/.test(form.seed) ||
    Number(form.seed) < 1 ||
    Number(form.seed) > MAX_PROCESS_SEED;
  // Drafts survive navigation. Reveal invalid, previously hidden values on return.
  const [expanded, expand] = useState(
    invalidSeed || !validMonteCarloInputs(inputs),
  );
  return (
    <details
      className="mc-ranges"
      open={expanded}
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>Uncertainty &amp; seed</summary>
      <p>
        {locked
          ? "Individual distributions are in use. The three run-wide examples are off to avoid counting the same source twice."
          : "Example ranges apply once to the whole period. Set a range to zero to hold the source fixed."}
      </p>
      <div className="mc-fields">
        {!locked &&
          rangeFields.map(([key, label, unit, max]) => (
            <label key={key}>
              {label} · {key === "receiptDelayHours" ? "max." : "±"} {unit}
              <input
                aria-label={label}
                type="number"
                min={0}
                max={max}
                step={1}
                value={Number.isFinite(inputs[key]) ? inputs[key] : ""}
                onChange={(e) =>
                  update({
                    inputs: { ...inputs, [key]: e.target.valueAsNumber },
                  })
                }
              />
            </label>
          ))}
        <label>
          Starting seed
          <input
            type="number"
            min={1}
            aria-invalid={invalidSeed}
            max={MAX_PROCESS_SEED}
            value={form.seed}
            onChange={(e) => update({ seed: e.target.value })}
          />
        </label>
      </div>
      <label className="mc-check">
        <input
          type="checkbox"
          checked={inputs.processDraws}
          onChange={(e) =>
            update({ inputs: { ...inputs, processDraws: e.target.checked } })
          }
        />{" "}
        Resample built-in process ranges and outcomes
      </label>
      <p>
        {!locked && (
          <>
            Example ranges peak at zero. Delay applies to scheduled receipts,
            capped at 8,760 h total. Lab and setup changes scale the model’s
            times.{" "}
          </>
        )}
        Matching checks share the baseline’s draws. Turning this off keeps
        process seeds fixed for built-in ranges and named results, including
        their overrides. Activity duration distributions still draw per visit.
      </p>
      <button
        className="mc-link"
        onClick={() =>
          update({
            seed: "42",
            inputs: locked
              ? { ...defaultMonteCarloInputs, ...fixedRanges }
              : defaultMonteCarloInputs,
          })
        }
      >
        <RotateCcw size={14} />{" "}
        {locked
          ? "Reset seed and process draws"
          : "Restore example ranges and seed"}
      </button>
      {!locked && hasRanges(form) && (
        <button
          className="mc-link"
          onClick={() => update({ inputs: { ...inputs, ...fixedRanges } })}
        >
          Turn off example ranges
        </button>
      )}
    </details>
  );
}

type RunReadiness = {
  blocked?: string;
  example?: boolean;
  action?: { label: string; onClick: () => void };
};

type Execution = { workers: number; setWorkers: (n: number) => void };

function Setup({
  workers,
  setWorkers,
  input,
  period,
  form,
  update,
  start,
  back,
  openSource,
  blocked,
  action,
  example,
}: MonteRequest &
  Execution &
  RunReadiness & {
    update: (patch: Partial<MonteForm>) => void;
    start: () => void;
    back?: () => void;
    openSource?: (v: Variable) => void;
  }) {
  const { inputs } = form;
  const rows = useMemo(() => experimentRows(input), [input]);
  const locked = detailed(rows, form);
  let issue: string | undefined,
    combinations = 0,
    sampled = false;
  try {
    const { gaps, draws } = checkExperiment(form, rows);
    combinations = gaps.length;
    sampled = !!(Object.keys(draws.a).length || Object.keys(draws.b).length);
  } catch (e) {
    issue = (e as Error).message;
  }
  const varying =
    sampled ||
    hasRanges(form) ||
    (inputs.processDraws &&
      (input.baseline.site.inventory?.length ||
        input.variant.site.inventory?.length ||
        input.baseline.plan.orders.some((o) => o.process) ||
        comparisonOrders(input).orders.some((o) => o.process)));
  const axes = [form, ...form.extra];
  return (
    <div className="mc-setup">
      <div className="mc-intro">
        <strong>Experiment builder</strong>
        <span>
          {period.weeks} {period.weeks === 1 ? "week" : "weeks"} ·{" "}
          {input.baseline.plan.orders.length} initial orders · Seed {form.seed}
        </span>
      </div>
      <div className="ex-names">
        <label>
          Experiment name
          <input
            value={form.name}
            maxLength={90}
            onChange={(e) => update({ name: e.target.value })}
          />
        </label>
        <label>
          Description
          <input
            value={form.description}
            maxLength={1000}
            placeholder="What are you testing?"
            onChange={(e) => update({ description: e.target.value })}
          />
        </label>
      </div>
      <Decisions form={form} update={update} />
      {axes.some((a) => a.lever !== "current" && !isOption(a.lever)) && (
        <p>
          Days are 24 h after planned release. A planning week starts on Monday.
          Zero enables planned starts. Manual bookings and product rules still
          take priority.
        </p>
      )}
      {axes.some((a) => a.lever === "campaign") && (
        <p>
          This changes the default campaign size. Machine-specific campaigns
          keep their own values.
        </p>
      )}
      <VariableFields
        rows={rows}
        form={form}
        update={update}
        openSource={openSource}
      />
      <GoalEditor goals={form.goals} update={(goals) => update({ goals })} />
      <Assumptions {...{ form, update, locked }} />
      <PrecisionSetup
        {...{ workers, setWorkers, form, update }}
        settings={combinations}
        weeks={period.weeks}
      />
      {!form.monitor.automatic &&
        combinations * Number(form.trials) >= 10000 &&
        !issue && (
          <p>
            Large experiments can take hours. Keep this view open. Start with a
            short series to measure speed, then add trials without repeating
            completed seeds.
          </p>
        )}
      {issue ? (
        <p role="alert">{issue}</p>
      ) : !varying && !blocked ? (
        <p role="status">
          No active uncertainty on these orders. The trials will repeat the same
          conditions.
        </p>
      ) : null}
      {blocked && <p role="status">{blocked}</p>}
      {example && (
        <p>
          Lab example · Both sides include sample inspections in a trial copy.
        </p>
      )}
      <div className="mc-buttons">
        {blocked && action && (
          <button className="mc-primary" onClick={action.onClick}>
            {action.label}
          </button>
        )}
        <button
          className="mc-primary"
          disabled={!!issue || !!blocked}
          onClick={start}
        >
          Run Monte Carlo <ArrowRight size={16} />
        </button>
        {back && (
          <button className="mc-light" onClick={back}>
            Back to results
          </button>
        )}
        <span>
          {period.weeks > 12 ? "Long horizons can take several minutes. " : ""}
          {combinations > 0 && (
            <>
              {combinations} {combinations === 1 ? "setting" : "settings"}
              {form.monitor.automatic
                ? " · Until convergence"
                : " × " + form.trials + " trials"}{" "}
              ·{" "}
            </>
          )}
          Matched draws. The saved plan stays unchanged.
        </span>
      </div>
    </div>
  );
}

function Screening({
  output,
  form,
  metric,
  target,
  selected,
  select,
}: {
  output: MonteOutput;
  form: MonteForm;
  metric: MetricKey;
  target: string;
  selected: number;
  select: (i: number) => void;
}) {
  const summaries = useMemo(
    () =>
      form.lever === "current"
        ? []
        : output.rows.map((rows) => summarizeTrials(rows, metric)),
    [form.lever, output, metric],
  );
  const [expanded, expand] = useState(false);
  const medians = useMemo(
    () =>
      !expanded
        ? []
        : [-1, ...output.rows.keys()].map((index) => {
            const rows = output.rows[Math.max(0, index)];
            return (["otif", "area", "loss", "freezerPeak"] as const).map(
              (key) => {
                const values: number[] = [];
                for (const row of rows) {
                  const x = row[index === -1 ? "a" : "b"][key];
                  if (x !== undefined && Number.isFinite(x)) values.push(x);
                }
                values.sort((a, b) => a - b);
                const median = values[Math.ceil(values.length / 2) - 1];
                return median === undefined
                  ? "—"
                  : median.toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    }) + (key === "otif" ? "%" : "");
              },
            );
          }),
    [expanded, output],
  );
  if (form.lever === "current") return null;
  const cutoff = parseTarget(metric, target);
  const title = form.extra.length
    ? "Decision combinations"
    : labelFor(form.lever);
  return (
    <div className="mc-screen" role="group" aria-label="Decision settings">
      <b>{title}</b>
      <div>
        {summaries.map((summary, i) => {
          const gap = output.gaps[i]!;
          const { b } = withTrialTarget(summary, metric, cutoff);
          const label = settingLabel(gap, form);
          return (
            <button
              aria-pressed={i === selected}
              key={label}
              onClick={() => select(i)}
            >
              <strong>{label}</strong>
              <span>
                {cutoff !== undefined && b.count
                  ? b.hits + "/" + b.count + " met target"
                  : "—"}
              </span>
              <span>
                Median{" "}
                {b.p50 === undefined
                  ? "—"
                  : b.p50.toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    }) +
                    (metrics[metric].unit === "%" ? "" : " ") +
                    metrics[metric].unit}
              </span>
            </button>
          );
        })}
      </div>
      <details
        className="mc-tradeoffs"
        onToggle={(e) => expand(e.currentTarget.open)}
      >
        <summary>Compare trade-offs · medians</summary>
        {expanded && (
          <table aria-label="Medians by setting">
            <thead>
              <tr>
                <th scope="col">Setting</th>
                <th scope="col">OTIF</th>
                <th scope="col">Released m²</th>
                <th scope="col">Expired lots</th>
                <th scope="col">Peak slots</th>
              </tr>
            </thead>
            <tbody>
              {medians.map((cells, row) => {
                const index = row - 1;
                const choice = output.gaps[index];
                return (
                  <tr
                    key={index}
                    aria-current={index === selected || undefined}
                  >
                    <th scope="row">
                      {choice ? settingLabel(choice, form) : "Baseline"}
                    </th>
                    {cells.map((value, i) => (
                      <td key={i}>{value}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p>
          Each column shows its own median across trials. These values can come
          from different runs.
        </p>
      </details>
    </div>
  );
}

function duration(seconds: number) {
  if (seconds < 60) return Math.ceil(seconds) + " s";
  if (seconds < 3600)
    return Math.floor(seconds / 60) + " min " + Math.floor(seconds % 60) + " s";
  return (
    Math.floor(seconds / 3600) +
    " h " +
    Math.floor((seconds % 3600) / 60) +
    " min"
  );
}
function Extend({
  series,
  extend,
  workers,
  setWorkers,
}: Execution & { series: Series; extend: (n: number) => void }) {
  const n = series.snapshot.size;
  const room = trialLimit(series.output.gaps.length) - n;
  const estimate = (series.snapshot.projected ?? n) - n;
  const [value, setValue] = useState(String(Math.min(room, Math.max(30, n))));
  const valid =
    /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= room;
  if (series.request.form.monitor.automatic) {
    if (!canResume(series)) return null;
    return (
      <section className="cv-extend" aria-label="Continue this experiment">
        <strong>Paused before convergence</strong>
        <div className="cv-fields">
          <WorkerChoice {...{ workers, setWorkers }} />
          <button
            className="mc-primary"
            data-resume-run
            onClick={() => extend(0)}
          >
            Resume until convergence <ArrowRight size={15} />
          </button>
        </div>
        <small>
          Keep {n.toLocaleString("en-US")} matched trials per setting. Continue
          with the next seeds and the same criteria.
        </small>
      </section>
    );
  }
  if (!room)
    return (
      <p>
        Trial limit reached. Export the results before starting another study.
      </p>
    );
  return (
    <section className="cv-extend" aria-label="Continue this experiment">
      <strong>Continue this experiment</strong>
      <div className="cv-fields">
        <label>
          Additional trials per setting
          <input
            type="number"
            min={1}
            max={room}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <WorkerChoice {...{ workers, setWorkers }} />
        {estimate > 0 && estimate <= room && (
          <button
            className="mc-light"
            onClick={() => setValue(String(estimate))}
          >
            {series.snapshot.distribution
              ? "Use earliest check"
              : "Use estimate"}{" "}
            · +{estimate.toLocaleString("en-US")}
          </button>
        )}
        <button
          className="mc-primary"
          disabled={!valid}
          onClick={() => extend(Number(value))}
        >
          Add trials <ArrowRight size={15} />
        </button>
      </div>
      <small>
        {valid
          ? "Keep " +
            n.toLocaleString("en-US") +
            " trials and continue to " +
            (n + Number(value)).toLocaleString("en-US") +
            " per setting with the next seeds. Early stopping is off for extensions."
          : "Add 1 to " +
            room.toLocaleString("en-US") +
            " whole trials per setting."}
        {valid &&
          " About " +
            duration((series.elapsed * Number(value)) / series.added) +
            " at the previous speed."}
      </small>
    </section>
  );
}

export function finishLabel(series: Series) {
  const { monitor } = series.request.form;
  switch (series.reason) {
    case "precision":
      if (monitor.automatic) return "Convergence reached";
      return monitor.mode === "distribution"
        ? "Distribution stability reached"
        : "Precision checkpoint reached";
    case "safety":
      return "Browser safety limit reached · Not converged. Review the input coverage and accuracy settings.";
    case "missing":
      return "Stopped with missing readings · Not converged. Check the model and tracked outcomes.";
    case "manual":
      if (!monitor.automatic) return "Finished early by request";
      return canResume(series)
        ? "Paused by request · Not converged"
        : "Stopped · Not converged. Missing readings prevent resuming this run.";
    case "limit":
      return "Run complete";
  }
}

function Report({
  workers,
  setWorkers,
  extend,
  series,
  remember,
  edit,
}: Execution & {
  extend: (n: number) => void;
  series: Series;
  remember: (series: Series) => void;
  edit: () => void;
}) {
  const {
    request: { form },
    output,
    metric,
    target,
    selected,
  } = series;
  const select = (index: number) => remember({ ...series, selected: index });
  const analysis = useRef<HTMLDetailsElement>(null);
  const inspector = useRef<HTMLDetailsElement>(null);
  const onMetric = (next: MetricKey) =>
    remember({
      ...series,
      metric: next,
      target: startingTarget(output.rows[selected], next),
    });
  const { inputs } = form;
  return (
    <>
      <div className="mc-buttons">
        <b>
          {form.name} · {series.snapshot.size} trials per setting · Seed{" "}
          {form.seed}
        </b>
        <button className="mc-light" onClick={() => reveal(analysis)}>
          View sensitivity
        </button>
        <button className="mc-light" onClick={() => reveal(inspector)}>
          Replay a run
        </button>
        <button className="mc-light" onClick={edit}>
          <SlidersHorizontal size={15} /> Edit settings
        </button>
        <button className="mc-light" onClick={() => exportRows(series)}>
          <Download size={15} /> Export trials CSV
        </button>
      </div>
      <p>
        {hasRanges(form) ? (
          <>
            Example delay 0–{inputs.receiptDelayHours} h · Lab ±
            {inputs.labPercent}% · Changeovers ±{inputs.changeoverPercent}%
          </>
        ) : (
          <>
            Model inputs ·{" "}
            {Object.values(form.choices).filter((v) => v !== "fixed").length}{" "}
            overrides ·{" "}
            {Object.values(form.choices).filter((v) => v === "fixed").length}{" "}
            held fixed
          </>
        )}{" "}
        · Built-in process draws {inputs.processDraws ? "on" : "off"}
      </p>
      <p className="cv-finish">
        {finishLabel(series)} · {series.added} trials per setting in{" "}
        {duration(series.elapsed)} · {series.workers}{" "}
        {series.workers === 1 ? "worker" : "workers"}
        {!form.monitor.automatic &&
          series.planned !== series.snapshot.size &&
          " · Original limit " + series.planned}
      </p>
      <DiagnosticPanel
        series={series}
        onSelect={select}
        key={selected + "-" + series.snapshot.size}
      />
      <Convergence
        {...{ form, output, selected, select }}
        snapshot={series.snapshot}
        live={false}
      />
      <Extend
        key={series.snapshot.size}
        {...{ series, workers, setWorkers, extend }}
      />
      {form.monitor.mode === "distribution" && !form.goals.length && (
        <p>
          The editable target below starts at the median of the baseline when
          available. It lets you explore hit rates without changing convergence.
        </p>
      )}
      <MonteCarloResults
        rows={output.rows[selected]}
        identical={output.identical[selected]}
        metric={metric}
        target={target}
        onMetric={onMetric}
        onTarget={(value) => remember({ ...series, target: value })}
      >
        <Screening {...{ output, form, metric, target, selected, select }} />
        <GoalResults goals={form.goals} rows={output.rows[selected]} />
      </MonteCarloResults>
      <TrialAnalysis
        {...{ series, workers, analysis, inspector, onMetric }}
        onSelect={select}
      />
      <Tradeoffs {...{ output, form, metric, selected }} />
    </>
  );
}

export type ExperimentView = {
  series?: Series;
  draft?: MonteForm;
  pending?: MonteForm;
};
export function MonteCarlo({
  input,
  period,
  view,
  keep,
  openSource,
  load,
  readiness,
  onRunning,
}: HorizonRequest & {
  view: ExperimentView;
  keep: (value: ExperimentView) => void;
  openSource?: (v: Variable) => void;
  load?: (req: MonteRequest) => void;
  readiness?: RunReadiness;
  onRunning?: (active: boolean) => void;
}) {
  const saved = view.series;
  const initial = useMemo(
    () => createExperiment(input, period.weeks),
    [input, period.weeks],
  );
  const raw =
    view.draft ??
    (saved && !sameModel(saved.request, { input, period })
      ? view.pending
      : undefined) ??
    saved?.request.form ??
    initial;
  const form = useMemo(
    () =>
      hasRanges(raw) && !hasRanges(initial)
        ? { ...raw, inputs: { ...raw.inputs, ...fixedRanges } }
        : raw,
    [raw, initial],
  );
  // A file or a manual comparison can use the same staffing decision. A
  // baseline with no staffed Lab work cannot establish a personnel effect.
  const requiresLab = needsLab(form);
  const blocked = useMemo(() => {
    if (readiness || !requiresLab) return readiness?.blocked;
    try {
      const plan = {
        ...input.variant.plan,
        orders: comparisonOrders(input).orders,
      };
      const check = assessReadiness(
        {
          ...input.variant,
          plan,
          period: {
            weeks: period.weeks,
            week: 1,
            demand: period.repeat
              ? "repeat"
              : period.backlog
                ? "pool"
                : "carry",
          },
        },
        "lab",
        undefined,
        period,
      );
      return (
        check.checks.find((c) => c.level === "blocked")?.detail ??
        capacityIssue(form, input.variant)
      );
    } catch {
      return "Check the linked Lab work under Simulate → Experiments.";
    }
  }, [readiness, requiresLab, input, period, form]);
  const editing = !!view.draft;
  const [error, warn] = useState("");
  const [workers, setWorkers] = useState(0);
  const [job, progress] = useState<LiveRun>();
  const [active, setActive] = useState(0);
  const selectedRef = useRef(0);
  function select(index: number) {
    selectedRef.current = index;
    setActive(index);
  }
  const worker = useRef<ReturnType<typeof launchSeries> | null>(null);
  const request = { input, period, form };
  const previous =
    saved && sameModel(saved.request, request) ? saved : undefined;
  const running = job && sameModel(job.request, request) ? job : undefined;
  const stop = useCallback(() => {
    if (worker.current) onRunning?.(false);
    worker.current?.cancel();
    worker.current = null;
    progress(undefined);
  }, [onRunning]);
  useLayoutEffect(() => stop, [input, period, stop]);
  function start(additional?: number) {
    if (blocked) {
      warn(blocked);
      return;
    }
    stop();
    warn("");
    // A paused automatic run resumes with no additional fixed trial budget.
    const prior = additional === undefined ? undefined : previous;
    select(prior?.selected ?? 0);
    function fail(message: string) {
      stop();
      warn(message);
    }
    try {
      onRunning?.(true);
      worker.current = launchSeries(
        prior ?? request,
        additional ?? 0,
        workers,
        {
          fail,
          update: progress,
          finish: (result) => {
            stop();
            keep({
              series: {
                ...result,
                selected: selectedRef.current,
                metric:
                  prior?.metric ?? form.goals[0]?.metric ?? form.monitor.metric,
                target:
                  prior?.target ??
                  form.goals[0]?.target ??
                  (form.monitor.mode === "distribution"
                    ? startingTarget(
                        result.output.rows[selectedRef.current],
                        form.monitor.metric,
                      )
                    : form.monitor.target),
              },
              pending: prior ? view.pending : undefined,
            });
          },
        },
      );
    } catch (e) {
      onRunning?.(false);
      fail(e instanceof Error ? e.message : "Check the experiment settings.");
    }
  }
  const settings = running?.output.gaps.length ?? 1;
  const automatic = running?.request.form.monitor.automatic;
  return (
    <section className="mc-panel" aria-label="Monte Carlo">
      {!running && <ExperimentFiles request={request} load={load} />}
      {error && <p role="alert">{error}</p>}
      {running ? (
        <>
          <div className="mc-running">
            <div role="status">
              {form.name} · Trial {running.trial}
              {automatic ? " · Until convergence" : " of " + running.planned} ·
              Seed {running.seed}
              {settings > 1 &&
                " · Setting " + running.setting + " of " + settings}
              {!automatic &&
                " · " +
                  Math.floor(
                    (100 * running.completedPairs) /
                      (running.planned * settings),
                  ) +
                  "%"}
              {!automatic && running.remaining !== undefined
                ? " · About " + duration(running.remaining) + " left"
                : ""}
            </div>
            {!automatic && (
              <progress
                aria-label="Completed trials"
                value={running.completedPairs / settings}
                max={running.planned}
              />
            )}
            <button
              className="mc-primary"
              disabled={running.snapshot.size < 2 || !running.added}
              onClick={() => worker.current?.keep()}
            >
              {automatic ? "Pause & keep results" : "Finish & keep results"}
            </button>
            <button
              className="mc-light"
              onClick={() => {
                stop();
                warn("Stopped. Incomplete trials were discarded.");
              }}
            >
              <Square size={15} /> Stop
            </button>
            <small>
              {running.workers
                ? running.workers +
                  (running.workers === 1 ? " worker" : " workers")
                : "Starting workers"}{" "}
              ·{" "}
              {running.added
                ? (running.added / running.elapsed).toLocaleString("en-US", {
                    maximumFractionDigits: 2,
                  }) + " trials/s per setting"
                : "Preparing plans"}{" "}
              · Only complete trials in seed order enter the analysis.{" "}
              {automatic &&
                "Browser safety limit " +
                  running.planned.toLocaleString("en-US") +
                  " trials per setting. "}
              Keep this view open. Leaving it or pressing Stop discards the
              current run.
            </small>
          </div>
          <Convergence
            live
            form={running.request.form}
            snapshot={running.snapshot}
            output={running.output}
            selected={active}
            select={select}
          />
        </>
      ) : previous && !editing ? (
        <>
          {view.pending &&
            JSON.stringify(view.pending) !==
              JSON.stringify(previous.request.form) && (
              <p role="status">
                Showing the last completed run. Edit settings to resume your
                draft.
              </p>
            )}
          <Report
            series={previous}
            workers={workers}
            setWorkers={setWorkers}
            extend={start}
            remember={(series) => keep({ series, pending: view.pending })}
            edit={() => keep({ series: saved, draft: view.pending ?? form })}
          />
        </>
      ) : (
        <>
          {saved && !previous && (
            <p role="status">
              The plan, baseline or period changed. Run again to update the
              results.
            </p>
          )}
          <Setup
            action={readiness?.action}
            example={readiness?.example}
            blocked={blocked}
            {...request}
            openSource={openSource}
            update={(patch) => {
              warn("");
              keep({ series: saved, draft: { ...form, ...patch } });
            }}
            workers={workers}
            setWorkers={setWorkers}
            start={() => start()}
            back={
              previous
                ? () => {
                    keep({ series: previous, pending: form });
                    warn("");
                  }
                : undefined
            }
          />
        </>
      )}
    </section>
  );
}
