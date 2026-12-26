import { Plus, Trash2, Wrench } from "lucide-react";
import { display, Field, Group } from "./fields";
import type { Part } from "./model";
import { SourceDistribution } from "./source-distribution";
import "./inspector.css";
import "./maintenance.css";

export function Maintenance({
  parts,
  schedulable,
  save,
}: {
  parts: Part[];
  schedulable: boolean;
  save: (next: Part[]) => void;
}) {
  const active = parts.some((p) => p.maintenance);
  return (
    <Group icon={Wrench} label="Components & maintenance" count={parts.length}>
      <p>
        {!schedulable
          ? "Rewinder intervals are for reference. Rework uses a separate calendar."
          : active
            ? "Only recipe run time counts. After the operation releases the machine, it waits for one shared technician. Service runs around technical stops, then resets the counter."
            : "Operating hours do not trigger downtime until you schedule maintenance for a component."}
      </p>
      {parts.map((part, index) => {
        const edit = (change: Partial<Part>) =>
          save(parts.map((p, i) => (i === index ? { ...p, ...change } : p)));
        const service = part.maintenance;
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
                min={Math.max(1, service?.elapsed ?? 0)}
                max={1000000}
                unit="h"
                save={(hours) => edit({ hours })}
              />
              {schedulable && service && (
                <SourceDistribution
                  rate="Per service cycle"
                  label={part.name + " · Maintenance interval"}
                  field="hours"
                  sourceField={"hours-" + index}
                  domain="interval"
                  unit="h"
                  nominal={part.hours}
                  settings={part.uncertainty}
                  save={(uncertainty) => edit({ uncertainty })}
                />
              )}
              <button
                type="button"
                className="sbi-danger"
                aria-label={part.name + " · Remove"}
                onClick={() => save(parts.filter((_, i) => i !== index))}
              >
                <Trash2 size={16} />
              </button>
            </div>
            {schedulable && (
              <label className="sbma-service-toggle">
                <input
                  type="checkbox"
                  checked={!!service}
                  aria-label={"Schedule maintenance for " + part.name}
                  onChange={(event) =>
                    edit({
                      uncertainty: undefined,
                      maintenance: event.target.checked
                        ? { duration: 60, elapsed: 0 }
                        : undefined,
                    })
                  }
                />
                Schedule maintenance
              </label>
            )}
            {schedulable && service && (
              <>
                <div className="sbi-pair">
                  <Field
                    label="Hours since service"
                    value={service.elapsed}
                    min={0}
                    max={Math.floor(part.hours)}
                    integer
                    unit="h"
                    save={(elapsed) =>
                      edit({ maintenance: { ...service, elapsed } })
                    }
                  />
                  <div>
                    <Field
                      label="Service duration"
                      value={service.duration}
                      min={1}
                      max={10080}
                      integer
                      unit="min"
                      save={(duration) =>
                        edit({ maintenance: { ...service, duration } })
                      }
                    />
                    <SourceDistribution
                      rate="Per service"
                      label={part.name + " · Service duration"}
                      field="duration"
                      sourceField={"duration-" + index}
                      nominal={service.duration}
                      settings={part.uncertainty}
                      save={(uncertainty) => edit({ uncertainty })}
                    />
                  </div>
                </div>
                <p className="sbma-service-due">
                  {part.hours === service.elapsed
                    ? "Service due at plan start."
                    : "Next service after " +
                      display(part.hours - service.elapsed) +
                      " more operating hours."}
                </p>
              </>
            )}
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
