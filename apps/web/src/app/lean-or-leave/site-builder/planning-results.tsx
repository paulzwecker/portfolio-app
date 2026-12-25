import { useMemo, useState } from "react";
import { ArrowRight, Snowflake } from "lucide-react";
import { clock, duration } from "./batch-engine";
import { qty } from "./packaging";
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
            const overlaps = r.operations.filter((op) => op.overlap).length;
            return (
              <button
                className="pp-machine"
                key={r.asset.id}
                onClick={() => open(r.asset.id, wi)}
                aria-label={"Show operations · " + r.asset.name}
              >
                <span>
                  <b>{r.asset.name}</b>
                  <small>
                    {r.operations.length}{" "}
                    {r.operations.length === 1 ? "operation" : "operations"}
                    {est ? " · " + est + " estimated" : ""}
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
          account for shifts, qualifications and rework assignments on each
          machine. Crews qualified for multiple machines can be counted in each
          row. The simulation allocates them once.
        </p>
        <details>
          <summary>How are hours calculated?</summary>
          <p>
            Load is booked time divided by available hours. Missing hours are
            the excess over the period. Simultaneous bookings may still conflict
            within that period. Unfinished reference operations use recipe
            estimates. Changeover and run time show simulated machine minutes in
            this period, excluding breaks.
          </p>
        </details>
      </section>
      <Comparison {...{ site, report, weeks }} />
    </>
  );
}

