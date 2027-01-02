import { OperatingLog } from "./operating-log";
import { PlannerLog } from "./planner-log";
import { ShiftSummary } from "./shift-review";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Forklift,
  Copy,
  LockKeyhole,
  Snowflake,
  SlidersHorizontal,
} from "lucide-react";
import { clock } from "./batch-engine";
import { replayPoint, type ReplayFocus } from "./week-review";
import { ShiftReview, type ShiftSelection } from "./week-review-panel";
import type { Period } from "./planning-session";
import { LotBalance, useOuttimeView } from "./outtime-review";
import { TapeResults } from "./tape-results";
import { ProcurementResults } from "./procurement";
import { ResultLinks } from "./result-links";
import type { ColdView } from "./planning-results";
import { qty } from "./packaging";
import { DispatchReview } from "./dispatch-review";
import { FlowSettings } from "./week-settings";

import { type WeekStudy } from "./week-study";
import {
  WEEK,
  type WeekPlan,
  type WeekOptions,
  type ProductionRoute,
} from "./week-model";

import { machineCapacity, type ScheduledOperation } from "./week-capacity";
import {
  campaignTrial,
  repeatTail,
  demoRoute,
  moveOperations,
  planningReport,
  withoutTargets,
  type PlanningInput,
  type PlanningReport,
  type PlanningResponse,
  type MoveScope,
} from "./production-plan";
import { RuleConflicts, RulesPanel } from "./planning-rules-panel";
import { exampleSchedule } from "./example-schedule";
import { Schedule } from "./planning-schedule";
import { CapacityTable, ColdChain, Comparison } from "./planning-results";
import "./production-planning.css";

export type PlanningView =
  | "schedule"
  | "capacity"
  | "orders"
  | "stock"
  | "dispatch"
  | "shifts"
  | "results"
  | "weekly";
type Props = WeekStudy & {
  editModel?: (modelId: string, blockId: string) => void;
  fleetLink?: number;
  mode: PlanningView;
  restoredLot?: string;
  onResultLot: (week?: number, lotId?: string) => void;
  show: (mode: PlanningView, orderId?: string) => void;
  period: Period;
  setPeriod: (period: Period) => void;
  trace?: ReplayFocus;
  setTrace: (point?: ReplayFocus) => void;
  routes: ProductionRoute[];
  change: (
    plan: WeekPlan,
    options: WeekOptions,
    title?: string,
    period?: Period,
  ) => void;
  copy: (study: WeekStudy, demo?: boolean | "staggered") => void;
  demo: boolean;
  staggered: boolean;
  trial: boolean;
  inspect: (id: string) => void;
};

