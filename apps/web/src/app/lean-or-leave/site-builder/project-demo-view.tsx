import { useState } from "react";
import { Factory, ArrowRight } from "lucide-react";
import { names, type Kind } from "./model";
import type { Demo } from "./project-demo";
import "./project-demo.css";

const format = (v: number) => v.toLocaleString("de-DE");
const color = (k: Kind) =>
  (
    ({
      mixer: "#fc754a",
      film: "#18847f",
      tape: "#125457",
      slitter: "#8f4a32",
      rewinder: "#b37c3a",
      lab: "#5073a0",
      freezer: "#76b2c9",
    }) as Partial<Record<Kind, string>>
  )[k] ?? "#97b6aa";
export function DemoView({ demo: d }: { demo: Demo }) {
  const [active, select] = useState<Kind>();
  const kinds = Array.from(new Set(d.assets.map((a) => a.kind)));
  const max = Math.max(d.area ?? 0, d.baseline_area ?? 0, 1);
  return (
    <article className="ldemo" aria-label="Demoansicht">
      <header>
        <span>
          <Factory size={21} /> Lean or Leave
        </span>
        <small>WERKSSTUDIE · DEMO</small>
      </header>
      <h2>Vom Werk zum digitalen Zwilling</h2>
      <p>
        Der Fortschritt zeigt, wie viele Stammdaten geschätzt, gemessen oder
        bestätigt wurden. Beispielwerte zählen dabei nicht mit. Der Abgleich mit
        der Produktion steht noch aus.
      </p>
      <section className="ld-numbers">
        {[
          [d.products, "Produkte"],
          [d.materials, "Materialien"],
          [d.people, "Personen"],
          [d.quality + " %", "Dokumentiert"],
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
            Werkskarte <small>schematisch</small>
          </h3>
          <svg
            viewBox="0 0 100 65"
            role="img"
            aria-label="Vereinfachte Werkskarte ohne Maßstab"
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
                  stroke={ground ? "#376967" : "white"}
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
            Gutfläche pro Woche <small>Simulation</small>
          </h3>
          <p>
            Gleiche Aufträge und Werkskarte. Gegenübergestellt sind die
            Standardbedingungen A und die gespeicherten Versuchsparameter.
          </p>
          {[d.baseline_area, d.area].map((area, i) => (
            <div className="ld-bar" key={i}>
              <strong>{i ? "Versuch" : "Standard A"}</strong>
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
              Termintreue{" "}
              <strong>
                {d.baseline_on_time} <ArrowRight size={14} /> {d.on_time}
              </strong>{" "}
              von {d.orders} Aufträgen
            </span>
            <span>
              {d.completed} von {d.lots} Losen fertig
            </span>
          </div>
        </section>
      )}
      <footer>Freigegebene Momentaufnahme · Nur zur Ansicht</footer>
    </article>
  );
}
