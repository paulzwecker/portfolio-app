import { Plus, Trash2, Wrench } from "lucide-react";
import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "@/components/features/portfolio/portfolio-table";
import { display, Field } from "./fields";
import {
  defaultService,
  scheduled,
  serviceDate,
  type Service,
} from "./maintenance-policy";
import type { Part } from "./model";
import { SourceDistribution } from "./source-distribution";
import { StorageHelp } from "./storage-help";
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
    read: ({ part }) => (scheduled(part.maintenance) ? "Yes" : "No"),
  },
  {
    id: "lastService",
    label: "Last service",
    kind: "date",
    read: ({ part }) => part.maintenance?.lastService ?? null,
  },
  {
    id: "duration",
    label: "Duration",
    kind: "number",
    unit: "min",
    read: ({ part }) => String((part.maintenance ?? defaultService).duration),
  },
  {
    id: "staff",
    label: "Maintenance staff",
    kind: "number",
    read: ({ part }) => String(part.maintenance?.staff ?? 1),
  },
  {
    id: "requiresStop",
    label: "Stop required",
    kind: "category",
    read: ({ part }) =>
      part.maintenance?.requiresStop === false ? "No" : "Yes",
  },
  {
    id: "requiresCleaning",
    label: "Clean first",
    kind: "category",
    read: ({ part }) => (part.maintenance?.requiresCleaning ? "Yes" : "No"),
  },
  {
    id: "elapsed",
    label: "Opening meter",
    kind: "number",
    unit: "h",
    read: ({ part }) => String((part.maintenance ?? defaultService).elapsed),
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
  const available = schedulable
    ? columns
    : columns.filter((c) => !["scheduled", "elapsed"].includes(c.id));
  const controls = usePortfolioTable(
    schedulable ? "lean-lab:components-v2" : "lean-lab:reference-parts-v2",
    available.filter((c) => c.id !== "elapsed").map((c) => c.id),
    "",
  );
  function renderRow({ part, index }: Row, displayed: TableColumn<Row>[]) {
    const service = part.maintenance ?? defaultService;
    const active = scheduled(service);
    const edit = (change: Partial<Part>) =>
      save(parts.map((p, i) => (i === index ? { ...p, ...change } : p)));
    const configure = (change: Partial<Service>) =>
      edit({ maintenance: { ...service, ...change } });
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
              {active && (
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
                min={Math.max(1, service.elapsed)}
                max={1000000}
                unit="h"
                save={(hours) => edit({ hours })}
              />
              {active && (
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
              checked={active}
              aria-label={"Schedule maintenance for " + part.name}
              onChange={(event) =>
                configure({ scheduled: event.target.checked })
              }
            />
          );
        case "lastService":
          return (
            <span className="sbi-control">
              <input
                type="date"
                aria-label={"Last service for " + part.name}
                value={service.lastService ?? ""}
                min="0001-01-01"
                max="9999-12-31"
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (
                    serviceDate(value) ||
                    (!value && event.currentTarget.validity.valid)
                  )
                    configure({ lastService: value || undefined });
                }}
              />
            </span>
          );
        case "elapsed":
          return (
            <Field
              label="Hours since service"
              value={service.elapsed}
              min={0}
              max={Math.floor(part.hours)}
              integer
              unit="h"
              save={(elapsed) => configure({ elapsed })}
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
                save={(duration) => configure({ duration })}
              />
              {active && (
                <SourceDistribution
                  rate="Per service"
                  label={part.name + " · Service duration"}
                  field="duration"
                  sourceField={"duration-" + index}
                  nominal={service.duration}
                  settings={part.uncertainty}
                  save={(uncertainty) => edit({ uncertainty })}
                />
              )}
            </div>
          );
        case "staff":
          return (
            <Field
              label={"Maintenance staff for " + part.name}
              value={service.staff ?? 1}
              min={1}
              max={99}
              integer
              save={(staff) => configure({ staff })}
            />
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
              onChange={(event) => configure({ [id]: event.target.checked })}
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
    <section className="sbma-service" aria-label="Components and maintenance">
      <div className="sbma-service-title">
        <h3>
          <Wrench size={16} /> Components & maintenance{" "}
          <span>{parts.length}</span>
        </h3>
        <button
          type="button"
          className="sbma-map"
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
      </div>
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
          searchValues={({ part }) => [
            part.name,
            part.maintenance?.lastService ?? "",
          ]}
          empty="Add a component to track its service interval."
          noMatches="No components match your filters."
          dense
          trailing="Remove"
          renderRow={renderRow}
        />
      </div>
      {schedulable ? (
        <StorageHelp label="Scheduling and operating hours">
          Only scheduled components trigger service. Last service records a
          calendar date. To start with known operating hours since service,
          select Opening meter under Columns. The model counts recipe run time
          and reserves one shared service team. Staff records demand only.
          Include cleaning in the duration if needed.
        </StorageHelp>
      ) : (
        <p>
          Rewinder maintenance is for reference. Rework uses a separate
          calendar.
        </p>
      )}
    </section>
  );
}
