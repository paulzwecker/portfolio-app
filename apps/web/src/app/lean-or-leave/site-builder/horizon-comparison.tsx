import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ChartNoAxesCombined,
  ChartSpline,
  LoaderCircle,
  Pin,
} from "lucide-react";
import type { Variable } from "./distribution-catalog";
import type { MonteRequest } from "./monte-carlo";
import { MonteCarlo, type ExperimentView } from "./monte-carlo-panel";
import { comparisonChanges } from "./comparison-inputs";
import { BreakComparison, staffMetrics } from "./break-comparison-panel";
import { coverageConflict } from "./break-comparison";
import { breakLabels } from "./shift-policy";
import type { PlanningHorizon } from "./production-plan";
import { DEFAULT_SEED } from "./commitment";
import {
  compareHorizon,
  type HorizonInput,
  type HorizonRequest,
  type HorizonResult,
  type HorizonMessage,
} from "./horizon";
import type { OpenedStudy } from "./study-transfer";
import {
  equipmentMeasures,
  type WeekStudy,
  type HorizonMode,
} from "./week-study";
import { comparisonPeriod, sameComparison, week, year } from "./study-results";
import "./horizon.css";

type Reference = {
  monteCarlo?: boolean;
  liveExperiment?: ExperimentView;
  fileExperiment?: {
    request: MonteRequest;
    revision: number;
    view: ExperimentView;
  };
  view?: PlanningHorizon & { mode: HorizonMode };
  identity?: unknown;
  start: WeekStudy;
  opened?: OpenedStudy;
  pinned?: WeekStudy;
};
type DraftPin = {
  openVariable?: (v: Variable) => void;
  draftPin?: WeekStudy;
  pinDraft?: (pinned: WeekStudy | undefined, active: WeekStudy) => void;
};
const Context = createContext<
  | (DraftPin & {
      references: Record<string, Reference>;
      keep: (source: string, value: Reference) => void;
    })
  | null
>(null);

// Remounted for each project. Sources retain independent snapshots while
// switching views. New imports and fresh copies replace only their own slot.
export function HorizonSession({
  children,
  draftPin,
  pinDraft,
  openVariable,
}: DraftPin & { children: ReactNode }) {
  const [references, set] = useState<Record<string, Reference>>({});
  function keep(source: string, value: Reference) {
    set((previous) => ({ ...previous, [source]: value }));
  }
  return (
    <Context.Provider
      value={{ references, keep, draftPin, pinDraft, openVariable }}
    >
      {children}
    </Context.Provider>
  );
}

// Capture in the dashboard, before an edit in Plan or Results. Waiting for the
// first visit to Compare would lose the very change we want to measure.
export function useComparisonStart(
  { site, plan, options, period }: WeekStudy,
  source: string,
  identity?: unknown,
  opened?: OpenedStudy,
) {
  const session = useContext(Context);
  useLayoutEffect(() => {
    const prior = session?.references[source];
    if (
      !session ||
      (prior &&
        prior.identity === identity &&
        (prior.start.plan.orders.length || !plan.orders.length))
    )
      return;
    const imported = opened?.comparison;
    session.keep(source, {
      identity,
      opened,
      pinned: imported?.baseline,
      view:
        imported && period
          ? {
              mode: imported.mode,
              weeks: period.weeks,
              backlog: period.demand === "pool",
              repeat: period.demand === "repeat",
            }
          : undefined,
      start: structuredClone({ site, plan, options }),
    });
  }, [session, source, identity, site, plan, options, opened, period]);
  return !!session?.references[source]?.pinned;
}

const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 })
  .format;
const value = (n: number | undefined, unit: string) =>
  n === undefined
    ? "–"
    : number(Math.round(n * 100) / 100) + (unit ? " " + unit : "");

// Derive both sign and delta from the same hundredths as the visible values.
// The underlying simulation and exported measurements retain full precision.
function changeIn(a: number | undefined, b: number | undefined) {
  if (a === undefined || b === undefined) return;
  return (Math.round(b * 100) - Math.round(a * 100)) / 100;
}

function delta(a: number | undefined, b: number | undefined, unit: string) {
  const d = changeIn(a, b);
  return (
    (d !== undefined && d > 0 ? "+" : "") + value(d, unit === "%" ? "pp" : unit)
  );
}

