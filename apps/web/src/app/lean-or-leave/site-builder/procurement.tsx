import { useMemo } from "react";
import type { Site } from "./model";
import type { Scenario } from "./project-model";
import { procurementPlan } from "./procurement-plan";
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
  expanded,
}: {
  site: Site;
  study?: Scenario;
  expanded?: boolean;
}) {
  const plan = useMemo(() => procurementPlan(site, study?.plan), [site, study]);
  const deliveries = plan.lines.filter((row) => row.containers > 0);
  return (
    <details className="sb-receipts" open={expanded}>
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
        Day 0 starts Monday at 06:00. Materials are due at order release. The
        plan uses full slots at single-material locations first, then orders
        whole containers for the shortfall. Surplus carries forward.
      </p>
      <p>
        {plan.orders} orders from the {study ? "current" : "suggested"}{" "}
        production week. Shared slots and trial receipts are excluded. This
        forecast does not place orders or book lab time.
      </p>
      {plan.issues.length > 0 && (
        <p role="alert">Excluded from this plan · {plan.issues.join(" · ")}</p>
      )}
      {plan.lines.length > 0 && (
        <div
          className="sb-receipt-list"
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
              {plan.lines.map((r) => (
                <tr key={JSON.stringify([r.need, r.material.id])}>
                  <th scope="row">{r.material.name}</th>
                  <td>{r.containers ? day(r.arrival) : "In stock"}</td>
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
