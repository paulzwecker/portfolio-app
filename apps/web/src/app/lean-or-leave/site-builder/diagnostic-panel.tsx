import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CirclePlay, Sparkles } from "lucide-react";
import { SimulationContext } from "./simulation-context";
import { settingLabel } from "./experiment-design";
import {
  diagnose,
  fmt,
  signed,
  outcomes,
  campaignRequest,
  type Diagnosis,
} from "./diagnostic-report";
import type { Series } from "./monte-carlo-panel";
import { launchSeries } from "./monte-carlo-run";
import { ReconstructedTrial } from "./trial-replay";
import type { ReplayTask } from "./trial-replay.worker";
import "./diagnostic-panel.css";

function CampaignCheck({
  series,
  report,
  machine,
  cap,
}: {
  series: Series;
  report: Diagnosis;
  machine: string;
  cap: number;
}) {
  const [limit, edit] = useState(cap === 2 ? 1 : 2);
  const [progress, track] = useState<number>();
  const [answer, complete] = useState<ReturnType<typeof outcomes>>();
  const [error, warn] = useState("");
  const job = useRef<ReturnType<typeof launchSeries> | undefined>(undefined);
  useLayoutEffect(
    () => () => {
      job.current?.cancel();
    },
    [],
  );
  const running = progress !== undefined;
  const base = report.result;
  function start() {
    warn("");
    complete(undefined);
    track(0);
    try {
      job.current = launchSeries(
        campaignRequest(series, machine, limit),
        0,
        0,
        {
          update: (live) => track(live.snapshot.size),
          finish: ({ output }) => {
            track(undefined);
            complete(outcomes(output.rows[0]));
          },
          fail: (message) => {
            track(undefined);
            warn(message);
          },
        },
      );
    } catch (e) {
      warn((e as Error).message);
      track(undefined);
    }
  }
  return (
    <details className="dx-test">
      <summary>Test the campaign rule on {machine}</summary>
      <p>
        Repeat the selected comparison with the same {fmt(base.n)} seeds. Change
        only the campaign limit on {machine} in both trial copies. The original
        results and plan stay unchanged.
      </p>
      <div className="mc-buttons">
        <label>
          Batches per campaign
          <select
            value={limit}
            disabled={running}
            onChange={(e) => {
              edit(Number(e.target.value));
              complete(undefined);
              warn("");
            }}
          >
            {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n} disabled={n === cap}>
                {n}
                {n === cap ? " · current" : ""}
              </option>
            ))}
          </select>
        </label>
        {running ? (
          <>
            <span role="status">
              {fmt(progress)} / {fmt(base.n)} pairs
            </span>
            <button
              className="mc-light"
              onClick={() => {
                job.current?.cancel();
                track(undefined);
              }}
            >
              Cancel check
            </button>
          </>
        ) : (
          <button className="mc-light" onClick={start}>
            Run campaign check
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {answer && (
        <>
          <p role="status">
            Campaign check complete · {fmt(answer.n)} pairs per rule. The output
            difference between variant and baseline changed by{" "}
            {signed(answer.areaB - answer.areaA - (base.areaB - base.areaA))}{" "}
            m².
          </p>
          <div className="dx-scroll">
            <table aria-label="Campaign comparison">
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Plan</th>
                  <th>Mean OTIF</th>
                  <th>Mean output</th>
                </tr>
              </thead>
              <tbody>
                {[base, answer].map((r, i) => (
                  <tr key={i}>
                    <th scope="row">
                      {machine} · {i ? limit : cap} batches
                    </th>
                    <td>Baseline → variant</td>
                    <td>
                      {r.measured
                        ? fmt(r.onA) + "% → " + fmt(r.onB) + "%"
                        : "Unavailable"}
                    </td>
                    <td>
                      {fmt(r.areaA)} → {fmt(r.areaB)} m²
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Check whether a scheduling change helps both plans. This is an
            exploratory comparison on the original draws. Validate any chosen
            rule on fresh seeds.
          </p>
        </>
      )}
    </details>
  );
}

export function DiagnosticPanel({
  series,
  onSelect,
}: {
  series: Series;
  onSelect: (index: number) => void;
}) {
  const chat = useContext(SimulationContext);
  const register = chat?.register;
  const [task, replay] = useState<ReplayTask>();
  const report = useMemo(() => diagnose(series), [series]);
  useLayoutEffect(() => {
    register?.(report);
    return () => register?.(undefined);
  }, [register, report]);
  const { queues: q, result: r, trace, cap } = report;
  const { request, selected, output } = series;
  const index = trace?.index ?? 0;
  return (
    <section className="dx" aria-label="Experiment analysis">
      <header>
        <div>
          <small>Experiment analysis · {fmt(r.n)} pairs</small>
          <h3>{report.headline}</h3>
        </div>
        <select
          aria-label="Analysis setting"
          value={selected}
          onChange={(e) => onSelect(Number(e.target.value))}
        >
          {output.gaps.map((s, i) => (
            <option value={i} key={i}>
              {settingLabel(s, request.form)}
            </option>
          ))}
        </select>
      </header>
      <div className="dx-grid">
        {q && (
          <div>
            <small>Combined Lab wait · per run</small>
            <strong>{signed(-q.net)} min</strong>
            <p>
              {q.ratio !== undefined
                ? fmt(q.ratio) +
                  "% of staff wait saved was offset by station wait."
                : "Sum of staff and station queues across tasks."}
            </p>
          </div>
        )}
        <div>
          <small>Released tape · per run</small>
          <strong>{signed(r.areaB - r.areaA)} m²</strong>
          <p>
            {fmt(r.more)} higher · {fmt(r.less)} lower ·{" "}
            {fmt(r.n - r.more - r.less)} unchanged
          </p>
        </div>
        <div>
          <small>On time and in full · all orders</small>
          <strong>
            {r.measured ? signed(r.onB - r.onA) + " pp" : "Unavailable"}
          </strong>
          <p>
            {fmt(r.better)} better · {fmt(r.worse)} worse ·{" "}
            {fmt(r.measured - r.better - r.worse)} unchanged
            {r.measured !== r.n
              ? " · " + fmt(r.n - r.measured) + " missing"
              : ""}
          </p>
        </div>
      </div>
      {report.takeaway && <b>{report.takeaway}</b>}
      {q && (
        <details>
          <summary>
            Where the Lab wait went · {fmt(q.count)} of {fmt(r.n)} pairs
          </summary>
          <p>{report.queue}</p>
        </details>
      )}
      {trace && <p>{report.sequence}</p>}
      <details>
        <summary>Delivery, losses and overdue time</summary>
        {report.flow && <p>{report.flow}</p>}
        <p>{report.timing}</p>
        <p>{report.losses}</p>
      </details>
      <p>
        <b>{report.caveat}</b>
        {report.hypothesis}
      </p>
      <div className="mc-buttons">
        {chat && (
          <button
            className="mc-primary"
            disabled={chat.busy}
            onClick={() => chat.explain()}
          >
            <Sparkles size={16} />
            Analyze with assistant
          </button>
        )}
        {!task && (
          <button
            className="mc-light"
            onClick={() =>
              replay({
                request,
                selected,
                index,
                pair: output.rows[selected][index],
              })
            }
          >
            <CirclePlay size={16} />
            Inspect evidence · Run {index + 1}
          </button>
        )}
      </div>
      {chat && (
        <p>
          Ask about bottlenecks, order delays or the next test in chat. The
          analysis stays in this tab.
        </p>
      )}
      {task && (
        <ReconstructedTrial task={task} close={() => replay(undefined)} />
      )}
      {report.canCheck && trace && cap !== undefined && (
        <CampaignCheck
          series={series}
          report={report}
          machine={trace.machine}
          cap={cap}
        />
      )}
    </section>
  );
}
