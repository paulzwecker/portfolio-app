import { useMemo } from "react";
import { settingLabel } from "./experiment-design";
import { metrics, type MetricKey } from "./monte-carlo-stats";
import { weeklyCost, needsLab } from "./simulation-draft";
import type { TrialPair } from "./monte-carlo-engine";
import { finishLabel, type Series } from "./monte-carlo-panel";
import { canResume } from "./monte-carlo-run";

const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
const euros = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
});
// Every displayed delta uses the same complete pairs on both sides.
function paired(rows: TrialPair[], key: MetricKey) {
  let a = 0,
    b = 0,
    count = 0;
  for (const row of rows) {
    const x = row.a[key],
      y = row.b[key];
    if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y))
      continue;
    a += x;
    b += y;
    count++;
  }
  if (!count) return <span className="sr-empty">Unavailable</span>;
  const d = (b - a) / count;
  return (
    <>
      <span>
        {number.format(a / count)} → {number.format(b / count)}
      </span>
      <small>
        {d > 0 ? "+" : ""}
        {number.format(d)}{" "}
        {metrics[key].unit === "%" ? "pp" : metrics[key].unit}
        {count !== rows.length && " · " + count + "/" + rows.length + " pairs"}
      </small>
    </>
  );
}

export function SimulationReport({
  series,
  example,
  rate,
  includeCost,
}: {
  series: Series;
  example: boolean;
  rate: string;
  includeCost: boolean;
}) {
  const {
    request: { form, period },
    output,
    snapshot,
  } = series;
  const lab = needsLab(form);
  const keys = Array.from(
    new Set<MetricKey>([
      "otif",
      "area",
      ...(lab ? ["labWaitMinutes" as const, "labStationMinutes" as const] : []),
      form.monitor.metric,
      ...form.goals.map((g) => g.metric),
    ]),
  );
  const results = useMemo(
    () =>
      output.rows.map((row) => ({
        observed: row.filter(
          (r) =>
            r.a.labWaitMinutes !== undefined &&
            r.b.labWaitMinutes !== undefined,
        ).length,
      })),
    [output],
  );
  return (
    <section className="sr-summary" aria-label="Experiment overview">
      <h3>{example && "Lab example · "}Baseline → variant</h3>
      {form.monitor.automatic && (
        <p role="status">
          <strong>{finishLabel(series)}</strong>
          {snapshot.coverage &&
            snapshot.coverage.total > 0 &&
            " · " +
              snapshot.coverage.ready +
              "/" +
              snapshot.coverage.total +
              " input distributions covered"}
          {" · "}
          {snapshot.ready}/{snapshot.comparisons} outcome checks stable
        </p>
      )}
      <p>
        Mean over {output.rows[0].length.toLocaleString("en-GB")} matched trials
        per setting · {period.weeks} wk
        {period.warmupWeeks
          ? " including " + period.warmupWeeks + " warm-up"
          : ""}{" "}
        · Seed {form.seed}. Only complete pairs contribute to each metric.
      </p>
      {canResume(series) && (
        <div className="sr-actions">
          <button
            onClick={(event) => {
              const button = event.currentTarget
                .closest(".sr-workspace")
                ?.querySelector<HTMLButtonElement>("[data-resume-run]");
              button?.focus({ preventScroll: true });
              button?.scrollIntoView({ block: "center" });
            }}
          >
            Go to resume controls
          </button>
        </div>
      )}
      {lab && results.some((r, i) => r.observed < output.rows[i].length) && (
        <p role="alert">
          Some paired runs did not reach a staffed Lab step on both sides. A
          missing measurement cannot establish that staffing has no effect.
        </p>
      )}
      <div className="sr-scroll">
        <table>
          <thead>
            <tr>
              <th>Setting</th>
              {keys.map((k) => (
                <th key={k}>
                  {metrics[k].label} · {metrics[k].unit}
                </th>
              ))}
              {includeCost && <th>Added Lab cost</th>}
            </tr>
          </thead>
          <tbody>
            {output.rows.map((rows, i) => {
              const s = output.gaps[i],
                cost = weeklyCost(rate, period.weeks, s);
              return (
                <tr key={i}>
                  <th scope="row">{settingLabel(s, form)}</th>
                  {keys.map((k) => (
                    <td
                      key={k}
                      data-label={metrics[k].label + " · " + metrics[k].unit}
                    >
                      <div>{paired(rows, k)}</div>
                    </td>
                  ))}
                  {includeCost && (
                    <td data-label="Added Lab cost">
                      {cost === undefined ? "Unavailable" : euros.format(cost)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {includeCost && (
        <p>
          Incremental staffing only.{" "}
          {weeklyCost(rate, period.weeks, output.gaps[0]) === undefined
            ? "No applicable shift rate supplied."
            : euros.format(Number(rate.replace(",", "."))) +
              " per shift post per week."}{" "}
          Cost inputs stay in this tab.
        </p>
      )}
    </section>
  );
}
