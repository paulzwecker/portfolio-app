import { useMemo, useState } from "react";
import type { MonteForm, MonteOutput } from "./monte-carlo";
import { metrics, type MetricKey } from "./monte-carlo-stats";
import { settingLabel } from "./experiment-design";
import type { TrialPair } from "./monte-carlo-engine";

const number = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });
function scatter(rows: TrialPair[], x: MetricKey, y: MetricKey) {
  let xmin = Infinity,
    xmax = -Infinity,
    ymin = Infinity,
    ymax = -Infinity,
    valid = 0;
  for (const { b } of rows) {
    const u = b[x],
      v = b[y];
    if (
      u === undefined ||
      v === undefined ||
      !Number.isFinite(u) ||
      !Number.isFinite(v)
    )
      continue;
    xmin = Math.min(xmin, u);
    xmax = Math.max(xmax, u);
    ymin = Math.min(ymin, v);
    ymax = Math.max(ymax, v);
    valid++;
  }
  // Aggregate on a fixed grid. Every pair contributes, even on a small screen.
  const bins = new Map<
    number,
    { x: number; y: number; count: number; sample: number }
  >();
  let max = 0;
  rows.forEach(({ b, seed }) => {
    const u = b[x],
      v = b[y];
    if (
      u === undefined ||
      v === undefined ||
      !Number.isFinite(u) ||
      !Number.isFinite(v)
    )
      return;
    const px =
      xmax === xmin ? 50 : Math.round((100 * (u - xmin)) / (xmax - xmin));
    const py =
      ymax === ymin ? 25 : Math.round((50 * (ymax - v)) / (ymax - ymin));
    const key = py * 101 + px;
    const bin = bins.get(key) ?? { x: px, y: py, count: 0, sample: seed };
    bin.count++;
    max = Math.max(max, bin.count);
    bins.set(key, bin);
  });
  return { xmin, xmax, ymin, ymax, valid, bins: [...bins.values()], max };
}
export function Tradeoffs({
  output,
  form,
  metric,
  selected,
}: {
  output: MonteOutput;
  form: MonteForm;
  metric: MetricKey;
  selected: number;
}) {
  const [open, toggle] = useState(false);
  const [second, choose] = useState<MetricKey>("freezerPeak");
  const y = second === metric ? (metric === "otif" ? "area" : "otif") : second;
  const rows = output.rows[selected];
  const plot = useMemo(
    () => (open ? scatter(rows, metric, y) : undefined),
    [open, rows, metric, y],
  );
  const xName = metrics[metric],
    yName = metrics[y];
  return (
    <details
      className="cv-scatter"
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary>Explore trade-offs · scatter plot</summary>
      {plot && (
        <>
          <div className="cv-fields">
            <p>
              <b>{settingLabel(output.gaps[selected], form)}</b>
              <br />
              {xName.label} ({xName.unit}) on the horizontal axis
            </p>
            <label>
              Vertical measure
              <select
                value={y}
                onChange={(e) => choose(e.target.value as MetricKey)}
              >
                {Object.entries(metrics)
                  .filter(([id]) => id !== metric)
                  .map(([id, m]) => (
                    <option key={id} value={id}>
                      {m.label} ({m.unit})
                    </option>
                  ))}
              </select>
            </label>
          </div>
          {plot.valid ? (
            <figure className="cv-chart">
              <figcaption>
                {yName.label} ({yName.unit})
              </figcaption>
              <div className="cv-chart-grid">
                <div className="cv-scale">
                  {plot.ymax === plot.ymin ? (
                    <span style={{ marginBlock: "auto" }}>
                      {number(plot.ymax)}
                    </span>
                  ) : (
                    <>
                      <span>{number(plot.ymax)}</span>
                      <span>{number(plot.ymin)}</span>
                    </>
                  )}
                </div>
                <div className="cv-graph">
                  <svg
                    viewBox="-4 -3 108 56"
                    preserveAspectRatio="none"
                    role="img"
                    aria-label={
                      xName.label +
                      " versus " +
                      yName.label +
                      " · " +
                      plot.valid +
                      " trials"
                    }
                  >
                    {[0, 12.5, 25, 37.5, 50].map((v) => (
                      <line key={v} x1={0} x2={100} y1={v} y2={v} />
                    ))}
                    {plot.bins.map((bin) => (
                      <path
                        key={bin.x + ":" + bin.y}
                        d={"M" + bin.x + " " + bin.y + "h0.001"}
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                        strokeWidth={4 + 14 * Math.sqrt(bin.count / plot.max)}
                        opacity={0.38 + 0.52 * Math.sqrt(bin.count / plot.max)}
                      >
                        <title>
                          {bin.count} trials · Example seed {bin.sample}
                        </title>
                      </path>
                    ))}
                  </svg>
                </div>
                <div className="cv-index">
                  {plot.xmin !== plot.xmax && <span>{number(plot.xmin)}</span>}
                  <span>
                    {xName.label} ({xName.unit})
                    {plot.xmin === plot.xmax ? " · " + number(plot.xmin) : ""}
                  </span>
                  {plot.xmin !== plot.xmax && <span>{number(plot.xmax)}</span>}
                </div>
              </div>
              <figcaption>
                {plot.valid.toLocaleString("en-US")} trials with both readings ·{" "}
                {rows.length - plot.valid} missing. Larger dots group more
                nearby outcomes. The busiest cell contains {plot.max} trials.
              </figcaption>
            </figure>
          ) : (
            <p>No trials have both readings.</p>
          )}
        </>
      )}
    </details>
  );
}
