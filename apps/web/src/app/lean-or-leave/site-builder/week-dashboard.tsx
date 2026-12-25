import { BaselineV7 } from "./baseline-v7-panel";
import { HorizonComparison } from "./horizon-comparison";
import { SupportResults } from "./support-results";
import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardList,
  Download,
  Factory,
  FileUp,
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
import { planningRoutes, standardWeek, weekPlan } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { LotStream } from "./dispatch-review";
import { focusedEvent, replayPoint, type ReplayFocus } from "./week-review";
import { WeekMap } from "./week-map";
import { WeekPlanner } from "./week-planner";
import { staggeredTrial } from "./production-plan";
import { ProductionPlanning } from "./production-planning";
import { processIssues } from "./week-process";
import {
  TimingTrace,
  WeekReview,
  type ShiftSelection,
} from "./week-review-panel";
import { WeekTrace } from "./week-trace";
import { WeekSettings } from "./week-settings";
import { serializeStudy, parseStudy, type WeekStudy } from "./week-study";
import { isMachine, type Site } from "./model";
import { WEEK } from "./week-model";
import type {
  WeekEvent,
  WeekOptions,
  WeekResult,
  WeekPlan,
} from "./week-model";
import "./week-dashboard.css";

import {
  routesAvailable,
  type Scenario,
  type ProjectDocument,
} from "./project-model";
type Props = {
  planning?: boolean;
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
const nav = [
  ["Live plant", Factory],
  ["Orders", CalendarDays],
  ["Experiments", FlaskConical],
  ["Lot tracking", GitFork],
  ["Week & year", ChartNoAxesCombined],
  ["Week review", ClipboardList],
] as const;
function presets(site: Site) {
  const base =
    site.weekProfile === "v7"
      ? { ...standardWeek(), vehicles: 2, sampleStaff: true }
      : standardWeek();
  return [
    { name: "A · Current state", options: base },
    {
      name: "B · Production 24/7",
      options: { ...base, production24: true },
    },
    {
      name: "C · Plant 24/7",
      options: {
        ...base,
        production24: true,
        logistics24: true,
        lab24: true,
      },
    },
  ];
}
const equivalent = (a: WeekOptions, b: WeekOptions) =>
  (Object.keys({ ...a, ...b }) as (keyof WeekOptions)[]).every(
    (k) => a[k] === b[k],
  );
const isPreset = (site: Site, o: WeekOptions) =>
  presets(site).some((s) => equivalent(s.options, o));
const signed = (v: number) => (v > 0 ? "+" : "") + qty(v);
const area = (n: number) => qty(n) + " m²";
const measure = (run: WeekResult) =>
  run.lots.filter((l) => l.status === "complete").length;
const stamp = (at: number) => (at === 10080 ? "Mon · Next week" : clock(at));

export function WeekDashboard({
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
  const [imported, setImported] = useState<WeekStudy>();
  const [revision, update] = useState(0);
  const [error, warn] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const current = useMemo(() => {
    if (source === "schedule" && copy) return copy.site;
    if (source === "example") return withExampleSources(campusSite());
    if (source === "reference") return withExampleSources(weekExample());
    if (source === "v7" && preview) return preview.site;
    if (source === "import" && imported) return imported.site;
    return site;
  }, [source, imported, site, preview, copy]);
  const { routes, issues } = useMemo(() => planningRoutes(current), [current]);
  const [tab, go] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const [saved, save] = useState<
    Record<string, { plan: WeekPlan; options: WeekOptions; own?: WeekOptions }>
  >(
    study
      ? {
          site: {
            ...study,
            own: isPreset(site, study.options) ? undefined : study.options,
          },
        }
      : {},
  );
  const preset = saved[source];
  const plan = useMemo(
    () => preset?.plan ?? weekPlan(routes),
    [preset?.plan, routes],
  );
  const options = useMemo(
    () => preset?.options ?? presets(current)[0].options,
    [preset, current],
  );
  const initialFocus =
    trace?.source === source && trace.plan === plan && trace.options === options
      ? trace.point
      : undefined;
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
        own: trial.options,
      },
    }));
    choose("schedule");
    update((n) => n + 1);
    navigate(0);
  }
  function set(plan: WeekPlan, options: WeekOptions) {
    if (source === "site") onStudy?.({ plan, options });
    save((prev) => ({
      ...prev,
      [source]: {
        plan,
        options,
        own: isPreset(current, options) ? prev[source]?.own : options,
      },
    }));
  }
  function navigate(i: number) {
    go(i);
    scroll.current?.scrollTo(0, 0);
  }
  function exportFile() {
    try {
      const data = serializeStudy({ plan, site: current, options });
      const link = document.createElement("a");
      const url = URL.createObjectURL(
        new Blob([data], { type: "application/json" }),
      );
      link.href = url;
      link.download = "Factory-Twin-production-week.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch {
      warn("Export failed. Check the plant and orders.");
    }
  }
  async function load(file?: File) {
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw Error("This file exceeds 2 MB.");
      const study = parseStudy(await file.text());
      setImported(study);
      save((prev) => ({
        ...prev,
        import: {
          plan: study.plan,
          options: study.options,
          own: isPreset(study.site, study.options) ? undefined : study.options,
        },
      }));
      update((n) => n + 1);
      choose("import");
      warn("");
      navigate(0);
    } catch (e) {
      warn(
        e instanceof Error ? e.message : "Could not read this experiment file.",
      );
    }
  }
  const comparison = !planning && tab === 4 && current.recipeVersion === 6;
  const stale = source === "site" && study && !routesAvailable(site, study);
  function explore(trial: WeekStudy, modelId?: string, seed = 1) {
    setPreview(trial);
    setDeliveryModel(modelId ? { id: modelId, seed } : undefined);
    save((prev) => ({
      ...prev,
      v7: {
        plan: trial.plan,
        options: trial.options,
        own: trial.options,
      },
    }));
    choose("v7");
    update((n) => n + 1);
    onMode("week");
    navigate(modelId ? 1 : 0);
  }
  if (mode === "process")
    return (
      <ProcessAnalysis
        site={site}
        study={study}
        trial={trial}
        onTrial={onTrial}
        edit={onEditModel}
        tryWeek={(modelId, seed) =>
          explore(
            {
              site,
              plan: { orders: [], campaign: 1 },
              options: presets(site)[0].options,
            },
            modelId,
            seed,
          )
        }
        back={() => onMode("week")}
      />
    );
  if (mode === "baseline")
    return (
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
    );
  if (mode === "batch")
    return (
      <div className="ww-single">
        <button onClick={() => onMode("week")}>
          <ArrowLeft size={15} /> Back to production week
        </button>
        <BatchSimulation
          site={site}
          onProcess={onProcess}
          onLocate={onLocate}
        />
      </div>
    );
  return (
    <div ref={scroll} className="ww">
      <div className="ww-shell">
        <header className="ww-head">
          <div>
            <small>
              {planning
                ? "Planning · " + current.name
                : comparison
                  ? "Simulation · 1 or 52 weeks"
                  : "Simulation · 21 shifts"}
            </small>
            <h2>
              {planning
                ? "Production plan"
                : comparison
                  ? "Compare scenarios"
                  : source === "v7"
                    ? "Experiment copy"
                    : "Production week"}
            </h2>
          </div>
          <div className="ww-tools">
            {!planning && (
              <button onClick={() => onMode("baseline")}>Baseline</button>
            )}
            {(source === "v7" || source === "schedule") && (
              <button
                onClick={() => {
                  choose(
                    source === "schedule" ? (copy?.origin ?? "site") : "site",
                  );
                  navigate(0);
                }}
              >
                Leave experiment
              </button>
            )}
            {!visitor && (
              <>
                <select
                  aria-label="Plant model"
                  value={source}
                  onChange={(e) => {
                    choose(e.target.value);
                    warn("");
                    navigate(0);
                  }}
                >
                  {preview && (
                    <option value="v7">The Plant · Experiment copy</option>
                  )}
                  {copy && (
                    <option value="schedule">Planning · Experiment copy</option>
                  )}
                  <option value="site">My plant · {site.name}</option>
                  <option value="example">Prepreg campus · Example week</option>
                  <option value="reference">Plant 07 · Reference week</option>
                  {imported && (
                    <option value="import">
                      Import · {imported.site.name}
                    </option>
                  )}
                </select>
                <button
                  title="Import experiment file"
                  aria-label="Import experiment file"
                  onClick={() => input.current?.click()}
                >
                  <FileUp size={17} />
                </button>
                <input
                  type="file"
                  accept=".json,application/json"
                  hidden
                  ref={input}
                  onChange={(e) => {
                    void load(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  title="Export experiment"
                  aria-label="Export experiment"
                  onClick={exportFile}
                  disabled={!plan.orders.length}
                >
                  <Download size={17} />
                </button>
              </>
            )}
            {!planning &&
              source !== "schedule" &&
              openPlanning &&
              plan.orders.some((o) =>
                routes.some((r) => r.id === o.routeId && !("kind" in r)),
              ) && (
                <button
                  onClick={() => {
                    try {
                      trySchedule(
                        staggeredTrial(
                          { site: current, plan, options },
                          routes,
                        ),
                        "staggered",
                      );
                      openPlanning();
                    } catch (e) {
                      warn(
                        e instanceof Error
                          ? e.message
                          : "Check the production routes.",
                      );
                    }
                  }}
                >
                  Three-week campaign <ArrowRight size={14} />
                </button>
              )}
            {!planning && source === "site" && (
              <button onClick={() => onMode("process")}>
                <ChartNoAxesCombined size={16} /> Bottleneck analysis
              </button>
            )}
            {!planning && (
              <button onClick={() => onMode("batch")}>
                Single batch <ArrowRight size={14} />
              </button>
            )}
          </div>
        </header>
        {(source === "v7" || source === "schedule") && (
          <p className="ww-notes">
            This experiment is temporary. Changes here leave the plant’s
            production week untouched.
          </p>
        )}
        {!planning && (
          <details className="ww-notes">
            <summary>
              <Info size={14} />{" "}
              {source === "example" ? "Two-line example" : "Weekly model"} ·
              Assumptions and storage
            </summary>
            <p>
              {comparison
                ? "A week runs from Monday at 06:00 to the next Monday at 06:00. In a full-year run, work in progress, materials and open orders carry over from week to week."
                : "Monday at 06:00 to the next Monday at 06:00. The map shows simulated time. The figures cover the entire week."}{" "}
              The run starts with no lots in progress. Opening freezer stock
              stays reserved throughout.{" "}
              {visitor
                ? "Use the presets to compare production, lab and logistics coverage."
                : "My plant uses the draft in the builder. Example weeks have their own routes and recipes."}
            </p>
            <p>
              Both films in a pair use resin from the same lot. Paper, cores and
              fibres are in stock.{" "}
              {current.recipeVersion === 6 &&
                "When plant services are active, receiving, oven time, transport and creeling can delay the start."}{" "}
              The tape line needs both films released. The tape recipe sets the
              number, length and width of master rolls per reference run. The
              slitting bill of materials must match this length. Older recipes
              use the length in the slitting bill of materials and a usable
              width of 1 m. The area calculation does not deduct edge trim.
            </p>
            <p>
              Shifts change every eight hours. At lot changes, matrix changeover
              times add to the recipe phases. Pickups and retrievals share
              vehicles and follow the logistics shift.{" "}
              {options.dynamicLogistics
                ? "Drivers and vehicles stay booked through unloading. Vehicles travel empty from the last drop-off to the next pickup as needed."
                : "Vehicles return after each trip. Roll transfers have fixed times."}{" "}
              Samples have fixed transport times. Each lot reserves its entire
              loading area before transport. Leftover resin leaves the thawing
              area after the final withdrawal.
            </p>
            <p>
              Standard checks always release the lot. A process added in Orders
              must reach its selected release step. A standalone delivery
              contributes to order completion and uses plant resources without
              producing slit tapes or resin. This model excludes random
              breakdowns and maintenance.{" "}
              {current.recipeVersion === 6 &&
                "Rewinding stock can occupy staff, vehicles and labs. It adds no released area."}{" "}
              If a lot expires, previously released slit tapes stay released.
              Check the assumed times against plant data.
            </p>
            {routes.some((r) => "shipping" in r) && (
              <p>
                Direct sales use mixers, the lab, the freezer and logistics.
                Resin goes straight from the freezer to shipping without
                thawing. The model tracks resin in kg separately from slit tape
                area.
              </p>
            )}
            {!visitor && (
              <p>
                An experiment file includes the plant model, free text,
                pseudonymised shift data, the plan and the selected scenario.
                Review the file before sharing it. Importing a file or running a
                simulation leaves the plant in the builder unchanged.
              </p>
            )}
          </details>
        )}
        {error && (
          <p role="alert" className="ww-alert">
            {error}
          </p>
        )}
        {stale ? (
          <section className="ww-card ww-empty">
            <h3>Check saved plan</h3>
            <p>
              A route or machine is missing. Correct the model or generate a new
              plan for the available routes. This may remove some orders.{" "}
              {visitor
                ? "Check the plan before changing the routes."
                : "Save your work first if needed."}
            </p>
            <button onClick={() => onProcess()}>Open processes</button>
            {plan.frozen ? (
              <button onClick={() => set({ ...plan, frozen: false }, options)}>
                Unlock week
              </button>
            ) : (
              routes.length > 0 && (
                <button
                  onClick={() =>
                    set(weekPlan(routes), presets(site)[0].options)
                  }
                >
                  Use default plan
                </button>
              )
            )}
          </section>
        ) : planning ? (
          <ProductionPlanning
            key={source + "-" + revision}
            site={current}
            plan={plan}
            options={options}
            routes={routes}
            change={set}
            initialFocus={initialFocus}
            copy={trySchedule}
            trial={source === "schedule"}
            demo={source === "schedule" && copy?.demo === true}
            staggered={source === "schedule" && copy?.demo === "staggered"}
            inspect={(id) => {
              viewLot(id);
              navigate(3);
              openSimulation?.();
            }}
          />
        ) : routes.length || current.workflows?.length || plan.orders.length ? (
          <>
            {!visitor && onCopy && !!plan.orders.length && (
              <div className="ww-db">
                {source === "site" &&
                  onStudy &&
                  (study ? (
                    <span>Plan &amp; experiment</span>
                  ) : (
                    <button onClick={() => set(plan, options)}>
                      Save weekly plan
                    </button>
                  ))}
                <button
                  onClick={() =>
                    onCopy({ site: current, study: { plan, options } })
                  }
                >
                  Save a copy of the experiment
                </button>
              </div>
            )}
            <WeekRun
              key={source + "-" + revision}
              selectedLot={selectedLot}
              initialFocus={
                initialFocus?.lotId === selectedLot ? initialFocus : undefined
              }
              schedule={
                openPlanning
                  ? (point) => {
                      viewLot(point.lotId);
                      follow({ point, plan, options, source });
                      scroll.current?.scrollTo(0, 0);
                      openPlanning();
                    }
                  : undefined
              }
              own={preset?.own}
              initialModel={source === "v7" ? deliveryModel : undefined}
              edit={source === "site" ? onEditModel : undefined}
              {...{
                site: current,
                routes,
                plan,
                options,
                tab,
                navigate,
                set,
                source,
              }}
            />
          </>
        ) : (
          <section className="ww-card ww-empty">
            <TriangleAlert size={20} />
            <h3>No complete production route</h3>
            <p>
              A production route needs resin, top and bottom films, a tape line,
              a slitter and a material output for slit tapes.
            </p>
            {issues.slice(0, 5).map((x) => (
              <p key={x}>{x}</p>
            ))}
            {!visitor && (
              <button onClick={() => choose("example")}>
                Open example week
              </button>
            )}
            {source === "site" && (
              <button onClick={() => onProcess()}>Open processes</button>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

type RunProps = {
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
  own?: WeekOptions;
  tab: number;
  navigate: (i: number) => void;
  set: (p: WeekPlan, o: WeekOptions) => void;
};
function WeekRun(props: RunProps) {
  const { site, plan, options, routes, initialModel, set, navigate } = props;
  const checks = useMemo(() => processIssues(site, plan), [site, plan]);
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

function ScheduledWeek({
  selectedLot,
  initialFocus,
  schedule,
  source,
  site,
  routes,
  plan,
  options,
  own,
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
      presets(site).map((x) => ({
        ...x,
        run: simulateWeek(site, plan, x.options),
      })),
    [site, plan],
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
  const base = fixed[0].run;
  const later = plan.orders.filter((o) => o.due > WEEK).length;
  const deliveriesOnly = plan.orders.every(
    (o) => o.process?.stage === "delivery",
  );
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
  const tracked = custom.lots.find((l) => l.id === id);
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
  const delta = custom.area - base.area;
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
    let next: Partial<WeekOptions> = {},
      why = "Change one setting at a time and check the effect.";
    if (event.kind === "staff") {
      next = { crewBonus: Math.min(30, options.crewBonus + 1) };
      why = "Add one relief operator per shift.";
    } else if (event.label === "Technical stop") {
      next = {
        outageAsset: undefined,
        outageStart: undefined,
        outageMinutes: undefined,
      };
      why = "Remove the technical stop from this run.";
    } else if (event.kind === "closed") {
      if (event.service === "logistics" || event.label.includes("Logistics"))
        next = { logistics24: true };
      else if (machine?.kind === "lab" || event.label.includes("Lab"))
        next = { lab24: true };
      else next = { production24: true };
      why = "Staff the affected shift at the weekend.";
    } else if (event.label === "Driver busy") {
      next = {
        drivers: Math.min(200, (options.drivers ?? options.vehicles) + 1),
      };
      why = "Add one driver. The vehicle count stays the same.";
    } else if (event.service === "logistics") {
      next = {
        vehicles: Math.min(200, options.vehicles + 1),
        ...(options.dynamicLogistics && {
          drivers: options.drivers ?? options.vehicles,
        }),
      };
      why = "Test one extra vehicle.";
    } else if (event.label === "Customer pickup window") {
      next = {
        pickupHours: Math.max(1, Math.floor((options.pickupHours ?? 1) / 2)),
      };
      why = "Test a shorter interval between customer pickups.";
    } else if (
      machine?.kind === "room" &&
      !site.products.some((p) => p.shippingId === machine.id)
    ) {
      next = { thawSlots: (options.thawSlots ?? machine.capacity) + 1 };
      why = "Test one extra thawing slot.";
    } else if (
      machine?.kind === "freezer" &&
      !event.label.includes("Vehicle") &&
      !event.label.includes("Lab")
    ) {
      next = { freezerSlots: (options.freezerSlots ?? machine.capacity) + 1 };
      why = "Test one extra freezer slot.";
    } else if (machine?.kind === "lab" || event.label.includes("Lab")) {
      next = { labSlots: Math.min(200, options.labSlots + 1) };
      why = "Add a test station up to the lab’s capacity.";
    } else if (event.kind === "blocked" || event.label.includes("Vehicle")) {
      next = { vehicles: Math.min(200, options.vehicles + 1) };
      why = "Add another vehicle.";
    } else if (machine && isMachine(machine) && event.kind === "wait") {
      const undo = options.fasterAsset === machine.id;
      next = { fasterAsset: undo ? undefined : machine.id };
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
    change({ ...options, ...next });
    navigate(2);
  }
  return (
    <>
      <nav className="ww-tabs" aria-label="Production week">
        {nav.map(([title, Icon], i) =>
          i === 4 && site.recipeVersion !== 6 ? null : (
            <button
              key={title}
              aria-pressed={tab === i}
              onClick={() => navigate(i)}
            >
              <Icon size={16} />
              {title}
            </button>
          ),
        )}
      </nav>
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
          aria-pressed={!selected}
          onClick={() => {
            if (own) set(plan, own);
            navigate(2);
          }}
        >
          <SlidersHorizontal size={14} />
          {selected ? "Custom experiment" : "Custom experiment · Active"}
        </button>
      </div>
      {tab === 4 && site.recipeVersion === 6 ? (
        <HorizonComparison
          site={site}
          plan={plan}
          options={options}
          source={source}
        />
      ) : (
        <>
          <div className="ww-kpis" aria-label="Weekly results" role="region">
            {deliveriesOnly ? (
              <>
                <div>
                  <span>Deliveries released</span>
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
                <div>
                  <span>Slit tapes · Released</span>
                  <strong>{area(custom.area)}</strong>
                  <small>
                    {area(custom.plannedArea)} planned
                    {custom.plannedSaleKg > 0 &&
                      selected !== fixed[0] &&
                      " · " + signed(delta) + " m² vs A"}
                  </small>
                </div>
                {custom.plannedSaleKg > 0 ? (
                  <div>
                    <span>Resin · Direct sales</span>
                    <strong>{qty(custom.saleKg)} kg</strong>
                    <small>
                      {qty(custom.plannedSaleKg)} kg planned
                      {selected !== fixed[0] &&
                        " · " +
                          signed(custom.saleKg - base.saleKg) +
                          " kg vs A"}
                    </small>
                  </div>
                ) : (
                  <div>
                    <span>Compared with current state</span>
                    <strong>{signed(delta)} m²</strong>
                    <small>
                      {base.area
                        ? signed(Math.round((delta / base.area) * 1000) / 10) +
                          " %"
                        : "Baseline has no output"}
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
                {later ? later + " due after this week" : "Orders on time"}
              </small>
            </div>
            <div>
              <span>Completed lots</span>
              <strong>
                {measure(custom)} / {custom.lots.length}
              </strong>
              <small>
                {deliveriesOnly
                  ? custom.lots.filter((l) => l.status === "open").length +
                    " open"
                  : custom.lots.filter((l) => l.status === "expired").length +
                    " lost to outtime"}
              </small>
            </div>
          </div>
          {!!processes.length && tab === 0 && (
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
          {(pending > 0 || labStop) && (tab === 0 || tab === 2) && (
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
          {custom.lots.some((l) => l.status === "blocked") && (
            <div className="ww-alert">
              {custom.lots.filter((l) => l.status === "blocked").length} blocked
              lots · {custom.lots.find((l) => l.status === "blocked")?.reason}{" "}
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
          {tab === 1 && (
            <WeekPlanner
              site={site}
              routes={routes}
              plan={plan}
              run={custom}
              onChange={(p) => {
                set(p, options);
                suggest(undefined);
              }}
              inspect={inspect}
            />
          )}
          {tab === 2 && (
            <div className="ww-experiment">
              <WeekSettings options={options} onChange={change} site={site} />
              <div className="ww-results">
                {site.recipeVersion === 6 && (
                  <button className="ww-year" onClick={() => navigate(4)}>
                    Compare output, OTIF and OEE <ArrowRight size={16} />
                  </button>
                )}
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
                <Comparison
                  fixed={fixed}
                  run={custom}
                  isOwn={!selected}
                  inspect={inspect}
                />
              </div>
            </div>
          )}
          {tab === 5 && (
            <WeekReview
              {...{ site, plan, options, inspect, jump, shift, chooseShift }}
              run={custom}
            />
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
              <LotStream
                key={"flow-" + id}
                site={site}
                lot={tracked}
                due={plan.orders.find((o) => o.id === tracked.orderId)?.due}
                events={custom.events.filter((e) => e.lotId === tracked.id)}
                initialFocus={
                  focus?.lotId === tracked.id
                    ? replayPoint(
                        tracked,
                        focus,
                        minute >= focus.start && minute < focus.end
                          ? minute
                          : focus.start,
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
            <b>{customerLots.has(e.lotId) ? e.lotId : "Rework"}</b>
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
        <div className="ww-grid">
          <table>
            <thead>
              <tr>
                <th>Variant</th>
                <th>Released output</th>
                <th>vs A</th>
                {run.plannedSaleKg > 0 && <th>Direct sale</th>}
                <th>On time</th>
                <th>Changeovers</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.name} data-on={s.run === run}>
                  <th>{s.name}</th>
                  <td>{area(s.run.area)}</td>
                  <td>{signed(s.run.area - base.area)}</td>
                  {run.plannedSaleKg > 0 && <td>{qty(s.run.saleKg)} kg</td>}
                  <td>
                    {s.run.onTime}/{s.run.totalOrders}
                  </td>
                  <td>{duration(s.run.setup)}</td>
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
