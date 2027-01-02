import { TapeSupplyView } from "./tape-supply-view";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Visits } from "./inventory-trace";
import { clock, duration } from "./batch-engine";
import type { MaterialChange } from "./dynamic-materials";
import { materialChangeSummary } from "./material-change-summary";
import type { InventoryLot } from "./inventory-ledger";
import type { InventoryRecord } from "./inventory-policy";
import type { Material, Site } from "./model";
import type { Scenario } from "./project-model";
import { planningSeries } from "./production-plan";
import { procurementPlan, plannedPurchases } from "./procurement-plan";
import { MaterialWaitView } from "./material-wait-view";
import { PurchaseTimeline } from "./purchase-timeline";
import type { PurchaseTrace } from "./purchase-timing";
import type { WeekResult } from "./week-model";
import "./procurement.css";

const format = (n: number) =>
  n.toLocaleString(
    "en-GB",
    Math.abs(n) < 0.001
      ? { maximumSignificantDigits: 3 }
      : { maximumFractionDigits: 3 },
  );
function day(minutes: number) {
  const d = Math.floor(minutes / 1440);
  const rest = minutes - d * 1440;
  const clock = [Math.floor(rest / 60), rest % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return "Day " + (d > 0 ? "+" : "") + d + (rest ? " · +" + clock : "");
}

const origin = {
  stock: "Opening stock",
  confirmed: "Confirmed order",
  purchase: "Planned purchase",
};

function countLabel(n: number, label: string) {
  return format(n) + " " + label + (n === 1 ? "" : "s");
}

function ChangeRow({
  change,
  material,
}: {
  change: MaterialChange;
  material?: Material;
}) {
  const amount = (quantity: number) =>
    format(quantity) + " " + (material?.unit ?? "");
  return (
    <li>
      <span>
        {clock(change.at)} · {material?.name ?? change.materialId}
      </span>
      {change.kind === "reduce" ? (
        <>
          <strong>
            {change.after ? "Reduced purchase" : "Cancelled purchase"} ·{" "}
            {amount(change.before)} → {amount(change.after)}
          </strong>
          <span>
            {change.lotId} · {countLabel(change.containers, "container")}{" "}
            removed · {countLabel(change.slots, "inbound slot")} avoided
          </span>
        </>
      ) : (
        <>
          <strong>
            {change.kind === "release" ? "Released" : "Reassigned"}{" "}
            {amount(change.amount)} · {change.operation}
          </strong>
          <span>
            {change.kind === "transfer" && change.previousLotId + " → "}
            {change.lotId}
          </span>
        </>
      )}
    </li>
  );
}

export function MaterialReallocation({
  site,
  run,
  materialId,
  expanded = false,
}: {
  site: Site;
  run: WeekResult;
  materialId?: string;
  expanded?: boolean;
}) {
  const [page, go] = useState(0);
  const changes = useMemo(() => {
    const all = run.materialPlan?.changes;
    return materialId ? all?.filter((c) => c.materialId === materialId) : all;
  }, [run.materialPlan, materialId]);
  const stats = useMemo(
    () => changes && materialChangeSummary(changes),
    [changes],
  );
  if (!changes || !stats || run.issues.length) return null;
  const catalogue = new Map(site.materials?.map((m) => [m.id, m]));
  const size = 10;
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(changes.length / size) - 1),
  );
  const start = current * size;
  return (
    <section aria-label="Material reallocation">
      <details className="sb-receipts sb-reallocation" open={expanded}>
        <summary>
          Material reallocation
          {materialId &&
            " · " + (catalogue.get(materialId)?.name ?? materialId)}
          <span>
            {changes.length
              ? countLabel(stats.releases, "release") +
                " · " +
                countLabel(stats.transfers, "reassignment") +
                " · " +
                countLabel(stats.containers, "container") +
                " avoided · " +
                countLabel(stats.slots, "inbound slot") +
                " avoided"
              : "No material changes"}
          </span>
        </summary>
        <p>
          Open purchases can shrink by whole containers until supplier
          commitment. Confirmed orders stay fixed even when delayed. The
          original delivery plan is unchanged.
        </p>
        {changes.length > size && (
          <div className="sb-receipt-pages">
            <button
              type="button"
              disabled={!current}
              onClick={() => go(current - 1)}
            >
              Previous changes
            </button>
            <span>
              {start + 1}–{Math.min(start + size, changes.length)} of{" "}
              {changes.length}
            </span>
            <button
              type="button"
              disabled={start + size >= changes.length}
              onClick={() => go(current + 1)}
            >
              Next changes
            </button>
          </div>
        )}
        {changes.length > 0 && (
          <ol start={start + 1}>
            {changes.slice(start, start + size).map((change, i) => (
              <ChangeRow
                key={i}
                change={change}
                material={catalogue.get(change.materialId)}
              />
            ))}
          </ol>
        )}
      </details>
    </section>
  );
}

