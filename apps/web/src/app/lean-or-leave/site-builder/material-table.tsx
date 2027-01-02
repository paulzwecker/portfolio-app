import {
  PortfolioTable,
  type TableColumn,
  type usePortfolioTable,
} from "@/components/features/portfolio/portfolio-table";
import {
  containersPerSlot,
  deliveryLeadDays,
  materialType,
  materialTypes,
  testTriggers,
} from "./material-policy";
import { materialLinks } from "./materials";
import { inspectionEvents } from "./inspection-triggers";
import { ArrowUpRight } from "lucide-react";
import { useMemo } from "react";
import { materialFitIndex, type MaterialFitRow } from "./material-fit";
import {
  carrierName,
  carrierDimensions,
  temperatureRange,
} from "./material-storage";
import type { Material, Site } from "./model";
import { useRowMarks } from "./assistant-preview";
import { inspectionFrequency } from "./sample-plan";
import "./plant-table.css";

function describe(site: Site, m: Material, fit: MaterialFitRow) {
  const count = containersPerSlot(m);
  const inspection = m.inspection;
  return {
    m,
    count,
    fit,
    capacity: Number((count * m.quantity).toPrecision(12)),
    type: materialTypes[materialType(site, m)],
    delivery: deliveryLeadDays(site, m),
    uses: materialLinks(site, m.id).length,
    test: inspection
      ? inspectionEvents(site, m)
          .map((event) => testTriggers[event])
          .join(" · ")
      : null,
    frequency: inspection ? inspectionFrequency(inspection) : null,
  };
}
type Row = ReturnType<typeof describe>;
const columns: TableColumn<Row>[] = [
  { id: "name", label: "Material", kind: "text", read: ({ m }) => m.name },
  {
    id: "uses",
    label: "Used by",
    kind: "number",
    read: (r) => String(r.uses),
  },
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
    id: "carrier",
    label: "Carrier",
    kind: "category",
    align: "left",
    read: ({ m }) => carrierName(m),
  },
  {
    id: "dimensions",
    label: "Loaded dimensions",
    kind: "text",
    align: "left",
    read: ({ m }) => carrierDimensions(m) || null,
  },
  {
    id: "grossKg",
    label: "Gross weight",
    kind: "number",
    unit: "kg",
    read: ({ m }) => m.carrier?.grossKg.toString() ?? null,
  },
  {
    id: "count",
    label: "Containers per slot",
    kind: "number",
    read: (r) => String(r.count),
  },
  {
    id: "hazards",
    group: "storage",
    label: "Properties",
    kind: "category",
    align: "left",
    multiple: true,
    read: ({ m }) => m.hazards.join(" · ") || null,
  },
  {
    id: "slots",
    group: "storage",
    label: "Storage slots",
    kind: "number",
    title: "Matching locations on the map, independent of stock or plans",
    read: ({ fit }) => String(fit.slots),
  },
  {
    id: "handoffs",
    group: "storage",
    label: "Delivery, pickup & Kanban",
    kind: "number",
    read: ({ fit }) => String(fit.handoffSlots),
  },
  {
    id: "checks",
    group: "storage",
    label: "Unchecked",
    kind: "category",
    align: "left",
    multiple: true,
    read: ({ fit }) => fit.missing.join(" · ") || null,
  },
  {
    id: "peers",
    group: "storage",
    label: "Same requirements",
    kind: "number",
    read: ({ fit }) => String(fit.peerCount),
  },
  {
    id: "temperature",
    group: "storage",
    label: "Temperature range",
    kind: "category",
    align: "left",
    read: ({ m }) => temperatureRange(m) || null,
  },
  {
    id: "storage",
    group: "storage",
    label: "Storage",
    kind: "category",
    align: "left",
    read: ({ m }) => m.storage || null,
  },
  {
    id: "delivery",
    group: "handling",
    label: "Lead time",
    kind: "number",
    unit: "days",
    read: (r) => r.delivery?.toString() ?? null,
  },
  {
    id: "supplierLeadHours",
    group: "handling",
    label: "Supplier lead time",
    unit: "h",
    kind: "number",
    read: (r) =>
      r.delivery === undefined ? null : String(r.m.supplierLeadHours ?? 0),
  },
  {
    id: "purchaseReviewHours",
    group: "handling",
    label: "Purchase review window",
    unit: "h",
    kind: "number",
    read: (r) =>
      r.delivery === undefined ? null : String(r.m.purchaseReviewHours ?? 0),
  },
  {
    id: "thaw",
    group: "handling",
    label: "Thaw",
    unit: "h",
    kind: "number",
    read: ({ m }) => String(m.thaw),
  },
  {
    id: "warm",
    group: "handling",
    label: "Preheat",
    unit: "h",
    kind: "number",
    read: ({ m }) => String(m.warm),
  },
  {
    id: "outtime",
    group: "handling",
    label: "Outtime",
    unit: "h",
    kind: "number",
    read: ({ m }) => m.outtime?.toString() ?? null,
  },
  {
    id: "test",
    label: "Test trigger",
    multiple: true,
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
  "uses",
  "container",
  "carrier",
  "count",
  "hazards",
  "slots",
  "storage",
];

