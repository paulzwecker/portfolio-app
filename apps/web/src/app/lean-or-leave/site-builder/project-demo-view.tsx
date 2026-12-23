import { useState } from "react";
import { Factory, ArrowRight } from "lucide-react";
import { names, type Kind } from "./model";
import type { Demo } from "./project-demo";
import "./project-demo.css";

const format = (v: number) => v.toLocaleString("en-GB");
const color = (k: Kind) =>
  (
    ({
      mixer: "var(--orange)",
      film: "var(--technical)",
      tape: "var(--route)",
      slitter: "#8f4a32",
      rewinder: "#b37c3a",
      lab: "#5073a0",
      freezer: "#76b2c9",
    }) as Partial<Record<Kind, string>>
  )[k] ?? "#979ead";
export function DemoView({ demo: d }: { demo: Demo }) {
  const [active, select] = useState<Kind>();
  const kinds = Array.from(new Set(d.assets.map((a) => a.kind)));
  const max = Math.max(d.area ?? 0, d.baseline_area ?? 0, 1);
  return (
    <article className="ldemo" aria-label="Demo view">
      <header>
        <span>
          <Factory size={21} /> Factory Twin
        </span>
        <small>PLANT STUDY · DEMO</small>
      </header>
      <h2>From plant to digital twin</h2>
      <p>
        Progress shows how much master data has been estimated, measured or
        confirmed. Sample values do not count. The model still needs to be
        checked against production data.
      </p>
      <section className="ld-numbers">
        {[
          [d.products, "Products"],
          [d.materials, "Materials"],
          [d.people, "People"],
          [d.quality + " %", "Documented"],
        ].map(([value, label]) => (
          <div key={label}>
            <b>{value}</b>
            {label}
          </div>
        ))}
      </section>
      {kinds.length > 0 && (
        <section>
          <h3>
            Plant map <small>schematic</small>
          </h3>
          <svg
            viewBox="0 0 100 65"
            role="img"
            aria-label="Simplified plant map, not to scale"
          >
            {d.assets.map((a, i) => {
              const ground = ["hall", "road", "wall"].includes(a.kind);
              return (
                <rect
                  key={i}
                  x={a.x}
                  y={a.y * 0.65}
                  width={a.width}
                  height={a.height * 0.65}
                  rx={ground ? 0 : 0.6}
                  fill={color(a.kind)}
                  stroke={ground ? "var(--muted)" : "white"}
                  strokeWidth=".22"
                  fillOpacity={ground ? 0.15 : 0.98}
                  opacity={active && active !== a.kind ? 0.2 : 1}
                >
                  <title>{names[a.kind]}</title>
                </rect>
              );
            })}
          </svg>
          <div className="ld-legend">
            {kinds.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={active === k}
                onClick={() => select(active === k ? undefined : k)}
              >
                <i style={{ background: color(k) }} />
                {names[k]} · {d.assets.filter((a) => a.kind === k).length}
              </button>
            ))}
          </div>
        </section>
      )}
      {d.area !== undefined && d.baseline_area !== undefined && (
        <section>
          <h3>
            Released area per week <small>Simulation</small>
          </h3>
          <p>
            Same orders and plant layout. Compare baseline A with the saved
            trial settings.
          </p>
          {[d.baseline_area, d.area].map((area, i) => (
            <div className="ld-bar" key={i}>
              <strong>{i ? "Trial" : "Baseline A"}</strong>
              <b>{format(area)} m²</b>
              <div>
                <i style={{ width: (area / max) * 100 + "%" }} />
              </div>
            </div>
          ))}
          <div className="ld-result">
            <b>
              {d.area > d.baseline_area ? "+" : ""}
              {format(d.area - d.baseline_area)} m²
            </b>
            <span>
              On-time delivery{" "}
              <strong>
                {d.baseline_on_time} <ArrowRight size={14} /> {d.on_time}
              </strong>{" "}
              of {d.orders} orders
            </span>
            <span>
              {d.completed} of {d.lots} lots completed
            </span>
          </div>
        </section>
      )}
      <footer>Published snapshot · View only</footer>
    </article>
  );
}