export function ProcurementResults({
  site,
  run,
  editModel,
}: {
  site: Site;
  run: WeekResult;
  editModel?: (modelId: string, blockId: string) => void;
}) {
  return (
    <>
      <MaterialWaitView site={site} run={run} editModel={editModel} />
      <TapeSupplyView run={run} />
      <MaterialReallocation site={site} run={run} />
      <PurchaseTimeline site={site} run={run} />
    </>
  );
}

function LotTrace({
  site,
  lot,
  material,
  location,
  record,
  timing,
  issued,
}: {
  site: Site;
  lot: InventoryLot;
  material: Material;
  location?: string;
  record?: InventoryRecord;
  timing?: PurchaseTrace;
  issued: Map<string, number>;
}) {
  const fmt = (n: number) => format(n) + " " + material.unit;
  const [expanded, setExpanded] = useState(false);
  const uses = expanded ? lot.uses : lot.uses.slice(0, 5);
  const arrival = timing ? timing.arrivedAt : (record?.arrival ?? lot.arrival);
  return (
    <article className="sb-receipt-lot">
      <header>
        <strong>
          {material.name} · {fmt(lot.quantity)}
        </strong>
        <span>
          {timing?.committedAt !== undefined
            ? "Committed purchase"
            : origin[lot.source]}{" "}
          {lot.reference}
        </span>
        {record && <b data-status={record.status}>{record.status}</b>}
      </header>
      <div>
        {lot.id}
        {location && " · " + location}
        {lot.source !== "stock" && (
          <>
            {" "}
            · Expected {day(lot.plannedAt)}
            {arrival !== undefined &&
              arrival !== lot.plannedAt &&
              " → " + day(arrival)}
          </>
        )}
        {record?.readyAt !== undefined && " · Released " + day(record.readyAt)}
        {record?.expires !== undefined && " · Expires " + day(record.expires)}
      </div>
      <div>
        {fmt(lot.quantity - lot.remaining)} reserved · {fmt(lot.remaining)}{" "}
        unreserved
        {record &&
          " · " +
            fmt(record.issued) +
            " issued · " +
            fmt(record.remaining) +
            " left at end"}
      </div>
      {record?.deliveryNumber !== undefined && (
        <div>
          {record.supplierId ?? "Default supplier"} · Receipt{" "}
          {record.deliveryNumber}
          {record.inspectionDue !== undefined &&
            (record.inspectionDue ? " · Inspection due" : " · Outside sample")}
        </div>
      )}
      {arrival !== undefined &&
        (record ? record.deliveryNumber !== undefined : !!timing) &&
        arrival > lot.plannedAt && (
          <div>Arrived {duration(arrival - lot.plannedAt)} after plan</div>
        )}
      {record?.approval && (
        <Visits site={site} visit={record.approval} approval />
      )}
      {record?.inspection && <Visits site={site} visit={record.inspection} />}
      {record?.reason && <div>{record.reason}</div>}
      {uses.map((share, i) => {
        const earliest = record?.readyAt ?? arrival;
        const issuedAt = issued.get(lot.id + "/" + share.operation);
        return (
          <div className="sb-receipt-consumer" key={i}>
            <strong>{share.operation}</strong>
            <span>{fmt(share.amount)}</span>
            <span>Needed {day(share.need)}</span>
            {record && (
              <span>
                {issuedAt === undefined
                  ? "Not issued"
                  : "Issued " + day(issuedAt)}
              </span>
            )}
            {earliest !== undefined && earliest > share.need && (
              <b>
                {record?.readyAt === undefined ? "Arrival" : "Release"}{" "}
                {duration(earliest - share.need)} after need
              </b>
            )}
          </div>
        );
      })}
      {lot.uses.length > 5 && (
        <button type="button" onClick={() => setExpanded(!expanded)}>
          {expanded
            ? "Show fewer"
            : "Show all " + lot.uses.length + " reservations"}
        </button>
      )}
    </article>
  );
}