function effect(a: number | undefined, b: number | undefined) {
  const d = changeIn(a, b);
  if (!d) return;
  return d > 0 ? "higher" : "lower";
}

function OutputTrend({ a, b, weeks }: HorizonResult) {
  const [position, setPosition] = useState(0);
  const weekly = weeks > 1;
  const scale = Math.max(1, ...a.buckets, ...b.buckets);
  const label = weekly
    ? "Week " + (position + 1)
    : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][position];
  const points = (values: number[]) =>
    values
      .map((v, i) =>
        [(100 * i) / (values.length - 1), 100 - (100 * v) / scale].join(","),
      )
      .join(" ");
  const x = (100 * position) / (a.buckets.length - 1);
  return (
    <div className="wh-trend">
      <h4>Released tape by {weekly ? "week" : "day"}</h4>
      <div className="wh-hint">
        <strong>{label}</strong>
        <span>Baseline {value(a.buckets[position], "m²")}</span>
        <span>Variant {value(b.buckets[position], "m²")}</span>
      </div>
      <div className="wh-chart">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points={points(a.buckets)}
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={points(b.buckets)}
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={x}
            x2={x}
            y1="0"
            y2="100"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <i
          className="wh-cursor"
          aria-hidden="true"
          style={{
            left: x + "%",
            bottom: (100 * b.buckets[position]) / scale + "%",
          }}
        />
        <input
          type="range"
          min={0}
          max={a.buckets.length - 1}
          value={position}
          aria-label={weekly ? "Releases per week" : "Releases per day"}
          aria-valuetext={
            label +
            " · Baseline " +
            number(a.buckets[position]) +
            " m² · Variant " +
            number(b.buckets[position]) +
            " m²"
          }
          onChange={(e) => setPosition(Number(e.currentTarget.value))}
        />
      </div>
      <div className="wh-scale">
        <span>{weekly ? "Week 1" : "Monday"}</span>
        <span>{weekly ? "Week " + weeks : "Sunday"}</span>
      </div>
    </div>
  );
}

