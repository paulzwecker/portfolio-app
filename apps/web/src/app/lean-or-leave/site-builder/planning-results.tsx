import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Snowflake } from "lucide-react";
import { clock, duration } from "./batch-engine";
import { qty } from "./packaging";
import { tapeOutput } from "./week-isolation";
import {
  WEEK,
  isSale,
  type WeekOptions,
  type ProductionRoute,
  type WeekResult,
} from "./week-model";
import { machineCapacity } from "./week-capacity";
import {
  storageReport,
  coldMetrics,
  resinTiming,
  lotConstraints,
  type PlanningInput,
  type PlanningReport,
} from "./production-plan";
import { awaitingCollection, filmMargins } from "./buffer-history";
import { StockChart, PairMargins } from "./stock-chart";
import { FreezerLoad, heldLoadLabel, type OpenTrace } from "./freezer-load";
import type { Site } from "./model";

const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 })
  .format;
const hours = (m: number) => number(m / 60) + " h";
const otif = (r: WeekResult) =>
  r.totalOrders
    ? r.onTime +
      "/" +
      r.totalOrders +
      " · " +
      number((100 * r.onTime) / r.totalOrders) +
      "%"
    : "–";

export function Comparison({
  site,
  report: { control: a, run: b },
  weeks,
}: {
  site: Site;
  report: PlanningReport;
  weeks: number;
}) {
  const before = coldMetrics(site, a),
    after = coldMetrics(site, b);
  return (
    <section className="pp-card" aria-label="Campaign comparison">
      <div className="pp-heading">
        <h3>Direct vs planned</h3>
        <span>
          {weeks === 1 ? "One week" : weeks + " weeks"} · Same orders and
          opening stock
        </span>
      </div>
      <div className="pp-compare">
        <b>Metric</b>
        <b>Direct</b>
        <b>Planned</b>
        {[
          ["Released tape", qty(a.area) + " m²", qty(b.area) + " m²"],
          [
            "Tape handed over",
            qty(tapeOutput(a.lots).handedOver) + " m²",
            qty(tapeOutput(b.lots).handedOver) + " m²",
          ],
          ...(a.plannedSaleKg
            ? [["Direct sales", qty(a.saleKg) + " kg", qty(b.saleKg) + " kg"]]
            : []),
          ["On time in full", otif(a), otif(b)],
          ["CO/C", duration(a.setup), duration(b.setup)],
          ["Peak slots per freezer", qty(before.peak), qty(after.peak)],
          [
            "Reserved slot-hours",
            number(before.slotMinutes / 60),
            number(after.slotMinutes / 60),
          ],
          [
            "Frozen resin · kg·h",
            number(before.frozenKgMinutes / 60),
            number(after.frozenKgMinutes / 60),
          ],
          ["Loaded vehicle trips", qty(before.transfers), qty(after.transfers)],
        ].map(([label, left, right]) => (
          <div key={label} data-changed={left !== right}>
            <span>{label}</span>
            <span>{left}</span>
            <span>{right}</span>
          </div>
        ))}
      </div>
      <p className="pp-caption">
        The direct run removes machine targets and keeps the same production
        rules. CO/C includes changeovers and cleaning. Slot-hours include
        reservations before pickup. Frozen resin counts only the time each load
        spends inside the freezer. Both measures exclude opening stock.
      </p>
    </section>
  );
}

