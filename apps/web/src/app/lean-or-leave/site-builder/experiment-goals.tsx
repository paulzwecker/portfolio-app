import { memo } from "react";
import { goalSummary, type Goal } from "./experiment-design";
import type { TrialPair } from "./monte-carlo-engine";
import { metrics, parseTarget, type MetricKey } from "./monte-carlo-stats";
import "./experiment-goals.css";

const keys = Object.keys(metrics) as MetricKey[];

export function GoalEditor({
  goals,
  update,
}: {
  goals: Goal[];
  update: (goals: Goal[]) => void;
}) {
  const remaining = keys.filter((k) => !goals.some((g) => g.metric === k));
  const next = remaining[0];
  return (
    <details className="mc-objectives">
      <summary>
        Objectives &amp; constraints{goals.length > 0 && " · " + goals.length}
      </summary>
      <p>
        Set a target and the minimum share of trials that should reach it. Each
        objective uses trials with a recorded value.
      </p>
      {goals.map((g, i) => {
        const m = metrics[g.metric];
        const patch = (changes: Partial<Goal>) =>
          update(
            goals.map((goal, j) => (i === j ? { ...goal, ...changes } : goal)),
          );
        const threshold = parseTarget(g.metric, g.target);
        const required = parseTarget("otif", g.required);
        return (
          <div key={i} className="mc-objective">
            <label>
              Objective
              <select
                aria-label={"Objective " + (i + 1)}
                value={g.metric}
                onChange={(e) => {
                  const metric = e.target.value as MetricKey;
                  patch({
                    metric,
                    target: m.unit === metrics[metric].unit ? g.target : "",
                  });
                }}
              >
                {keys
                  .filter((k) => k === g.metric || remaining.includes(k))
                  .map((k) => (
                    <option key={k} value={k}>
                      {metrics[k].label}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              {m.lower ? "At most" : "At least"} · {m.unit}
              <input
                type="text"
                inputMode="decimal"
                maxLength={28}
                aria-label={"Threshold " + (i + 1)}
                aria-invalid={threshold === undefined}
                value={g.target}
                onChange={(e) => patch({ target: e.target.value })}
              />
            </label>
            <label>
              Required trials · %
              <input
                type="text"
                inputMode="decimal"
                maxLength={28}
                aria-label={"Required trials " + (i + 1) + " (%)"}
                aria-invalid={required === undefined}
                value={g.required}
                onChange={(e) => patch({ required: e.target.value })}
              />
            </label>
            <button
              type="button"
              className="mc-link"
              aria-label={"Remove objective " + (i + 1)}
              onClick={() => update(goals.filter((_, j) => i !== j))}
            >
              Remove
            </button>
          </div>
        );
      })}
      {next && (
        <button
          type="button"
          className="mc-light"
          onClick={() =>
            update([
              ...goals,
              {
                metric: next,
                target: metrics[next].unit === "%" ? "95" : "",
                required: "95",
              },
            ])
          }
        >
          Add objective
        </button>
      )}
    </details>
  );
}

function attainment(hits: number, count: number, required?: string) {
  if (!count) return <span>No data</span>;
  const share = (100 * hits) / count;
  const goal =
    required === undefined ? undefined : parseTarget("otif", required);
  const percent =
    share.toLocaleString("en-US", { maximumFractionDigits: 3 }) + "%";
  return (
    <>
      <b>{percent}</b>
      <small>
        {hits} / {count}
      </small>
      {goal !== undefined && (
        <span data-met={share >= goal}>{share >= goal ? "Met" : "Below"}</span>
      )}
    </>
  );
}

export const GoalResults = memo(function GoalResults({
  goals,
  rows,
}: {
  goals: Goal[];
  rows: TrialPair[];
}) {
  if (!goals.length) return null;
  const base = goalSummary(rows, goals, "a");
  const variant = goalSummary(rows, goals, "b");
  return (
    <section className="mc-goal-results" aria-label="Objectives & constraints">
      <h3>Objectives &amp; constraints</h3>
      <table aria-label="Objective attainment">
        <thead>
          <tr>
            <th scope="col">Objective</th>
            <th scope="col">Baseline</th>
            <th scope="col">Experiment</th>
          </tr>
        </thead>
        <tbody>
          {goals.map((g, i) => {
            const m = metrics[g.metric];
            const a = base.counts[i],
              b = variant.counts[i];
            return (
              <tr key={g.metric}>
                <th scope="row">
                  {m.label} {m.lower ? "≤" : "≥"} {g.target}
                  {m.unit === "%" ? "" : " "}
                  {m.unit}
                  <small>Required in ≥ {g.required}% of trials</small>
                </th>
                <td>{attainment(a.hits, a.count, g.required)}</td>
                <td>{attainment(b.hits, b.count, g.required)}</td>
              </tr>
            );
          })}
        </tbody>
        {goals.length > 1 && (
          <tfoot>
            <tr>
              <th scope="row">All targets in the same trial</th>
              <td>{attainment(base.all, base.complete)}</td>
              <td>{attainment(variant.all, variant.complete)}</td>
            </tr>
          </tfoot>
        )}
      </table>
      <p>
        Observed hits / trials with a reading. Compare the sequential bands
        above before drawing conclusions.
        {goals.length > 1 &&
          " The joint rate uses only trials with every reading."}
      </p>
    </section>
  );
});
