import { useEffect, useMemo, useRef, useState } from "react";
import { ChartNoAxesColumn, CirclePlay, Square } from "lucide-react";
import { metrics, type MetricKey } from "./monte-carlo-stats";
import { amount } from "./monte-carlo-results";
import type { Series } from "./monte-carlo-panel";
import {
  sensitivitySources,
  startSensitivity,
  type SensitivityResult,
  type SensitivitySource,
} from "./sensitivity";
import {
  reveal,
  AnalysisFields,
  RunInspector,
  type InvestigationTarget,
  type FocusRun,
} from "./trial-replay";
import "./trial-analysis.css";

const format = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const percent = (n: number) =>
  (n > 0 && n < 0.0001 ? "<0.01" : format(100 * n)) + "%";

function Effects({
  sources,
  results,
  metric,
  n,
  replay,
}: {
  sources: SensitivitySource[];
  results: SensitivityResult[];
  metric: MetricKey;
  n: number;
  replay: (focus: FocusRun) => void;
}) {
  const { unit, label } = metrics[metric];
  const byId = new Map(sources.map((s) => [s.id, s]));
  const ranked = results
    .map((r) => ({ input: byId.get(r.id)!, ...r.metrics[metric] }))
    .sort(
      (a, b) =>
        (b.total ?? -1) - (a.total ?? -1) || (b.rms ?? 0) - (a.rms ?? 0),
    );
  const ceiling = Math.max(1, ...ranked.map((e) => e.total ?? 0));
  return (
    <section className="sa-results" aria-label="Sensitivity results">
      <strong>{label} · Total effects</strong>
      <p role="status">
        {format(n)} paired trials per source.{" "}
        {n < 30
          ? "Small sample. Use these estimates for exploration only. "
          : ""}
        Higher percentages indicate a stronger influence on the spread of this
        measure. Switch measures without repeating the analysis.
      </p>
      <ol>
        {ranked.map(({ input, count, changed, rms, total, se, peak }) => {
          const comparison = peak
            ? amount(peak.before, unit) + " → " + amount(peak.after, unit)
            : "";
          return (
            <li key={input.id}>
              <div className="sa-name">
                <b>{input.label}</b>
                <small>{input.source}</small>
              </div>
              <div className="sa-effect">
                {total !== undefined ? (
                  <>
                    <div className="sa-meter" aria-hidden="true">
                      <i style={{ width: (100 * total) / ceiling + "%" }} />
                    </div>
                    <strong>{percent(total)}</strong>
                  </>
                ) : (
                  <strong>
                    {count < n ? "Incomplete readings" : "No observed spread"}
                  </strong>
                )}
                <small>
                  {se !== undefined
                    ? "Std. error " + format(100 * se) + " pp"
                    : total === undefined
                      ? "Index unavailable"
                      : "Std. error unavailable"}
                </small>
              </div>
              <div>
                <b>{amount(rms, unit === "%" ? "pp" : unit)}</b> RMS change
                <small>
                  {format(changed)} changed · {format(count)} valid pairs
                </small>
              </div>
              {peak ? (
                <div>
                  <button
                    className="mc-link"
                    onClick={() =>
                      replay({
                        index: peak.index,
                        note:
                          input.label +
                          " · Largest change in " +
                          label +
                          " when redrawn, " +
                          comparison +
                          ". The replay shows the original trial.",
                      })
                    }
                  >
                    <CirclePlay size={16} /> Replay run {peak.index + 1}
                  </button>
                  <small>Largest change · {comparison}</small>
                </div>
              ) : (
                <small>
                  {count ? "No observed change" : "No matched readings"}
                </small>
              )}
            </li>
          );
        })}
      </ol>
      <p>
        Interactions count towards each source involved. The percentages may add
        up to more than 100%. Individual estimates can also exceed 100% in a
        finite sample.
      </p>
      <details>
        <summary>How to read these estimates</summary>
        <p>
          For each source we repeat the same trials with only that source
          redrawn. The Jansen total effect divides the mean squared change by
          twice the original sample variance. It assumes independent input
          streams. An inactive source can have zero observed effect.
        </p>
        <p>
          RMS is the root mean square change in the measure, using complete
          pairs. A missing reading or a constant original measure prevents a
          variance estimate. With at least 30 pairs, a leave-one-pair-out
          estimate of the standard error is shown where available. This
          exploratory analysis has its own sample size, separate from the live
          stopping rule.
        </p>
      </details>
    </section>
  );
}

type AnalysisProps = {
  series: Series;
  workers: number;
  analysis: InvestigationTarget;
  inspector: InvestigationTarget;
  onMetric: (key: MetricKey) => void;
  onSelect: (index: number) => void;
};

type Estimates = { n: number; results: SensitivityResult[] };

// Keep completed estimates while browsing other settings in this report.
// Only compact summaries survive a switch. Never retain the event histories.
export function TrialAnalysis(props: AnalysisProps) {
  const [cache, save] = useState<Record<number, Estimates>>({});
  const index = props.series.selected;
  return (
    <SettingAnalysis
      key={index}
      {...props}
      report={cache[index]}
      show={(value) => save((prev) => ({ ...prev, [index]: value }))}
    />
  );
}

