import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ChartNoAxesCombined, LoaderCircle, Pin } from "lucide-react";
import { comparisonChanges } from "./comparison-inputs";
import type { PlanningHorizon } from "./production-plan";
import { DEFAULT_SEED } from "./commitment";
import {
  compareHorizon,
  type HorizonInput,
  type HorizonRequest,
  type HorizonResult,
  type HorizonMessage,
} from "./horizon";
import type { WeekStudy } from "./week-study";
import "./horizon.css";

type HorizonMode = "week" | "plan" | "year";
type Reference = {
  view?: PlanningHorizon & { mode: HorizonMode };
  identity?: unknown;
  start: WeekStudy;
  pinned?: WeekStudy;
};
type DraftPin = {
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
}: DraftPin & { children: ReactNode }) {
  const [references, set] = useState<Record<string, Reference>>({});
  function keep(source: string, value: Reference) {
    set((previous) => ({ ...previous, [source]: value }));
  }
  return (
    <Context.Provider value={{ references, keep, draftPin, pinDraft }}>
      {children}
    </Context.Provider>
  );
}

// Capture in the dashboard, before an edit in Plan or Results. Waiting for the
// first visit to Compare would lose the very change we want to measure.
export function useComparisonStart(
  { site, plan, options }: WeekStudy,
  source: string,
  identity?: unknown,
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
    session.keep(source, {
      identity,
      start: structuredClone({ site, plan, options }),
    });
  }, [session, source, identity, site, plan, options]);
  return !!session?.references[source]?.pinned;
}

const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 })
  .format;
const value = (n: number | undefined, unit: string) =>
  n === undefined ? "–" : number(n) + (unit ? " " + unit : "");
function delta(a: number | undefined, b: number | undefined, unit: string) {
  if (a === undefined || b === undefined) return "–";
  const d = Math.round((b - a) * 10) / 10;
  return (d > 0 ? "+" : "") + value(d, unit === "%" ? "pp" : unit);
}

// Only label effects on measures where a larger result is preferable.
// Mask sub-display differences, just as the value column does.
function effect(a: number | undefined, b: number | undefined) {
  if (a === undefined || b === undefined) return;
  const change = Math.round((b - a) * 10);
  return change > 0 ? "higher" : change < 0 ? "lower" : undefined;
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
}: {
  result: HorizonResult;
  input: HorizonInput;
}) {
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
      <td data-effect={highlight ? effect(x, y) : undefined}>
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
      <div
        className="wh-summary"
        role="group"
        aria-label="Change versus baseline"
        aria-live="polite"
        aria-atomic="true"
      >
        <div>
          <span>Released tape</span>
          <strong data-effect={effect(a.area, b.area)}>
            {delta(a.area, b.area, "m²")}
          </strong>
        </div>
        <div>
          <span>OTIF</span>
          <strong data-effect={effect(a.otif, b.otif)}>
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
            </tbody>
          </table>
        </div>
        <OutputTrend key={weeks} {...result} />
      </div>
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
              {(a.excludedArea > 0 || b.excludedArea > 0) && (
                <>
                  {row("Lots with any expiry", a.affected, b.affected)}
                  {row(
                    "Planned area excluded",
                    a.excludedArea,
                    b.excludedArea,
                    "m²",
                  )}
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
          Estimated OEE across all slitters multiplies availability, performance
          and release rate. Availability compares recipe runtime including
          regular phases to scheduled shift minutes. Performance compares ideal
          time for the cut length at rated speed with that runtime.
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
    return <Results input={input} result={message.result} />;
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
  return <Results input={input} result={result} />;
}

function Changes({ input }: { input: HorizonInput }) {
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
            : "Baseline and variant use the same inputs."}
          {!excluded && " Choose a shift or edit a custom experiment."}
        </p>
      )}
    </div>
  );
}

const week: PlanningHorizon = { weeks: 1, backlog: false };
const year: PlanningHorizon = { weeks: 52, backlog: true };

export function HorizonComparison({
  site,
  plan,
  options,
  source = "site",
  horizon,
}: WeekStudy & { source?: string; horizon?: PlanningHorizon }) {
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
  const period =
    mode === "year"
      ? year
      : mode === "week" || weeks === 1
        ? week
        : showPlan
          ? active
          : year;
  const input = useMemo(() => {
    const variant = { site, plan, options };
    return { baseline: baseline ?? variant, variant };
  }, [site, plan, options, baseline]);
  function setBaseline(pinned?: WeekStudy) {
    if (pinDraft) pinDraft(pinned, input.variant);
    else if (session && reference)
      session.keep(source, { ...reference, pinned });
  }
  return (
    <section className="ww-card wh-comparison" aria-label="Compare horizons">
      <div className="wh-heading">
        <h3>
          <ChartNoAxesCombined size={17} /> Change vs baseline
        </h3>
        <div role="group" aria-label="Simulation horizon">
          {showPlan && (
            <button
              aria-pressed={period === active}
              onClick={() => change("plan")}
            >
              Plan · {weeks} weeks
            </button>
          )}
          <button aria-pressed={period === week} onClick={() => change("week")}>
            {weeks > 1 ? "Week 1" : "Week"}
          </button>
          <button aria-pressed={period === year} onClick={() => change("year")}>
            Year · 52 weeks
          </button>
        </div>
      </div>
      <div className="wh-base">
        <p>
          {pinned ? "Pinned baseline" : "Starting baseline"} ·{" "}
          {input.baseline.plan.orders.length}{" "}
          {input.baseline.plan.orders.length === 1 ? "order" : "orders"}
          {period.weeks > 1 &&
            (period.repeat
              ? " · Same weekly releases as baseline"
              : period.backlog
                ? " · Include backlog"
                : " · Week 1 orders only")}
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
      {period.weeks > 1 ? (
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
