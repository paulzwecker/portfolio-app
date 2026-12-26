import { Plus, Trash2, Wrench } from "lucide-react";
import { Field, Group } from "./fields";
import type { Part } from "./model";
import "./inspector.css";

export function Maintenance({
  parts,
  save,
}: {
  parts: Part[];
  save: (next: Part[]) => void;
}) {
  return (
    <Group icon={Wrench} label="Components & maintenance" count={parts.length}>
      <p>
        <strong>Reference only.</strong> Operating hours do not trigger
        downtime. To schedule an interruption, use Plan → Flow settings →
        Technical stop.
      </p>
      {parts.map((part, index) => {
        const edit = (change: Partial<Part>) =>
          save(parts.map((p, i) => (i === index ? { ...p, ...change } : p)));
        return (
          <div key={index} className="sbi-card">
            <Field
              label="Component"
              value={part.name}
              saveText={(name) => edit({ name })}
            />
            <div className="sbi-row">
              <Field
                label="Maintenance interval"
                value={part.hours}
                min={1}
                max={1000000}
                unit="h"
                save={(hours) => edit({ hours })}
              />
              <button
                type="button"
                className="sbi-danger"
                aria-label={part.name + " · Remove"}
                onClick={() => save(parts.filter((_, i) => i !== index))}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        );
      })}
      <button
        type="button"
        className="sbi-add"
        onClick={() =>
          save([
            ...parts,
            { name: "Component " + (parts.length + 1), hours: 500 },
          ])
        }
      >
        <Plus size={16} />
        Add component
      </button>
    </Group>
  );
}
