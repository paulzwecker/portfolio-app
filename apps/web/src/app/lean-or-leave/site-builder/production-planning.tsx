import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  ChartGantt,
  ChartNoAxesColumn,
  ClipboardList,
  Copy,
  LockKeyhole,
  Snowflake,
} from "lucide-react";
import { WeekPlanner } from "./week-planner";
import { type WeekStudy } from "./week-study";
import {
  WEEK,
  type WeekPlan,
  type WeekOptions,
  type ProductionRoute,
} from "./week-model";
import { simulateWeek } from "./week-engine";
import { machineCapacity, type ScheduledOperation } from "./week-capacity";
import {
  campaignTrial,
  demoRoute,
  moveOperations,
  planningReport,
  withoutTargets,
  type PlanningInput,
  type PlanningReport,
  type PlanningResponse,
  type MoveScope,
} from "./production-plan";
import { Schedule } from "./planning-schedule";
import { CapacityTable, ColdChain, Comparison } from "./planning-results";
import "./production-planning.css";

const modes = [
  ["Schedule", ChartGantt],
  ["Capacity", ChartNoAxesColumn],
  ["Cold chain", Snowflake],
  ["Orders", ClipboardList],
] as const;
type Props = WeekStudy & {
  routes: ProductionRoute[];
  change: (plan: WeekPlan, options: WeekOptions) => void;
  copy: (study: WeekStudy, demo?: boolean) => void;
  demo: boolean;
  trial: boolean;
  inspect: (id: string) => void;
};