export function CapacityTable({
  input,
  report,
  open,
}: {
  input: PlanningInput;
  report: PlanningReport;
  open: (id: string, week: number) => void;
}) {
  const { site, options, weeks } = input;
  const [range, zoom] = useState(0);
  const scope = range > weeks ? 0 : range;
  const from = scope ? (scope - 1) * WEEK : 0,
    to = (scope || weeks) * WEEK;
  const rows = machineCapacity(
    site,
    options,
    report.run,
    report.operations,
    from,
    to,
  );
  const scheduled = rows.filter((r) => r.operations.length);
  const overloaded = scheduled.filter((r) => r.missing > 0);
  const reference = new Map<string, number>();
  for (const e of report.control.events)
    if (e.kind === "setup")
      reference.set(
        e.assetId,
        (reference.get(e.assetId) ?? 0) +
          Math.max(0, Math.min(to, e.end) - Math.max(from, e.start)),
      );
  return (
    <>
      <section className="pp-card" aria-label="Capacity by machine">
        <div className="pp-heading">
          <h3>Machine capacity</h3>
          <select
            aria-label="Capacity period"
            value={scope}
            onChange={(e) => zoom(+e.target.value)}
          >
            <option value="0">Full horizon</option>
            {Array.from({ length: weeks }, (_, i) => (
              <option value={i + 1} key={i}>
                Week {i + 1}
              </option>
            ))}
          </select>
        </div>
        <div className="pp-load-summary">
          <span>
            {scheduled.length} of {rows.length} machines scheduled
          </span>
          {overloaded.length > 0 && (
            <span className="pp-shortage">
              Over capacity · {overloaded.map((r) => r.asset.name).join(", ")}
            </span>
          )}
        </div>
        <div className="pp-matrix">
          <div className="pp-machine pp-label">
            <span>Machine</span>
            <span>Load</span>
            <span>Booked</span>
            <span>Available</span>
            <span>Missing</span>
            <span>CO/C direct</span>
            <span>CO/C plan</span>
            <span>Run time</span>
          </div>
          {rows.map((r) => {
            const wi =
              scope ||
              Math.min(
                weeks,
                1 + Math.floor((r.operations[0]?.plannedStart ?? 0) / WEEK),
              );
            const est = r.operations.filter((op) => op.estimated).length;
            const skipped = r.operations.filter((op) => op.skipped).length;
            const overlaps = r.operations.filter((op) => op.overlap).length;
            return (
              <button
                className="pp-machine"
                key={r.asset.id}
                data-idle={
                  !r.operations.length && !r.setup && !r.work && !r.stops
                }
                title={"Open " + r.asset.name + " in week " + wi}
                onClick={() => open(r.asset.id, wi)}
                aria-label={"Show operations · " + r.asset.name}
              >
                <span>
                  <b>{r.asset.name}</b>
                  <small>
                    {r.operations.length}{" "}
                    {r.operations.length === 1 ? "operation" : "operations"}
                    {est ? " · " + est + " estimated" : ""}
                    {skipped ? " · " + skipped + " skipped" : ""}
                    {overlaps ? " · " + overlaps + " overlap" : ""}
                  </small>
                </span>
                <span data-label="Load" data-alert={!!r.missing}>
                  {r.utilization === undefined
                    ? "–"
                    : number(r.utilization) + "%"}
                  <i
                    style={{ width: Math.min(100, r.utilization ?? 0) + "%" }}
                  />
                </span>
                <span data-label="Booked">{hours(r.booked)}</span>
                <span data-label="Available">{hours(r.available)}</span>
                <span data-label="Missing" data-alert={!!r.missing}>
                  {hours(r.missing)}
                </span>
                <span data-label="CO/C direct">
                  {hours(reference.get(r.asset.id) ?? 0)}
                </span>
                <span data-label="CO/C plan">{hours(r.setup)}</span>
                <span data-label="Run time">
                  {hours(r.work)}
                  {r.stops > 0 && <small>+ {duration(r.stops)} cuts</small>}
                </span>
                <ArrowRight size={14} />
              </button>
            );
          })}
        </div>
        <p className="pp-caption">
          Select a machine to inspect the scheduled operations. Available hours
          reflect the simulated shifts, qualifications, rework and downtime. A
          qualified person can appear in several machine rows. The simulation
          assigns them to one task at a time.
        </p>
        <details>
          <summary>How are hours calculated?</summary>
          <p>
            CO/C is changeover and cleaning time. Load is booked time divided by
            available hours. Missing hours are the excess over the period.
            Simultaneous bookings may still conflict within that period. Targets
            use planned starts, supplier promises, recipes and the changeover
            matrix. Simulated delays and inspection outcomes do not change
            targets. Changeover and run time show simulated machine minutes in
            this period, excluding breaks. Steps skipped because returned film
            was available retain their targets and use no machine time.
          </p>
        </details>
      </section>
      <Comparison {...{ site, report, weeks }} />
    </>
  );
}

export type ColdView = {
  minute?: number;
  filter?: string;
  all?: boolean;
  asset?: string;
  settings?: boolean;
  lotId?: string;
  itemId?: string;
};

