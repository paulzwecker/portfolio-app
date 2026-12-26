import { useEffect, useState } from "react";
import { Coffee, LoaderCircle } from "lucide-react";
import {
  coverageConflict,
  type BreakCase,
  type BreakRequest,
  type BreakReply,
} from "./break-comparison";
import type { HorizonMetrics } from "./horizon";
import { breakHints, breakLabels, defaultShiftPolicy } from "./shift-policy";

const format = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 })
  .format;

// Both the regular comparison and the four schedules use these totals.
// The waiting time is counted by operation, walking time by person.
type Metric = [string, string, (metrics: HorizonMetrics) => number | undefined];
export const staffMetrics: Metric[] = [
  ["Breaks taken", "", (m) => m.shifts?.taken],
  ["Breaks required", "", (m) => m.shifts?.required],
  ["Coverage conflicts", "", (m) => m.shifts?.conflicts],
  ["Staff wait", "min", (m) => m.staffWaitMinutes],
  ["CO/C", "min", (m) => m.setupHours * 60],
  ["Walking", "min", (m) => m.shifts?.walkMinutes],
  ["Handover", "min", (m) => m.shifts?.handoverMinutes],
  ["Reliefs", "", (m) => m.shifts?.reliefs],
];
const metrics: Metric[] = [
  ["QA released tape", "m²", (m) => m.area],
  ["Tape handed over", "m²", (m) => m.handedOver],
  ["OTIF", "%", (m) => m.otif],
  ...staffMetrics,
];

function BreakTable({ results }: { results: BreakCase[] }) {
  const row = ([name, unit, read]: Metric) => (
    <tr key={name}>
      <th scope="row">
        {name}
        {unit && " · " + unit}
      </th>
      {results.map(({ mode, metrics }) => {
        const value = metrics.issues.length ? undefined : read(metrics);
        return (
          <td key={mode} data-label={breakLabels[mode]}>
            {value === undefined ? "–" : format(value)}
          </td>
        );
      })}
    </tr>
  );
  const flagged = results.filter(
    ({ metrics }) => coverageConflict(metrics) || metrics.issues.length,
  );
  return (
    <>
      {flagged.length > 0 && (
        <div className="ww-alert" role="alert">
          {flagged.map(({ mode, metrics }) => (
            <div key={mode}>
              <strong>{breakLabels[mode]}</strong> ·{" "}
              {metrics.issues[0] ??
                "Coverage conflict. Check the crew and break windows before using these figures."}
            </div>
          ))}
        </div>
      )}
      <div className="ww-grid wh-trials wh-break-grid">
        <table aria-label="Break schedule results">
          <thead>
            <tr>
              <th scope="col">Metric</th>
              {results.map(({ mode, metrics }) => (
                <th scope="col" key={mode} title={breakHints[mode]}>
                  {breakLabels[mode]}
                  {coverageConflict(metrics) && <span> · Conflict</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{metrics.map(row)}</tbody>
        </table>
      </div>
      <p>
        Staff wait adds up delays across operations, including simultaneous
        waits. CO/C covers changeovers and cleaning. OTIF counts all orders. To
        use one schedule in your plan, choose Custom experiment → Break
        strategy.
      </p>
    </>
  );
}

export function BreakComparison({ input, period, current }: BreakRequest) {
  const [request, setRequest] = useState<BreakRequest>();
  const [reply, receive] = useState<BreakReply>();
  const active =
    request?.input === input &&
    request.period === period &&
    request.current === current;
  useEffect(() => {
    if (!active) return;
    let live = true;
    let worker: Worker | undefined;
    function finish(message: BreakReply) {
      if (!live) return;
      receive(message);
      if (!("running" in message)) {
        live = false;
        worker?.terminate();
      }
    }
    function failed() {
      finish({
        error:
          "Could not compare break schedules. Try a shorter horizon or retry.",
      });
    }
    try {
      worker = new Worker(
        new URL("./break-comparison.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = ({ data }: MessageEvent<BreakReply>) => finish(data);
      worker.onerror = failed;
      worker.onmessageerror = failed;
      worker.postMessage(request);
    } catch {
      queueMicrotask(failed);
    }
    return () => {
      live = false;
      worker?.terminate();
    };
  }, [active, request]);

  const policy = input.variant.site.shiftPolicy ?? defaultShiftPolicy();
  const running = active && (!reply || "running" in reply);
  return (
    <section className="wh-breaks" aria-label="Break schedules">
      <div className="wh-break-toggle">
        <button
          aria-expanded={active}
          onClick={() => {
            receive(undefined);
            setRequest(active ? undefined : { input, period, current });
          }}
        >
          {running ? (
            <LoaderCircle aria-hidden size={16} />
          ) : (
            <Coffee aria-hidden size={16} />
          )}
          {running
            ? "Cancel break comparison"
            : active
              ? "Close break comparison"
              : "Compare break schedules"}
        </button>
        <span>
          {policy.regular.duration} + {policy.flexible.duration} min per shift ·{" "}
          {period.weeks === 1 ? "Week 1" : period.weeks + " weeks"}
          {!current.shifts && " · Trial only"}
        </span>
      </div>
      {active && (
        <>
          <p>
            All four runs use the same baseline demand ({format(current.orders)}{" "}
            {current.orders === 1 ? "order" : "orders"}) and the variant’s
            staff, stops and break windows. Only break timing changes. Random
            seed {policy.seed}. Your plan stays unchanged.
          </p>
          <div role="status">
            {running
              ? reply && "running" in reply
                ? breakLabels[reply.running] + " running…"
                : "Preparing schedules…"
              : reply && "results" in reply && "Four schedules compared."}
          </div>
          {reply && "error" in reply && (
            <div role="alert" className="ww-alert">
              {reply.error}
            </div>
          )}
          {reply && "results" in reply && (
            <BreakTable results={reply.results} />
          )}
        </>
      )}
    </section>
  );
}
