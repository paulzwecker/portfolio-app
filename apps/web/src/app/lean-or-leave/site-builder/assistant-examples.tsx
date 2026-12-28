import {
  Boxes,
  Factory,
  Timer,
  Warehouse,
  GitBranch,
  ClipboardCheck,
  ListChecks,
  FlaskConical,
  ScanSearch,
} from "lucide-react";
import { examples } from "./assistant-local";
import { sketchPrompt, sampleSketch } from "./assistant-sketch-example";
import { exampleRequest } from "./lab-example";
import "./assistant-examples.css";

const icons = [Factory, Boxes, Warehouse, Timer, GitBranch, ClipboardCheck];
export function PreviewExamples({
  onChoose,
  emptyMap,
}: {
  emptyMap: boolean;
  onChoose: (message: string) => void;
}) {
  if (emptyMap)
    return (
      <section className="fta-try" aria-label="Try the assistant">
        <strong>Start from a sample sketch</strong>
        <p>Set the scale, review the outlines and move them on the map.</p>
        <div>
          <button
            type="button"
            className="fta-sketch"
            onClick={() => onChoose(sketchPrompt)}
          >
            <svg viewBox="0 0 114 60" aria-hidden="true">
              {sampleSketch.map((a) => (
                <rect
                  key={a.name}
                  x={a.x}
                  y={a.y}
                  width={a.width}
                  height={a.height}
                  rx={1.5}
                  fill="currentColor"
                  fillOpacity={a.kind === "hall" ? 0.06 : 0.24}
                  stroke="currentColor"
                />
              ))}
            </svg>
            <span>
              <b>Sketch a mixing hall</b>
              <small>M1, delivery, pickup, raw store and freezer</small>
            </span>
          </button>
        </div>
      </section>
    );
  return (
    <section className="fta-try" aria-label="Try the assistant">
      <strong>What would you like to try?</strong>
      <p>Choose an example, edit its values and send it.</p>
      <div>
        <button
          type="button"
          onClick={() =>
            onChoose(
              "Add supplier escalation after 3 late deliveries to the backlog.",
            )
          }
        >
          <ListChecks size={19} aria-hidden />
          <span>
            <b>Record a missing component</b>
            <small>Supplier escalation · add to the backlog</small>
          </span>
        </button>
        <button
          type="button"
          onClick={() =>
            onChoose(
              "Check whether goods receipt at M2 can affect the weekly plan.",
            )
          }
        >
          <ScanSearch size={19} aria-hidden />
          <span>
            <b>Check simulation readiness</b>
            <small>M2 · Goods receipt and weekly demand</small>
          </span>
        </button>
        <button type="button" onClick={() => onChoose(exampleRequest)}>
          <FlaskConical size={19} aria-hidden />
          <span>
            <b>Compare Lab shifts</b>
            <small>Trial copy with sample inspections</small>
          </span>
        </button>
        {[4, 5, 0, 1, 2, 3].map((index) => {
          const { title, message, detail } = examples[index];
          const Icon = icons[index];
          return (
            <button type="button" key={title} onClick={() => onChoose(message)}>
              <Icon size={19} aria-hidden />
              <span>
                <b>{title}</b>
                <small>{detail}</small>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
