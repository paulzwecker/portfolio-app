import { Plus, Trash2, Wrench } from "lucide-react";
import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "@/components/features/portfolio/portfolio-table";
import { display, Field, Group } from "./fields";
import type { Part } from "./model";
import { SourceDistribution } from "./source-distribution";
import "./inspector.css";
import "./plant-table.css";
import "./maintenance.css";

type Row = { part: Part; index: number };
const columns: TableColumn<Row>[] = [
  {
    id: "name",
    label: "Component",
    kind: "text",
    read: ({ part }) => part.name,
  },
  {
    id: "hours",
    label: "Interval",
    kind: "number",
    unit: "h",
    read: ({ part }) => String(part.hours),
  },
  {
    id: "scheduled",
    label: "Scheduled",
    kind: "category",
    read: ({ part }) => (part.maintenance ? "Yes" : "No"),
  },
  {
    id: "elapsed",
    label: "Since service",
    kind: "number",
    unit: "h",
    read: ({ part }) => part.maintenance?.elapsed.toString() ?? null,
  },
  {
    id: "duration",
    label: "Duration",
    kind: "number",
    unit: "min",
    read: ({ part }) => part.maintenance?.duration.toString() ?? null,
  },
  {
    id: "requiresStop",
    label: "Stop required",
    kind: "category",
    read: ({ part }) =>
      part.maintenance
        ? part.maintenance.requiresStop === false
          ? "No"
          : "Yes"
        : null,
  },
  {
    id: "requiresCleaning",
    label: "Clean first",
    kind: "category",
    read: ({ part }) =>
      part.maintenance
        ? part.maintenance.requiresCleaning
          ? "Yes"
          : "No"
        : null,
  },
];

export function Maintenance({
  parts,
  schedulable,
  save,
}: {
  parts: Part[];
  schedulable: boolean;
  save: (next: Part[]) => void;
}) {
  const available = schedulable ? columns : columns.slice(0, 2);
  const controls = usePortfolioTable(
    schedulable ? "lean-lab:components" : "lean-lab:reference-parts",
    available.map((c) => c.id),
    "",
  );
  function renderRow({ part, index }: Row, displayed: TableColumn<Row>[]) {
    const service = part.maintenance;
    const edit = (change: Partial<Part>) =>
      save(parts.map((p, i) => (i === index ? { ...p, ...change } : p)));
    function cell(id: string) {
      switch (id) {
        case "name":
          return (
            <>
              <Field
                label="Component"
                value={part.name}
                saveText={(name) => edit({ name })}
              />
              {service && (
                <small>
                  {part.hours === service.elapsed
                    ? "Service due at plan start."
                    : display(part.hours - service.elapsed) +
                      " h until service"}
                </small>
              )}
            </>
          );
        case "hours":
          return (
            <div className="sbma-measure">
              <Field
                label="Maintenance interval"
                value={part.hours}
                min={Math.max(1, service?.elapsed ?? 0)}
                max={1000000}
                unit="h"
                save={(hours) => edit({ hours })}
              />
              {service && (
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
            </div>
          );
        case "scheduled":
          return (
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
          );
      }
      if (!service) return "—";
      switch (id) {
        case "elapsed":
          return (
            <Field
              label="Hours since service"
              value={service.elapsed}
              min={0}
              max={Math.floor(part.hours)}
              integer
              unit="h"
              save={(elapsed) => edit({ maintenance: { ...service, elapsed } })}
            />
          );
        case "duration":
          return (
            <div className="sbma-measure">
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
          );
        case "requiresStop":
        case "requiresCleaning":
          return (
            <input
              type="checkbox"
              checked={service[id] ?? id === "requiresStop"}
              aria-label={
                (id === "requiresStop"
                  ? "Stop required for "
                  : "Clean first for ") + part.name
              }
              onChange={(event) =>
                edit({
                  maintenance: { ...service, [id]: event.target.checked },
                })
              }
            />
          );
      }
    }
    return (
      <tr key={index}>
        {displayed.map(({ id }) => (
          <td data-field={id} key={id}>
            {cell(id)}
          </td>
        ))}
        <td>
          <button
            type="button"
            className="sbi-danger"
            aria-label={part.name + " · Remove"}
            onClick={() => save(parts.filter((_, i) => i !== index))}
          >
            <Trash2 size={16} />
          </button>
        </td>
      </tr>
    );
  }
  return (
    <Group icon={Wrench} label="Components & maintenance" count={parts.length}>
      <div className="sbt-table sbma-parts">
        <PortfolioTable
          controls={controls}
          columns={available}
          rows={parts.map((part, index) => ({ part, index }))}
          pinned="name"
          groups={[["Components", undefined]]}
          searchLabel="Search components"
          tableLabel="Components"
          paginationLabel="components"
          searchValues={({ part }) => [part.name]}
          empty="Add a component to track its service interval."
          noMatches="No components match your filters."
          dense
          trailing="Remove"
          renderRow={renderRow}
        />
      </div>
      <button
        type="button"
        className="sbi-add"
        onClick={() => {
          controls.setSearch("");
          controls.setFilters({});
          save([
            ...parts,
            { name: "Component " + (parts.length + 1), hours: 500 },
          ]);
        }}
      >
        <Plus size={16} />
        Add component
      </button>
      <p>
        {!schedulable
          ? "Rewinder intervals are for reference. Rework uses a separate calendar."
          : parts.some((p) => p.maintenance)
            ? "Only recipe run time counts. One shared technician services components after the operation. Include any required cleaning in the service duration."
            : "Operating hours do not trigger downtime until you schedule maintenance for a component."}
      </p>
    </Group>
  );
}
