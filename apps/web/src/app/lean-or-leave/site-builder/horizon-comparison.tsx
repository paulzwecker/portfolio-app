import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ChartNoAxesCombined, LoaderCircle, Pin } from "lucide-react";
import { standardWeek } from "./week-defaults";
import { DEFAULT_SEED } from "./commitment";
import {
  compareHorizon,
  type HorizonInput,
  type HorizonResult,
  type YearMessage,
} from "./horizon";
import type { WeekStudy } from "./week-study";
import "./horizon.css";

type Reference = { source: string; study: WeekStudy };
const Context = createContext<{
  reference?: Reference;
  keep: (v?: Reference) => void;
} | null>(null);

// The provider lives above the editor tabs but is remounted for a different
// project. The snapshot never enters local storage, exports or cloud drafts.
export function HorizonSession({ children }: { children: ReactNode }) {
  const [reference, keep] = useState<Reference>();
  return (
    <Context.Provider value={{ reference, keep }}>{children}</Context.Provider>
  );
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
        <span>{weekly ? "Week 52" : "Sunday"}</span>
      </div>
    </div>
  );
}

function Results({ result }: { result: HorizonResult }) {
  const { a, b, weeks } = result;
  const [disposition, select] = useState<"kept" | "scrap">("scrap");
  if (a.issues.length || b.issues.length)
    return (
      <div className="ww-alert" role="alert">
        <strong>
          Comparison unavailable. Check the orders and plant settings.
        </strong>
        {a.issues.length > 0 && <p>Baseline · {a.issues.join(" ")}</p>}
        {b.issues.length > 0 && <p>Variant · {b.issues.join(" ")}</p>}
      </div>
    );
  const left = new Map(a.remainders.map((r) => [r.key, r]));
  const right = new Map(b.remainders.map((r) => [r.key, r]));
  const remainders = new Map([...left, ...right]);
  type Column = number | undefined;
  const row = (name: string, x: Column, y: Column, unit = "", key = name) => (
    <tr key={key}>
      <th scope="row">{name}</th>
      <td>{value(x, unit)}</td>
      <td>{value(y, unit)}</td>
      <td>{delta(x, y, unit)}</td>
    </tr>
  );
  const headers = (
    <thead>
      <tr>
        <th scope="col">Metric</th>
        <th scope="col">Baseline</th>
        <th scope="col">Variant</th>
        <th scope="col">Difference</th>
      </tr>
    </thead>
  );
  return (
    <div
      role="region"
      aria-label={weeks === 52 ? "Annual results" : "Weekly comparison"}
    >
      <div className="wh-summary">
        <strong>{delta(a.area, b.area, "m²")}</strong> of released slit tapes in{" "}
        {weeks === 52 ? "52 weeks" : "one week"}
      </div>
      <div className="ww-grid">
        <table>
          {headers}
          <tbody>
            {row("Released area", a.area, b.area, "m²")}
            {row("Direct sale", a.sale, b.sale, "kg")}
            {row("OTIF", a.otif, b.otif, "%")}
            {row("OEE · Slitter", a.oee, b.oee, "%")}
          </tbody>
        </table>
      </div>
      <p>
        {number(a.orders)} orders · {number(a.deliveries)} in the baseline and{" "}
        {number(b.deliveries)} in the variant delivered on time and in full.
      </p>
      <OutputTrend key={weeks} {...result} />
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
              {row("Outtime exceeded", a.loss, b.loss)}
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
          OTIF counts orders completed on time and within the agreed quantity
          tolerance. A shipping check delays delivery until approval. Released
          slit tape area counts even if shipping is on hold. Direct sales count
          only at handover.
        </p>
      </details>
    </div>
  );
}

function Year({ input }: { input: HorizonInput }) {
  const [reply, receive] = useState<{
    input: HorizonInput;
    data: YearMessage;
  }>();
  const message = reply?.input === input ? reply.data : undefined;
  useEffect(() => {
    let worker: Worker | undefined;
    let active = true;
    function error() {
      if (active)
        receive({
          input,
          data: {
            error:
              "Unable to start the annual run. Switch to week view and try the year again.",
          },
        });
      worker?.terminate();
    }
    try {
      worker = new Worker(new URL("./horizon.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = ({ data }: MessageEvent<YearMessage>) => {
        if (active) receive({ input, data });
        if (!("comparing" in data)) worker?.terminate();
      };
      worker.onerror = error;
      worker.onmessageerror = error;
      worker.postMessage(input);
    } catch {
      queueMicrotask(error);
    }
    return () => {
      active = false;
      worker?.terminate();
    };
  }, [input]);
  if (message && "result" in message)
    return <Results result={message.result} />;
  if (message && "error" in message) return <p role="alert">{message.error}</p>;
  return (
    <div role="status" className="wh-running">
      <LoaderCircle size={16} /> {message ? "Variant" : "Baseline"} running · 52
      weeks
    </div>
  );
}

function Week({ input }: { input: HorizonInput }) {
  const result = useMemo(() => compareHorizon(input, 1), [input]);
  return <Results result={result} />;
}

export function HorizonComparison({
  site,
  plan,
  options,
  source = "site",
}: WeekStudy & { source?: string }) {
  const session = useContext(Context);
  const pinned =
    session?.reference?.source === source ? session.reference.study : undefined;
  const [year, change] = useState(false);
  const input = useMemo(
    () => ({
      baseline: pinned ?? { site, plan, options: standardWeek() },
      variant: { site, plan, options },
    }),
    [site, plan, options, pinned],
  );
  return (
    <section className="ww-card wh-comparison" aria-label="Compare horizons">
      <div className="wh-heading">
        <h3>
          <ChartNoAxesCombined size={17} /> Effect of changes
        </h3>
        <div role="group" aria-label="Simulation horizon">
          <button aria-pressed={!year} onClick={() => change(false)}>
            Week
          </button>
          <button aria-pressed={year} onClick={() => change(true)}>
            Year · 52 weeks
          </button>
        </div>
      </div>
      <p>
        {pinned
          ? "Both runs use orders and dates from the saved baseline. The variant uses current plant settings, campaigns, planned starts and process checks on matching orders."
          : "The baseline uses shift pattern A and the current plant map. The variant uses your selected experiment."}
      </p>
      {session && (
        <div className="wh-tools">
          <button
            onClick={() =>
              session.keep({ source, study: structuredClone(input.variant) })
            }
          >
            <Pin size={14} />
            {pinned ? "Update baseline" : "Set as baseline"}
          </button>
          {pinned && <button onClick={() => session.keep()}>Back to A</button>}
          <span>Kept in this tab until you switch projects or reload.</span>
        </div>
      )}
      {year && (
        <p>
          Week 1 uses the selected orders. Both runs use the same backlog for
          the next 51 weeks. Future orders use standard checks. Lots and queues
          carry over between weeks. Opening stock occupies freezer slots for all
          364 days · Seed {input.baseline.plan.seed ?? DEFAULT_SEED}.
        </p>
      )}
      {year ? <Year input={input} /> : <Week input={input} />}
    </section>
  );
}