export function Procurement({
  site,
  study,
  openMaterials,
  linkedMaterial,
  separateModel,
  simulate,
  editModel,
}: {
  site: Site;
  study?: Scenario;
  openMaterials?: () => void;
  linkedMaterial?: Material;
  separateModel?: boolean;
  simulate?: () => WeekResult;
  editModel?: (modelId: string, blockId: string) => void;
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
    return plannedPurchases(site, plans);
  }, [site, input, options, weeks, demand]);
  // Simulation is an explicit comparison. The planner sees only committed
  // dates and reservations. Drop the comparison on any plan or model edit.
  const [comparison, compare] = useState<{
    plan: typeof plan;
    result: WeekResult;
  }>();
  const [filter, select] = useState(linkedMaterial?.id ?? "");
  const [page, go] = useState(0);
  const [trace, setTrace] = useState<"all" | { id: string; need: number }>();
  const target = useRef<HTMLSelectElement>(null);
  const reached = useRef(false);
  useEffect(() => {
    if (!openMaterials || reached.current || !target.current) return;
    reached.current = true;
    target.current.focus({ preventScroll: true });
    target.current.scrollIntoView({ block: "center" });
  }, [openMaterials]);
  const catalogue = new Map(site.materials?.map((m) => [m.id, m]));
  const materials = new Map(
    plan.lines.map((l) => [l.material.id, l.material.name]),
  );
  for (const lot of plan.lots) {
    const m = catalogue.get(lot.materialId);
    if (m) materials.set(m.id, m.name);
  }
  if (linkedMaterial && !materials.has(linkedMaterial.id))
    materials.set(linkedMaterial.id, linkedMaterial.name);
  const size = 100;
  const selected = materials.has(filter) ? filter : "";
  const lines = selected
    ? plan.lines.filter((l) => l.material.id === selected)
    : plan.lines;
  const focus =
    trace && trace !== "all"
      ? lines.find((l) => l.material.id === trace.id && l.need === trace.need)
      : undefined;
  const byId = new Map(plan.lots.map((l) => [l.id, l]));
  const result =
    trace && simulate && comparison?.plan === plan
      ? comparison.result
      : undefined;
  const simulated =
    result && !result.issues.length ? result.materialPlan : undefined;
  // A demand can be supplied by an entirely different lot in the run.
  // Match by material and time, including the case where all uses vanished.
  const scope = focus?.material.id ?? selected;
  const finalLots = simulated?.lots ?? result?.purchaseLots;
  const lots = (finalLots ?? plan.lots).filter(
    (l) =>
      (!scope || scope === l.materialId) &&
      (!focus || l.uses.some((u) => u.need === focus.need)),
  );
  const focusedQuantity =
    focus && finalLots
      ? lots.reduce(
          (total, l) =>
            total +
            l.uses.reduce(
              (sum, u) => sum + (u.need === focus.need ? u.amount : 0),
              0,
            ),
          0,
        )
      : focus?.quantity;
  const records = new Map(
    result?.issues.length ? [] : result?.inventory?.map((row) => [row.id, row]),
  );
  const timings = new Map(
    result?.issues.length
      ? []
      : result?.purchases?.map((row) => [row.lotId, row]),
  );
  const issued = useMemo(() => {
    const times = new Map<string, number>();
    for (const lot of result?.lots ?? [])
      for (const use of lot.stockUses ?? [])
        if (use.issuedAt !== undefined)
          times.set(use.lotId + "/" + use.operation, use.issuedAt);
    return times;
  }, [result]);
  const count = trace ? lots.length : lines.length;
  const current = Math.min(page, Math.max(0, Math.ceil(count / size) - 1));
  const start = current * size;
  const receipts = plan.lots.filter((l) => l.source !== "stock");
  const covered = plan.lines.filter((l) => !l.containers);
  return (
    <details className="sb-receipts" open={!!openMaterials}>
      <summary>
        Delivery plan{" "}
        <span>
          {(simulated || timings.size > 0) && "Original plan · "}
          {plan.lots.length
            ? receipts.length +
              " receipts · " +
              covered.length +
              " needs covered without new purchases"
            : "No scheduled purchases"}
        </span>
      </summary>
      <p>
        Day 0 starts Monday at 06:00. Each operation reserves stock, then
        confirmed deliveries. Only shortfalls require new whole containers.
        Surplus carries forward. A late receipt delays its consumers.
      </p>
      <p>
        {plan.orders} production orders · {weeks} week horizon. The plan uses
        promised dates and excludes unexpected delays and inspection outcomes.
        No orders are sent.
      </p>
      {plan.issues.length > 0 && (
        <p role="alert">Excluded from this plan · {plan.issues.join(" · ")}</p>
      )}
      {result?.issues.length ? (
        <p role="alert">Reservations only · {result.issues[0]}</p>
      ) : null}
      {!!openMaterials && separateModel && (
        <p role="status">
          This plan uses a separate model. Changes in Materials only apply to
          your plant.
        </p>
      )}
      {(openMaterials ||
        materials.size > 0 ||
        (simulate && options?.dynamicMaterials)) && (
        <div className="sb-receipt-pages">
          <select
            ref={target}
            aria-label="Filter planned deliveries by material"
            value={selected}
            onChange={(e) => {
              select(e.target.value);
              if (trace) setTrace("all");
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
          <button
            type="button"
            aria-pressed={!trace}
            onClick={() => {
              setTrace(undefined);
              compare(undefined);
              go(0);
            }}
          >
            Demand
          </button>
          <button
            type="button"
            aria-pressed={!!trace && !result}
            onClick={() => {
              setTrace("all");
              compare(undefined);
              go(0);
            }}
          >
            Inventory lots
          </button>
          {trace && simulate && (
            <button
              type="button"
              aria-pressed={!!result}
              onClick={() => {
                compare(result ? undefined : { plan, result: simulate() });
                go(0);
              }}
            >
              Simulation results
            </button>
          )}
          {count ? (
            <span>
              {start + 1}–{Math.min(start + size, count)} of {count}
            </span>
          ) : (
            (scope || finalLots) && (
              <span role="status">
                {finalLots
                  ? "No matching lots in this run"
                  : trace
                    ? "No lots in this plan"
                    : "No demand in this plan"}
              </span>
            )
          )}
          {count > size && (
            <>
              <button disabled={!current} onClick={() => go(current - 1)}>
                Previous
              </button>
              <button
                disabled={start + size >= count}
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
      {result && (
        <MaterialWaitView
          key={JSON.stringify([scope, focus?.need])}
          site={site}
          run={result}
          editModel={editModel}
          materialId={scope}
          shares={focus?.shares}
          expanded
        />
      )}
      {result && !scope && <TapeSupplyView run={result} expanded />}
      {result && simulated && (
        <MaterialReallocation
          key={scope}
          site={site}
          run={result}
          materialId={scope}
          expanded
        />
      )}
      {trace && (
        <PurchaseTimeline
          key={JSON.stringify([scope, focus?.need, !!result])}
          site={site}
          run={result}
          lots={lots}
          materialId={scope}
          lotIds={
            focus
              ? new Set([
                  ...focus.shares.map((s) => s.lotId),
                  ...lots.map((l) => l.id),
                ])
              : undefined
          }
          expanded
        />
      )}
      {trace ? (
        <section
          key={String(!!result) + scope}
          className="sb-receipt-lots"
          aria-label="Inventory lots"
        >
          {result && !result.issues.length && (
            <p role="status">
              Simulation results ·{" "}
              {finalLots && "Final lot quantities and reservations. "}
              {!!result.inventory?.length &&
                "Actual arrival, release and issue times for linked materials. "}
              These outcomes do not change the plan.
            </p>
          )}
          {focus && focusedQuantity !== undefined && (
            <p>
              Lots supplying {format(focusedQuantity)} {focus.material.unit} of{" "}
              {focus.material.name} on {day(focus.need)}
              {finalLots &&
                " · Originally " +
                  format(focus.quantity) +
                  " " +
                  focus.material.unit}{" "}
              ·{" "}
              <button
                type="button"
                onClick={() => {
                  setTrace("all");
                  go(0);
                }}
              >
                Show all lots
              </button>
            </p>
          )}
          {lots.slice(start, start + size).map((lot) => (
            <LotTrace
              key={lot.id}
              site={site}
              lot={lot}
              material={catalogue.get(lot.materialId)!}
              location={site.assets.find((a) => a.id === lot.locationId)?.name}
              record={records.get(lot.id)}
              timing={timings.get(lot.id)}
              issued={issued}
            />
          ))}
        </section>
      ) : (
        lines.length > 0 && (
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
                    "Existing supply",
                    "New containers",
                    "Inbound slots",
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.slice(start, start + size).map((r) => {
                  const supply = r.shares
                    .map((s) => byId.get(s.lotId)!)
                    .filter((l) => l.source !== "stock");
                  const latest = supply.reduce<InventoryLot | undefined>(
                    (last, lot) =>
                      !last || last.plannedAt < lot.plannedAt ? lot : last,
                    undefined,
                  );
                  return (
                    <tr key={JSON.stringify([r.need, r.material.id])}>
                      <th scope="row">
                        <button
                          type="button"
                          title="View reserved lots"
                          onClick={() => {
                            setTrace({ id: r.material.id, need: r.need });
                            go(0);
                          }}
                        >
                          {r.material.name}{" "}
                          <ChevronRight size={14} aria-hidden />
                        </button>
                      </th>
                      <td>
                        {latest ? day(latest.plannedAt) : "Covered"}
                        {latest && latest.plannedAt > r.need && (
                          <strong> · Late</strong>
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}
    </details>
  );
}