function Results({
  result,
  input,
  period,
}: HorizonRequest & { result: HorizonResult }) {
  const { a, b, weeks } = result;
  const [disposition, select] = useState<"kept" | "scrap">("scrap");
  if (a.issues.length || b.issues.length)
    return (
      <>
        <Changes input={input} />
        <div className="ww-alert" role="alert">
          <strong>
            Comparison unavailable. Check the orders and plant settings.
          </strong>
          {a.issues.length > 0 && <p>Baseline · {a.issues.join(" ")}</p>}
          {b.issues.length > 0 && <p>Variant · {b.issues.join(" ")}</p>}
        </div>
      </>
    );
  const isolated = a.excludedArea > 0 || b.excludedArea > 0;
  const staffConflict = coverageConflict(a) || coverageConflict(b);
  const supplyConflict = !!(
    a.equipment.kanbanIssues || b.equipment.kanbanIssues
  );
  const conflict = staffConflict || supplyConflict;
  const equipmentKeys = (
    Object.keys(equipmentMeasures) as (keyof typeof equipmentMeasures)[]
  ).filter(
    (key) => a.equipment[key] !== undefined || b.equipment[key] !== undefined,
  );
  const left = new Map(a.remainders.map((r) => [r.key, r]));
  const right = new Map(b.remainders.map((r) => [r.key, r]));
  const remainders = new Map([...left, ...right]);
  type Column = number | undefined;
  const row = (
    name: string,
    x: Column,
    y: Column,
    unit = "",
    key = name,
    highlight = false,
  ) => (
    <tr key={key}>
      <th scope="row">{name}</th>
      <td>{value(x, unit)}</td>
      <td>{value(y, unit)}</td>
      <td data-effect={highlight && !conflict ? effect(x, y) : undefined}>
        {delta(x, y, unit)}
      </td>
    </tr>
  );
  const metric = (name: string, x: Column, y: Column, unit = "") =>
    row(name, x, y, unit, name, true);
  const headers = (
    <thead>
      <tr>
        <th scope="col">Metric</th>
        <th scope="col">Baseline</th>
        <th scope="col">Variant</th>
        <th scope="col">Change</th>
      </tr>
    </thead>
  );
  return (
    <div
      role="region"
      aria-label={
        weeks === 52
          ? "Annual results"
          : weeks === 1
            ? "Weekly comparison"
            : "Planning horizon results"
      }
    >
      <Changes input={input} />
      {staffConflict && (
        <div className="ww-alert" role="alert">
          <strong>Check staff coverage.</strong>{" "}
          {coverageConflict(a) && "Baseline · Coverage conflict. "}
          {coverageConflict(b) && "Variant · Coverage conflict. "}
          Resolve conflicts before treating any gain as available capacity.
        </div>
      )}
      {supplyConflict && (
        <div className="ww-alert" role="alert">
          <strong>Check Kanban supply.</strong>{" "}
          {!!a.equipment.kanbanIssues && "Baseline · Blocked supply. "}
          {!!b.equipment.kanbanIssues && "Variant · Blocked supply. "}
          Review the affected locations before comparing output.
        </div>
      )}
      <div
        className="wh-summary"
        role="group"
        aria-label="Change versus baseline"
        aria-live="polite"
        aria-atomic="true"
      >
        <div>
          <span>QA released tape</span>
          <strong data-effect={conflict ? undefined : effect(a.area, b.area)}>
            {delta(a.area, b.area, "m²")}
          </strong>
        </div>
        <div>
          <span>Tape handed over</span>
          <strong
            data-effect={
              conflict ? undefined : effect(a.handedOver, b.handedOver)
            }
          >
            {delta(a.handedOver, b.handedOver, "m²")}
          </strong>
        </div>
        <div>
          <span>OTIF</span>
          <strong data-effect={conflict ? undefined : effect(a.otif, b.otif)}>
            {delta(a.otif, b.otif, "%")}
          </strong>
        </div>
        <p>
          <span>On time and in full</span>{" "}
          <b>
            {number(a.deliveries)} → {number(b.deliveries)}
          </b>{" "}
          of {number(a.orders)} orders ·{" "}
          {weeks === 1 ? "Week 1" : weeks + " weeks"}
          {a.dueOrders < a.orders && (
            <span className="wh-due">
              {a.dueOrders ? (
                <>
                  Due by cutoff · {a.dueOnTime} → {b.dueOnTime} of {a.dueOrders}{" "}
                  ({value(a.dueRate, "%")} → {value(b.dueRate, "%")})
                </>
              ) : (
                "No orders due by cutoff"
              )}
            </span>
          )}
        </p>
      </div>
      <div className="wh-outcomes">
        <div className="ww-grid">
          <table>
            {headers}
            <tbody>
              {metric("Released area", a.area, b.area, "m²")}
              {metric("Tape handed over", a.handedOver, b.handedOver, "m²")}
              {metric("OTIF", a.otif, b.otif, "%")}
              {metric("Direct sale", a.sale, b.sale, "kg")}
              {metric("OEE · Slitter", a.oee, b.oee, "%")}
              {isolated &&
                row(
                  "Plan excluded by isolation",
                  a.excludedArea,
                  b.excludedArea,
                  "m²",
                )}
            </tbody>
          </table>
          {isolated && (
            <p>
              Roll isolation excludes planned area, including work yet to start.
              Actual scrap is unmeasured. Whole-lot stops are tracked
              separately.
            </p>
          )}
        </div>
        <OutputTrend key={weeks} {...result} />
      </div>
      <BreakComparison input={input} period={period} current={b} />
      {(a.shifts || b.shifts) && (
        <details open={staffConflict}>
          <summary>Breaks and staff coverage</summary>
          <p>
            Baseline ·{" "}
            {a.shifts ? breakLabels[a.shifts.mode] : "No scheduled breaks"} ·
            Variant ·{" "}
            {b.shifts ? breakLabels[b.shifts.mode] : "No scheduled breaks"}
          </p>
          <div className="ww-grid">
            <table aria-label="Staff coverage">
              {headers}
              <tbody>
                {staffMetrics.map(([name, unit, read]) =>
                  row(name, read(a), read(b), unit),
                )}
              </tbody>
            </table>
          </div>
          <p>
            Staff wait adds up delays across operations. Other staffing figures
            require scheduled breaks.
          </p>
        </details>
      )}
      {equipmentKeys.length > 0 && (
        <details open={supplyConflict}>
          <summary>Maintenance and Kanban</summary>
          <div className="ww-grid">
            <table aria-label="Maintenance and Kanban">
              {headers}
              <tbody>
                {equipmentKeys.map((key) =>
                  row(
                    equipmentMeasures[key],
                    a.equipment[key],
                    b.equipment[key],
                  ),
                )}
              </tbody>
            </table>
          </div>
          <p>
            A dash means the rule is off. Unavailable time includes service and
            waiting for the technician. Stock waits add up across delayed
            operations.
          </p>
        </details>
      )}
      {(a.purchases || b.purchases) && (
        <details>
          <summary>Purchase timeline</summary>
          <div className="ww-grid">
            <table aria-label="Purchase timeline">
              {headers}
              <tbody>
                {row(
                  "Requests raised",
                  a.purchases?.requests,
                  b.purchases?.requests,
                )}
                {row(
                  "Approvals",
                  a.purchases?.approvals,
                  b.purchases?.approvals,
                )}
                {row(
                  "Supplier commitments",
                  a.purchases?.commitments,
                  b.purchases?.commitments,
                )}
                {row(
                  "Cancellations",
                  a.purchases?.cancellations,
                  b.purchases?.cancellations,
                )}
                {row(
                  "Goods receipts",
                  a.purchases?.receipts,
                  b.purchases?.receipts,
                )}
                {row(
                  "Lots with released surplus",
                  a.purchases?.surplus,
                  b.purchases?.surplus,
                )}
              </tbody>
            </table>
          </div>
          <p>
            Counts cover purchases with configured timing. A dash means no such
            purchase was planned. Surplus counts released lots with unreserved
            material at the end of the run.
          </p>
        </details>
      )}
      {(a.materialChanges || b.materialChanges) && (
        <details>
          <summary>Material reallocation</summary>
          <div className="ww-grid">
            <table aria-label="Material reallocation">
              {headers}
              <tbody>
                {row(
                  "Reservations released",
                  a.materialChanges?.releases,
                  b.materialChanges?.releases,
                )}
                {row(
                  "Reassignments",
                  a.materialChanges?.transfers,
                  b.materialChanges?.transfers,
                )}
                {row(
                  "Purchases reduced",
                  a.materialChanges?.reduced,
                  b.materialChanges?.reduced,
                )}
                {row(
                  "Purchases cancelled",
                  a.materialChanges?.cancelled,
                  b.materialChanges?.cancelled,
                )}
                {row(
                  "Containers avoided",
                  a.materialChanges?.containers,
                  b.materialChanges?.containers,
                )}
                {row(
                  "Inbound slots avoided",
                  a.materialChanges?.slots,
                  b.materialChanges?.slots,
                )}
              </tbody>
            </table>
          </div>
          <p>
            A dash means reallocation was off. Only whole containers removed
            from open purchases count towards savings. Committed receipts stay
            in place.
          </p>
        </details>
      )}
      <details>
        <summary>Paper changes and material remnants</summary>
        <p>
          The minimum quantity for each material determines whether remnants are
          reusable. Reusable stock has no next order assigned yet.
        </p>
        <div className="wh-heading">
          <div role="group" aria-label="Material remnants">
            <button
              aria-pressed={disposition === "scrap"}
              onClick={() => select("scrap")}
            >
              Discarded
            </button>
            <button
              aria-pressed={disposition === "kept"}
              onClick={() => select("kept")}
            >
              Reusable
            </button>
          </div>
        </div>
        <div className="ww-grid">
          <table>
            {headers}
            <tbody>
              {row("Paper change", a.paperChanges, b.paperChanges)}
              {a.mixSavings?.checks || b.mixSavings?.checks ? (
                <>
                  {row(
                    "Mixes avoided at release",
                    a.mixSavings.batches,
                    b.mixSavings.batches,
                  )}
                  {row(
                    "Resin avoided at release",
                    a.mixSavings.resinKg,
                    b.mixSavings.resinKg,
                    "kg",
                  )}
                  {row(
                    "Paper avoided at release",
                    a.mixSavings.paperM,
                    b.mixSavings.paperM,
                    "m",
                  )}
                </>
              ) : null}
              {[...remainders.values()].map(({ key, name, unit }) =>
                row(
                  name,
                  left.get(key)?.[disposition] ?? 0,
                  right.get(key)?.[disposition] ?? 0,
                  unit,
                  key,
                ),
              )}
            </tbody>
          </table>
        </div>
      </details>
      <details>
        <summary>OEE, open lots and calculation</summary>
        <div className="ww-grid">
          <table>
            {headers}
            <tbody>
              {row("Availability", a.availability, b.availability, "%")}
              {row("Performance", a.performance, b.performance, "%")}
              {row("Release rate", a.quality, b.quality, "%")}
              {row("OEE if all open rolls are released", a.upper, b.upper, "%")}
              {row("Plant changeover times", a.setupHours, b.setupHours, "h")}
              {row("Open lots", a.open, b.open)}
              {row("Blocked lots", a.blocked, b.blocked)}
              {row("Fully expired lots", a.loss, b.loss)}
              {isolated && (
                <>
                  {row("Lots with any expiry", a.affected, b.affected)}
                  {row("Partial handovers", a.partial, b.partial)}
                  {row(
                    "Tape from partial handovers",
                    a.partialArea,
                    b.partialArea,
                    "m²",
                  )}
                </>
              )}
              {(a.coldHolds > 0 || b.coldHolds > 0) &&
                row("Cold withdrawal delays", a.coldHolds, b.coldHolds)}
              {row(
                "Released on expired lots",
                a.releasedOnExpiredLots,
                b.releasedOnExpiredLots,
                "m²",
              )}
              {(a.rework !== undefined || b.rework !== undefined) &&
                row("Rework completed", a.rework, b.rework)}
            </tbody>
          </table>
        </div>
        <p>
          Changes use the displayed values. Estimated OEE across all slitters
          multiplies availability, performance and release rate. Availability
          compares recipe runtime including regular phases to scheduled shift
          minutes. Performance compares ideal time for the cut length at rated
          speed with that runtime.
        </p>
        <p>
          Release is a proxy for quality. Each roll is weighted by its ideal
          runtime. Untested rolls count only after release. The upper bound
          includes all pending releases. A dash indicates missing or
          inconsistent reference values.
        </p>
        <p>
          OTIF covers all orders, including later deadlines. The due-by-cutoff
          figure only counts orders due by the end of the selected period. Both
          require on-time delivery within the agreed quantity tolerance. A
          shipping check delays delivery until approval. Released slit tape area
          counts even if shipping is on hold or the lot expires later. Tape
          handed over includes late deliveries and the usable area in partial
          handovers. Partial handovers never count as OTIF. Direct sales count
          only at handover.
        </p>
      </details>
    </div>
  );
}

