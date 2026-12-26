import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Download,
  Square,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import type { HorizonRequest } from "./horizon";
import { defaultMonteCarloInputs } from "./monte-carlo-inputs";
import {
  gapLabels,
  initialForm,
  parseForm,
  trialCsv,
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
import "./monte-carlo.css";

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
}: {
  form: MonteForm;
  update: (patch: Partial<MonteForm>) => void;
}) {
  const { inputs } = form;
  return (
    <details className="mc-ranges">
      <summary>Uncertainty &amp; seed</summary>
      <p>
        Each trial draws one value per source for the whole period. Small
        deviations are more likely. Use zero to hold a source fixed.
      </p>
      <div className="mc-fields">
        {rangeFields.map(([key, label, unit, max]) => (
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
                update({ inputs: { ...inputs, [key]: e.target.valueAsNumber } })
              }
            />
          </label>
        ))}
        <label>
          Starting seed
          <input
            type="number"
            min={1}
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
        Sample linked process times and outcomes
      </label>
      <p>
        Triangular ranges peak at zero. Delay applies to scheduled receipts,
        capped at 8,760 h total. Lab and setup changes scale the model’s times.
        Linked checks use their own distributions. Matching checks share the
        baseline’s random draws while sampling is on. Use the same seed and plan
        to repeat the series.
      </p>
      <button
        className="mc-link"
        onClick={() =>
          update({ seed: initialForm(1).seed, inputs: defaultMonteCarloInputs })
        }
      >
        <RotateCcw size={14} /> Restore example ranges and seed
      </button>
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
}: MonteRequest & {
  update: (patch: Partial<MonteForm>) => void;
  start: () => void;
  back?: () => void;
}) {
  const { values, lever, unit, trials, inputs } = form;
  const rules = input.variant.plan.rules;
  const existing = lever !== "current" ? rules?.[lever] : undefined;
  let issue: string | undefined;
  try {
    parseForm(form);
  } catch (e) {
    issue = (e as Error).message;
  }
  const varying =
    inputs.labPercent ||
    inputs.changeoverPercent ||
    inputs.receiptDelayHours ||
    (inputs.processDraws &&
      [input.baseline, input.variant].some((v) =>
        v.plan.orders.some((o) => o.process),
      ));
  return (
    <div className="mc-setup">
      <div className="mc-intro">
        <strong>How often will the plan meet its target?</strong>
        <p>
          Run the same orders under changing conditions. Each alternative faces
          the same draws as the baseline.
        </p>
      </div>
      <div className="mc-main">
        <label>
          What to test
          <select
            value={lever}
            onChange={(e) =>
              update({ lever: e.target.value as MonteForm["lever"] })
            }
          >
            <option value="current">Current plan vs baseline</option>
            {Object.entries(gapLabels).map(([key, title]) => (
              <option key={key} value={key}>
                {title}
                {key !== "cadence" ? " gap" : ""}
              </option>
            ))}
          </select>
        </label>
        {lever !== "current" && (
          <>
            <label>
              Values to test
              <input
                type="text"
                maxLength={70}
                value={values}
                onChange={(e) => update({ values: e.target.value })}
              />
            </label>
            <label>
              Unit
              <select
                value={unit}
                onChange={(e) =>
                  update({ unit: e.target.value as MonteForm["unit"] })
                }
              >
                <option value="days">Days</option>
                <option value="hours">Hours</option>
              </select>
            </label>
          </>
        )}
        <label>
          Trials per setting
          <input
            type="number"
            min={2}
            max={1000}
            value={trials}
            onChange={(e) => update({ trials: e.target.value })}
          />
        </label>
      </div>
      {lever !== "current" && (
        <p>
          Enter up to six comma-separated values.{" "}
          {existing
            ? "Current setting · " +
              existing.value +
              " " +
              (existing.value === 1
                ? existing.unit.slice(0, -1)
                : existing.unit) +
              "."
            : "Testing an interval enables planned starts even at zero. Other gaps start at zero."}{" "}
          {lever === "cadence"
            ? "Spacing applies between orders on each machine."
            : "Each day adds 24 h after planned release. A planning week starts on Monday. Product overrides still take priority."}{" "}
          Manual starts stay fixed.
        </p>
      )}
      <Assumptions {...{ form, update }} />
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
          Runs in this tab. The saved plan stays unchanged.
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
  const title = gapLabels[form.lever];
  return (
    <div className="mc-screen" role="group" aria-label="Planning intervals">
      <b>{title}</b>
      <div>
        {output.rows.map((rows, i) => {
          const gap = output.gaps[i]!;
          const { b } = summarizeTrials(rows, metric, cutoff);
          const label =
            gap.hours / (form.unit === "days" ? 24 : 1) +
            (form.unit === "days" ? " d" : " h");
          return (
            <button
              aria-pressed={i === selected}
              key={gap.hours}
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
              const hours = output.gaps[index]?.hours;
              return (
                <tr key={index} aria-current={index === selected || undefined}>
                  <th scope="row">
                    {hours === undefined
                      ? "Baseline"
                      : form.unit === "days"
                        ? hours / 24 + " d"
                        : hours + " h"}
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
          {form.trials} trials per setting · Seed {form.seed}
        </b>
        <button className="mc-light" onClick={edit}>
          <SlidersHorizontal size={15} /> Edit settings
        </button>
        <button className="mc-light" onClick={() => exportRows(series)}>
          <Download size={15} /> Export trials CSV
        </button>
      </div>
      <p>
        Extra delay 0–{inputs.receiptDelayHours} h · Lab ±{inputs.labPercent}% ·
        Changeovers ±{inputs.changeoverPercent}% · Process draws{" "}
        {inputs.processDraws ? "on" : "off"}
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
      </MonteCarloResults>
    </>
  );
}

type Job = { request: MonteRequest; completed: number; remaining?: number };

export function MonteCarlo({
  input,
  period,
  saved,
  remember,
}: HorizonRequest & { saved?: Series; remember: (series: Series) => void }) {
  const [form, setForm] = useState(
    () => saved?.request.form ?? initialForm(period.weeks),
  );
  const [editing, edit] = useState(false);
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
            metric: "otif",
            target: startingTarget(data.result.rows[0], "otif"),
          });
          edit(false);
        } else {
          const { completed } = data;
          const remaining = Math.ceil(
            ((performance.now() - started) / 1000 / completed) *
              (Number(form.trials) - completed),
          );
          progress({ request, completed, remaining });
        }
      };
      progress({ request, completed: 0 });
      current.postMessage(request);
    } catch {
      failed(unavailable);
    }
  }
  return (
    <section className="mc-panel" aria-label="Monte Carlo">
      <div className="mc-notice">
        <b>Exploratory</b> Example uncertainty ranges · No calibration against
        plant records
      </div>
      {running ? (
        <div className="mc-running">
          <div role="status">
            Trial {running.completed + 1} of {form.trials}
            {running.remaining !== undefined && running.completed >= 2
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
        <Report series={previous} remember={remember} edit={() => edit(true)} />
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
            update={(patch) => {
              warn("");
              setForm((old) => ({ ...old, ...patch }));
            }}
            start={start}
            back={
              previous
                ? () => {
                    setForm(previous.request.form);
                    warn("");
                    edit(false);
                  }
                : undefined
            }
          />
        </>
      )}
    </section>
  );
}