function SettingAnalysis({
  series,
  workers,
  analysis,
  inspector,
  onMetric,
  onSelect,
  report,
  show,
}: AnalysisProps & { report?: Estimates; show: (value: Estimates) => void }) {
  const { metric, request, selected, output } = series;
  const setting = output.gaps[selected];
  const rows = output.rows[selected];
  const sources = useMemo(() => sensitivitySources(request), [request]);
  const [ids, setIds] = useState(
    () =>
      report?.results.map((r) => r.id) ?? sources.slice(0, 6).map((s) => s.id),
  );
  const [sample, changeSample] = useState(
    String(report?.n ?? Math.min(rows.length, 100)),
  );
  const [busy, progress] = useState<number>();
  const [error, warn] = useState("");
  const [focus, choose] = useState<{ at: FocusRun; id: number }>();
  const stop = useRef<() => void>(null);
  useEffect(
    () => () => {
      stop.current?.();
    },
    [],
  );
  const count = Number(sample);
  const valid = /^\d+$/.test(sample) && count >= 2 && count <= rows.length;
  const running = busy !== undefined;
  const total = count * ids.length;
  const dirty =
    report &&
    (report.n !== count ||
      report.results.length !== ids.length ||
      report.results.some((r) => !ids.includes(r.id)));
  function start() {
    if (!valid || !ids.length || running) return;
    warn("");
    progress(0);
    stop.current = startSensitivity(
      request,
      setting,
      rows,
      count,
      ids,
      {
        progress: (done) => progress(done),
        done: (results) => {
          show({ n: count, results });
          progress(undefined);
        },
        fail: (message) => {
          warn(message);
          progress(undefined);
        },
      },
      workers,
    );
  }
  function replay(at: FocusRun) {
    choose((prev) => ({ at, id: (prev?.id ?? 0) + 1 }));
    requestAnimationFrame(() => reveal(inspector));
  }
  return (
    <div className="tr-analysis">
      <details className="tr-card sa-card" ref={analysis}>
        <summary>
          Sensitivity analysis
          {running && " · " + format(busy) + " of " + format(total)}
        </summary>
        <p>
          Which inputs drive variation? Redraw one source at a time for the
          selected setting. Keep this setting open while calculating.
        </p>
        <div className="cv-fields">
          <AnalysisFields
            {...{ series, onMetric, running }}
            onSelect={(index) => {
              onSelect(index);
              requestAnimationFrame(() => reveal(analysis));
            }}
          />
          {!!sources.length && (
            <label>
              Trials per source
              <input
                type="number"
                inputMode="numeric"
                min={2}
                max={rows.length}
                value={sample}
                disabled={running}
                aria-invalid={!valid}
                onChange={(e) => changeSample(e.target.value)}
              />
            </label>
          )}
        </div>
        {!sources.length ? (
          <p role="status">
            No variable inputs in this setting. Enable a distribution or a
            process with random outcomes in the experiment.
          </p>
        ) : (
          <>
            <fieldset disabled={running} className="sa-choices">
              <legend>
                Sources · {ids.length} of {sources.length}
              </legend>
              {sources.length > 3 && (
                <div className="mc-buttons">
                  <button
                    type="button"
                    className="mc-link"
                    onClick={() => setIds(sources.map((s) => s.id))}
                  >
                    Select all sources
                  </button>
                  <button
                    type="button"
                    className="mc-link"
                    onClick={() => setIds([])}
                  >
                    Clear sources
                  </button>
                </div>
              )}
              <div className="sa-list">
                {sources.map(({ id, label, source }) => (
                  <label key={id}>
                    <input
                      type="checkbox"
                      checked={ids.includes(id)}
                      onChange={(e) =>
                        setIds(
                          e.target.checked
                            ? [...ids, id]
                            : ids.filter((k) => k !== id),
                        )
                      }
                    />
                    <span>
                      {label}
                      <small>{source}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {!valid && (
              <p role="alert">
                Choose 2 to {format(rows.length)} whole trials per source.
              </p>
            )}
            {running ? (
              <div className="mc-running">
                <b role="status">
                  {format(busy)} of {format(total)} redraws
                </b>
                <progress
                  aria-label="Sensitivity progress"
                  max={total}
                  value={busy}
                />
                <button
                  className="mc-light"
                  onClick={() => {
                    stop.current?.();
                    progress(undefined);
                    warn(
                      "Sensitivity stopped. Partial redraws were discarded.",
                    );
                  }}
                >
                  <Square size={14} /> Stop analysis
                </button>
              </div>
            ) : (
              <div className="mc-buttons">
                <button
                  className="mc-primary"
                  disabled={!valid || !ids.length}
                  onClick={start}
                >
                  <ChartNoAxesColumn size={17} /> Run sensitivity
                </button>
                <span>
                  {!ids.length
                    ? "Select at least one source."
                    : valid
                      ? "First " +
                        format(count) +
                        " of " +
                        format(rows.length) +
                        " trials · " +
                        format(total) +
                        " extra simulations" +
                        (total >= 1000 ? ". Large studies may take hours." : "")
                      : ""}
                </span>
              </div>
            )}
            {error && <p role="alert">{error}</p>}
            {dirty && (
              <p>
                Inputs changed. Run sensitivity again to update the estimates.
              </p>
            )}
            {!dirty && report && !running && (
              <Effects
                sources={sources}
                n={report.n}
                results={report.results}
                metric={metric}
                replay={replay}
              />
            )}
          </>
        )}
      </details>
      <RunInspector
        key={focus?.id ?? 0}
        series={series}
        panel={inspector}
        focus={focus?.at}
        onMetric={onMetric}
        running={running}
        onSelect={(index) => {
          onSelect(index);
          requestAnimationFrame(() => reveal(inspector));
        }}
      />
    </div>
  );
}