export function ProductionPlanning(props: Props) {
  const { site, plan, options, routes, trial, inspect, copy, change } = props;
  const { mode, show, period, setPeriod, trace, setTrace } = props;
  const { week, weeks, demand } = period;
  const [coldView, setColdView] = useState<ColdView>({});
  const [rulesOpen, toggleRules] = useState(false);
  const [overlay, compare] = useState(false);
  const showRun = !site.planner || !!trace || overlay;
  const [flowView, toggleFlow] = useState<PlanningView>();
  const flowOpen = flowView === mode;
  const [lastFleet, markFleet] = useState<number>();
  if (props.fleetLink !== undefined && lastFleet !== props.fleetLink) {
    markFleet(props.fleetLink);
    toggleFlow("schedule");
  }
  const outtime = useOuttimeView();
  const [returnWeek, rememberWeek] = useState<number>();
  const [returnInput, restoreStock] = useState<PlanningInput>();
  const [map, openMap] = useState(false);
  const [shift, chooseShift] = useState<ShiftSelection>({
    index: 0,
    role: "warehouse",
  });
  const [filter, setFilter] = useState<{ day: number; order?: string }>({
    day: -1,
  });
  const [origin, remember] = useState<{
    asset: string;
    selection: string;
    filter: typeof filter;
    trace?: ReplayFocus;
    week: number;
  }>();
  const campaign = props.staggered;
  const focus = (n: number) => setPeriod({ ...period, week: n });
  const [asset, choose] = useState(props.demo ? "F2" : "");
  const [lastMove, moved] = useState<{ plan: WeekPlan; text: string }>();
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
    () => ({
      site,
      plan,
      options,
      weeks,
      backlog: demand === "pool",
      repeat: demand === "repeat",
    }),
    [site, plan, options, weeks, demand],
  );
  const frozen = !!plan.frozen;
  const study = { site, plan, options };
  const planningWeek = Math.min(week, weeks);
  const tail = useMemo(() => repeatTail(site, plan), [site, plan]);
  const selectPeriod = (n: number) => {
    props.onResultLot();
    setTrace(undefined);
    setPeriod({
      weeks: n,
      week: Math.min(n, week),
      demand: n < 3 && demand === "repeat" ? "carry" : demand,
    });
    setFilter({ day: -1 });
    rememberWeek(undefined);
    remember(undefined);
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
      setTrace(undefined);
      const toWeek = at === undefined ? week : 1 + Math.floor(at / WEEK);
      change(
        updated,
        options,
        op.assetId + (at === undefined ? " target removal" : " move"),
        { ...period, weeks: Math.max(weeks, toWeek), week: toWeek },
      );
      warn("");
      const subject =
        scope === "order"
          ? "Order " + op.orderId
          : scope === "lot"
            ? "Lot " + op.lotId
            : op.lotId + " · " + op.step;
      moved({
        plan: updated,
        text:
          subject +
          " on " +
          op.assetId +
          (at === undefined
            ? plan.rules || site.planner
              ? " · Manual start cleared"
              : " · Direct sequence restored"
            : " · " +
              (scope === "operation" ? "Target " : "First target ") +
              clock(at)),
      });
      pick(op.id);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Choose another planned time.");
    }
  }
  if (mode === "weekly" || mode === "orders") return null;
  const schedule = mode === "schedule";
  function open(point: ReplayFocus, target: "dispatch" | "schedule" | "map") {
    focus(Math.min(weeks, 1 + Math.floor(point.minute / WEEK)));
    setTrace(point);
    openMap(target === "map");
    choose("");
    pick("");
    setFilter({ day: -1 });
    show(target === "schedule" ? "schedule" : "dispatch");
  }
  const flowSettings = !frozen && (
    <FlowSettings
      fleetLink={props.fleetLink}
      {...{ site, options }}
      expanded={flowOpen}
      toggle={(open) => {
        if (open !== flowOpen) toggleFlow(open ? mode : undefined);
      }}
      onChange={(o) => {
        setTrace(undefined);
        change(plan, o);
      }}
    />
  );
  return (
    <section className="pp" aria-label="Production planning" data-view={mode}>
      {returnWeek !== undefined && mode !== "stock" && (
        <button
          className="pp-link ft-return"
          onClick={() => {
            focus(Math.min(weeks, returnWeek));
            restoreStock(input);
            rememberWeek(undefined);
            show("stock");
          }}
        >
          ← Back to freezer · Week {returnWeek}
        </button>
      )}
      {origin && !schedule && (
        <button
          className="pp-link ft-return"
          onClick={() => {
            choose(origin.asset);
            pick(origin.selection);
            setFilter(origin.filter);
            setTrace(origin.trace);
            focus(Math.min(weeks, origin.week));
            remember(undefined);
            show("schedule");
          }}
        >
          ← Back to schedule
        </button>
      )}
      {schedule && (
        <div className="pp-head">
          <div className="pp-tools">
            {frozen && (
              <span>
                <LockKeyhole size={13} /> Frozen week
              </span>
            )}
            {!frozen && (
              <button
                className="pp-button pp-cta"
                aria-label="Planning rules"
                aria-expanded={rulesOpen}
                onClick={() => toggleRules(!rulesOpen)}
              >
                <SlidersHorizontal size={14} />
                Planning rules{plan.rules ? " · On" : ""}
              </button>
            )}
            {!trial && (
              <>
                <button
                  aria-label="Try a copy"
                  className="pp-button"
                  onClick={() => copy(study)}
                >
                  <Copy size={14} />
                  <span className="pp-wide">Try a copy</span>
                  <span className="pp-short">Copy</span>
                </button>
                {route && (
                  <button
                    aria-label="Try M2 → F2"
                    className="pp-button"
                    onClick={startDemo}
                  >
                    <span className="pp-wide">Try M2 → F2</span>
                    <span className="pp-short">M2 → F2</span>{" "}
                    <ArrowUpRight size={14} />
                  </button>
                )}
                {site.weekProfile === "v7" && (
                  <button
                    aria-label="Load example schedule"
                    className="pp-button"
                    onClick={() => {
                      try {
                        copy(exampleSchedule(site, options), "staggered");
                      } catch (e) {
                        warn(
                          e instanceof Error
                            ? e.message
                            : "Check the production routes.",
                        );
                      }
                    }}
                  >
                    <span className="pp-wide">Load example schedule</span>
                    <span className="pp-short">Example</span>
                    <ArrowUpRight size={14} />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
      {warning && <p role="alert">{warning}</p>}
      {schedule && !frozen && rulesOpen && (
        <RulesPanel
          key={JSON.stringify(plan.rules)}
          input={input}
          routes={routes}
          close={() => toggleRules(false)}
          save={(next) => {
            change(
              next,
              options,
              next.rules ? "planning rules" : "rule removal",
            );
            setTrace(undefined);
            pick("");
            warn("");
            toggleRules(false);
          }}
        />
      )}
      {!plan.orders.length ? (
        <button className="pp-button" onClick={() => show("orders")}>
          Plan the first order
        </button>
      ) : (
        <>
          {mode !== "results" && (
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
                      value={demand}
                      onChange={(e) => {
                        props.onResultLot();
                        setTrace(undefined);
                        setPeriod({
                          ...period,
                          demand: e.target.value as Period["demand"],
                        });
                      }}
                    >
                      <option value="pool">Include backlog</option>
                      <option value="carry">Week 1 orders only</option>
                      <option value="repeat" disabled={weeks < 3}>
                        Repeat weekly
                        {tail
                          ? " · " +
                            tail +
                            (tail === 1 ? " week" : " weeks") +
                            " to finish"
                          : ""}
                      </option>
                    </select>
                  </label>
                )}
                {weeks > 1 && mode !== "capacity" && (
                  <label>
                    View{" "}
                    <select
                      aria-label="Visible week"
                      value={planningWeek}
                      onChange={(e) => {
                        props.onResultLot();
                        const nextWeek = +e.target.value;
                        focus(nextWeek);
                        // Preserve the tracked lot, not an event from a different week.
                        setTrace(
                          mode === "dispatch" && trace
                            ? {
                                lotId: trace.lotId,
                                orderId: trace.orderId,
                                minute: (nextWeek - 1) * WEEK,
                                assetId: "",
                              }
                            : undefined,
                        );
                        openMap(false);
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
              {schedule && (
                <div className="pp-tools">
                  <span>
                    {plan.orders.length}{" "}
                    {plan.orders.length === 1 ? "order" : "orders"} in week 1 ·{" "}
                    {targets}{" "}
                    {plan.rules || site.planner ? "manual" : "planned"}{" "}
                    {targets === 1 ? "start" : "starts"}
                  </span>
                  {!!targets && !frozen && (
                    <button
                      className="pp-link"
                      onClick={() => {
                        change(withoutTargets(plan), options, "target removal");
                        warn("");
                        pick("");
                      }}
                    >
                      {plan.rules || site.planner
                        ? "Clear manual starts"
                        : "Clear targets"}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          {schedule && frozen && (
            <p className="pp-note">
              This plan is frozen. Try a copy to move work while keeping the
              original schedule.
            </p>
          )}
          {schedule && campaign && (
            <p className="pp-note">
              Example schedule · Sample orders and flow settings. Customer dates
              belong to the example.
            </p>
          )}
          {mode !== "results" && demand === "repeat" && weeks > 1 && (
            <p className="pp-caption">
              Week 1 demand and targets repeat for {Math.max(1, weeks - tail)}{" "}
              weekly releases.
              {tail > 0 &&
                " The remaining time allows production and collections to finish."}
            </p>
          )}
          {schedule && lastMove?.plan === plan && (
            <p role="status" className="pp-confirm">
              {lastMove.text}
            </p>
          )}
          {schedule && props.demo && !lastMove && (
            <p className="pp-note">
              Move the order on F2 to week 3 to see how long both batches stay
              in storage.
            </p>
          )}
          {/* The worker replaces its results while calculating. Keep the
              edited controls mounted, including focus and the selected leg. */}
          {(schedule || mode === "stock" || mode === "results") && flowSettings}
          <Calculate input={input}>
            {(report) => {
              if (mode === "stock")
                return (
                  <ColdChain
                    {...{ report, site, options, routes, frozen }}
                    week={planningWeek}
                    restore={returnInput === input}
                    view={coldView}
                    setView={setColdView}
                    openOrder={(id) => {
                      restoreStock(input);
                      show("orders", id);
                    }}
                    open={(point, target) => {
                      rememberWeek(week);
                      open(point, target);
                    }}
                    change={(opts) => change(plan, opts, "storage settings")}
                  />
                );
              if (report.issues.length)
                return (
                  <p role="alert">{report.issues.slice(0, 3).join(" ")}</p>
                );
              if (mode === "results") {
                const run = report.run;
                function inspectLot(
                  lotId: string,
                  minute: number,
                  assetId: string,
                ) {
                  const lot = run.lots.find((l) => l.id === lotId);
                  if (!lot) return;
                  props.onResultLot(week, lot.id);
                  open(
                    { lotId, orderId: lot.orderId, minute, assetId },
                    "dispatch",
                  );
                }
                return (
                  <>
                    <div
                      className="ww-kpis"
                      role="region"
                      aria-label="Campaign results"
                    >
                      <TapeResults run={run} />
                      <div>
                        <span>Direct resin sales</span>
                        <strong>{qty(run.saleKg)} kg</strong>
                        <small>{qty(run.plannedSaleKg)} kg planned</small>
                      </div>
                      <div>
                        <span>On-time delivery</span>
                        <strong>
                          {run.onTime} / {run.totalOrders}
                        </strong>
                        <small>
                          {run.totalOrders > 0 &&
                            Math.round((100 * run.onTime) / run.totalOrders) +
                              "% · "}
                          Across {weeks} weeks · All orders
                          {run.dueOrders < run.totalOrders && (
                            <>
                              <br />
                              {run.dueOrders
                                ? `Due by cutoff · ${run.dueOnTime}/${run.dueOrders} (${Math.round((100 * run.dueOnTime) / run.dueOrders)}%)`
                                : "None due by cutoff"}
                            </>
                          )}
                        </small>
                      </div>
                      <LotBalance lots={run.lots} />
                    </div>
                    <ProcurementResults
                      site={site}
                      run={run}
                      editModel={props.editModel}
                    />
                    <PlannerLog site={site} run={run} inspect={inspectLot} />
                    <OperatingLog site={site} run={run} inspect={inspectLot} />
                    <ShiftSummary
                      run={run}
                      open={(minute) => {
                        if (minute !== undefined)
                          focus(Math.floor(minute / WEEK) + 1);
                        chooseShift({
                          index:
                            minute === undefined ? 0 : Math.floor(minute / 480),
                          role: "mixer",
                          attendance: true,
                        });
                        show("shifts");
                      }}
                    />
                    <ResultLinks
                      restoredLot={props.restoredLot}
                      outtime={outtime}
                      plans={report.plans}
                      inspect={(lot, event, at) => {
                        rememberWeek(undefined);
                        remember(undefined);
                        props.onResultLot(week, lot.id);
                        open(
                          event
                            ? replayPoint(lot, event, at)
                            : {
                                lotId: lot.id,
                                orderId: lot.orderId,
                                minute: at,
                                assetId: "",
                              },
                          "dispatch",
                        );
                      }}
                      run={run}
                      site={site}
                      options={options}
                      week={week}
                      stock={() => show("stock")}
                      review={() => {
                        openMap(false);
                        show("dispatch");
                      }}
                    />
                    <Comparison {...{ site, report, weeks }} />
                  </>
                );
              }
              if (mode === "shifts") {
                const traceEvent = (
                  at: number,
                  event?: import("./week-model").WeekEvent,
                  map = false,
                ) => {
                  const lot = report.run.lots.find(
                    (l) => l.id === event?.lotId,
                  );
                  if (event && lot)
                    open(replayPoint(lot, event, at), map ? "map" : "dispatch");
                };
                return (
                  <section className="wr pp-card" aria-label="Shift log">
                    <ShiftReview
                      site={site}
                      plan={plan}
                      run={report.run}
                      week={week}
                      shift={{
                        ...shift,
                        index: (week - 1) * 21 + (shift.index % 21),
                      }}
                      chooseShift={chooseShift}
                      inspect={(_, at, event) => traceEvent(at, event)}
                      jump={(at, _, event) => traceEvent(at, event, true)}
                    />
                  </section>
                );
              }
              if (mode === "dispatch")
                return (
                  <>
                    <ProcurementResults
                      site={site}
                      run={report.run}
                      editModel={props.editModel}
                    />
                    <DispatchReview
                      {...{ site, report, week: planningWeek }}
                      initialFocus={trace}
                      initialMap={map}
                      onFocus={(point, map) => {
                        setTrace(point);
                        openMap(!!map);
                      }}
                      schedule={(point) => open(point, "schedule")}
                    />
                  </>
                );
              if (mode === "capacity")
                return (
                  <CapacityTable
                    {...{ input, report }}
                    open={(id, wi) => {
                      choose(id);
                      focus(wi);
                      pick("");
                      setTrace(undefined);
                      setFilter({ day: -1 });
                      show("schedule");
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
              const lastWeek = report.plans[0].orders.reduce(
                (max, order) =>
                  (order.bookings ?? []).reduce(
                    (w, b) => Math.max(w, 1 + Math.floor(b.at / WEEK)),
                    max,
                  ),
                1,
              );
              return (
                <>
                  {(plan.rules || site.planner) && !rulesOpen && (
                    <div className="pr-summary">
                      <span>
                        {
                          report.targets.filter((t) => t.source !== "manual")
                            .length
                        }{" "}
                        {site.planner
                          ? "starts from planning"
                          : "starts from rules"}{" "}
                        · {weeks === 1 ? "1 week" : weeks + " weeks"}
                      </span>
                      <RuleConflicts conflicts={report.conflicts} />
                    </div>
                  )}
                  {lastWeek > weeks && (
                    <button
                      className="pp-link"
                      onClick={() => {
                        const n = Math.min(52, lastWeek);
                        setTrace(undefined);
                        pick("");
                        setFilter({ day: -1 });
                        setPeriod({
                          week: n,
                          weeks: n,
                          demand: weeks === 1 ? "carry" : demand,
                        });
                      }}
                    >
                      Targets extend beyond this view. Show through week{" "}
                      {Math.min(52, lastWeek)} →
                    </button>
                  )}
                  <Schedule
                    showRun={showRun}
                    toggleOverlay={() => {
                      setTrace(undefined);
                      compare(!showRun);
                    }}
                    filterState={filter}
                    setFilter={setFilter}
                    initialFocus={trace}
                    clearTrace={() => setTrace(undefined)}
                    review={(point) => {
                      remember({ asset, selection, filter, week, trace });
                      open(point, "dispatch");
                    }}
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
                    cold={() => {
                      remember({ asset, selection, filter, week, trace });
                      show("stock");
                    }}
                  />
                  {showRun && (
                    <Comparison {...{ site, report }} weeks={weeks} />
                  )}
                </>
              );
            }}
          </Calculate>
          {schedule && (
            <div className="pp-related">
              <div className="pp-tools">
                <button
                  className="pp-link"
                  onClick={() => {
                    remember({ asset, selection, filter, week, trace });
                    show("stock");
                  }}
                >
                  <Snowflake size={15} />
                  Cold chain
                </button>
                <button
                  className="pp-link"
                  onClick={() => {
                    remember({ asset, selection, filter, week, trace });
                    openMap(false);
                    show("dispatch");
                  }}
                >
                  <Forklift size={15} />
                  Dispatch
                </button>
              </div>
            </div>
          )}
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
