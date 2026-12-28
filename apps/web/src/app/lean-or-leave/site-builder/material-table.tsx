import {
  PortfolioTable,
  type TableColumn,
  type usePortfolioTable,
} from "@/components/features/portfolio/portfolio-table";
import {
  containersPerSlot,
  deliveryLeadDays,
  inspectionTrigger,
  materialType,
  materialTypes,
  testTriggers,
} from "./material-policy";
import type { Material, Site } from "./model";
import { useRowMarks } from "./assistant-preview";
import { inspectionFrequency } from "./sample-plan";
import "./plant-table.css";

function describe(site: Site, m: Material) {
  const count = containersPerSlot(m);
  const inspection = m.inspection;
  return {
    m,
    count,
    capacity: Number((count * m.quantity).toPrecision(12)),
    type: materialTypes[materialType(site, m)],
    delivery: deliveryLeadDays(site, m),
    test: inspection ? testTriggers[inspectionTrigger(site, m)] : null,
    frequency: inspection ? inspectionFrequency(inspection) : null,
  };
}
type Row = ReturnType<typeof describe>;
const columns: TableColumn<Row>[] = [
  { id: "name", label: "Material", kind: "text", read: ({ m }) => m.name },
  {
    id: "type",
    label: "Material type",
    kind: "category",
    align: "left",
    read: (r) => r.type,
  },
  {
    id: "container",
    label: "Container",
    kind: "category",
    align: "left",
    read: ({ m }) => m.container,
  },
  {
    id: "count",
    label: "Containers per slot",
    kind: "number",
    read: (r) => String(r.count),
  },
  {
    id: "storage",
    label: "Storage",
    kind: "category",
    align: "left",
    read: ({ m }) => m.storage || null,
  },
  {
    id: "delivery",
    label: "Lead time",
    kind: "number",
    unit: "days",
    read: (r) => r.delivery?.toString() ?? null,
  },
  {
    id: "thaw",
    label: "Thaw",
    unit: "h",
    kind: "number",
    read: ({ m }) => String(m.thaw),
  },
  {
    id: "warm",
    label: "Preheat",
    unit: "h",
    kind: "number",
    read: ({ m }) => String(m.warm),
  },
  {
    id: "outtime",
    label: "Outtime",
    unit: "h",
    kind: "number",
    read: ({ m }) => m.outtime?.toString() ?? null,
  },
  {
    id: "hazards",
    label: "Hazards",
    kind: "category",
    align: "left",
    multiple: true,
    read: ({ m }) => m.hazards.join(" · ") || null,
  },
  {
    id: "test",
    label: "Test trigger",
    kind: "category",
    align: "left",
    group: "lab",
    read: (r) => r.test,
  },
  {
    id: "frequency",
    label: "Test frequency",
    kind: "category",
    align: "left",
    group: "lab",
    read: (r) => r.frequency,
  },
  {
    id: "lab",
    label: "Lab test",
    kind: "number",
    unit: "min",
    group: "lab",
    read: (r) => r.m.inspection?.measurement.toString() ?? null,
  },
];
export const defaultMaterialColumns = [
  "name",
  "type",
  "container",
  "count",
  "storage",
  "delivery",
  "thaw",
  "warm",
  "outtime",
];

function value(row: Row, column: TableColumn<Row>) {
  const raw = column.read(row);
  if (raw === null) {
    if (column.id === "delivery") return "In-house";
    if (column.id === "outtime") return "Open";
    return "—";
  }
  if (column.id === "container")
    return (
      <>
        {raw}
        <small>
          {row.m.quantity} {row.m.unit} each
        </small>
      </>
    );
  if (column.id === "count")
    return (
      <>
        {raw}
        <small>
          {row.capacity} {row.m.unit} per slot
        </small>
      </>
    );
  return column.unit
    ? raw + " " + (raw === "1" && column.unit === "days" ? "day" : column.unit)
    : raw;
}

export function MaterialTable({
  site,
  controls,
  edit,
}: {
  site: Site;
  controls: ReturnType<typeof usePortfolioTable>;
  edit: (m: Material) => void;
}) {
  const rows = (site.materials ?? []).map((m) => describe(site, m));
  const marks = useRowMarks("material");
  return (
    <div className="sbt-table sbm-table">
      <PortfolioTable
        controls={controls}
        columns={columns}
        rows={rows}
        pinned="name"
        groups={[
          ["Material & storage", undefined],
          ["Quality checks", "lab"],
        ]}
        searchLabel="Search materials"
        tableLabel="Materials"
        paginationLabel="materials"
        searchValues={(row) => [
          ...columns.map((c) => c.read(row)),
          row.m.unit,
          row.m.inspection?.method,
          row.m.quantity.toString(),
          row.capacity.toString(),
          row.m.spoolLengthM?.toString(),
        ]}
        empty="Add your first material, container and storage conditions."
        noMatches="No materials match your filters."
        mobileSummary
        dense
        renderRow={(row, displayed, compact) => {
          const { m } = row;
          const mark = marks.get(m.id);
          return (
            <tr key={m.id} onClick={() => edit(m)}>
              {displayed.map((c) =>
                c.id === "name" ? (
                  <td
                    key={c.id}
                    className={compact ? "sbm-summary" : "sbm-pinned"}
                  >
                    <button
                      type="button"
                      className="sbm-open"
                      data-mark={mark?.tone}
                      title={mark?.label}
                      aria-label={m.name + " · Edit"}
                      onClick={(e) => {
                        e.stopPropagation();
                        edit(m);
                      }}
                    >
                      <strong>{m.name}</strong>
                      {compact && (
                        <small>
                          {row.type} · {m.container} · {row.count} ×{" "}
                          {m.quantity} {m.unit} per slot
                        </small>
                      )}
                      {m.spoolLengthM !== undefined && (
                        <small>
                          {m.spoolLengthM} m per {m.container.toLowerCase()}
                        </small>
                      )}
                      {m.hazards.length > 0 && (
                        <small className="sbm-hazards">
                          {m.hazards.join(" · ")}
                        </small>
                      )}
                      {row.test && (
                        <small className="sbm-test">
                          {row.test} · {row.frequency}
                        </small>
                      )}
                    </button>
                  </td>
                ) : (
                  <td
                    key={c.id}
                    className={c.align === "left" ? "sbm-text" : undefined}
                  >
                    {value(row, c)}
                  </td>
                ),
              )}
            </tr>
          );
        }}
      />
    </div>
  );
}