export function ProductionPlanning(props: Props) {
  const { site, plan, options, routes, trial, inspect, copy, change } = props;
  const [mode, show] = useState(0);
  const [weeks, period] = useState(1);
  const [backlog, include] = useState(true);
  const [week, focus] = useState(1);
  const [asset, choose] = useState("");
  const [selection, pick] = useState("");
  const [warning, warn] = useState("");
  const targets = plan.orders.reduce(
    (n, o) => n + (o.bookings?.length ?? 0),
    0,
  );
  const route = demoRoute(routes);
  function startDemo() {
    if (!route) return;
    try {
      copy(campaignTrial(site, route, options), true);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Check the M2 and F2 route.");
    }
  }
  const input = useMemo(
    () => ({ site, plan, options, weeks, backlog }),
    [site, plan, options, weeks, backlog],
  );
  const weekRun = useMemo(
    () => (mode === 3 ? simulateWeek(site, plan, options) : undefined),
    [site, plan, options, mode],
  );
  const frozen = !!plan.frozen;
  const study = { site, plan, options };
  const planningWeek = Math.min(week, weeks);
  const scheduled = plan.orders.flatMap((o) => o.bookings ?? []);
  const lastWeek = scheduled.reduce(
    (m, b) => Math.max(m, 1 + Math.floor(b.at / WEEK)),
    1,
  );
  const selectPeriod = (n: number) => {
    period(n);
    focus(Math.min(n, week));
    pick("");
  };
  function edit(
    operations: ScheduledOperation[],
    op: ScheduledOperation,
    at: number | undefined,
    scope: MoveScope,
  ) {
    try {
      const updated = moveOperations(plan, operations, op, at, scope);
      if (updated === plan) return;
      change(updated, options);
      warn("");
      if (at !== undefined) {
        const toWeek = 1 + Math.floor(at / WEEK);
        if (toWeek > weeks) period(toWeek);
        focus(toWeek);
      }
      pick(op.id);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Choose another planned time.");
    }
  }
  return (
    <section className="pp" aria-label="Production planning">
      <div className="pp-head">
        <nav className="pp-tabs" aria-label="Planning views">
          {modes.map(([label, Icon], i) => (
            <button
              key={label}
              aria-pressed={i === mode}
              onClick={() => show(i)}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </nav>
        <div className="pp-tools">
          {frozen && (
            <span>
              <LockKeyhole size={13} /> Frozen week
            </span>
          )}
          {!trial && (
            <button className="pp-button" onClick={() => copy(study)}>
              <Copy size={14} />
              Try a copy
            </button>
          )}
          {route && !trial && (
            <button className="pp-button pp-cta" onClick={startDemo}>
              Try M2 → F2 <ArrowUpRight size={14} />
            </button>
          )}
        </div>
      </div>
      {warning && <p role="alert">{warning}</p>}
      {mode === 3 ? (
        <div>
          {weekRun?.issues.length ? (
            <p role="alert">{weekRun.issues[0]}</p>
          ) : null}
          <WeekPlanner
            {...{ site, plan, routes, inspect }}
            run={weekRun}
            onChange={(p) => change(p, options)}
          />
        </div>
      ) : !plan.orders.length ? (
        <button className="pp-button" onClick={() => show(3)}>
          Plan the first order
        </button>
      ) : (
        <>
          <div className="pp-toolbar">
            <div className="pp-tools">
              <label>
                Horizon{" "}
                <select
                  aria-label="Planning horizon"
                  value={weeks}
                  onChange={(e) => selectPeriod(+e.target.value)}
                >
                  {Array.from({ length: 52 }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {i ? i + 1 + " weeks" : "1 week"}
                    </option>
                  ))}
                </select>
              </label>
              {weeks > 1 && (
                <label>
                  Demand{" "}
                  <select
                    aria-label="Follow-up demand"
                    value={backlog ? "pool" : "carry"}
                    onChange={(e) => include(e.target.value === "pool")}
                  >
                    <option value="pool">Include backlog</option>
                    <option value="carry">Week 1 orders only</option>
                  </select>
                </label>
              )}
              {weeks > 1 && mode !== 1 && (
                <label>
                  View{" "}
                  <select
                    aria-label="Visible week"
                    value={planningWeek}
                    onChange={(e) => {
                      focus(+e.target.value);
                      pick("");
                    }}
                  >
                    {Array.from({ length: weeks }, (_, i) => (
                      <option value={i + 1} key={i}>
                        Week {i + 1}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="pp-tools">
              <span>
                {plan.orders.length}{" "}
                {plan.orders.length === 1 ? "order" : "orders"} in week 1 ·{" "}
                {targets} planned {targets === 1 ? "start" : "starts"}
              </span>
              {!!targets && !frozen && (
                <button
                  className="pp-link"
                  onClick={() => {
                    change(withoutTargets(plan), options);
                    warn("");
                    pick("");
                  }}
                >
                  Clear targets
                </button>
              )}
            </div>
          </div>
          {frozen && (
            <p className="pp-note">
              This plan is frozen. Try a copy to move work while keeping the
              original schedule.
            </p>
          )}
          {props.demo && (
            <p className="pp-note">
              This two-batch trial starts with 300 freezer slots and no
              follow-up orders. Move the whole order on F2 to test longer
              storage.
            </p>
          )}
          {lastWeek > weeks && (
            <button
              className="pp-link"
              onClick={() => {
                period(lastWeek);
                focus(lastWeek);
              }}
            >
              Targets extend beyond this view. Show through week {lastWeek} →
            </button>
          )}
          <Calculate input={input}>
            {(report) => {
              if (mode === 2)
                return (
                  <ColdChain
                    {...{ report, site, options, routes, inspect, frozen }}
                    week={planningWeek}
                    change={(opts) => change(plan, opts)}
                  />
                );
              if (report.issues.length)
                return (
                  <p role="alert">{report.issues.slice(0, 3).join(" ")}</p>
                );
              if (mode === 1)
                return (
                  <CapacityTable
                    {...{ input, report }}
                    open={(id, wi) => {
                      choose(id);
                      focus(wi);
                      pick("");
                      show(0);
                    }}
                  />
                );
              const rows = machineCapacity(
                site,
                options,
                report.run,
                report.operations,
                (planningWeek - 1) * WEEK,
                planningWeek * WEEK,
              );
              return (
                <>
                  <Schedule
                    {...{
                      site,
                      plan,
                      asset,
                      rows,
                      report,
                      inspect,
                      selection,
                      pick,
                    }}
                    production24={options.production24}
                    week={planningWeek}
                    choose={(v) => {
                      choose(v);
                      pick("");
                    }}
                    edit={(op, at, scope) =>
                      edit(report.operations, op, at, scope)
                    }
                    cold={() => show(2)}
                  />
                  <Comparison {...{ site, report }} weeks={weeks} />
                </>
              );
            }}
          </Calculate>
        </>
      )}
    </section>
  );
}

function Calculate({
  input,
  children,
}: {
  input: PlanningInput;
  children: (report: PlanningReport) => React.ReactNode;
}) {
  const fast = useMemo(
    () => (input.weeks === 1 ? planningReport(input) : undefined),
    [input],
  );
  const [state, save] = useState<{
    input: PlanningInput;
    response: PlanningResponse;
  }>();
  useEffect(() => {
    if (input.weeks === 1) return;
    let active = true;
    let worker: Worker | undefined;
    const finish = (response: PlanningResponse) => {
      if (active) save({ input, response });
      worker?.terminate();
    };
    const error = () =>
      finish({ error: "Planning calculation failed. Try a shorter period." });
    try {
      worker = new Worker(new URL("./planning.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = ({ data }: MessageEvent<PlanningResponse>) =>
        finish(data);
      worker.onmessageerror = error;
      worker.onerror = error;
      worker.postMessage(input);
    } catch {
      queueMicrotask(error);
    }
    return () => {
      active = false;
      worker?.terminate();
    };
  }, [input]);
  if (fast) return children(fast);
  if (state?.input !== input)
    return (
      <p className="pp-running" role="status">
        Scheduling {input.weeks} weeks with shared equipment and storage…
      </p>
    );
  return "report" in state.response ? (
    children(state.response.report)
  ) : (
    <p role="alert">{state.response.error}</p>
  );
}