type ColdProps = {
  site: Site;
  options: WeekOptions;
  routes: ProductionRoute[];
  report: PlanningReport;
  week: number;
  frozen: boolean;
  change: (o: WeekOptions) => void;
  inspect: (id: string) => void;
};
export function ColdChain({
  site,
  options,
  routes,
  report,
  week,
  frozen,
  change,
  inspect,
}: ColdProps) {
  const [minute, seek] = useState(1440);
  const [all, more] = useState(false);
  const [filter, show] = useState("all");
  const { run } = report;
  const at = (week - 1) * WEEK + minute;
  const byRoute = useMemo(
    () => new Map(routes.map((r) => [r.id, r])),
    [routes],
  );
  const stores = storageReport(site, options, run, at);
  const [first] = stores;
  const margins = useMemo(() => filmMargins(report), [report]);
  const waiting = awaitingCollection(run.lots, at);
  const pairs = [...margins.values()].flat();
  const measured = pairs.filter((r) => r.release !== undefined);
  const lost = measured.filter((r) => r.release! > r.target);
  const delayed = measured.filter(
    (r) =>
      r.release! <= r.target &&
      r.available !== undefined &&
      r.available > r.target,
  );
  const detailed = options.rollBuffers || options.pickupHours;
  const constraints = useMemo(() => lotConstraints(run), [run]);
  const traces = useMemo(
    () =>
      new Map(
        report.operations
          .filter((op) => op.week === 1 && op.editable)
          .map((op) => [op.lotId, op.orderId + "-" + op.batch]),
      ),
    [report.operations],
  );
  const reservations = new Set(stores.flatMap((s) => Array.from(s.reserved)));
  const entries = run.lots
    .filter(
      (l) =>
        byRoute.has(l.routeId) &&
        (filter === "reserved"
          ? reservations.has(l.id)
          : filter === "issues"
            ? constraints.has(l.id)
            : reservations.has(l.id) ||
              (l.start !== undefined &&
                l.start < week * WEEK &&
                (l.end ?? Infinity) >= (week - 1) * WEEK) ||
              (l.start === undefined && constraints.has(l.id))),
    )
    .sort(
      (a, b) => Number(reservations.has(b.id)) - Number(reservations.has(a.id)),
    );
  const [error, warn] = useState("");
  if (!first) return <p>No freezer in this plant.</p>;
  return (
    <section className="pp-card" aria-label="Freezer reservations">
      <div className="pp-heading">
        <h3>
          <Snowflake size={16} />
          Freezer · Week {week}
        </h3>
        {!frozen && (
          <form
            key={String(options.freezerSlots) + "-" + options.freezerOpening}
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
                defaultValue={first.capacity}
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
        )}
      </div>
      <p className="pp-caption">
        Opening stock reserves extra slots in each freezer for the whole run.
        The capacity override applies to every freezer. Incoming loads reserve
        their places before pickup. Those places stay reserved until the last
        load departs.
      </p>
      {error && <p role="alert">{error}</p>}
      {report.issues.length ? (
        <p role="alert">{report.issues[0]}</p>
      ) : (
        <>
          <div className="pp-slider">
            <b>{clock(at)}</b>
            <input
              type="range"
              min="0"
              max={WEEK - 1}
              aria-label="Stock time"
              aria-valuetext={clock(at)}
              value={minute}
              onChange={(e) => seek(+e.target.value)}
            />
          </div>
          {stores.map((s) => (
            <div key={s.asset.id}>
              <div className="pp-heading">
                <b>{s.asset.name}</b>
                <span>
                  {qty(s.free)} of {qty(s.capacity)} slots free
                </span>
              </div>
              {detailed ? (
                <StockChart
                  {...{ run, week, minute, seek }}
                  control={report.control}
                  asset={s.asset.id}
                  stored={s.stored}
                  counts={s.counts}
                  capacity={s.capacity}
                />
              ) : null}
              <div className="pp-stockbar">
                <i style={{ width: (100 * s.opening) / s.capacity + "%" }} />
                <i style={{ width: (100 * s.stored) / s.capacity + "%" }} />
                <i
                  style={{
                    width: (100 * (s.booked - s.stored)) / s.capacity + "%",
                  }}
                />
              </div>
              <div className="pp-facts">
                <div>
                  <small>Opening reservations</small>
                  <b>{qty(s.opening)} slots</b>
                </div>
                <div>
                  <small>In freezer · plan lots</small>
                  <b>
                    {qty(s.stored)} slots · {qty(s.kg)} kg
                    {detailed ? " resin" : ""}
                  </b>
                </div>
                <div>
                  <small>Reserved, physically empty</small>
                  <b>{qty(s.booked - s.stored)} slots</b>
                </div>
                <div>
                  <small>Peak across horizon</small>
                  <b>
                    {qty(s.peak)} / {qty(s.capacity)}
                  </b>
                </div>
              </div>
            </div>
          ))}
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
                  <b>{delayed.length}</b>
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
            </div>
          )}
          <div className="pp-heading">
            <h3>
              {detailed ? "Lot allocations" : "Resin allocations"} ·{" "}
              {entries.length}
            </h3>
            <select
              aria-label="Resin allocations"
              value={filter}
              onChange={(e) => show(e.target.value)}
            >
              <option value="all">Active this week</option>
              <option value="reserved">Reserved now</option>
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
            const dest = isSale(route) ? route.shipping : route.upper.film;
            const timing =
              detailed && l.lastDraw !== undefined && l.lastDraw <= at
                ? undefined
                : resinTiming(l, route, at);
            const leads = margins.get(l.id);
            const frozen = l.items.filter(
              (i) =>
                i.frozen !== undefined &&
                i.frozen <= at &&
                (i.exit === undefined || i.exit > at) &&
                reservations.has(l.id),
            );
            const done = l.end !== undefined && l.end <= at;
            const trace = traces.get(l.id);
            const reasons = constraints.get(l.id);
            const stamp = (n?: number) =>
              n === undefined ? "Pending" : clock(n);
            return (
              <details key={l.id} className="pp-lot">
                <summary>
                  <b>
                    {l.id} → {dest.name}
                  </b>
                  <span>
                    {qty(l.kg)} kg · {l.units.length}{" "}
                    {l.units.length === 1 ? "slot" : "slots"}
                    {detailed ? " resin" : ""}
                  </span>
                  <span>
                    {frozen.length
                      ? frozen.length + " rolls in freezer"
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
                {reasons && (
                  <p className="pp-note">{Array.from(reasons).join(" · ")}</p>
                )}
                <p>
                  {l.product} · {l.packs} · Lab release {stamp(l.labEnd)} ·{" "}
                  {isSale(route)
                    ? l.status === "complete"
                      ? "Handover " + stamp(l.end)
                      : l.status === "open"
                        ? "Handover pending"
                        : "No handover"
                    : "Film start " + stamp(l.filmStart)}
                </p>
                {l.units.map((u) => (
                  <p key={u.id}>
                    {u.id} · {qty(u.kg)} kg · Frozen {stamp(u.frozen)} · Left{" "}
                    {stamp(u.exit)} · Arrived {stamp(u.arrived)}
                  </p>
                ))}
                {leads && <PairMargins rows={leads} />}
                {detailed && !isSale(route) ? (
                  <p>
                    Ready at dispatch {stamp(l.shipReady)} · Pickup slot{" "}
                    {stamp(l.pickupAt)} · Handover{" "}
                    {l.status === "complete" ? stamp(l.end) : "–"}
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
                {!!trace && (
                  <button className="pp-link" onClick={() => inspect(trace)}>
                    Trace week 1 lot <ArrowRight size={14} />
                  </button>
                )}
              </details>
            );
          })}
          {entries.length > 20 && (
            <button className="pp-link" onClick={() => more(!all)}>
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
