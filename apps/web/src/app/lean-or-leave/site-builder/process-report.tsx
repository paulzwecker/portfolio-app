import { labelFor } from "./process-ports";
import { useState, useMemo } from "react";
import {
  ArrowUpRight,
  Users,
  Clock3,
  Route,
  TriangleAlert,
} from "lucide-react";
import {
  simulateProcess,
  type ProcessOptions,
  type ProcessResult,
  type ProcessStatus,
} from "./process-v7";
import type { Workflow } from "./werk-process";
import type { Scenario } from "./project-model";
import { trialTimings } from "./process-week";
import { simulateWeek } from "./week-engine";
import type { Site } from "./model";

export function elapsed(n: number) {
  return n >= 60
    ? Math.floor(n / 60) + " h " + (n % 60 ? (n % 60) + " min" : "")
    : n + " min";
}
const states: Record<ProcessStatus, string> = {
  idle: "Idle",
  ready: "Ready",
  waiting: "Waiting",
  active: "In progress",
  done: "Done",
  blocked: "Blocked",
  skipped: "Skipped",
};
type Props = {
  maxTeam: number;
  study?: Scenario;
  model: Workflow;
  site: Site;
  result: ProcessResult;
  options: ProcessOptions;
  inspect: (id: string) => void;
  onLimit: (n: number) => void;
};