function MultiWeek({
  input,
  period,
}: {
  input: HorizonInput;
  period: PlanningHorizon;
}) {
  const [reply, receive] = useState<{
    input: HorizonInput;
    period: PlanningHorizon;
    data: HorizonMessage;
  }>();
  const message =
    reply?.input === input && reply.period === period ? reply.data : undefined;
  useEffect(() => {
    let worker: Worker | undefined;
    let active = true;
    function error() {
      if (active)
        receive({
          input,
          period,
          data: {
            error: "Unable to start the comparison. Switch to Week and retry.",
          },
        });
      worker?.terminate();
    }
    try {
      worker = new Worker(new URL("./horizon.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = ({ data }: MessageEvent<HorizonMessage>) => {
        if (active) receive({ input, period, data });
        if (!("comparing" in data)) worker?.terminate();
      };
      worker.onerror = error;
      worker.onmessageerror = error;
      worker.postMessage({ input, period } satisfies HorizonRequest);
    } catch {
      queueMicrotask(error);
    }
    return () => {
      active = false;
      worker?.terminate();
    };
  }, [input, period]);
  if (message && "result" in message)
    return <Results input={input} result={message.result} period={period} />;
  return (
    <>
      <Changes input={input} />
      {message && "error" in message ? (
        <p role="alert">{message.error}</p>
      ) : (
        <div role="status" className="wh-running">
          <LoaderCircle size={16} /> {message ? "Variant" : "Baseline"} running
          · {period.weeks} weeks
        </div>
      )}
    </>
  );
}

function Week({ input }: { input: HorizonInput }) {
  const result = useMemo(() => compareHorizon(input, 1), [input]);
  return <Results input={input} result={result} period={week} />;
}

function Changes({
  input,
  series = false,
}: {
  input: HorizonInput;
  series?: boolean;
}) {
  const { rows, excluded } = useMemo(() => comparisonChanges(input), [input]);
  return (
    <div className="wh-changes">
      {excluded && (
        <p className="wh-locked">
          The order book differs. Both runs keep baseline demand, routes and
          deadlines. Set a new baseline to include your order changes.
        </p>
      )}
      {rows.length ? (
        <details open={rows.length <= 3}>
          <summary>
            {rows.length === 1
              ? "1 changed input"
              : rows.length + " changed inputs"}{" "}
            · Baseline → Variant
          </summary>
          <dl>
            {rows.map(({ name, before, after }, i) => (
              <div key={i}>
                <dt>{name}</dt>
                <dd>
                  {before} <span>→</span> <b>{after}</b>
                </dd>
              </div>
            ))}
          </dl>
        </details>
      ) : (
        <p className="wh-empty">
          {excluded
            ? "No changes applied to the comparison."
            : series
              ? "Baseline and current plan match before applying trial settings."
              : "Baseline and variant use the same inputs."}
          {!excluded &&
            !series &&
            " Choose a shift or edit a custom experiment."}
        </p>
      )}
    </div>
  );
}

export function useComparisonView(source: string, horizon?: PlanningHorizon) {
  const session = useContext(Context);
  const reference = session?.references[source];
  const pinDraft = source === "site" ? session?.pinDraft : undefined;
  const pinned = pinDraft ? session?.draftPin : reference?.pinned;
  const baseline = pinned ?? reference?.start;

  const { weeks, backlog, repeat } = horizon ?? week;
  const active = useMemo(
    () => ({ weeks, backlog, repeat }),
    [weeks, backlog, repeat],
  );
  // Keep the horizon when opening Custom experiment and returning. A changed
  // schedule or new copy should start on its own planning horizon again.
  const view = reference?.view;
  const mode =
    view &&
    view.weeks === weeks &&
    view.backlog === backlog &&
    view.repeat === repeat
      ? view.mode
      : "plan";
  function change(mode: HorizonMode) {
    if (session && reference)
      session.keep(source, { ...reference, view: { ...active, mode } });
  }
  const showPlan = weeks > 1 && !(weeks === 52 && backlog && !repeat);
  const period = comparisonPeriod(active, mode);
  return {
    session,
    reference,
    pinDraft,
    pinned,
    baseline,
    weeks,
    active,
    change,
    showPlan,
    period,
    mode,
  };
}

export function HorizonComparison({
  site,
  plan,
  options,
  source = "site",
  horizon,
  openSetting,
}: WeekStudy & {
  source?: string;
  horizon?: PlanningHorizon;
  openSetting?: (id: string) => void;
}) {
  const {
    session,
    reference,
    pinDraft,
    pinned,
    baseline,
    weeks,
    active,
    change,
    showPlan,
    period,
  } = useComparisonView(source, horizon);
  const input = useMemo(() => {
    const variant = { site, plan, options };
    return { baseline: baseline ?? variant, variant };
  }, [site, plan, options, baseline]);
  const opened = reference?.opened;
  const checked =
    opened?.calculated && sameComparison(opened, input, period)
      ? opened.calculated.result
      : undefined;
  function setBaseline(pinned?: WeekStudy) {
    if (pinDraft) pinDraft(pinned, input.variant);
    else if (session && reference)
      session.keep(source, { ...reference, pinned });
  }
  const monte = !!reference?.monteCarlo;
  const file = monte ? reference?.fileExperiment : undefined;
  function mayCloseFile() {
    if (!file) return true;
    const edited =
      file.view.draft ?? file.view.pending ?? file.view.series?.request.form;
    return (
      !edited ||
      JSON.stringify(edited) === JSON.stringify(file.request.form) ||
      window.confirm(
        "Close this copy? Unsaved edits to the opened experiment will be lost.",
      )
    );
  }
  const activeInput = file?.request.input ?? input;
  const activePeriod = file?.request.period ?? period;
  function openSource(v: Variable) {
    if (v.id === "slitterStops" || v.id === "receiptDelayHours")
      openSetting?.(v.id);
    else session?.openVariable?.(v);
  }
  return (
    <section className="ww-card wh-comparison" aria-label="Compare horizons">
      <div className="wh-heading">
        {session && reference ? (
          <div role="group" aria-label="Comparison method" className="mc-modes">
            <button
              aria-pressed={!monte}
              onClick={() =>
                session.keep(source, { ...reference, monteCarlo: false })
              }
            >
              <ChartNoAxesCombined size={16} /> Single run
            </button>
            <button
              aria-pressed={monte}
              onClick={() =>
                session.keep(source, { ...reference, monteCarlo: true })
              }
            >
              <ChartSpline size={16} /> Monte Carlo
            </button>
          </div>
        ) : (
          <h3>
            <ChartNoAxesCombined size={17} /> Change vs baseline
          </h3>
        )}
        {!file && (
          <div role="group" aria-label="Simulation horizon">
            {showPlan && (
              <button
                aria-pressed={period === active}
                onClick={() => change("plan")}
              >
                Plan · {weeks} weeks
              </button>
            )}
            <button
              aria-pressed={period === week}
              onClick={() => change("week")}
            >
              {weeks > 1 ? "Week 1" : "Week"}
            </button>
            <button
              aria-pressed={period === year}
              onClick={() => change("year")}
            >
              Year · 52 weeks
            </button>
          </div>
        )}
      </div>
      {file && reference && session ? (
        <div className="wh-base">
          <p>
            Saved experiment · Independent copy. The current plant and draft are
            unchanged.
          </p>
          <div className="wh-tools">
            <button
              onClick={() =>
                mayCloseFile() &&
                session.keep(source, {
                  ...reference,
                  fileExperiment: undefined,
                })
              }
            >
              Return to active plan
            </button>
          </div>
        </div>
      ) : (
        <div className="wh-base">
          <p>
            {pinned ? "Pinned baseline" : "Starting baseline"} ·{" "}
            {input.baseline.plan.orders.length}{" "}
            {period.weeks > 1 &&
              (period.repeat || period.backlog) &&
              "initial "}
            {input.baseline.plan.orders.length === 1 ? "order" : "orders"}
            {period.weeks > 1 &&
              (period.repeat
                ? " · Same weekly releases as baseline"
                : period.backlog
                  ? " + backlog over " + period.weeks + " weeks"
                  : " · Week 1 orders carried forward")}
            {period.weeks === 1 && weeks > 1 && (
              <strong> · First week only</strong>
            )}
            {pinned && (pinDraft ? " · Private draft" : " · This tab only")}
          </p>
          {session && reference && (
            <div className="wh-tools">
              <button
                title={
                  pinDraft
                    ? "Include this reference in the private draft"
                    : "Use the current variant as the reference in this tab"
                }
                onClick={() => setBaseline(structuredClone(input.variant))}
              >
                <Pin size={14} />
                {pinned ? "Update baseline" : "Set as baseline"}
              </button>
              {pinned && (
                <button onClick={() => setBaseline()}>
                  Use starting baseline
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {monte && session && reference ? (
        <>
          <Changes input={activeInput} series />
          <MonteCarlo
            key={source + "-" + (file?.revision ?? 0)}
            input={activeInput}
            period={activePeriod}
            view={file?.view ?? reference.liveExperiment ?? {}}
            openSource={!file && source === "site" ? openSource : undefined}
            keep={(view) =>
              session.keep(
                source,
                file
                  ? { ...reference, fileExperiment: { ...file, view } }
                  : { ...reference, liveExperiment: view },
              )
            }
            load={(request) =>
              mayCloseFile() &&
              session.keep(source, {
                ...reference,
                fileExperiment: {
                  revision: (file?.revision ?? 0) + 1,
                  request,
                  view: { draft: request.form },
                },
              })
            }
          />
        </>
      ) : checked ? (
        <Results input={input} result={checked} period={period} />
      ) : period.weeks > 1 ? (
        <MultiWeek input={input} period={period} />
      ) : (
        <Week input={input} />
      )}
      <details>
        <summary>What stays fixed?</summary>
        <p>
          {pinDraft
            ? "Save the draft to keep a pinned baseline privately."
            : "A pinned baseline applies only to this experiment in this tab."}{" "}
          Both runs use baseline orders, routes, quantities and due dates. The
          variant uses the current plant, settings, campaigns, process checks
          and machine starts on matching orders.
        </p>
        {period.weeks > 1 && (
          <p>
            Lots and queues carry over between weeks. Opening stock occupies
            freezer slots for the full run.
            {period.backlog && !period.repeat && (
              <>
                {" "}
                Both runs use the same backlog with standard checks for future
                orders · Seed {input.baseline.plan.seed ?? DEFAULT_SEED}.
              </>
            )}
          </p>
        )}
      </details>
    </section>
  );
}
