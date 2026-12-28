import {
  Boxes,
  Factory,
  Timer,
  Warehouse,
  GitBranch,
  ClipboardCheck,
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
