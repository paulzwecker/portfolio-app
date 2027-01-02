import { mixSavings } from "./before-mix";
import { FilmRunPanel } from "./film-run-panel";
import { pruneBookings } from "./week-bookings";
import { routeForOrder } from "./commitment";
import { ResinReviewPanel } from "./resin-review-panel";
import { ResinSupplyPanel } from "./resin-supply-panel";
import {
  effectiveDrivers,
  fleetSettings,
  stationSettings,
} from "./resource-capacity";
import { ResourceCheck } from "./resource-check";
import { resolveResources, resourceSources } from "./resource-sources";
import { SimulationWorkspace } from "./simulation-workspace";
import { OperatingLog } from "./operating-log";
import { PlannerLog } from "./planner-log";
import { ShiftSummary } from "./shift-review";
import { BaselineV7 } from "./baseline-v7-panel";
import {
  useComparisonStart,
  useComparisonView,
  HorizonComparison,
} from "./horizon-comparison";
import { SupportResults } from "./support-results";
import {
  Activity as KeepView,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  equivalentOptions as equivalent,
  shiftPresets as presets,
} from "./comparison-inputs";
import {
  rebaseHistory,
  initialPeriod,
  travel,
  changePlan,
  type ActivePlan,
  type PlanHistory,
  type Period,
  type Snapshot,
} from "./planning-session";
import { LotBalance, useOuttimeView } from "./outtime-review";
import { TapeResults } from "./tape-results";
import { tapeOutput } from "./week-isolation";
import { ResultLinks } from "./result-links";
import { ProcurementResults, Procurement } from "./procurement";
import { hasPurchaseTiming } from "./purchase-timing";
import {
  ArrowLeft,
  ArrowRight,
  Undo2,
  Redo2,
  Snowflake,
  ChartGantt,
  ChartNoAxesColumn,
  Map as PlantMap,
  ChartNoAxesCombined,
  ClipboardList,
  Factory,
  FlaskConical,
  GitFork,
  Info,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import { ProcessAnalysis, type ProcessTrial } from "./process-analysis";
import { BatchSimulation } from "./batch-simulation";
import { clock, duration } from "./batch-engine";
import { qty } from "./packaging";
import { campusSite } from "./campus";
import { withExampleSources } from "./intake-provenance";
import { weekExample } from "./week-routes";
import { emptyPlan, planningRoutes, weekPlan } from "./week-defaults";
import { planningSeries } from "./production-plan";
import { simulatePeriod, simulateWeek } from "./week-engine";
import { LotStream } from "./dispatch-review";
import { focusedEvent, replayPoint, type ReplayFocus } from "./week-review";
import { WeekMap } from "./week-map";
import { WeekPlanner } from "./week-planner";
import { exampleSchedule } from "./example-schedule";
import { ProductionPlanning, type PlanningView } from "./production-planning";
import { processIssues } from "./week-process";
import {
  TimingTrace,
  WeekReview,
  type ShiftSelection,
} from "./week-review-panel";
import { WeekTrace } from "./week-trace";
import { WeekSettings } from "./week-settings";
import { STUDY_ENGINE, type WeekStudy } from "./week-study";
import {
  StudyTransfer,
  ImportRecord,
  type OpenedStudy,
} from "./study-transfer";
import { isMachine, type Site } from "./model";
import { WEEK, isSale } from "./week-model";
import type {
  WeekEvent,
  WeekOptions,
  WeekOrder,
  WeekResult,
  WeekPlan,
} from "./week-model";
import "./week-dashboard.css";

import {
  routesAvailable,
  compatible,
  type Scenario,
  type ProjectDocument,
} from "./project-model";
export type PlanLink = { key: number } & (
  | { kind: "orders"; materialId?: string; orderId?: string }
  | { kind: "fleet" | "schedule" | "capacity" | "simulate" | "experiment" }
);
type Props = {
  planning?: boolean;
  planLink?: PlanLink;
  openMaterials: () => void;
  openPeople: () => void;
  historyHost: HTMLDivElement | null;
  confirmDiscard: (apply: () => void) => void;
  onActivePlan: (active: ActivePlan) => void;
  initialBatch?: { productId: string; machineId?: string };
  openSimulation?: () => void;
  openPlanning?: () => void;
  mode: "week" | "batch" | "baseline" | "process";
  onMode: (mode: Props["mode"]) => void;
  trial?: ProcessTrial;
  onTrial: (trial: ProcessTrial, productId?: string) => void;
  onEditModel: (id?: string, blockId?: string) => void;
  study?: Scenario;
  onStudy?: (study?: Scenario) => void;
  visitor?: boolean;
  onCopy?: (doc: ProjectDocument) => void;
  site: Site;
  onProcess: (productId?: string) => void;
  onLocate: (id: string) => void;
};
const planTools = [
  ["schedule", "Schedule", ChartGantt],
  ["orders", "Orders", ClipboardList],
  ["capacity", "Capacity", ChartNoAxesColumn],
] as const;
const replayTools = [
  [0, "Live plant", Factory],
  [3, "Lot tracking", GitFork],
  [8, "Dispatch", PlantMap],
  [9, "Shift log", ClipboardList],
] as const;
const emptyHistory: PlanHistory = { past: [], future: [] };
type Stored = Scenario & { edited?: boolean; history?: PlanHistory };
const signed = (v: number) => (v > 0 ? "+" : "") + qty(v);
const area = (n: number) => qty(n) + " m²";
const stamp = (at: number) => (at === 10080 ? "Mon · Next week" : clock(at));

export function WeekDashboard({
  planLink,
  openMaterials,
  openPeople,
  historyHost,
  onActivePlan,
  confirmDiscard,
  initialBatch,
  planning,
  openSimulation,
  openPlanning,
  mode,
  onMode,
  trial,
  onTrial,
  onEditModel,
  visitor = false,
  study,
  onStudy,
  onCopy,
  site,
  onProcess,
  onLocate,
}: Props) {
  const [preview, setPreview] = useState<WeekStudy>();
  const [deliveryModel, setDeliveryModel] = useState<{
    id: string;
    seed: number;
  }>();
  const [source, choose] = useState("site");
  const [copy, setCopy] = useState<{
    origin: string;
    site: Site;
    demo: boolean | "staggered";
  }>();
  const [selectedLot, viewLot] = useState<string>();
  const [trace, follow] = useState<{
    point: ReplayFocus;
    source: string;
    plan: WeekPlan;
    options: WeekOptions;
  }>();
  const [imported, setImported] = useState<OpenedStudy>();
  const [revision, update] = useState(0);
  const [warning, warn] = useState("");
  const current = useMemo(() => {
    if (source === "schedule" && copy) return copy.site;
    if (source === "example") return withExampleSources(campusSite());
    if (source === "reference") return withExampleSources(weekExample());
    if (source === "v7" && preview) return preview.site;
    if (source === "import" && imported) return imported.study.site;
    return site;
  }, [source, imported, site, preview, copy]);
  const { routes, issues } = useMemo(() => planningRoutes(current), [current]);
  const [requestedTab, go] = useState(6);
  const [replayTab, chooseReplay] = useState(0);
  const [scheduleKey, focusSchedule] = useState(0);
  const [restoredLot, restoreLot] = useState<string>();
  const [resultOrigin, setResultOrigin] = useState<{
    week: number;
    lotId?: string;
  }>();
  const resultsWeek = resultOrigin?.week;
  function rememberResults(week?: number, lotId?: string) {
    setResultOrigin(week === undefined ? undefined : { week, lotId });
  }
  const [linkedOrder, linkOrder] = useState<string>();
  const [orderReturn, returnTo] = useState<number>();
  const [planTab, setPlanTab] = useState<"schedule" | "capacity" | "orders">(
    "schedule",
  );
  const [lastLink, readLink] = useState<PlanLink>();
  const [activeLink, targetLink] = useState<PlanLink>();
  if (planLink && lastLink !== planLink) {
    readLink(planLink);
    targetLink(planLink);
    linkOrder(planLink.kind === "orders" ? planLink.orderId : undefined);
    returnTo(undefined);
    if (planLink.kind !== "fleet" && planLink.kind !== "experiment") {
      if (source === "schedule") setCopy(undefined);
      if (source === "v7") setPreview(undefined);
      choose("site");
    }
    if (planLink.kind === "experiment") go(10);
    else if (planLink.kind === "simulate") go(6);
    else setPlanTab(planLink.kind === "fleet" ? "schedule" : planLink.kind);
  }
  const [focusKey, retarget] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const [saved, save] = useState<Record<string, Stored>>(
    study ? { site: study } : {},
  );
  const preset = saved[source];
  const plan = useMemo(
    () =>
      preset?.plan ??
      (source === "example" || source === "reference"
        ? weekPlan(routes)
        : emptyPlan()),
    [preset?.plan, routes, source],
  );
  const options = useMemo(
    () =>
      resolveResources(
        current,
        preset?.options ?? presets(current)[0].options,
        plan.frozen,
      ),
    [preset, current, plan.frozen],
  );
  const error =
    warning === "lockConflict"
      ? resourceSources(current, options, plan.frozen).blocking.length
        ? "Resolve the resource conflict before locking the plan."
        : ""
      : warning;
  const pin =
    source === "schedule"
      ? copy
      : source === "v7"
        ? preview
        : source === "import"
          ? imported
          : undefined;
  const temporary = source === "schedule" || source === "v7";
  const period =
    preset?.period ??
    initialPeriod(plan, source === "schedule" && copy?.demo === "staggered");
  const hasPin = useComparisonStart(
    { site: current, plan, options, period },
    source,
    pin,
    source === "import" ? imported : undefined,
  );
  const history = preset?.history ?? emptyHistory;
  function beforeReplacingExperiment(proceed: () => void) {
    if (temporary && (preset?.edited || hasPin)) confirmDiscard(proceed);
    else proceed();
  }
  function leaveExperiment() {
    const leave = () => {
      choose(source === "schedule" ? (copy?.origin ?? "site") : "site");
      if (source === "schedule") setCopy(undefined);
      else setPreview(undefined);
      setTrace(undefined);
      warn("");
      go(6);
      if (source === "schedule") show("schedule");
      else navigate(6);
    };
    beforeReplacingExperiment(leave);
  }
  const snapshot = { plan, options, period };
  const multi = period.weeks > 1;
  const horizon = {
    weeks: period.weeks,
    repeat: period.demand === "repeat",
    backlog: period.demand === "pool",
  };
  const initialFocus =
    trace?.source === source && trace.plan === plan && trace.options === options
      ? trace.point
      : undefined;
  const setTrace = (point?: ReplayFocus) =>
    follow(point ? { point, plan, options, source } : undefined);
  function setPeriod(next: Period) {
    if (
      next.week === period.week &&
      next.weeks === period.weeks &&
      next.demand === period.demand
    )
      return;
    if (source === "site")
      onStudy?.({ plan, options, period: next, pinned: study?.pinned });
    save((prev) => ({
      ...prev,
      [source]: {
        ...prev[source],
        plan,
        options,
        period: next,
        edited:
          prev[source]?.edited ||
          next.weeks !== period.weeks ||
          next.demand !== period.demand,
      },
    }));
  }
  function apply(next: Snapshot, history: PlanHistory) {
    rememberResults(undefined);
    restoreLot(undefined);
    if (source === "site") onStudy?.({ ...next, pinned: study?.pinned });
    save((prev) => ({ ...prev, [source]: { ...next, history, edited: true } }));
    follow(undefined);
  }
  function step(direction: keyof PlanHistory) {
    const target = travel(history, snapshot, direction);
    if (target) apply(target.snapshot, target.history);
  }
  useEffect(() => {
    if (mode !== "week") return;
    const keys = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== "z" ||
        (event.target instanceof Element &&
          event.target.closest(
            "dialog,input,textarea,select,[contenteditable=true]",
          ))
      )
        return;
      event.preventDefault();
      step(event.shiftKey ? "future" : "past");
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  // Weekly-only screens must never silently replace a campaign.
  const tab = multi && [0, 3, 5].includes(requestedTab) ? 8 : requestedTab;
  const activeTab = planning ? 1 : tab;
  const replay = [0, 3, 8, 9].includes(tab);
  const section: PlanningView = planning
    ? planTab
    : tab === 7
      ? "stock"
      : tab === 8
        ? "dispatch"
        : tab === 9
          ? "shifts"
          : tab === 6 && multi
            ? "results"
            : "weekly";
  const weekly = section === "weekly" || section === "orders";
  const inventoryRun = useMemo(() => {
    if (
      section !== "orders" ||
      (!current.inventory?.length &&
        !options.dynamicMaterials &&
        !current.materials?.some(hasPurchaseTiming))
    )
      return;
    const series = planningSeries({
      site: current,
      plan,
      options,
      weeks: period.weeks,
      repeat: period.demand === "repeat",
      backlog: period.demand === "pool",
    });
    return () => simulatePeriod(current, series, options);
  }, [section, current, plan, options, period.weeks, period.demand]);
  function show(next: PlanningView, orderId?: string) {
    targetLink(undefined);
    scroll.current?.scrollTo(0, 0);
    if (next === "orders" || next === "capacity" || next === "schedule") {
      rememberResults(undefined);
      linkOrder(orderId);
      returnTo(next === "orders" && !planning ? tab : undefined);
      setPlanTab(next);
      if (!planning) openPlanning?.();
    } else {
      navigate(
        next === "stock"
          ? 7
          : next === "dispatch"
            ? 8
            : next === "shifts"
              ? 9
              : 6,
      );
    }
  }
  function trySchedule(trial: WeekStudy, demo: boolean | "staggered" = false) {
    setCopy({
      origin: source === "schedule" ? (copy?.origin ?? "site") : source,
      site: trial.site,
      demo,
    });
    save((prev) => ({
      ...prev,
      schedule: {
        plan: { ...trial.plan, frozen: false },
        options: trial.options,
        period: demo ? initialPeriod(trial.plan, demo === "staggered") : period,
      },
    }));
    choose("schedule");
    update((n) => n + 1);
    setPlanTab("schedule");
    if (demo === "staggered") navigate(7);
    else {
      go(6);
      show("schedule");
    }
  }
  function set(
    nextPlan: WeekPlan,
    nextOptions: WeekOptions,
    title?: string,
    nextPeriod = period,
  ) {
    if (nextPlan === plan && equivalent(options, nextOptions) && preset) return;
    if (nextPlan.frozen && !plan.frozen) {
      const problem = resourceSources(current, nextOptions).blocking[0];
      if (problem) {
        warn("lockConflict");
        return;
      }
    }
    const label =
      title ??
      (nextPlan !== plan
        ? "order change"
        : options.outageMinutes !== nextOptions.outageMinutes ||
            options.outageAsset !== nextOptions.outageAsset
          ? "technical stop"
          : options.production24 !== nextOptions.production24 ||
              options.lab24 !== nextOptions.lab24 ||
              options.logistics24 !== nextOptions.logistics24
            ? "shift change"
            : "settings change");
    warn("");
    apply(
      { plan: nextPlan, options: nextOptions, period: nextPeriod },
      changePlan(history, snapshot, label),
    );
  }
  function navigate(i: number) {
    targetLink(undefined);
    restoreLot(undefined);
    if (i !== 8 && i !== 3) rememberResults(undefined);
    if (i === 1) {
      show("orders");
      return;
    }
    if ([0, 3, 8, 9].includes(i)) chooseReplay(i);
    go(i);
    if (planning) openSimulation?.();
    scroll.current?.scrollTo(0, 0);
  }
  function backToResults() {
    if (resultsWeek !== undefined && resultsWeek !== period.week)
      setPeriod({ ...period, week: Math.min(resultsWeek, period.weeks) });
    navigate(6);
    restoreLot(resultOrigin?.lotId);
  }
  function openStudy(file: OpenedStudy) {
    const { plan, options, period } = file.study;
    setImported(file);
    save((prev) => ({ ...prev, import: { period, plan, options } }));
    update((n) => n + 1);
    choose("import");
    setTrace(undefined);
    warn("");
    if (file.comparison) navigate(4);
    else if (planning) show("schedule");
    else navigate(6);
  }
  const view = useComparisonView(source, horizon);
  const importedRef = view.session?.references.import;
  const hasUnsavedImport =
    !!saved.import?.edited ||
    (!!imported &&
      importedRef?.identity === imported &&
      importedRef.pinned !== imported.comparison?.baseline);
  const comparison = !planning && tab === 4 && current.recipeVersion === 6;
  const stale =
    source === "site" && preset && !routesAvailable(site, preset, routes);
  const canOpenFleet = !stale && !plan.frozen && plan.orders.length > 0;
  useEffect(() => {
    onActivePlan({
      temporary,
      hasUnsavedImport,
      snapshot: source === "site" ? undefined : current,
      options,
      frozen: plan.frozen,
      canOpenFleet,
    });
  }, [
    onActivePlan,
    temporary,
    hasUnsavedImport,
    source,
    current,
    options,
    plan.frozen,
    canOpenFleet,
  ]);
  function explore(trial: WeekStudy, modelId?: string, seed = 1) {
    beforeReplacingExperiment(() => {
      if (source === "schedule") setCopy(undefined);
      setPreview(trial);
      setDeliveryModel(modelId ? { id: modelId, seed } : undefined);
      save((prev) => ({
        ...prev,
        v7: {
          plan: trial.plan,
          options: trial.options,
        },
      }));
      choose("v7");
      update((n) => n + 1);
      onMode("week");
      navigate(modelId ? 1 : 6);
    });
  }
  const [hasWeek, rememberWeek] = useState(mode === "week");
  if (!hasWeek && mode === "week") rememberWeek(true);
  const detail =
    mode === "process" ? (
      <ProcessAnalysis
        site={site}
        study={study}
        trial={trial}
        onTrial={onTrial}
        edit={onEditModel}
        orderPlan={
          source === "site" && !stale
            ? {
                plan,
                routes,
                unlock: () =>
                  set({ ...plan, frozen: false }, options, "unlock week"),
                apply: (next, id) => {
                  set(next, options, "check on " + id);
                  linkOrder(id);
                  update((n) => n + 1);
                  onMode("week");
                  navigate(multi ? 6 : 5);
                },
              }
            : undefined
        }
        tryWeek={(modelId, seed) =>
          explore(
            {
              site,
              plan: { ...emptyPlan(), campaign: 1 },
              options: presets(site)[0].options,
            },
            modelId,
            seed,
          )
        }
        back={() => onMode("week")}
      />
    ) : mode === "baseline" ? (
      <div className="ww">
        <div className="ww-shell">
          <header className="ww-head">
            <div>
              <small>The Plant · Simulation</small>
              <h2>Baseline</h2>
            </div>
            <div className="ww-tools">
              <button onClick={() => onMode("week")}>
                <ArrowLeft size={16} /> Back to production week
              </button>
            </div>
          </header>
          <BaselineV7
            site={site.weekProfile === "v7" ? site : undefined}
            onExplore={(trial) => explore(trial)}
          />
        </div>
      </div>
    ) : mode === "batch" ? (
      <div className="ww-single">
        <button onClick={() => onMode("week")}>
          <ArrowLeft size={15} /> Back to production week
        </button>
        <BatchSimulation
          key={JSON.stringify(initialBatch)}
          initialBatch={initialBatch}
          site={site}
          onProcess={onProcess}
          onLocate={onLocate}
        />
      </div>
    ) : null;
  return (
    <>
      {detail}
      {hasWeek && (
        <KeepView mode={mode === "week" ? "visible" : "hidden"}>
          <div ref={scroll} className="ww">
            <div className="ww-shell">
              {historyHost &&
                createPortal(
                  <>
                    {(["past", "future"] as const).map((direction) => {
                      const title = history[direction].at(-1)?.title;
                      const label = direction === "past" ? "Undo" : "Redo";
                      return (
                        <button
                          key={direction}
                          className="sb-icon"
                          aria-label={label}
                          disabled={!title}
                          onClick={() => step(direction)}
                          title={label + " " + (title ?? "plan change")}
                        >
                          {direction === "past" ? (
                            <Undo2 size={18} />
                          ) : (
                            <Redo2 size={18} />
                          )}
                        </button>
                      );
                    })}
                  </>,
                  historyHost,
                )}
              <header className="ft-session">
                <div>
                  <h2>
                    {!planning && tab === 10
                      ? "Simulation experiments"
                      : source === "schedule"
                        ? copy?.demo === "staggered"
                          ? "Example schedule"
                          : copy?.demo
                            ? "M2 → F2"
                            : "Plan copy"
                        : source === "v7"
                          ? "Experiment copy"
                          : planning
                            ? "Production plan"
                            : comparison
                              ? "Compare scenarios"
                              : multi
                                ? "Campaign results"
                                : "Production week"}
                  </h2>
                  <span>
                    {temporary ? "Temporary copy · " : ""}
                    {comparison
                      ? "Comparing " +
                        view.period.weeks +
                        (view.period.weeks === 1 ? " week" : " weeks")
                      : multi && !planning && tab === 6
                        ? period.weeks + " week plan"
                        : multi
                          ? "Week " + period.week + " of " + period.weeks
                          : plan.orders.length +
                            " " +
                            (plan.orders.length === 1 ? "order" : "orders") +
                            " · 1 week"}
                    {(comparison ? view.period.repeat : horizon.repeat)
                      ? " · Repeat weekly"
                      : ""}
                  </span>
                </div>
                <div className="ft-session-actions">
                  {history.past.length > 0 && (
                    <button className="ft-step" onClick={() => step("past")}>
                      <Undo2 size={14} /> Undo {history.past.at(-1)?.title}
                    </button>
                  )}
                  {temporary && (
                    <button onClick={leaveExperiment}>Leave experiment</button>
                  )}
                  {!planning &&
                    source !== "schedule" &&
                    tab === 6 &&
                    current.weekProfile === "v7" && (
                      <button
                        className="ft-try"
                        onClick={() => {
                          try {
                            trySchedule(
                              exampleSchedule(current, options),
                              "staggered",
                            );
                          } catch (e) {
                            warn(
                              e instanceof Error
                                ? e.message
                                : "Check the production routes.",
                            );
                          }
                        }}
                      >
                        Load example schedule <ArrowRight size={14} />
                      </button>
                    )}
                  {!visitor && (
                    <div className="ww-tools">
                      <select
                        aria-label="Plant model"
                        value={source}
                        onChange={(e) => {
                          choose(e.target.value);
                          warn("");
                          if (planning) show("schedule");
                          else navigate(6);
                        }}
                      >
                        {preview && (
                          <option value="v7">
                            The Plant · Experiment copy
                          </option>
                        )}
                        {copy && (
                          <option value="schedule">
                            Planning · Experiment copy
                          </option>
                        )}
                        <option value="site">My plant · {site.name}</option>
                        <option value="example">
                          Prepreg campus · Example week
                        </option>
                        <option value="reference">
                          Plant 07 · Reference week
                        </option>
                        {imported && (
                          <option value="import">
                            Import · {imported.study.site.name}
                          </option>
                        )}
                      </select>
                      <StudyTransfer
                        current={{
                          study: { site: current, plan, options, period },
                          comparison:
                            comparison && view.baseline
                              ? { baseline: view.baseline, mode: view.mode }
                              : undefined,
                        }}
                        replaceEdited={hasUnsavedImport}
                        onImport={openStudy}
                        onError={warn}
                      />
                    </div>
                  )}
                </div>
              </header>
              {source === "import" && imported && (
                <ImportRecord
                  key={revision}
                  file={imported}
                  edited={hasUnsavedImport}
                />
              )}
              {source === "schedule" &&
                copy?.origin === "site" &&
                copy.site !== site && (
                  <div className="ww-lab">
                    <span>
                      The plant changed. This experiment still uses the previous
                      model. Only compatible planning steps stay in Undo after
                      updating.
                    </span>
                    <button
                      onClick={() => {
                        if (!compatible(site, { plan, options })) {
                          warn(
                            "The edited plant no longer supports this plan. Keep the existing copy or start a new one.",
                          );
                          return;
                        }
                        setCopy({ ...copy, site });
                        save((prev) => ({
                          ...prev,
                          schedule: {
                            ...prev.schedule,
                            plan,
                            options,
                            period,
                            history: rebaseHistory(history, site),
                          },
                        }));
                        setTrace(undefined);
                        warn("");
                      }}
                    >
                      Use updated model and reset comparison
                    </button>
                  </div>
                )}
              <nav
                className="ft-views"
                aria-label={planning ? "Planning views" : "Simulation views"}
              >
                {planning ? (
                  planTools.map(([key, title, Icon]) => (
                    <button
                      key={key}
                      aria-pressed={section === key}
                      onClick={() => show(key)}
                    >
                      <Icon size={16} />
                      {title}
                    </button>
                  ))
                ) : (
                  <>
                    <button
                      aria-pressed={
                        !replay && tab !== 4 && tab !== 2 && tab !== 10
                      }
                      onClick={backToResults}
                    >
                      <ChartNoAxesCombined size={16} />
                      Results
                    </button>
                    <button
                      aria-pressed={replay}
                      onClick={() =>
                        navigate(multi && replayTab !== 9 ? 8 : replayTab)
                      }
                    >
                      <PlantMap size={16} />
                      Replay
                    </button>
                    <button
                      aria-pressed={tab === 4 || tab === 2}
                      onClick={() =>
                        navigate(current.recipeVersion === 6 ? 4 : 2)
                      }
                    >
                      <GitFork size={16} />
                      Compare
                    </button>
                    <button
                      aria-pressed={tab === 10}
                      onClick={() => navigate(10)}
                    >
                      <FlaskConical size={16} />
                      Experiments
                    </button>
                  </>
                )}
              </nav>
              {!planning && replay && (
                <nav className="ft-detail" aria-label="Replay tools">
                  {replayTools.map(([i, title, Icon]) =>
                    multi && (i === 0 || i === 3) ? null : (
                      <button
                        key={i}
                        aria-pressed={tab === i}
                        onClick={() => navigate(i)}
                      >
                        <Icon size={14} />
                        {title}
                      </button>
                    ),
                  )}
                  {!multi && (
                    <button onClick={() => navigate(5)}>Week review</button>
                  )}
                </nav>
              )}
              {!planning && (tab === 5 || tab === 7) && (
                <nav className="ft-detail" aria-label="Result details">
                  <button aria-pressed={tab === 7} onClick={() => navigate(7)}>
                    <Snowflake size={15} />
                    Freezer
                  </button>
                  {tab !== 7 && (
                    <>
                      {!multi && (
                        <button
                          aria-pressed={tab === 5}
                          onClick={() => navigate(5)}
                        >
                          Week review
                        </button>
                      )}
                      <button onClick={() => show("orders")}>Orders</button>
                      {source === "site" && (
                        <button onClick={() => onMode("process")}>
                          Bottleneck analysis
                        </button>
                      )}
                    </>
                  )}
                  {tab === 7 && (
                    <button onClick={() => navigate(8)}>Dispatch</button>
                  )}
                </nav>
              )}
              {!planning &&
                resultsWeek !== undefined &&
                (tab === 8 || tab === 3) && (
                  <button className="ft-back" onClick={backToResults}>
                    ← Back to results{multi ? " · Week " + resultsWeek : ""}
                  </button>
                )}
              {planning &&
                section === "orders" &&
                orderReturn !== undefined && (
                  <button
                    className="ft-back"
                    onClick={() => navigate(orderReturn)}
                  >
                    ← Back to{" "}
                    {orderReturn === 7
                      ? "freezer"
                      : orderReturn === 3
                        ? "lot"
                        : orderReturn === 5
                          ? "week review"
                          : "results"}
                  </button>
                )}
              {!stale && (
                <ResourceCheck
                  site={current}
                  options={options}
                  frozen={plan.frozen}
                  onChange={(next) => set(plan, next, "resource source")}
                  openPeople={source === "site" ? openPeople : undefined}
                  locate={source === "site" ? onLocate : undefined}
                />
              )}
              {error && (
                <p role="alert" className="ww-alert">
                  {error}
                </p>
              )}
              <SimulationWorkspace
                key={source}
                active={!planning && tab === 10 && mode === "week" && !stale}
                live={source === "site"}
                period={period}
                site={current}
                plan={plan}
                options={options}
                orders={() => show("orders")}
                apply={(next, id) => {
                  set(next, options, "receiving check on " + id);
                  update((n) => n + 1);
                }}
              />
              {stale ? (
                <section className="ww-card ww-empty">
                  <h3>Check saved plan</h3>
                  <p>
                    A route or machine is missing. Repair the model to keep your
                    plan. Loading example orders replaces all orders and resets
                    the planning settings.{" "}
                    {visitor
                      ? "Check the plan before changing the routes."
                      : "Save your work first if needed."}
                  </p>
                  <button onClick={() => onProcess()}>Open processes</button>
                  {plan.frozen ? (
                    <button
                      onClick={() => set({ ...plan, frozen: false }, options)}
                    >
                      Unlock week
                    </button>
                  ) : (
                    routes.length > 0 && (
                      <button
                        onClick={() =>
                          set(weekPlan(routes), presets(site)[0].options)
                        }
                      >
                        Replace with example orders
                      </button>
                    )
                  )}
                </section>
              ) : !planning && tab === 10 ? null : routes.length ||
                current.workflows?.length ||
                plan.orders.length ||
                (section === "orders" &&
                  (current.inventory?.length ||
                    activeLink?.kind === "orders")) ? (
                <>
                  <ProductionPlanning
                    key={"plan-" + source + "-" + revision + "-" + scheduleKey}
                    fleetLink={
                      activeLink?.kind === "fleet" ? activeLink.key : undefined
                    }
                    {...{
                      site: current,
                      plan,
                      options,
                      routes,
                      period,
                      setPeriod,
                      mode: section,
                      show,
                      trace: initialFocus,
                      setTrace,
                    }}
                    change={set}
                    editModel={source === "site" ? onEditModel : undefined}
                    restoredLot={restoredLot}
                    onResultLot={rememberResults}
                    copy={trySchedule}
                    trial={source === "schedule"}
                    demo={source === "schedule" && copy?.demo === true}
                    staggered={
                      source === "schedule" && copy?.demo === "staggered"
                    }
                    inspect={(id) => {
                      viewLot(id);
                      retarget((k) => k + 1);
                      navigate(3);
                    }}
                  />
                  {section === "orders" && (
                    <Procurement
                      simulate={inventoryRun}
                      editModel={source === "site" ? onEditModel : undefined}
                      key={activeLink?.key}
                      site={current}
                      study={{ plan, options, period }}
                      openMaterials={
                        activeLink?.kind === "orders" && !!activeLink.materialId
                          ? openMaterials
                          : undefined
                      }
                      linkedMaterial={
                        activeLink?.kind === "orders"
                          ? site.materials?.find(
                              (m) => m.id === activeLink.materialId,
                            )
                          : undefined
                      }
                      separateModel={current !== site}
                    />
                  )}
                  {!visitor && onCopy && !!plan.orders.length && (
                    <div className="ww-db">
                      {source === "site" &&
                        onStudy &&
                        (study ? (
                          <span>Plan &amp; experiment</span>
                        ) : (
                          <button
                            onClick={() => onStudy({ plan, options, period })}
                          >
                            Save weekly plan
                          </button>
                        ))}
                      <button
                        onClick={() =>
                          onCopy({
                            site: current,
                            study: { plan, options, period },
                          })
                        }
                      >
                        Save a copy of the experiment
                      </button>
                    </div>
                  )}
                  <KeepView mode={weekly ? "visible" : "hidden"}>
                    <WeekRun
                      key={[
                        source,
                        revision,
                        focusKey,
                        section === "orders" ? lastLink?.key : undefined,
                      ].join("-")}
                      horizon={horizon}
                      onResultLot={rememberResults}
                      restoredLot={restoredLot}
                      selectedLot={selectedLot}
                      linkedOrder={linkedOrder}
                      inspectOrder={(id) => {
                        viewLot(id);
                        retarget((k) => k + 1);
                        navigate(3);
                      }}
                      openOrder={(id, lot) => {
                        viewLot(lot);
                        show("orders", id);
                      }}
                      initialFocus={
                        initialFocus?.lotId === selectedLot
                          ? initialFocus
                          : undefined
                      }
                      schedule={
                        openPlanning
                          ? (point) => {
                              focusSchedule((k) => k + 1);
                              viewLot(point.lotId);
                              follow({ point, plan, options, source });
                              scroll.current?.scrollTo(0, 0);
                              setPeriod({
                                ...period,
                                week: Math.min(
                                  period.weeks,
                                  1 + Math.floor(point.minute / WEEK),
                                ),
                              });
                              show("schedule");
                            }
                          : undefined
                      }
                      initialModel={source === "v7" ? deliveryModel : undefined}
                      edit={source === "site" ? onEditModel : undefined}
                      {...{
                        site: current,
                        routes,
                        plan,
                        options,
                        tab: weekly ? activeTab : 6,
                        navigate,
                        set,
                        source,
                      }}
                    />
                  </KeepView>
                </>
              ) : (
                <section className="ww-card ww-empty">
                  <TriangleAlert size={20} />
                  <h3>No complete production route</h3>
                  <p>
                    Set up a product and its route in Processes. For resin, link
                    a mixer to a delivery. For prepreg, add both films, a tape
                    line, a slitter and an output for slit tapes.
                  </p>
                  {issues.slice(0, 5).map((x) => (
                    <p key={x}>{x}</p>
                  ))}
                  {source === "site" && (
                    <button onClick={() => onProcess()}>Open processes</button>
                  )}
                  {!visitor && (
                    <button onClick={() => choose("example")}>
                      Open example week
                    </button>
                  )}
                </section>
              )}
              {tab === 6 && !planning && (
                <div className="ft-more ft-detail">
                  <button onClick={() => show("orders")}>Orders</button>
                  {source === "site" && (
                    <button onClick={() => onMode("process")}>
                      Bottleneck analysis
                    </button>
                  )}
                  <button onClick={() => onMode("baseline")}>Baseline</button>
                  <button onClick={() => onMode("batch")}>
                    Single batch <ArrowRight size={14} />
                  </button>
                </div>
              )}
              {!planning && (tab === 6 || tab === 4) && (
                <details className="ww-notes">
                  <summary>
                    <Info size={14} />{" "}
                    {source === "example" ? "Two-line example" : "Weekly model"}{" "}
                    · Assumptions and storage
                  </summary>
                  <p>
                    {comparison
                      ? "A week runs from Monday at 06:00 to the next Monday at 06:00. In a full-year run, work in progress, materials and open orders carry over from week to week."
                      : "Monday at 06:00 to the next Monday at 06:00. The map shows simulated time. The figures cover the entire week."}{" "}
                    The run starts with no lots in progress. Opening freezer
                    stock stays reserved throughout.{" "}
                    {visitor
                      ? "Use the presets to compare production, lab and logistics coverage."
                      : "My plant uses the draft in the builder. Example weeks have their own routes and recipes."}
                  </p>
                  <p>
                    Both films in a pair use resin from the same lot. Purchased
                    inputs use assigned stock and the delivery plan.{" "}
                    {current.recipeVersion === 6 &&
                      "When plant workflows are active, receiving, oven time, transport and creeling can delay the start."}{" "}
                    The tape line needs both films released. The tape recipe
                    sets the number, length and width of master rolls per
                    reference run. The slitting bill of materials must match
                    this length. Older recipes use the length in the slitting
                    bill of materials and a usable width of 1 m. The area
                    calculation does not deduct edge trim.
                  </p>
                  <p>
                    Shifts change every eight hours. At lot changes, matrix
                    changeover times add to the recipe phases. Pickups and
                    retrievals share vehicles and follow the logistics shift.{" "}
                    {options.dynamicLogistics
                      ? "Drivers and vehicles stay booked through unloading. Vehicles travel empty from the last drop-off to the next pickup as needed."
                      : "Vehicles return after each trip. Roll transfers have fixed times."}{" "}
                    Samples have fixed transport times. The freezer must
                    accommodate the full resin lot. With pallet supply, each
                    pallet leaves the freezer only once it has a thawing slot.
                    Pickup for the film line frees that slot. With whole-lot
                    supply, all thawing slots stay reserved until the last resin
                    draw.
                  </p>
                  <p>
                    Standard checks always release the lot. A process added in
                    Orders must reach its selected release step. A standalone
                    delivery contributes to order completion and uses plant
                    resources without producing slit tapes or resin. This model
                    excludes random breakdowns. Configured components use
                    operating hours. Kanban rules use the material quantity per
                    slot and the logistics fleet.{" "}
                    {current.recipeVersion === 6 &&
                      "Rewinding stock can occupy staff, vehicles and labs. It adds no released area."}{" "}
                    If a lot expires, previously released slit tapes stay
                    released. Check the assumed times against plant data.
                  </p>
                  {routes.some((r) => "shipping" in r) && (
                    <p>
                      Direct sales use mixers, the lab, the freezer and
                      logistics. Resin goes straight from the freezer to
                      shipping without thawing. The model tracks resin in kg
                      separately from slit tape area.
                    </p>
                  )}
                  {!visitor && (
                    <p>
                      Engine {STUDY_ENGINE}. Export saves inputs and a summary
                      for the active plan. In Compare you can include the
                      baseline and selected horizon. Files contain plant data,
                      free text and coded crew information. Review before
                      sharing. Importing a file or running a simulation leaves
                      the plant in the builder unchanged.
                    </p>
                  )}
                </details>
              )}
            </div>
          </div>
        </KeepView>
      )}
    </>
  );
}

type RunProps = {
  onResultLot: (week: number, lotId: string) => void;
  restoredLot?: string;
  linkedOrder?: string;
  inspectOrder: (id: string) => void;
  openOrder: (id: string, lot: string) => void;
  selectedLot?: string;
  initialFocus?: ReplayFocus;
  schedule?: (point: ReplayFocus) => void;
  initialModel?: { id: string; seed: number };
  edit?: Props["onEditModel"];
  source: string;
  site: Site;
  routes: ReturnType<typeof planningRoutes>["routes"];
  plan: WeekPlan;
  options: WeekOptions;
  horizon: { weeks: number; repeat: boolean; backlog: boolean };
  tab: number;
  navigate: (i: number) => void;
  set: (p: WeekPlan, o: WeekOptions) => void;
};
function WeekRun(props: RunProps) {
  const { site, plan, options, routes, initialModel, set, navigate } = props;
  const checks = useMemo(() => processIssues(site, plan), [site, plan]);
  if (props.tab === 1 && !checks.length) return <OrderEditor {...props} />;
  if (!plan.orders.length || checks.length)
    return (
      <>
        {checks.length > 0 && (
          <div className="ww-alert" role="alert">
            <b>Check processes before running the week</b>
            {checks.map((message, i) => (
              <p key={i}>{message}</p>
            ))}
          </div>
        )}
        <WeekPlanner
          {...{ site, initialModel, routes, plan }}
          onChange={(p) => {
            set(p, options);
            navigate(1);
          }}
        />
      </>
    );
  return <ScheduledWeek {...props} />;
}

// Keep the order book independent of the run. A comparison is opt-in and
// expires when the user leaves this view. The open order stays editable.
function OrderEditor({
  site,
  plan,
  options,
  routes,
  initialModel,
  linkedOrder,
  inspectOrder,
  set,
  edit,
  horizon,
}: RunProps) {
  const [compare, show] = useState(false);
  const run = useMemo(
    () =>
      compare && plan.orders.length
        ? simulateWeek(site, plan, options)
        : undefined,
    [compare, site, plan, options],
  );
  return (
    <>
      {plan.orders.length > 0 && (
        <div className="ww-lab">
          <span>
            {compare
              ? "Simulated results update with your edits. They do not change targets."
              : "The plan shows release windows and customer commitments."}
            {horizon.weeks > 1 && " The comparison covers week 1."}
          </span>
          <button
            type="button"
            aria-pressed={compare}
            onClick={() => show(!compare)}
          >
            {compare ? "Hide simulated week" : "Compare simulated week"}
          </button>
        </div>
      )}
      {run && !run.issues.length && <WeekSummary plan={plan} custom={run} />}
      {run && <ProcurementResults site={site} run={run} editModel={edit} />}
      {!!run?.issues.length && (
        <div className="ww-alert" role="alert">
          {run.issues.slice(0, 4).join(" ")}
        </div>
      )}
      <WeekPlanner
        {...{ site, initialModel, routes, plan, run }}
        initialOrder={linkedOrder}
        onChange={(p) => set(p, options)}
        inspect={inspectOrder}
      />
    </>
  );
}

function processSummary(custom: WeekResult) {
  const processes = custom.lots.flatMap((lot) =>
    (lot.processRuns ?? [])
      .filter((p) => !p.sharedWith)
      .map((process) => ({ lot, process })),
  );
  const held = processes.filter((p) => p.process.released === false);
  const released = processes.filter((p) => p.process.released);
  const effort = processes.reduce(
    (sum, p) => sum + p.process.result.personMinutes,
    0,
  );
  return { processes, held, released, effort };
}

function WeekSummary({
  plan,
  custom,
  base,
}: {
  plan: WeekPlan;
  custom: WeekResult;
  base?: WeekResult;
}) {
  const savings = mixSavings(custom.lots);
  const later = custom.totalOrders - custom.dueOrders;
  const deliveriesOnly = plan.orders.every(
    (o) => o.process?.stage === "delivery",
  );
  const { held, released, effort } = processSummary(custom);
  const delta = custom.area - (base?.area ?? 0);
  return (
    <div className="ww-kpis" aria-label="Weekly results" role="region">
      {deliveriesOnly ? (
        <>
          <div>
            <span>Deliveries completed</span>
            <strong>
              {released.length} / {custom.lots.length}
            </strong>
            <small>{held.length} held</small>
          </div>
          <div>
            <span>Process labor</span>
            <strong>{duration(effort)}</strong>
            <small>{qty(effort)} person-min</small>
          </div>
        </>
      ) : (
        <>
          <TapeResults
            run={custom}
            releaseComparison={
              !base
                ? undefined
                : signed(delta) +
                  " m² vs shift A" +
                  (!custom.plannedSaleKg && base.area
                    ? " (" +
                      signed(Math.round((delta / base.area) * 1000) / 10) +
                      " %)"
                    : "")
            }
          />
          {savings.checks > 0 && (
            <div>
              <span>Mixes avoided at release</span>
              <strong>
                {savings.batches} / {savings.checks}
              </strong>
              <small>
                {qty(savings.resinKg)} kg resin · {qty(savings.paperM)} m paper
              </small>
            </div>
          )}
          {custom.plannedSaleKg > 0 && (
            <div>
              <span>Direct resin sales</span>
              <strong>{qty(custom.saleKg)} kg</strong>
              <small>
                {qty(custom.plannedSaleKg)} kg planned
                {base &&
                  " · " +
                    signed(custom.saleKg - base.saleKg) +
                    " kg vs shift A"}
              </small>
            </div>
          )}
        </>
      )}
      <div>
        <span>On-time delivery</span>
        <strong>
          {custom.onTime} / {custom.totalOrders}
        </strong>
        <small>
          {later ? (
            <>
              {Math.round((100 * custom.onTime) / custom.totalOrders)}% of all
              orders · {later} due after this week
              <br />
              {custom.dueOrders
                ? `Due this week · ${custom.dueOnTime}/${custom.dueOrders} (${Math.round((100 * custom.dueOnTime) / custom.dueOrders)}%)`
                : "None due this week"}
            </>
          ) : custom.totalOrders ? (
            Math.round((100 * custom.onTime) / custom.totalOrders) +
            "% on time and in full"
          ) : (
            "No orders"
          )}
        </small>
      </div>
      <LotBalance lots={custom.lots} />
    </div>
  );
}

function ScheduledWeek({
  onResultLot,
  restoredLot,
  openOrder,
  selectedLot,
  initialFocus,
  schedule,
  source,
  site,
  routes,
  plan,
  options,
  horizon,
  tab,
  navigate,
  set,
  edit,
}: RunProps) {
  const [shift, chooseShift] = useState<ShiftSelection>();
  const [fromReview, openTrace] = useState(!!selectedLot);
  const [minute, seek] = useState(initialFocus?.minute ?? 4 * 1440 + 45);
  const [station, locate] = useState<string | undefined>(initialFocus?.assetId);
  const [lotId, select] = useState(selectedLot ?? "");
  const [proposal, suggest] = useState<{
    why: string;
    previous: WeekOptions;
  }>();
  const [pickedEvent, focusEvent] = useState<WeekEvent>();
  const fixed = useMemo(
    () =>
      presets(site, options).map((x) => ({
        ...x,
        run: simulateWeek(site, plan, x.options),
      })),
    [site, plan, options],
  );
  const selected = fixed.find((s) => equivalent(s.options, options));
  const custom = useMemo(
    () => selected?.run ?? simulateWeek(site, plan, options),
    [selected, plan, site, options],
  );
  const id = custom.lots.find((l) => l.id === lotId)?.id ?? custom.lots[0]?.id;
  const reference = useMemo(
    () => (proposal ? simulateWeek(site, plan, proposal.previous) : undefined),
    [proposal, plan, site],
  );
  const { processes, held, released, effort } = processSummary(custom);
  const outtime = useOuttimeView();
  const [setting, focusSetting] = useState<string>();
  const inSeries = useComparisonView(source, horizon).reference?.monteCarlo;
  const tracked = custom.lots.find((l) => l.id === id);
  const resinOrder =
    tracked && plan.orders.find((o) => o.id === tracked.orderId);
  const resinRoute = tracked && routes.find((r) => r.id === tracked.routeId);
  function updateTrial(
    patch: Pick<
      WeekOrder,
      | "resinReview"
      | "resinSupply"
      | "filmTrial"
      | "filmRolls"
      | "filmCampaign"
      | "filmReuse"
    >,
  ) {
    if (plan.frozen || !resinOrder) return;
    let edited = { ...resinOrder, ...patch };
    if (!edited.resinReview) delete edited.resinReview;
    if (!edited.resinSupply) delete edited.resinSupply;
    if (!edited.filmTrial) delete edited.filmTrial;
    if (!edited.filmRolls) delete edited.filmRolls;
    if (!edited.filmRolls || !edited.filmCampaign) delete edited.filmCampaign;
    if (!edited.filmCampaign || !edited.filmReuse) delete edited.filmReuse;
    if (
      edited.bookings?.length &&
      (edited.filmRolls !== resinOrder.filmRolls ||
        !!edited.filmCampaign?.crossBatch !==
          !!resinOrder.filmCampaign?.crossBatch) &&
      resinRoute &&
      routeForOrder(resinRoute, edited)
    )
      edited = pruneBookings(edited, resinRoute);
    set(
      {
        ...plan,
        orders: plan.orders.map((o) => (o === resinOrder ? edited : o)),
      },
      options,
    );
  }
  const focus =
    pickedEvent && custom.events.includes(pickedEvent)
      ? pickedEvent
      : focusedEvent(custom.events, initialFocus);
  function jump(at: number, assetId?: string, event?: WeekEvent) {
    if (event) {
      focusEvent(event);
      select(event.lotId);
    }
    locate(assetId);
    seek(at);
    navigate(0);
  }
  function showShift(selection: ShiftSelection) {
    chooseShift(selection);
    navigate(5);
  }
  const cut = custom.lots.flatMap((l) =>
    l.items.filter((i) => i.kind === "slit"),
  );
  const cutArea = cut.reduce((n, item) => n + item.area, 0);
  const pending = custom.lots
    .filter((l) => l.status === "open")
    .flatMap((l) =>
      l.items.filter((i) => i.kind === "slit" && i.release === undefined),
    )
    .reduce((n, item) => n + item.area, 0);
  const labStop =
    site.recipeVersion === 6 &&
    custom.events.some(
      (e) =>
        e.kind === "closed" &&
        site.assets.some((a) => a.kind === "lab" && a.id === e.assetId),
    );
  function change(o: WeekOptions) {
    set(plan, o);
  }
  function inspect(id: string, at: number, event?: WeekEvent) {
    openTrace(tab === 5 || tab === 3);
    focusEvent(event);
    select(id);
    seek(at);
    navigate(3);
  }
  function test(event: WeekEvent) {
    const machine = site.assets.find((a) => a.id === event.assetId);
    const lab =
      machine?.kind === "lab" ||
      event.service === "lab" ||
      event.resinWait ||
      event.label.includes("Lab");
    let next = { ...options },
      why = "Change one setting at a time and check the effect.";
    if (event.kind === "staff") {
      next.crewBonus = Math.min(30, options.crewBonus + 1);
      why = "Add one relief operator per shift.";
    } else if (event.label === "Technical stop") {
      delete next.outageAsset;
      delete next.outageStart;
      delete next.outageMinutes;
      why = "Remove the technical stop from this run.";
    } else if (event.kind === "closed") {
      if (event.service === "logistics" || event.label.includes("Logistics"))
        next.logistics24 = true;
      else if (lab) next.lab24 = true;
      else next.production24 = true;
      why = "Staff the affected shift at the weekend.";
    } else if (event.label === "Driver busy") {
      next.drivers = Math.min(200, effectiveDrivers(options) + 1);
      why = "Add one driver. The vehicle count stays the same.";
    } else if (event.service === "logistics") {
      next = fleetSettings(options, Math.min(200, options.vehicles + 1));
      why = "Test one extra vehicle.";
    } else if (event.label === "Customer pickup window") {
      next.pickupHours = Math.max(
        1,
        Math.floor((options.pickupHours ?? 1) / 2),
      );
      why = "Test a shorter interval between customer pickups.";
    } else if (
      machine?.kind === "room" &&
      !site.products.some((p) => p.shippingId === machine.id)
    ) {
      next.thawSlots = (options.thawSlots ?? machine.capacity) + 1;
      why = "Test one extra thawing slot.";
    } else if (
      machine?.kind === "freezer" &&
      !event.label.includes("Vehicle") &&
      !lab
    ) {
      next.freezerSlots = (options.freezerSlots ?? machine.capacity) + 1;
      why = "Test one extra freezer slot.";
    } else if (lab) {
      next = stationSettings(options, Math.min(200, options.labSlots + 1));
      why = "Add a test station up to the lab’s capacity.";
    } else if (event.kind === "blocked" || event.label.includes("Vehicle")) {
      next = fleetSettings(options, Math.min(200, options.vehicles + 1));
      why = "Add another vehicle.";
    } else if (machine && isMachine(machine) && event.kind === "wait") {
      const undo = options.fasterAsset === machine.id;
      next.fasterAsset = undo ? undefined : machine.id;
      why = undo
        ? machine.name + " will use its original recipe time again."
        : "Reduce recipe time only on " +
          machine.name +
          " by 10%. The changeover matrix stays the same.";
    }
    suggest({
      why: event.lotId + " · " + event.label + " · " + why,
      previous: options,
    });
    change(next);
    navigate(2);
  }
  return (
    <>
      {(tab === 2 || (tab === 4 && !inSeries)) && (
        <>
          <p className="wh-mode-hint">
            Choosing a shift updates the active{" "}
            {source === "site" ? "plan" : "experiment"} and its results. Use
            Undo to revert.
          </p>
          <div
            className="ww-scenarios"
            role="group"
            aria-label="Compare shift patterns"
          >
            {fixed.map((s) => (
              <button
                key={s.name}
                aria-pressed={s === selected}
                onClick={() => {
                  set(plan, s.options);
                  suggest(undefined);
                }}
              >
                {s.name}
              </button>
            ))}
            <button
              aria-pressed={tab === 2}
              onClick={() => {
                navigate(2);
              }}
            >
              <SlidersHorizontal size={14} />
              Custom experiment
            </button>
          </div>
        </>
      )}
      {tab === 4 && site.recipeVersion === 6 ? (
        <HorizonComparison
          openSetting={(field) => {
            focusSetting(field);
            navigate(2);
          }}
          site={site}
          plan={plan}
          options={options}
          source={source}
          horizon={horizon}
        />
      ) : (
        <>
          {horizon.weeks > 1 && tab !== 2 && (
            <p className="ww-notes">
              Week 1 detail · Return to Results for all {horizon.weeks} weeks.
            </p>
          )}
          {(tab === 6 || (tab === 2 && horizon.weeks === 1)) && (
            <>
              <WeekSummary
                plan={plan}
                custom={custom}
                base={selected === fixed[0] ? undefined : fixed[0].run}
              />
              <ProcurementResults site={site} run={custom} editModel={edit} />
            </>
          )}
          {tab === 6 && (
            <PlannerLog
              site={site}
              run={custom}
              inspect={(id, at) => inspect(id, at)}
            />
          )}
          {tab === 6 && (
            <OperatingLog
              site={site}
              run={custom}
              inspect={(id, at) => inspect(id, at)}
            />
          )}
          {tab === 6 && (
            <ShiftSummary
              run={custom}
              open={(minute = 0) =>
                showShift({
                  index: Math.floor(minute / 480),
                  role: "mixer",
                  attendance: true,
                })
              }
            />
          )}
          {!!processes.length && tab === 6 && (
            <div className="ww-lab">
              <GitFork size={18} />
              <span>
                <b>
                  {processes.length}{" "}
                  {processes.length === 1 ? "process run" : "process runs"}
                </b>{" "}
                · {released.length} released · {held.length} held ·{" "}
                {qty(effort)} person-min
              </span>
              <button
                onClick={() => {
                  const { lot, process } = held[0] ?? processes[0];
                  inspect(
                    lot.id,
                    process.started,
                    custom.events.find(
                      (e) =>
                        e.lotId === lot.id &&
                        e.processStage === process.stage &&
                        e.itemId === process.itemId,
                    ),
                  );
                }}
              >
                Trace process <ArrowRight size={14} />
              </button>
            </div>
          )}
          {horizon.weeks === 1 &&
            (pending > 0 || labStop) &&
            (tab === 6 || tab === 2) && (
              <div className="ww-lab">
                <FlaskConical size={18} />
                <span>
                  {pending > 0 ? (
                    <>
                      From <b>{area(cutArea)}</b> of slit tapes cut,{" "}
                      <b>{area(pending)}</b> still await release at 06:00 on
                      Monday.
                    </>
                  ) : (
                    "Samples wait over the weekend while the lab is closed."
                  )}
                </span>
                {!options.lab24 && (
                  <button
                    onClick={() => {
                      suggest({
                        why: "Only the weekend lab closure changes. All other settings stay the same.",
                        previous: options,
                      });
                      change({ ...options, lab24: true });
                      navigate(2);
                    }}
                  >
                    Test 24/7 lab <ArrowRight size={14} />
                  </button>
                )}
              </div>
            )}
          {custom.issues.length > 0 && (
            <div className="ww-alert">
              {custom.issues.slice(0, 4).join(" ")}
            </div>
          )}
          {(tab === 2 || tab === 6) &&
            custom.lots.some((l) => l.status === "blocked") && (
              <div className="ww-alert">
                {custom.lots.filter((l) => l.status === "blocked").length}{" "}
                blocked lots ·{" "}
                {custom.lots.find((l) => l.status === "blocked")?.reason}{" "}
                <button
                  onClick={() =>
                    inspect(
                      custom.lots.find((l) => l.status === "blocked")!.id,
                      0,
                    )
                  }
                >
                  Check lot
                </button>
              </div>
            )}
          {tab === 6 && (
            <ResultLinks
              run={custom}
              site={site}
              plans={[plan]}
              restoredLot={restoredLot}
              outtime={outtime}
              inspect={(lot, event, at) => {
                onResultLot(1, lot.id);
                inspect(lot.id, at, event);
              }}
              options={options}
              week={1}
              stock={() => navigate(7)}
              review={() => navigate(5)}
            />
          )}
          {tab === 0 && (
            <>
              <WeekMap
                site={site}
                run={custom}
                minute={minute}
                seek={seek}
                initialStation={station}
                focus={focus}
              />
              <Activity
                run={custom}
                site={site}
                minute={minute}
                inspect={inspect}
              />
              {custom.support && <SupportResults summary={custom.support} />}
              <ProcurementResults site={site} run={custom} editModel={edit} />
              {custom.remainders && (
                <details className="ww-balance">
                  <summary>
                    Leftover material · {custom.paperChanges ?? 0} Paper change
                  </summary>
                  <p>
                    The minimum quantity in the material master determines
                    whether each remainder is usable. Usable leftovers remain in
                    stock without an assignment to another order.
                  </p>
                  <table>
                    <thead>
                      <tr>
                        <th>Material</th>
                        <th>Reusable</th>
                        <th>Discarded</th>
                      </tr>
                    </thead>
                    <tbody>
                      {custom.remainders.map((r) => (
                        <tr key={r.materialId + r.unit}>
                          <td>
                            {site.materials?.find((m) => m.id === r.materialId)
                              ?.name ?? r.materialId}
                          </td>
                          <td>
                            {qty(r.kept)} {r.unit}
                          </td>
                          <td>
                            {qty(r.scrap)} {r.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </>
          )}
          {tab === 2 && (
            <div className="ww-experiment">
              <WeekSettings
                frozen={plan.frozen}
                initialSetting={setting}
                options={options}
                onChange={change}
                site={site}
                onCompare={
                  site.recipeVersion === 6 ? () => navigate(4) : undefined
                }
              />
              <div className="ww-results">
                {proposal && reference && (
                  <div className="ww-proposal">
                    <strong>{proposal.why}</strong>
                    <p>
                      Before {area(reference.area)} · Now {area(custom.area)} ·
                      Difference {signed(custom.area - reference.area)} m²
                      {custom.plannedSaleKg > 0 &&
                        " · Direct sales " +
                          signed(custom.saleKg - reference.saleKg) +
                          " kg"}
                    </p>
                    <button
                      onClick={() => {
                        change(proposal.previous);
                        suggest(undefined);
                      }}
                    >
                      Restore initial settings
                    </button>
                  </div>
                )}
                {horizon.weeks === 1 ? (
                  <Comparison
                    fixed={fixed}
                    run={custom}
                    isOwn={!selected}
                    inspect={inspect}
                  />
                ) : (
                  <p>
                    Compare the {horizon.weeks}-week plan to see how changes
                    affect the campaign.
                  </p>
                )}
              </div>
            </div>
          )}
          {tab === 5 && (
            <WeekReview
              {...{ site, plan, options, inspect, jump, shift, chooseShift }}
              run={custom}
            />
          )}
          {tab === 3 &&
            tracked &&
            plan.orders.some((o) => o.id === tracked.orderId) && (
              <button
                className="ft-back"
                onClick={() => openOrder(tracked.orderId, tracked.id)}
              >
                Open order {tracked.orderId}
              </button>
            )}
          {tab === 3 && id && tracked && (
            <WeekTrace
              site={site}
              edit={edit}
              plan={plan}
              run={custom}
              routes={routes}
              lotId={id}
              initialEvent={focus}
              select={select}
              jump={jump}
              experiment={test}
            >
              {tracked.filling && resinOrder && (
                <ResinReviewPanel
                  key={"review-" + resinOrder.id}
                  order={resinOrder}
                  frozen={plan.frozen}
                  save={(resinReview) => updateTrial({ resinReview })}
                />
              )}
              {resinOrder && resinRoute && !isSale(resinRoute) && (
                <ResinSupplyPanel
                  key={"supply-" + resinOrder.id}
                  order={resinOrder}
                  route={resinRoute}
                  frozen={plan.frozen}
                  save={(resinSupply) => updateTrial({ resinSupply })}
                />
              )}
              {resinOrder && resinRoute && !isSale(resinRoute) && (
                <FilmRunPanel
                  key={"production-" + resinOrder.id}
                  route={resinRoute}
                  order={resinOrder}
                  frozen={plan.frozen}
                  save={(filmTrial) => updateTrial({ filmTrial })}
                  saveRolls={(filmRolls) => updateTrial({ filmRolls })}
                  saveCampaign={(filmCampaign) => updateTrial({ filmCampaign })}
                  saveReuse={(filmReuse) => updateTrial({ filmReuse })}
                />
              )}
              <LotStream
                key={"flow-" + id}
                site={site}
                lot={tracked}
                due={resinOrder?.due}
                events={custom.events.filter((e) => e.lotId === tracked.id)}
                initialFocus={
                  focus?.lotId === tracked.id
                    ? replayPoint(
                        tracked,
                        focus,
                        minute >= focus.start && minute < focus.end
                          ? minute
                          : focus.start,
                        initialFocus?.itemId,
                      )
                    : undefined
                }
                map={(event, at) => jump(at, event.assetId, event)}
                schedule={schedule}
              />
              <TimingTrace
                key={id}
                {...{ site, plan, inspect, edit, jump, showShift, fromReview }}
                lot={tracked}
                run={custom}
              />
            </WeekTrace>
          )}
        </>
      )}
    </>
  );
}

function Activity({
  run,
  site,
  minute,
  inspect,
}: {
  run: WeekResult;
  site: Site;
  minute: number;
  inspect: (id: string, t: number, event?: WeekEvent) => void;
}) {
  const customerLots = new Set(run.lots.map((l) => l.id));
  const active = run.events.filter(
    (e) =>
      e.start <= minute &&
      minute < e.end &&
      e.kind !== "storage" &&
      e.kind !== "thaw",
  );
  return (
    <section className="ww-card ww-activity">
      <h3>
        Work in progress <span>{stamp(minute)}</span>
      </h3>
      {active.length ? (
        active.slice(0, 12).map((e, i) => (
          <button
            disabled={!customerLots.has(e.lotId)}
            key={i}
            onClick={() => inspect(e.lotId, minute, e)}
          >
            <b>
              {e.maintenance
                ? "Maintenance"
                : customerLots.has(e.lotId)
                  ? e.lotId
                  : e.lotId.startsWith("KB.")
                    ? "Kanban"
                    : "Rework"}
            </b>
            <span>
              {site.assets.find((a) => a.id === e.assetId)?.name ??
                (e.blockId ? "Process" : e.assetId)}
            </span>
            <span>{e.label}</span>
            <small>until {stamp(e.end)}</small>
            {customerLots.has(e.lotId) && <ArrowRight size={14} />}
          </button>
        ))
      ) : (
        <p>
          No steps are running at this time. Use the arrows to jump to the next
          event.
        </p>
      )}
    </section>
  );
}

function Comparison({
  fixed,
  run,
  isOwn,
  inspect,
}: {
  fixed: { name: string; run: WeekResult }[];
  run: WeekResult;
  isOwn: boolean;
  inspect: (id: string, at: number, event?: WeekEvent) => void;
}) {
  const base = fixed[0].run;
  const rows = isOwn ? [...fixed, { name: "Custom experiment", run }] : fixed;
  const deltas = run.lots
    .map((l, i) => ({
      l,
      d: l.plannedSaleKg
        ? (l.saleKg ?? 0) - (base.lots[i]?.saleKg ?? 0)
        : l.area - (base.lots[i]?.area ?? 0),
    }))
    .filter((x) => x.d)
    .sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  const bars = rows.map(({ run }) => {
    const daily = Array<number>(7).fill(0);
    for (const l of run.lots)
      for (const item of l.items)
        if (item.kind === "slit" && item.release !== undefined)
          daily[Math.min(6, Math.max(0, Math.ceil(item.release / 1440) - 1))] +=
            item.area;
    return daily;
  });
  const max = Math.max(1, ...bars.flat());
  const customerLots = new Set(run.lots.map((l) => l.id));
  const wait = run.events
    .filter((e) => customerLots.has(e.lotId))
    .filter((e) => ["blocked", "wait", "closed", "staff"].includes(e.kind))
    .sort((a, b) => b.end - b.start - (a.end - a.start));
  const distinct = wait
    .filter((e, i) => wait.findIndex((t) => t.lotId === e.lotId) === i)
    .slice(0, 4);
  return (
    <>
      <section className="ww-card">
        <h3>
          <ChartNoAxesCombined size={17} />
          Compare scenarios
        </h3>
        <p>
          All scenarios share the same order book. Your custom experiment may
          change opening stock or handling rules.
        </p>
        <div className="ww-grid wh-trials">
          <table aria-label="Shift pattern results">
            <thead>
              <tr>
                <th scope="col">Variant</th>
                <th scope="col">Released output</th>
                <th scope="col">Handed over</th>
                <th scope="col">Released vs A</th>
                {run.plannedSaleKg > 0 && <th scope="col">Direct sale</th>}
                <th scope="col">On time</th>
                <th scope="col">Changeovers</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.name} data-on={s.run === run}>
                  <th scope="row">{s.name}</th>
                  <td data-label="Released output">{area(s.run.area)}</td>
                  <td data-label="Handed over">
                    {area(tapeOutput(s.run.lots).handedOver)}
                  </td>
                  <td data-label="Released vs A">
                    {signed(s.run.area - base.area)} m²
                  </td>
                  {run.plannedSaleKg > 0 && (
                    <td data-label="Direct sale">{qty(s.run.saleKg)} kg</td>
                  )}
                  <td data-label="On time">
                    {s.run.onTime}/{s.run.totalOrders}
                  </td>
                  <td data-label="Changeovers">{duration(s.run.setup)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ww-bars" aria-label="Releases per production day">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, d) => (
            <div key={day}>
              <div>
                {bars.map((a, i) => (
                  <i
                    key={i}
                    style={{ height: (100 * a[d]) / max + "%" }}
                    title={day + " · " + rows[i].name + " · " + area(a[d])}
                  />
                ))}
              </div>
              <b>{day}</b>
              <small>
                {qty(bars[rows.findIndex((r) => r.run === run)][d])}
              </small>
            </div>
          ))}
        </div>
        <p>
          Released m² per production day starting at 06:00. Values reflect the
          selected scenario.
        </p>
        <div className="ww-legend">
          {rows.map((r) => (
            <span key={r.name}>{r.name}</span>
          ))}
        </div>
        <details>
          <summary>Peak occupancy and limits</summary>
          {Object.entries(run.capacity).map(([id, max]) => (
            <p key={id}>
              {id} · {run.peak[id] ?? 0} of {max} slots reserved
            </p>
          ))}
          <p>
            Starting a week with no stock can affect ramp-up and cut-off
            figures. Higher output does not guarantee better on-time delivery.
          </p>
        </details>
      </section>
      {deltas.length > 0 && (
        <section className="ww-card ww-activity">
          <h3>Which lots explain the difference?</h3>
          {deltas.map(({ l, d }) => (
            <button key={l.id} onClick={() => inspect(l.id, l.start ?? 0)}>
              <b>{l.id}</b>
              <span>{l.product}</span>
              <span>
                {signed(d)} {l.plannedSaleKg ? "kg" : "m²"}
              </span>
              <small>Open lot</small>
              <ArrowRight size={14} />
            </button>
          ))}
        </section>
      )}
      <section className="ww-card ww-activity">
        <h3>Longest waits by lot</h3>
        <p>Waits can overlap. Select a lot to investigate the causes.</p>
        {distinct.map((e) => (
          <button key={e.lotId} onClick={() => inspect(e.lotId, e.start, e)}>
            <b>{e.lotId}</b>
            <span>{duration(e.end - e.start)}</span>
            <span>{e.label}</span>
            <small>{clock(e.start)}</small>
            {customerLots.has(e.lotId) && <ArrowRight size={14} />}
          </button>
        ))}
      </section>
    </>
  );
}
