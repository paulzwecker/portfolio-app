import { useMemo, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Download,
  Square,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { comparisonOrders, type HorizonRequest } from "./horizon";
import {
  defaultMonteCarloInputs,
  validMonteCarloInputs,
} from "./monte-carlo-inputs";
import {
  parseForm,
  trialCsv,
  trialProgress,
  type MonteForm,
  type MonteMessage,
  type MonteOutput,
  type MonteRequest,
} from "./monte-carlo";
import { MonteCarloResults } from "./monte-carlo-results";
import {
  metrics,
  startingTarget,
  parseTarget,
  summarizeTrials,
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
import "./monte-carlo.css";
import "./experiment.css";

export type Series = {
  request: MonteRequest;
  output: MonteOutput;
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
    period.weeks === other.period.weeks &&
    period.backlog === other.period.backlog &&
    !!period.repeat === !!other.period.repeat
  );
}

function exportRows({ request, output }: Series) {
  const url = URL.createObjectURL(
    new Blob([trialCsv(request, output)], { type: "text/csv;charset=utf-8" }),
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

function Setup({
  input,
  period,
  form,
  update,
  start,
  back,
  openSource,
}: MonteRequest & {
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
      (input.baseline.plan.orders.some((o) => o.process) ||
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
      {issue ? (
        <p role="alert">{issue}</p>
      ) : !varying ? (
        <p role="status">
          No active uncertainty on these orders. The trials will repeat the same
          conditions.
        </p>
      ) : null}
      <div className="mc-buttons">
        <button className="mc-primary" disabled={!!issue} onClick={start}>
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
              {combinations} {combinations === 1 ? "setting" : "settings"} ×{" "}
              {form.trials} trials ·{" "}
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
  if (form.lever === "current") return null;
  const cutoff = parseTarget(metric, target);
  const title = form.extra.length
    ? "Decision combinations"
    : labelFor(form.lever);
  return (
    <div className="mc-screen" role="group" aria-label="Decision settings">
      <b>{title}</b>
      <div>
        {output.rows.map((rows, i) => {
          const gap = output.gaps[i]!;
          const { b } = summarizeTrials(rows, metric, cutoff);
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
      <details className="mc-tradeoffs">
        <summary>Compare trade-offs · medians</summary>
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
            {[-1, ...output.rows.keys()].map((index) => {
              const rows = output.rows[Math.max(0, index)];
              function median(key: MetricKey) {
                const summary = summarizeTrials(rows, key)[
                  index === -1 ? "a" : "b"
                ];
                return summary.p50 === undefined
                  ? "—"
                  : summary.p50.toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    }) + (key === "otif" ? "%" : "");
              }
              const choice = output.gaps[index];
              return (
                <tr key={index} aria-current={index === selected || undefined}>
                  <th scope="row">
                    {choice ? settingLabel(choice, form) : "Baseline"}
                  </th>
                  <td>{median("otif")}</td>
                  <td>{median("area")}</td>
                  <td>{median("loss")}</td>
                  <td>{median("freezerPeak")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>
          Each column shows its own median across trials. These values can come
          from different runs.
        </p>
      </details>
    </div>
  );
}

function Report({
  series,
  remember,
  edit,
}: {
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
  const { inputs } = form;
  return (
    <>
      <div className="mc-buttons">
        <b>
          {form.name} · {form.trials} trials per setting · Seed {form.seed}
        </b>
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
      <MonteCarloResults
        rows={output.rows[selected]}
        identical={output.identical[selected]}
        metric={metric}
        target={target}
        onMetric={(next) =>
          remember({
            ...series,
            metric: next,
            target: startingTarget(output.rows[selected], next),
          })
        }
        onTarget={(value) => remember({ ...series, target: value })}
      >
        <Screening {...{ output, form, metric, target, selected, select }} />
        <GoalResults goals={form.goals} rows={output.rows[selected]} />
      </MonteCarloResults>
    </>
  );
}

type Job = ReturnType<typeof trialProgress> & {
  request: MonteRequest;
  remaining?: number;
};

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
}: HorizonRequest & {
  view: ExperimentView;
  keep: (value: ExperimentView) => void;
  openSource?: (v: Variable) => void;
  load: (req: MonteRequest) => void;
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
  const form =
    hasRanges(raw) && !hasRanges(initial)
      ? { ...raw, inputs: { ...raw.inputs, ...fixedRanges } }
      : raw;
  const editing = !!view.draft;
  function remember(series: Series) {
    keep({ series });
  }
  const [error, warn] = useState("");
  const [job, progress] = useState<Job>();
  const worker = useRef<Worker | null>(null);
  const request = { input, period, form };
  const previous =
    saved && sameModel(saved.request, request) ? saved : undefined;
  const running = job && sameModel(job.request, request) ? job : undefined;
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    progress(undefined);
  }
  useLayoutEffect(() => stop, [input, period]);
  function start() {
    stop();
    warn("");
    const failed = (message: string) => {
      stop();
      warn(message);
    };
    const unavailable =
      "Could not run the simulation in this browser. Check the plan and retry with fewer trials.";
    try {
      const { count, first, gaps } = parseForm(form);
      const current = new Worker(
        new URL("./monte-carlo.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.current = current;
      const started = performance.now();
      current.onerror = current.onmessageerror = () => {
        if (worker.current === current) failed(unavailable);
      };
      current.onmessage = ({ data }: MessageEvent<MonteMessage>) => {
        if (worker.current !== current) return;
        if ("error" in data) {
          failed(data.error);
          return;
        }
        if ("result" in data) {
          stop();
          remember({
            request,
            output: data.result,
            selected: 0,
            metric: form.goals[0]?.metric ?? "otif",
            target:
              form.goals[0]?.target ??
              startingTarget(data.result.rows[0], "otif"),
          });
        } else {
          const state = trialProgress(data.completedPairs, gaps.length, first);
          const remaining =
            data.completedPairs < 2
              ? undefined
              : Math.ceil(
                  ((performance.now() - started) / 1000 / state.completed) *
                    (count - state.completed),
                );
          progress({ request, ...state, remaining });
        }
      };
      progress({ request, ...trialProgress(0, gaps.length, first) });
      current.postMessage(request);
    } catch {
      failed(unavailable);
    }
  }
  return (
    <section className="mc-panel" aria-label="Monte Carlo">
      {!running && <ExperimentFiles request={request} load={load} />}
      {running ? (
        <div className="mc-running">
          <div role="status">
            {form.name} · Trial {running.trial} of {form.trials} · Seed{" "}
            {running.seed}
            {running.settings > 1 && (
              <>
                {" "}
                · Setting {running.setting} of {running.settings}
              </>
            )}{" "}
            · {Math.floor((running.completed / Number(form.trials)) * 100)}%
            {running.remaining !== undefined
              ? " · About " + running.remaining + " s left"
              : ""}
          </div>
          <progress
            aria-label="Completed trials"
            value={running.completed}
            max={Number(form.trials)}
          />
          <button
            className="mc-light"
            onClick={() => {
              stop();
              warn("Stopped. Incomplete trials were discarded.");
            }}
          >
            <Square size={15} /> Stop
          </button>
        </div>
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
          {error && <p role="alert">{error}</p>}
          <Setup
            {...request}
            openSource={openSource}
            update={(patch) => {
              warn("");
              keep({ series: saved, draft: { ...form, ...patch } });
            }}
            start={start}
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