function value(row: Row, column: TableColumn<Row>) {
  const raw = column.read(row);
  if (raw === null) {
    if (
      ["delivery", "supplierLeadHours", "purchaseReviewHours"].includes(
        column.id,
      )
    )
      return "In-house";
    if (column.id === "outtime") return "Open";
    return "—";
  }
  if (column.id === "carrier" && !row.m.carrier) return <small>{raw}</small>;
  if (column.id === "carrier" && row.m.carrier)
    return (
      <>
        {raw}
        <small>{row.m.carrier.grossKg} kg gross</small>
      </>
    );
  if (column.id === "container")
    return (
      <>
        {raw}
        <small>
          {row.m.quantity} {row.m.unit} each
          {row.m.packVariants?.length
            ? " · +" + row.m.packVariants.length + " more"
            : ""}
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
  showUses,
}: {
  site: Site;
  controls: ReturnType<typeof usePortfolioTable>;
  showUses: (m: Material) => void;
  edit: (m: Material, showFit?: boolean) => void;
}) {
  const rows = useMemo(() => {
    const fitFor = materialFitIndex(site);
    return (site.materials ?? []).map((m) => describe(site, m, fitFor(m)));
  }, [site]);
  const marks = useRowMarks("material");
  return (
    <div className="sbt-table sbm-table">
      <PortfolioTable
        controls={controls}
        columns={columns}
        rows={rows}
        pinned="name"
        groups={[
          ["Material & carrier", undefined],
          ["Storage fit", "storage"],
          ["Handling & delivery", "handling"],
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
          ...(row.m.packVariants ?? []).flatMap((p) => [
            p.container,
            p.quantity.toString(),
            p.spoolLengthM?.toString(),
          ]),
          ...row.fit.locations.map(({ asset }) => asset.name),
        ]}
        empty="Add your first material, container and storage conditions."
        noMatches="No materials match your filters."
        mobileSummary
        dense
        renderRow={(row, displayed, compact) => {
          const { m, fit } = row;
          const showHazards =
            m.hazards.length > 0 &&
            !displayed.some((column) => column.id === "hazards");
          const fitDetail = fit.missing.length
            ? "Partial check"
            : fit.handoffSlots
              ? "+" + fit.handoffSlots + " for transfer"
              : "View locations";
          const fitButton = (
            <button
              type="button"
              className="sbm-fit"
              aria-label={"Storage fit · " + m.name}
              title={
                fit.slots +
                (fit.slots === 1 ? " storage slot · " : " storage slots · ") +
                (fit.missing.length
                  ? "Unchecked · " + fit.missing.join(" · ")
                  : "View storage fit")
              }
              onClick={(event) => {
                event.stopPropagation();
                edit(m, true);
              }}
            >
              {fit.slots.toLocaleString("en-GB")}
              {compact &&
                (fit.slots === 1 ? " storage slot" : " storage slots")}
              <small>{fitDetail}</small>
            </button>
          );
          const useButton = row.uses ? (
            <button
              className="sbm-uses-link"
              type="button"
              aria-label={"Used by · " + m.name}
              title="Open linked recipes, locations and workflows"
              onClick={(e) => {
                e.stopPropagation();
                showUses(m);
              }}
            >
              {compact && "Used by "}
              {row.uses} <ArrowUpRight size={14} />
            </button>
          ) : compact ? null : (
            "0"
          );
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
                      {compact && m.carrier && (
                        <small>
                          {carrierName(m)} · {m.carrier.grossKg} kg gross
                        </small>
                      )}
                      {m.spoolLengthM !== undefined && (
                        <small>
                          {m.spoolLengthM} m per {m.container.toLowerCase()}
                        </small>
                      )}
                      {showHazards && (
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
                    {compact && useButton}
                    {compact && fitButton}
                  </td>
                ) : (
                  <td
                    key={c.id}
                    className={c.align === "left" ? "sbm-text" : undefined}
                  >
                    {c.id === "slots"
                      ? fitButton
                      : c.id === "uses"
                        ? useButton
                        : value(row, c)}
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