export function ProcessReport({
  maxTeam,
  model,
  study,
  site,
  result,
  options,
  inspect,
  onLimit,
}: Props) {
  const [filter, show] = useState("All");
  const [selected, select] = useState<string>();
  const { graph } = model;
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  const current = options.crewLimit ?? 4;
  const trials = useMemo(
    () =>
      Array.from(
        new Set([
          Math.max(maxTeam ? 1 : 0, current - 1),
          current,
          Math.min(maxTeam, current + 1),
          Math.min(maxTeam, current + 2),
        ]),
      ).map((n) => ({
        n,
        trial:
          n === current
            ? result
            : simulateProcess(site, graph, { ...options, crewLimit: n }),
      })),
    [graph, site, options, current, result, maxTeam],
  );
  const relief = useMemo(
    () => simulateProcess(site, graph, { ...options, extraPeople: 1 }),
    [graph, site, options],
  );
  const ordered = [...result.steps].sort(
    (a, b) => (a.ready ?? Infinity) - (b.ready ?? Infinity),
  );
  const waits = ordered
    .filter(
      (x) => x.wait > 0 || (x.state === "blocked" && x.ready !== undefined),
    )
    .sort((a, b) => b.wait - a.wait);
  const target = waits[0];
  const rows =
    filter === "Waits"
      ? waits
      : filter === "Critical path"
        ? ordered.filter((x) => result.criticalPath.includes(x.blockId))
        : filter === "Decisions"
          ? ordered.filter((x) => x.outcome)
          : ordered;
  const choice =
    rows.find((x) => x.blockId === selected) ??
    rows.find((x) => x.blockId === target?.blockId) ??
    rows[0];
  const history = choice
    ? result.events.filter((x) => x.blockId === choice.blockId)
    : [];
  const span = Math.max(1, result.duration);
  const gain =
    result.complete && relief.complete
      ? result.duration - relief.duration
      : null;
  return (
    <section className="ps-report" aria-label="Process bottleneck analysis">
      {!!result.issues.length && (
        <div className="ps-alert" role="alert">
          <TriangleAlert size={18} />
          {result.issues.slice(0, 4).join(" · ")}
        </div>
      )}
      <div className="ps-split">
        <section className="ps-panel">
          <h3>
            <Users size={17} />
            How many production operators do you need?
          </h3>
          <p>
            {maxTeam > 1
              ? "Choose a limit to compare lead times with the same team."
              : "A larger team is needed to compare staffing limits."}
          </p>
          <div className="ps-trials">
            {trials.map(({ n, trial }) => (
              <button
                key={n}
                aria-pressed={n === current}
                disabled={!maxTeam}
                onClick={() => onLimit(n)}
              >
                <span>
                  {n} {n === 1 ? "person" : "people"}
                </span>
                <span className="ps-meter">
                  <i
                    style={{
                      width: trial.complete
                        ? (100 * trial.duration) /
                            Math.max(
                              1,
                              ...trials.map((x) => x.trial.duration),
                            ) +
                          "%"
                        : "0%",
                    }}
                  />
                </span>
                <b>{trial.complete ? elapsed(trial.duration) : "Blocked"}</b>
              </button>
            ))}
          </div>
          <p>
            <b>One extra operator qualified for all production tasks</b> ·{" "}
            {gain === null
              ? relief.complete
                ? "The process can now finish"
                : "The process is still blocked"
              : gain === 0
                ? "No time saved"
                : elapsed(Math.abs(gain)) + (gain > 0 ? " faster" : " longer")}
          </p>
        </section>
        <section className="ps-panel">
          <h3>
            <Clock3 size={17} />
            Process timeline and waits
          </h3>
          <div className="ps-numbers">
            <div>
              <span>
                {result.complete ? "Lead time" : "Time until blocked"}
              </span>
              <b>{elapsed(result.duration)}</b>
            </div>
            <div>
              <span>Total labor time</span>
              <b>{elapsed(result.personMinutes)}</b>
            </div>
          </div>
          {target ? (
            <>
              <p>
                {target.state === "blocked" ? "Blocked" : "Longest wait"} ·{" "}
                {elapsed(target.wait)}
              </p>
              <button
                className="ps-link"
                onClick={() => inspect(target.blockId)}
              >
                {blocks.get(target.blockId)?.name}
                <ArrowUpRight size={15} />
              </button>
              <p>{target.reason}</p>
            </>
          ) : (
            <p>
              {result.complete
                ? "No waiting for resources or signals."
                : "Fix the model errors before running the process."}
            </p>
          )}
        </section>
      </div>
      {result.ownerMinutes && (
        <section className="ps-panel" aria-label="Labor by owner">
          <h3>Labor by owner</h3>
          <div className="ps-tools">
            {Object.entries(result.ownerMinutes).map(([name, n]) => (
              <span key={name}>
                {name} · <strong>{n} person-min</strong>
              </span>
            ))}
          </div>
          <p>
            Each owner draws from its own team in People. Machine qualifications
            and the operator limit apply to Production only.
          </p>
        </section>
      )}
      {study && model.routeId && (
        <WeekEffect study={study} site={site} model={model} inspect={inspect} />
      )}
      <div className="ps-panel">
        <div className="ps-head">
          <h3>
            <Route size={17} />
            Timeline
          </h3>
          <select
            aria-label="Filter timeline"
            value={filter}
            onChange={(e) => {
              show(e.target.value);
              select(undefined);
            }}
          >
            {["All", "Critical path", "Waits", "Decisions"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <p>
          The timeline starts at zero. Orange shows waiting time and green shows
          time in use. Critical path traces the steps that determined the finish
          time, working back from the end.
        </p>
        {rows.length === 0 && <p>No matching steps.</p>}
        <div className="ps-timeline">
          <div className="ps-lanes">
            {rows.map((x) => {
              const b = blocks.get(x.blockId)!;
              const start = x.start ?? result.duration;
              const end = x.end ?? result.duration;
              const from = x.ready ?? start;
              return (
                <button
                  key={x.blockId}
                  aria-pressed={choice === x}
                  data-state={x.state}
                  onClick={() => select(x.blockId)}
                >
                  <span>{b.name}</span>
                  <span className="ps-track">
                    {start > from && (
                      <i
                        className="ps-wait"
                        style={{
                          left: (from * 100) / span + "%",
                          width: ((start - from) * 100) / span + "%",
                        }}
                      />
                    )}
                    {x.start !== undefined && (
                      <i
                        style={{
                          left: (start * 100) / span + "%",
                          width: ((end - start) * 100) / span + "%",
                        }}
                      />
                    )}
                  </span>
                  <span>
                    {x.outcome
                      ? labelFor(graph, b, x.outcome)
                      : x.state === "done"
                        ? elapsed(end - start)
                        : states[x.state]}
                  </span>
                </button>
              );
            })}
          </div>
          {choice && (
            <aside key={choice.blockId}>
              <button
                className="ps-link"
                onClick={() => inspect(choice.blockId)}
              >
                {blocks.get(choice.blockId)?.name}
                <ArrowUpRight size={16} />
              </button>
              <p>
                {states[choice.state]}
                {choice.crew.length ? " · " + choice.crew.join(", ") : ""}
              </p>
              {choice.wait > 0 && (
                <p>
                  <b>{elapsed(choice.wait)} Waiting time</b> · {choice.reason}
                </p>
              )}
              <ol>
                {history.map((e, i) => (
                  <li key={i}>
                    <time>{elapsed(e.at)}</time>
                    <div>
                      <b>{states[e.state]}</b>
                      <span>{e.reason}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </aside>
          )}
        </div>
      </div>
    </section>
  );
}

function WeekEffect({
  site,
  study,
  model,
  inspect,
}: Pick<Props, "site" | "model" | "inspect"> & { study: Scenario }) {
  const comparison = useMemo(() => {
    const { plan, options } = study;
    const match = trialTimings(site, model, plan);
    if (!match || match.blocked || !match.changes.length) return { match };
    const base = simulateWeek(site, plan, options);
    const test = simulateWeek(site, plan, options, match.trial);
    if (base.issues.length || test.issues.length)
      return { match, error: base.issues[0] ?? test.issues[0] };
    return { match, base, test };
  }, [site, study, model]);
  const { match, base, test, error } = comparison;
  const number = (n: number) => n.toLocaleString("en-GB");
  return (
    <section className="ps-panel" aria-label="Weekly impact">
      <h3>
        <Clock3 size={17} />
        How do these timings affect the production week?
      </h3>
      {!match ? (
        <p>No orders in the current plan use this approved route.</p>
      ) : (
        <>
          <p>
            Comparing {match.orders} of {study.plan.orders.length} orders. This
            trial applies fixed times for production, roll transfers and
            inspections on this route. Routes, shifts and staffing stay as
            planned. The weekly plan stays unchanged.
          </p>
          {match.blocked ? (
            <p>
              Orders of different lengths need their own production times. There
              is no direct comparison for these orders.
            </p>
          ) : error ? (
            <p role="alert">{error}</p>
          ) : base && test ? (
            <>
              <div className="ps-numbers" aria-live="polite">
                <div>
                  <span>On target · entire plant</span>
                  <b>
                    {base.onTime} → {test.onTime} of {base.totalOrders}
                  </b>
                </div>
                <div>
                  <span>Released area</span>
                  <b>
                    {number(base.area)} → {number(test.area)} m²
                  </b>
                </div>
              </div>
              {match.changes.map((x) => (
                <button
                  key={x.id}
                  className="ps-link"
                  onClick={() => inspect(x.id)}
                >
                  {x.name} · {x.before} → {x.after} min{" "}
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </>
          ) : (
            <p>
              These timings already match the weekly plan. Try changing the
              duration of a state in{" "}
              <button className="ps-link" onClick={() => inspect("mix")}>
                Make resin <ArrowUpRight size={14} />
              </button>
            </p>
          )}
          {!!match.skipped.length && (
            <p>
              Blocks skipped because their assignments changed or their
              durations did not apply · {match.skipped.join(", ")}
            </p>
          )}
        </>
      )}
    </section>
  );
}
