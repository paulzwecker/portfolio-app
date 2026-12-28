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
import "./assistant-examples.css";

const icons = [Factory, Boxes, Warehouse, Timer, GitBranch, ClipboardCheck];
export function PreviewExamples({
  onChoose,
}: {
  onChoose: (message: string) => void;
}) {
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
        <button
          type="button"
          onClick={() =>
            onChoose("Compare Lab shifts and costs over 1 week with 3 trials.")
          }
        >
          <FlaskConical size={19} aria-hidden />
          <span>
            <b>Compare Lab shifts</b>
            <small>Early, late and both · paired trials</small>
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
