import { useEffect, useMemo, useRef, useState } from "react";
import type { Material, Site } from "./model";
import type { Scenario } from "./project-model";
import { planningSeries } from "./production-plan";
import { procurementPlan, plannedPurchases } from "./procurement-plan";
import "./procurement.css";

const format = (n: number) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: 3 });
function day(minutes: number) {
  const d = Math.floor(minutes / 1440);
  const rest = minutes - d * 1440;
  const clock = [Math.floor(rest / 60), rest % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return "Day " + (d > 0 ? "+" : "") + d + (rest ? " · +" + clock : "");
}
export function Procurement({
  site,
  study,
  openMaterials,
  linkedMaterial,
  separateModel,
}: {
  site: Site;
  study?: Scenario;
  openMaterials?: () => void;
  linkedMaterial?: Material;
  separateModel?: boolean;
}) {
  const input = study?.plan;
  const options = study?.options;
  const weeks = study?.period?.weeks ?? 1;
  const demand = study?.period?.demand;
  const plan = useMemo(() => {
    if (!input || !options || weeks === 1)
      return procurementPlan(site, input, options);
    const plans = planningSeries({
      site,
      plan: input,
      options,
      weeks,
      repeat: demand === "repeat",
      backlog: demand === "pool",
    });
    return plannedPurchases(site, plans, options);
  }, [site, input, options, weeks, demand]);
  const delay = options?.receiptDelayHours ?? 0;
  const [filter, select] = useState(linkedMaterial?.id ?? "");
  const [page, go] = useState(0);
  const target = useRef<HTMLSelectElement>(null);
  const reached = useRef(false);
  useEffect(() => {
    if (!openMaterials || reached.current || !target.current) return;
    reached.current = true;
    target.current.focus({ preventScroll: true });
    target.current.scrollIntoView({ block: "center" });
  }, [openMaterials]);
  const materials = new Map(
    plan.lines.map((l) => [l.material.id, l.material.name]),
  );
  if (linkedMaterial && !materials.has(linkedMaterial.id))
    materials.set(linkedMaterial.id, linkedMaterial.name);
  const size = 100;
  const selected = materials.has(filter) ? filter : "";
  const lines = selected
    ? plan.lines.filter((l) => l.material.id === selected)
    : plan.lines;
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(lines.length / size) - 1),
  );
  const start = current * size;
  const deliveries = plan.lines.filter((row) => row.containers > 0);
  return (
    <details className="sb-receipts" open={!!openMaterials}>
      <summary>
        Delivery plan{" "}
        <span>
          {plan.lines.length
            ? deliveries.length +
              " receipts · " +
              (plan.lines.length - deliveries.length) +
              " covered by stock"
            : "No scheduled purchases"}
        </span>
      </summary>
      <p>
        Day 0 starts Monday at 06:00. Demand follows the consuming start.
        Unscheduled work uses order release, pull slitting follows tape. The
        plan uses full slots at single-material locations first, then orders
        whole containers for the shortfall. Surplus carries forward.
      </p>
      <p>
        {plan.orders} production orders · {study?.period?.weeks ?? 1} week
        horizon. Only purchases need a receipt. The simulation waits for missing
        inputs.
        {delay > 0 && " Inbound delay · " + delay + " h."} No orders are sent.
      </p>
      {plan.issues.length > 0 && (
        <p role="alert">Excluded from this plan · {plan.issues.join(" · ")}</p>
      )}
      {!!openMaterials && separateModel && (
        <p role="status">
          This plan uses a separate model. Changes in Materials only apply to
          your plant.
        </p>
      )}
      {(openMaterials || materials.size > 0) && (
        <div className="sb-receipt-pages">
          <select
            ref={target}
            aria-label="Filter planned deliveries by material"
            value={selected}
            onChange={(e) => {
              select(e.target.value);
              go(0);
            }}
          >
            <option value="">All materials</option>
            {[...materials].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          {lines.length ? (
            <span>
              {start + 1}–{Math.min(start + size, lines.length)} of{" "}
              {lines.length}
            </span>
          ) : (
            selected && <span role="status">No demand in this plan</span>
          )}
          {lines.length > size && (
            <>
              <button disabled={!current} onClick={() => go(current - 1)}>
                Previous
              </button>
              <button
                disabled={start + size >= lines.length}
                onClick={() => go(current + 1)}
              >
                Next
              </button>
            </>
          )}
          {openMaterials && (
            <button onClick={openMaterials}>← Back to materials</button>
          )}
        </div>
      )}
      {lines.length > 0 && (
        <div
          className="sb-receipt-list"
          key={selected + "-" + current}
          tabIndex={0}
          role="region"
          aria-label="Planned deliveries"
        >
          <table>
            <thead>
              <tr>
                {[
                  "Material",
                  "Receipt",
                  "Needed",
                  "Demand",
                  "On hand",
                  "Containers",
                  "Inbound slots",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.slice(start, start + size).map((r) => (
                <tr key={JSON.stringify([r.need, r.material.id])}>
                  <th scope="row">{r.material.name}</th>
                  <td>
                    {r.containers ? day(r.arrival) : "Covered"}
                    {r.containers > 0 && delay > 0 && (
                      <small> → {day(r.arrival + 60 * delay)}</small>
                    )}
                  </td>
                  <td>{day(r.need)}</td>
                  <td>
                    {format(r.quantity)} {r.material.unit}
                  </td>
                  <td>
                    {format(r.stock)} {r.material.unit}
                  </td>
                  <td>{format(r.containers)}</td>
                  <td>{format(r.slots)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
