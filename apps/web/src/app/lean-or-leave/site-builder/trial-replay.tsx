import { useEffect, useMemo, useState, type RefObject } from "react";
import { BadgeCheck, CirclePlay, X } from "lucide-react";
import { settingLabel } from "./experiment-design";
import { hasRanges } from "./experiment-file";
import type { TrialPair } from "./monte-carlo-engine";
import type { Series } from "./monte-carlo-panel";
import { amount } from "./monte-carlo-results";
import { metrics, type MetricKey } from "./monte-carlo-stats";
import { OrderImpact } from "./order-impact";
import { TrialDraws } from "./trial-draws-panel";
import { TrialPlayback } from "./trial-playback";
import type { ReplayTask, ReplayReply } from "./trial-replay.worker";
import { MAX_PROCESS_SEED } from "./week-model";

export type InvestigationTarget = RefObject<HTMLDetailsElement | null>;
export function reveal(target: InvestigationTarget) {
  const panel = target.current;
  if (!panel) return;
  panel.open = true;
  panel.querySelector("summary")?.focus({ preventScroll: true });
  panel.scrollIntoView({ block: "start" });
}

export function ReconstructedTrial({
  task,
  close,
}: {
  task: ReplayTask;
  close: () => void;
}) {
  const [reply, show] = useState<ReplayReply>();
  useEffect(() => {
    let worker: Worker | undefined;
    let active = true;
    const finish = (result: ReplayReply) => {
      if (active) show(result);
      active = false;
      worker?.terminate();
    };
    const fail = () =>
      finish({
        error: "Could not load this replay. Close the replay and try again.",
      });
    try {
      worker = new Worker(
        new URL("./trial-replay.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = (e: MessageEvent<ReplayReply>) => finish(e.data);
      worker.onerror = worker.onmessageerror = (e: Event) => {
        e.preventDefault();
        fail();
      };
      worker.postMessage(task);
    } catch {
      fail();
    }
    return () => {
      active = false;
      worker?.terminate();
    };
  }, [task]);
  const { request, pair, index } = task;
  const replay = reply && "replay" in reply ? reply.replay : undefined;
  return (
    <section className="tr-detail" aria-label="Run replay">
      <div className="mc-buttons">
        <b role="status">
          {replay ? (
            <>
              <BadgeCheck size={18} /> Verified replay · Run {index + 1} · Seed{" "}
              {pair.seed}
            </>
          ) : reply ? (
            "Replay unavailable"
          ) : (
            "Reconstructing run " + (index + 1) + "…"
          )}
        </b>
        <button className="mc-light" onClick={close}>
          <X size={15} />
          {reply ? "Close replay" : "Cancel replay"}
        </button>
      </div>
      {reply && "error" in reply && <p role="alert">{reply.error}</p>}
      {replay && (
        <>
          <p>
            All recorded measures match. The production plan and experiment stay
            unchanged.
          </p>
          <OrderImpact replay={replay} focus={pair.evidence?.example?.lot} />
          <TrialDraws {...{ request, replay, pair }} />
          <details className="tr-compare">
            <summary>Compare all measures</summary>
            <div>
              <table aria-label="Replayed measures">
                <thead>
                  <tr>
                    <th>Measure</th>
                    <th>Baseline</th>
                    <th>Variant</th>
                    <th>Change</th>
                  </tr>
                </thead>
                <tbody>
                  {(Object.keys(metrics) as MetricKey[]).map((k) => {
                    const x = pair.a[k],
                      y = pair.b[k];
                    const { label, unit } = metrics[k];
                    return (
                      <tr key={k}>
                        <th scope="row">{label}</th>
                        <td>{amount(x, unit)}</td>
                        <td>{amount(y, unit)}</td>
                        <td>
                          {amount(
                            x === undefined || y === undefined
                              ? undefined
                              : y - x,
                            unit,
                            true,
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
          <TrialPlayback replay={replay} />
        </>
      )}
    </section>
  );
}

export type FocusRun = { index: number; note: string };
export function AnalysisFields({
  series: {
    selected,
    metric,
    output,
    request: { form },
  },
  onSelect,
  onMetric,
  replay = false,
  running = false,
}: {
  series: Series;
  onSelect: (index: number) => void;
  onMetric: (key: MetricKey) => void;
  replay?: boolean;
  running?: boolean;
}) {
  return (
    <>
      {output.gaps.length > 1 ? (
        <label>
          Decision setting
          <select
            aria-label={replay ? "Replay setting" : "Decision setting"}
            disabled={running}
            value={selected}
            onChange={(e) => onSelect(Number(e.target.value))}
          >
            {output.gaps.map((gap, i) => (
              <option key={i} value={i}>
                {settingLabel(gap, form)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <b>{settingLabel(output.gaps[selected], form)}</b>
      )}
      <label>
        Measure
        <select
          aria-label={replay ? "Replay measure" : "Sensitivity measure"}
          value={metric}
          onChange={(e) => onMetric(e.target.value as MetricKey)}
        >
          {(Object.keys(metrics) as MetricKey[]).map((k) => (
            <option key={k} value={k}>
              {metrics[k].label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export function RunInspector({
  series,
  panel,
  focus,
  onMetric,
  onSelect,
  running,
}: {
  series: Series;
  panel: InvestigationTarget;
  focus?: FocusRun;
  onSelect: (index: number) => void;
  onMetric: (key: MetricKey) => void;
  running: boolean;
}) {
  const { request, selected, metric, output } = series;
  const { form } = request;
  const rows = output.rows[selected];
  const identical = output.identical[selected];
  const [selection, select] = useState(focus ? "number" : "worst");
  const [entry, enter] = useState(String((focus?.index ?? 0) + 1));
  const [task, setTask] = useState<ReplayTask | undefined>(() =>
    focus
      ? { request, selected, index: focus.index, pair: rows[focus.index] }
      : undefined,
  );
  const { label, unit, lower } = metrics[metric];
  const range = useMemo(() => {
    const x = rows
      .map(({ b }) => b[metric])
      .filter((v): v is number => v !== undefined && Number.isFinite(v))
      .sort((a, b) => a - b);
    return {
      count: x.length,
      min: x[0],
      max: x.at(-1),
      p50: x[Math.ceil(x.length / 2) - 1],
    };
  }, [rows, metric]);
  const ranks = {
    worst: lower ? range.max : range.min,
    median: range.p50,
    best: lower ? range.min : range.max,
  };
  const named = range.count > 0 && Object.hasOwn(ranks, selection);
  const bySeed = selection === "seed";
  const direct = rows.length > 200;
  const index =
    task?.index ??
    (named
      ? rows.findIndex(
          ({ b }) => b[metric] === ranks[selection as keyof typeof ranks],
        )
      : !/^\d+$/.test(entry)
        ? -1
        : bySeed
          ? Number(entry) >= 1 && Number(entry) <= MAX_PROCESS_SEED
            ? (Number(entry) - Number(form.seed) + MAX_PROCESS_SEED) %
              MAX_PROCESS_SEED
            : -1
          : Number(entry) - 1);
  const row: TrialPair | undefined = rows[index];
  const mode = bySeed
    ? selection
    : named && !task
      ? selection
      : direct
        ? "number"
        : String(index);
  const close = () => setTask(undefined);
  return (
    <details
      className="tr-card tr-inspector"
      ref={panel}
      open={focus ? true : undefined}
      onToggle={(e) => {
        if (!e.currentTarget.open) close();
      }}
    >
      <summary>Inspect individual runs</summary>
      <p>
        {settingLabel(output.gaps[selected], form)} · {label}. Replay the
        original week or period for this seed.
      </p>
      <div className="cv-fields">
        <AnalysisFields {...{ series, onMetric, onSelect, running }} replay />
        <label>
          Show run
          <select
            value={mode}
            onChange={(e) => {
              close();
              const next = e.target.value;
              select(next);
              enter(
                next === "seed"
                  ? String(row?.seed ?? form.seed)
                  : next === "number"
                    ? String(row ? index + 1 : 1)
                    : /^\d+$/.test(next)
                      ? String(Number(next) + 1)
                      : "1",
              );
            }}
          >
            {range.count > 0 && (
              <optgroup label={identical ? "Plan" : "Variant"}>
                <option value="worst">Worst outcome</option>
                <option value="median">Median outcome</option>
                <option value="best">Best outcome</option>
              </optgroup>
            )}
            <option value="seed">Find by seed</option>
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
        {(bySeed || direct) && (
          <label>
            {bySeed ? "Recorded seed" : "Run number (1–" + rows.length + ")"}
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={bySeed ? MAX_PROCESS_SEED : rows.length}
              value={bySeed ? entry : named || task ? String(index + 1) : entry}
              aria-invalid={!row}
              onChange={(e) => {
                close();
                select(bySeed ? "seed" : "number");
                enter(e.target.value);
              }}
            />
          </label>
        )}
        {!task && (
          <button
            className="mc-primary"
            disabled={!row}
            onClick={() => setTask({ request, selected, index, pair: row })}
          >
            <CirclePlay size={16} /> Replay run
          </button>
        )}
      </div>
      {!row ? (
        <p role="alert">
          {bySeed
            ? "This seed is outside the completed series."
            : "Enter a whole run number from 1 to " + rows.length + "."}
        </p>
      ) : (
        <dl className="tr-stats">
          <div>
            <dt>Run {index + 1}</dt>
            <dd>Seed {row.seed}</dd>
          </div>
          {!identical && (
            <div>
              <dt>Baseline</dt>
              <dd>{amount(row.a[metric], unit)}</dd>
            </div>
          )}
          <div>
            <dt>{identical ? "Plan" : "Variant"}</dt>
            <dd>{amount(row.b[metric], unit)}</dd>
          </div>
          {hasRanges(form) && (
            <>
              <div>
                <dt>Extra delay</dt>
                <dd>{amount(row.draw.receiptDelayHours, "h", true)}</dd>
              </div>
              <div>
                <dt>Lab time</dt>
                <dd>{amount(row.draw.labPercent, "%")}</dd>
              </div>
              <div>
                <dt>Changeover time</dt>
                <dd>{amount(row.draw.changeoverPercent, "%")}</dd>
              </div>
            </>
          )}
        </dl>
      )}
      {focus && task && index === focus.index && <p>{focus.note}</p>}
      {task && <ReconstructedTrial task={task} close={close} />}
    </details>
  );
}