type ColdProps = {
  site: Site;
  options: WeekOptions;
  routes: ProductionRoute[];
  report: PlanningReport;
  week: number;
  frozen: boolean;
  change: (o: WeekOptions) => void;
  open: OpenTrace;
  openOrder: (id: string) => void;
  restore?: boolean;
  view: ColdView;
  setView: (view: ColdView) => void;
};
export function ColdChain({
  site,
  options,
  routes,
  report,
  week,
  frozen,
  change,
  open,
  openOrder,
  restore,
  view,
  setView,
}: ColdProps) {
  const { minute = 1440, all, filter = "all" } = view;
  const update = (patch: ColdView) => setView({ ...view, ...patch });
  const list = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // When returning from the map or plan, bring the open lot back into view.
    if (restore) current.current?.scrollIntoView({ block: "nearest" });
  }, [restore]);
  const { run } = report;
  const at = (week - 1) * WEEK + minute;
  // Only week-one operations correspond to editable rows in the order book.
  const sourceOrder =
    view.lotId &&
    report.operations.find((op) => op.week === 1 && op.lotId === view.lotId)
      ?.orderId;
  const byRoute = useMemo(
    () => new Map(routes.map((r) => [r.id, r])),
    [routes],
  );
  const stores = storageReport(site, options, run, at);
  const store = stores.find((s) => s.asset.id === view.asset) ?? stores[0];
  const margins = useMemo(() => filmMargins(report), [report]);
  const waiting = awaitingCollection(run.lots, at);
  const pairs = [...margins.values()].flat();
  const measured = pairs.filter((r) => r.release !== undefined);
  const lost = measured.filter((r) => r.release! > r.target);
  const delayed = new Map<string, string>();
  let latePairs = 0;
  for (const [lotId, rows] of margins) {
    for (const row of rows) {
      if (
        row.release !== undefined &&
        row.release <= row.target &&
        row.available !== undefined &&
        row.available > row.target
      ) {
        latePairs++;
        if (!delayed.has(lotId))
          delayed.set(lotId, lotId + "-O" + row.step.slice(1));
      }
    }
  }
  const detailed = options.rollBuffers || options.pickupHours;
  const constraints = useMemo(() => lotConstraints(run), [run]);
  const [error, warn] = useState("");
  if (!store) return <p>No freezer in this plant.</p>;
  const reservations = store.reserved;
  const entries = run.lots
    .filter((l) => {
      if (!byRoute.has(l.routeId)) return false;
      if (filter === "inside") return store.present.has(l.id);
      if (filter === "reserved") return reservations.has(l.id);
      if (filter === "issues") return constraints.has(l.id);
      if (filter === "delayed") return delayed.has(l.id);
      return (
        reservations.has(l.id) ||
        (l.start !== undefined &&
          l.start < week * WEEK &&
          (l.end ?? Infinity) >= (week - 1) * WEEK) ||
        (l.start === undefined && constraints.has(l.id))
      );
    })
    .sort(
      (a, b) => Number(reservations.has(b.id)) - Number(reservations.has(a.id)),
    );
  const chooseFilter = (value: string) =>
    update({ filter: value, lotId: undefined, itemId: undefined, all: false });
  function revealLots(value: string) {
    chooseFilter(value);
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: "start" });
  }
  return (
    <section className="pp-card" aria-label="Freezer reservations">
      <div className="pp-heading">
        <h3>
          <Snowflake size={16} />
          Freezer · Week {week}
        </h3>
        {stores.length > 1 && (
          <select
            aria-label="Freezer"
            value={store.asset.id}
            onChange={(e) =>
              update({
                asset: e.target.value,
                lotId: undefined,
                itemId: undefined,
              })
            }
          >
            {stores.map((s) => (
              <option key={s.asset.id} value={s.asset.id}>
                {s.asset.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {report.issues.length ? (
        <p role="alert">{report.issues[0]}</p>
      ) : (
        <StockChart
          {...{ run, week, minute, store }}
          control={report.control}
          seek={(value) =>
            update({ minute: value, lotId: undefined, itemId: undefined })
          }
          showLots={() => revealLots("inside")}
        />
      )}
      {!frozen && (
        <details
          className="pp-storage-settings"
          open={!!view.settings}
          onToggle={(e) => {
            if (e.currentTarget.open !== !!view.settings)
              update({ settings: e.currentTarget.open });
          }}
        >
          <summary>Storage settings</summary>
          <p>
            Opening stock reserves extra slots in each freezer for the whole
            run. The capacity override applies to every freezer. Incoming loads
            reserve their places before pickup. Those places stay reserved until
            the last load departs.
          </p>
          <form
            key={
              store.asset.id +
              "-" +
              String(options.freezerSlots) +
              "-" +
              options.freezerOpening
            }
            className="pp-tools"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const slots = Number(data.get("slots")),
                opening = Number(data.get("opening"));
              if (
                stores.some(
                  (s) => opening + (s.asset.place?.occupied ?? 0) > slots,
                )
              )
                return warn("Opening reservations exceed capacity.");
              warn("");
              change({
                ...options,
                freezerSlots: slots,
                freezerOpening: opening,
              });
            }}
          >
            <label>
              Slots per freezer
              <input
                name="slots"
                aria-label="Slots per freezer"
                type="number"
                min={1}
                max={1000000}
                required
                defaultValue={store.capacity}
              />
            </label>
            <label>
              Opening stock
              <input
                name="opening"
                aria-label="Opening slots"
                type="number"
                min={0}
                max={1000000}
                required
                defaultValue={options.freezerOpening ?? 0}
              />
            </label>
            <button className="pp-button">Apply storage</button>
            {(options.freezerSlots !== undefined ||
              options.freezerOpening !== undefined) && (
              <button
                type="button"
                className="pp-link"
                onClick={() => {
                  warn("");
                  change({
                    ...options,
                    freezerSlots: undefined,
                    freezerOpening: undefined,
                  });
                }}
              >
                Use plant storage
              </button>
            )}
          </form>
          {error && <p role="alert">{error}</p>}
        </details>
      )}
      {!report.issues.length && (
        <>
          {detailed ? (
            <div className="pp-goods">
              <b>Released, still on site · {clock(at)}</b>
              <span>
                {qty(waiting.area)} m² of slit tapes
                {run.plannedSaleKg
                  ? " · " + qty(waiting.kg) + " kg for direct sale"
                  : ""}
              </span>
              <small>
                Includes released material awaiting consolidation, shipment
                approval or collection.
              </small>
            </div>
          ) : null}
          {pairs.length > 0 && (
            <div className="pp-lead">
              <b>Film lead before tape · Full run</b>
              <div className="pp-facts">
                <div>
                  <small>Pairs released by target</small>
                  <b>
                    {measured.length - lost.length} / {pairs.length}
                  </b>
                </div>
                <div>
                  <small>Lead lost in production</small>
                  <b>{lost.length}</b>
                </div>
                <div>
                  <small>On time, arrived late</small>
                  <b>{latePairs}</b>
                </div>
                <div>
                  <small>Pair not released</small>
                  <b>{pairs.length - measured.length}</b>
                </div>
              </div>
              <small>
                Each tape start needs both films. Compare their last release and
                arrival with the booked start. Expand a lot for individual
                times.
              </small>
              {latePairs > 0 && (
                <button
                  className="pp-link pp-delayed"
                  onClick={() => revealLots("delayed")}
                >
                  Inspect late arrivals <ArrowRight size={14} />
                </button>
              )}
            </div>
          )}
          <div className="pp-heading pp-allocations" ref={list} tabIndex={-1}>
            <h3>
              {filter === "inside"
                ? "In freezer · " + clock(at)
                : filter === "delayed"
                  ? "Late arrivals · Full run"
                  : detailed
                    ? "Lot allocations"
                    : "Resin allocations"}{" "}
              · {entries.length}
            </h3>
            <select
              aria-label={detailed ? "Lot allocations" : "Resin allocations"}
              value={filter}
              onChange={(e) => chooseFilter(e.target.value)}
            >
              <option value="all">Active this week</option>
              <option value="inside">In freezer now</option>
              <option value="reserved">Reserved now</option>
              <option value="delayed">Late film arrivals</option>
              <option value="issues">All conflicts</option>
            </select>
          </div>
          <p className="pp-caption">
            Each lot supplies one approved route. Arrival, departure and release
            times show the full simulated run. Remaining outtime follows the
            earliest expiry at the selected minute.
          </p>
          {!entries.length && <p>No lots in this selection.</p>}
          {(all ? entries : entries.slice(0, 20)).map((l) => {
            const route = byRoute.get(l.routeId)!;

            const timing =
              detailed && l.lastDraw !== undefined && l.lastDraw <= at
                ? undefined
                : resinTiming(l, route, at);
            const leads = margins.get(l.id);
            const present = store.present.get(l.id);
            const frozen = l.items.filter((item) => present?.has(item.id));
            const dest = isSale(route)
              ? route.shipping
              : filter === "delayed" || (l.mixCheck?.skipped && !frozen.length)
                ? route.tape
                : !frozen.length
                  ? route.upper.film
                  : frozen.every(
                        (r) => r.kind === "upper" || r.kind === "lower",
                      )
                    ? route.tape
                    : frozen.every((r) => r.kind === "tape")
                      ? route.slitter
                      : frozen.every((r) => r.kind === "slit")
                        ? route.dispatch
                        : undefined;
            const expanded = view.lotId === l.id;
            const done = l.end !== undefined && l.end <= at;
            const heldAt = l.filling?.heldAt;
            const held = heldAt !== undefined && heldAt <= at;
            const reasons = constraints.get(l.id);
            const stamp = (n?: number) =>
              n === undefined ? "Pending" : clock(n);
            return (
              <details
                key={l.id}
                className="pp-lot"
                open={expanded}
                ref={expanded ? current : undefined}
              >
                <summary
                  onClick={(e) => {
                    e.preventDefault();
                    update({
                      lotId: expanded ? undefined : l.id,
                      itemId: undefined,
                    });
                  }}
                >
                  <b>
                    {l.id}
                    {held ? " · Quality hold" : dest && " → " + dest.name}
                  </b>
                  <span>
                    {l.mixCheck?.skipped ? (
                      "Returned film"
                    ) : frozen.length || filter === "delayed" ? (
                      l.product
                    ) : (
                      <>
                        {qty(l.kg)} kg · {l.units.length}{" "}
                        {l.units.length === 1 ? "slot" : "slots"}
                        {detailed ? " resin" : ""}
                      </>
                    )}
                  </span>
                  <span>
                    {frozen.length
                      ? frozen.length + " rolls in freezer"
                      : present
                        ? present.size + " in freezer"
                        : reservations.has(l.id)
                          ? "Reserved"
                          : done
                            ? l.status
                            : timing
                              ? "Out of freezer"
                              : "No reservation"}
                  </span>
                  <span>
                    {timing && !done
                      ? duration(timing.remaining) +
                        (timing.paused ? " · Paused" : " left")
                      : "–"}
                  </span>
                </summary>
                {expanded && (
                  <FreezerLoad
                    site={site}
                    lot={l}
                    events={run.events}
                    at={at}
                    freezer={store.asset.id}
                    present={filter === "delayed" ? undefined : present}
                    margins={leads}
                    selected={
                      view.itemId ??
                      (filter === "delayed" ? delayed.get(l.id) : undefined)
                    }
                    pick={(itemId) => update({ itemId })}
                    open={open}
                  />
                )}
                {expanded && sourceOrder && (
                  <button
                    className="pp-link"
                    onClick={() => openOrder(sourceOrder)}
                  >
                    Open order {sourceOrder}
                  </button>
                )}
                {reasons && (
                  <p className="pp-note">{Array.from(reasons).join(" · ")}</p>
                )}
                {l.mixCheck?.skipped ? (
                  <p>
                    {l.product} · Mix skipped at {stamp(l.mixCheck.at)} ·{" "}
                    {qty(l.mixCheck.resinKg)} kg of fresh resin saved
                  </p>
                ) : (
                  <p>
                    {l.product} · {l.packs} ·{" "}
                    {held
                      ? "Quality hold " + stamp(heldAt)
                      : "Lab release " + stamp(l.labEnd)}{" "}
                    ·{" "}
                    {held
                      ? "No onward release"
                      : isSale(route)
                        ? l.status === "complete"
                          ? "Handover " + stamp(l.end)
                          : l.status === "open"
                            ? "Handover pending"
                            : "No handover"
                        : "Film start " + stamp(l.filmStart)}
                  </p>
                )}
                {l.units.map((u) => (
                  <p key={u.id}>
                    {u.id} · {qty(u.kg)} kg ·{" "}
                    {heldLoadLabel(l, u, at) ?? (
                      <>
                        Frozen {stamp(u.frozen)} · Left {stamp(u.exit)} ·
                        Arrived {stamp(u.arrived)}
                      </>
                    )}
                  </p>
                ))}
                {leads && <PairMargins rows={leads} />}
                {detailed && !isSale(route) ? (
                  <p>
                    Ready at dispatch {stamp(l.shipReady)} · Pickup slot{" "}
                    {stamp(l.pickupAt)} · Handover{" "}
                    {l.status === "partial"
                      ? "Partial · " +
                        qty(l.handedOverArea!) +
                        " m² · " +
                        stamp(l.end)
                      : l.status === "complete"
                        ? stamp(l.end)
                        : "–"}
                  </p>
                ) : null}
                {detailed &&
                  frozen.map((row) => (
                    <p key={row.id}>
                      {row.id} ·{" "}
                      {row.kind === "slit"
                        ? "Finished goods"
                        : row.kind === "tape"
                          ? "Master roll"
                          : "Film"}{" "}
                      · Frozen {stamp(row.frozen)} · Left {stamp(row.exit)}
                    </p>
                  ))}
              </details>
            );
          })}
          {entries.length > 20 && (
            <button className="pp-link" onClick={() => update({ all: !all })}>
              {all ? "Show first 20" : "Show all lots"}
            </button>
          )}
          {Array.from(constraints)
            .slice(0, 20)
            .map(([id, reasons]) => (
              <p className="pp-note" key={id}>
                {id} · {Array.from(reasons).join(" · ")}
              </p>
            ))}
        </>
      )}
    </section>
  );
}
