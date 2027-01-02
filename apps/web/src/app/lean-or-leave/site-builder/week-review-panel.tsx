import { CrewLog } from "./shift-review";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  Clock3,
  MapPin,
  Pencil,
  UsersRound,
} from "lucide-react";
import { duration, clock } from "./batch-engine";
import { qty } from "./packaging";
import type { Site } from "./model";
import { stageName } from "./week-process-editor";
import {
  orderProcesses,
  WEEK,
  type WeekEvent,
  type WeekLot,
  type WeekOptions,
  type WeekPlan,
  type WeekResult,
} from "./week-model";
import {
  cargoLabel,
  delay,
  deliveryEvidence,
  eventRole,
  pendingItem,
  precedingUse,
  reviewOrders,
  roles,
  SHIFT,
  shiftAt,
  shiftLog,
  standardChecks,
  timingSteps,
  type ShiftRole,
} from "./week-review";
import "./week-review.css";

type Common = {
  site: Site;
  run: WeekResult;
  plan: WeekPlan;
  inspect: (id: string, at: number, event?: WeekEvent) => void;
  jump: (at: number, station?: string, event?: WeekEvent) => void;
};
export type ShiftSelection = {
  attendance?: boolean;
  index: number;
  role: ShiftRole;
  person?: string;
  vehicle?: string;
};
const sign = (n: number) => (n > 0 ? "+" : "") + qty(n);
const when = (t?: number) => (t === undefined ? "–" : clock(t));
const jobNames = (crew?: string[]) =>
  crew?.length ? crew.join(", ") : undefined;
const stamp = (run: WeekResult) =>
  qty(run.area) +
  " m² · " +
  (run.plannedSaleKg ? qty(run.saleKg) + " kg · " : "") +
  run.onTime +
  "/" +
  run.totalOrders +
  " on time";

export function WeekReview(
  props: Common & {
    options: WeekOptions;
    shift?: ShiftSelection;
    chooseShift: (s?: ShiftSelection) => void;
  },
) {
  const { site, run, plan, options, shift, chooseShift } = props;
  const reference = useMemo(
    () => standardChecks(site, plan, options),
    [site, plan, options],
  );
  const [matched, setMatched] = useState(false);
  const [all, setAll] = useState(false);
  const error =
    reference?.normal.issues[0] ??
    reference?.sameBooking.issues[0] ??
    run.issues[0];
  const base = error
    ? undefined
    : matched
      ? reference?.sameBooking
      : reference?.normal;
  const orders = reviewOrders(plan, run, base);
  const exceptions = orders.filter((row) => row.rank <= 1);
  const display = all || !exceptions.length ? orders : exceptions;
  return (
    <section className="wr" aria-label="Week review">
      <div className="wr-head">
        <h3>{shift ? "Shift log" : "Order impact"}</h3>
        <div role="group" aria-label="Review mode" className="wr-switch">
          <button aria-pressed={!shift} onClick={() => chooseShift()}>
            Impact
          </button>
          <button
            aria-pressed={!!shift}
            onClick={() => chooseShift(shift ?? { index: 0, role: "mixer" })}
          >
            Shift log
          </button>
        </div>
      </div>
      {shift ? (
        <ShiftReview {...props} shift={shift} />
      ) : (
        <>
          {error && <p role="alert">Comparison unavailable · {error}</p>}
          {reference && base && (
            <div className="wr-control">
              <div className="wr-head">
                <strong>Effect of modeled checks</strong>
                {reference.rolling && (
                  <select
                    aria-label="Comparison week"
                    value={matched ? "matched" : "normal"}
                    onChange={(e) => setMatched(e.target.value === "matched")}
                  >
                    <option value="normal">Standard week</option>
                    <option value="matched">Same preparation schedule</option>
                  </select>
                )}
              </div>
              <div className="wr-gains">
                <b>
                  {sign(run.area - base.area)} m² <small>released</small>
                </b>
                {!!run.plannedSaleKg && (
                  <b>
                    {sign(run.saleKg - base.saleKg)} kg{" "}
                    <small>direct sales</small>
                  </b>
                )}
                <b>
                  {sign(run.onTime - base.onTime)} <small>orders on time</small>
                </b>
                <b>
                  {sign(run.setup - base.setup)} min <small>changeover</small>
                </b>
              </div>
              <p>
                Standard checks · {stamp(base)}
                <br />
                Current plan · {stamp(run)}
              </p>
              <details>
                <summary>What changes in this comparison?</summary>
                <p>
                  Both runs use the same demand, shift settings and independent
                  deliveries. The control removes the custom steps from
                  production orders. Order times can change even on other routes
                  when they share people or equipment.
                </p>
                {reference.rolling && (
                  <p>
                    The original week books preparation in advance. The matched
                    control uses the same booking windows as the current plan. A
                    modeled receipt still starts at the order’s release, while
                    standard inputs can be prepared earlier.
                  </p>
                )}
                {reference.rolling && (
                  <p>
                    Standard week · {stamp(reference.normal)}
                    <br />
                    Matched preparation · {stamp(reference.sameBooking)}
                  </p>
                )}
              </details>
            </div>
          )}
          <div className="wr-head wr-count">
            <strong>
              {display.length} of {orders.length} orders
            </strong>
            {exceptions.length > 0 && exceptions.length < orders.length && (
              <button className="wr-action" onClick={() => setAll(!all)}>
                {all ? "Show exceptions" : "Show all orders"}
              </button>
            )}
          </div>
          <p>
            {!all && exceptions.length
              ? base
                ? "Orders with an output change, missed deadline or change in on-time status. "
                : "Orders still open, held, expired or outside their delivery target. "
              : ""}
            Select a lot to trace its timing. Released stock can still be
            waiting for dispatch.
          </p>
          {display.map(({ order, entries, prior, status, impact }) => (
            <div key={order.id} className="wr-order" data-impact={impact}>
              <div className="wr-head">
                <strong>
                  {order.id} · {entries[0]?.lot.product}
                </strong>
                <b>
                  {prior && prior !== status ? prior + " → " : ""}
                  {status}
                </b>
              </div>
              <small>
                Due {clock(order.due)}
                {order.process
                  ? " · " +
                    orderProcesses(order)
                      .map((b) => stageName[b.stage])
                      .join(" / ")
                  : ""}
              </small>
              {entries.map(({ lot, baseline, area, kg }) => (
                <button
                  type="button"
                  className="wr-lot"
                  key={lot.id}
                  onClick={() => {
                    const e = deliveryEvidence(
                      run.events.filter((e) => e.lotId === lot.id),
                      order.due,
                    );
                    props.inspect(
                      lot.id,
                      e?.start ??
                        lot.process?.started ??
                        lot.start ??
                        order.release,
                      e,
                    );
                  }}
                >
                  <b>{lot.id}</b>
                  <span>
                    {baseline && baseline.end !== lot.end && (
                      <>{when(baseline.end)} → </>
                    )}
                    {lot.end === undefined ? "Still open" : clock(lot.end)}
                    {lot.status === "partial"
                      ? " · Partial handover"
                      : lot.status === "blocked"
                        ? " · Held"
                        : lot.status === "expired"
                          ? " · Expired"
                          : ""}
                  </span>
                  <strong data-delta={!!(kg || area)}>
                    {area
                      ? sign(area) + " m²"
                      : kg
                        ? sign(kg) + " kg"
                        : lot.saleKg !== undefined
                          ? qty(lot.saleKg) + " kg"
                          : lot.routeId
                            ? qty(lot.area) + " m²"
                            : ""}
                  </strong>
                  <ArrowRight size={14} />
                </button>
              ))}
              {base && (
                <details className="wr-compare">
                  <summary>
                    Compare times <ChevronDown size={14} />
                  </summary>
                  {entries.map(
                    ({ lot, baseline }) =>
                      baseline && (
                        <Milestones
                          key={lot.id}
                          lot={lot}
                          baseline={baseline}
                        />
                      ),
                  )}
                </details>
              )}
            </div>
          ))}
        </>
      )}
    </section>
  );
}

function Milestones({ lot, baseline }: { lot: WeekLot; baseline: WeekLot }) {
  const steps = [
    [
      "start",
      lot.mixCheck?.skipped || baseline.mixCheck?.skipped
        ? "Lot start"
        : lot.routeId
          ? "Mixer start"
          : "Delivery",
    ],
    ["batchEnd", "Mix complete"],
    ["mixerFree", "Mixer free"],
    ["labEnd", "Resin release"],
    ["filmStart", "Film start"],
    ["end", "Lot end"],
  ] as const;
  const amount = (l: WeekLot) =>
    l.saleKg !== undefined ? qty(l.saleKg) + " kg" : qty(l.area) + " m²";
  return (
    <div className="wr-milestones">
      <b>{lot.id}</b>
      <b>Control</b>
      <b>Current</b>
      {steps.map(
        ([field, label]) =>
          (baseline[field] !== undefined || lot[field] !== undefined) && (
            <div key={field} data-changed={lot[field] !== baseline[field]}>
              <span>{label}</span>
              <span>{when(baseline[field])}</span>
              <span>{when(lot[field])}</span>
            </div>
          ),
      )}
      {lot.routeId && (
        <div data-changed={amount(lot) !== amount(baseline)}>
          <span>{lot.saleKg !== undefined ? "Delivered" : "Released"}</span>
          <span>{amount(baseline)}</span>
          <span>{amount(lot)}</span>
        </div>
      )}
    </div>
  );
}

export function ShiftReview({
  week = 1,
  site,
  shift,
  chooseShift,
  run,
  inspect,
  jump,
}: Common & {
  week?: number;
  shift: ShiftSelection;
  chooseShift: (s: ShiftSelection) => void;
}) {
  const { index, role } = shift;
  const full = shiftLog(site, run, index, role);
  const person =
    shift.person && full.roster.includes(shift.person)
      ? shift.person
      : undefined;
  const vehicles = [
    ...new Set(
      full.rows.flatMap(({ event }) =>
        event.resource?.startsWith("Vehicle ") ? [event.resource] : [],
      ),
    ),
  ].sort();
  const vehicle =
    shift.vehicle && vehicles.includes(shift.vehicle)
      ? shift.vehicle
      : undefined;
  const log =
    person || vehicle
      ? shiftLog(site, run, index, role, person, vehicle)
      : full;
  const start = index * SHIFT;
  const names = new Map(site.assets.map((a) => [a.id, a.name]));
  const people = new Map(site.people.map((p) => [p.id, p.name]));
  const [expanded, expand] = useState(false);
  const visible = expanded ? log.rows : log.rows.slice(0, 20);
  return (
    <>
      {run.shifts && (
        <button
          className="ft-shift-toggle"
          aria-pressed={!!shift.attendance}
          onClick={() =>
            chooseShift({ index, role, attendance: !shift.attendance })
          }
        >
          {shift.attendance
            ? "Show station assignments"
            : "Show breaks and relief"}
        </button>
      )}
      <div className="wr-fields" data-vehicles={!!vehicles.length}>
        <label>
          Shift
          <select
            aria-label="Review shift"
            value={index}
            onChange={(e) =>
              chooseShift({
                index: Number(e.target.value),
                role,
                attendance: shift.attendance,
              })
            }
          >
            {Array.from({ length: WEEK / SHIFT }, (_, j) => {
              const i = ((week - 1) * WEEK) / SHIFT + j;
              return (
                <option key={i} value={i}>
                  {clock(i * SHIFT)} · {["Early", "Late", "Night"][i % 3]}
                </option>
              );
            })}
          </select>
        </label>
        {!(run.shifts && shift.attendance) && (
          <>
            {" "}
            <label>
              Work area
              <select
                aria-label="Work area"
                value={role}
                onChange={(e) =>
                  chooseShift({ index, role: e.target.value as ShiftRole })
                }
              >
                {Object.entries(roles)
                  .filter(
                    ([v]) =>
                      v === role ||
                      (v !== "other" && v !== "quality") ||
                      run.events.some((e) => eventRole(site, e) === v),
                  )
                  .map(([v, name]) => (
                    <option key={v} value={v}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Operator
              <select
                aria-label="Shift operator"
                value={person ?? ""}
                onChange={(e) =>
                  chooseShift({
                    index,
                    role,
                    vehicle,
                    person: e.target.value || undefined,
                  })
                }
              >
                <option value="">All assignments</option>
                {full.roster.map((id) => (
                  <option key={id} value={id}>
                    {people.has(id) ? people.get(id) + " · " + id : id}
                  </option>
                ))}
              </select>
            </label>
            {!!vehicles.length && (
              <label>
                Vehicle
                <select
                  aria-label="Shift vehicle"
                  value={vehicle ?? ""}
                  onChange={(e) =>
                    chooseShift({
                      index,
                      role,
                      person,
                      vehicle: e.target.value || undefined,
                    })
                  }
                >
                  <option value="">All vehicles</option>
                  {vehicles.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
      </div>
      {run.shifts && shift.attendance ? (
        <CrewLog
          report={run.shifts}
          site={site}
          index={index}
          person={shift.person}
          select={(person) => chooseShift({ ...shift, person })}
        />
      ) : (
        <>
          <div className="wr-head">
            <strong>
              {clock(start)} – {clock(start + SHIFT)}
            </strong>
            <span>
              {log.rows.length} events ·{" "}
              {log.roster.length
                ? qty(log.minutes) + " assigned person-min"
                : "No named labor recorded"}
            </span>
          </div>
          <p>
            Intervals stop at the shift boundary. Only recorded operator
            assignments contribute to labor.{" "}
            {vehicles.length > 0 &&
              "Driver numbers identify staffed positions. "}{" "}
            Equipment reservations and messages can overlap.
          </p>
          {log.parallel.length > 0 && (
            <p role="alert">
              Check {log.parallel.length} overlapping assignments.
            </p>
          )}
          {!visible.length && <p>No events recorded in this selection.</p>}
          <div className="wr-log">
            {visible.map(({ event: e, start: from, end: to }, i) => {
              const resource = e.resource ?? names.get(e.assetId) ?? e.assetId;
              const peopleOnDuty = jobNames(e.crew);
              const station = names.has(e.assetId);
              return (
                <article key={i} data-delay={delay(e)}>
                  <div>
                    <b>
                      {clock(from).slice(-5)}
                      {e.kind !== "loss" && " – " + clock(to).slice(-5)}
                    </b>
                    <small>
                      {e.kind === "loss"
                        ? e.scrapKg === undefined
                          ? "Expired"
                          : "Scrapped"
                        : duration(to - from)}
                      {from > e.start ? " · Carried in" : ""}
                      {to < e.end ? " · Continues" : ""}
                    </small>
                  </div>
                  <div>
                    <strong>{e.label}</strong>
                    <small>
                      {resource}
                      {e.from &&
                        e.to &&
                        " · " +
                          (names.get(e.from) ?? e.from) +
                          " → " +
                          (names.get(e.to) ?? e.to)}
                      {cargoLabel(e) ? " · " + cargoLabel(e) : ""}
                      {peopleOnDuty
                        ? " · " + peopleOnDuty
                        : !delay(e)
                          ? " · No named operator"
                          : ""}
                    </small>
                    <div className="wr-bar">
                      <i
                        style={{
                          left: ((from - start) / SHIFT) * 100 + "%",
                          width: ((to - from) / SHIFT) * 100 + "%",
                        }}
                      />
                    </div>
                  </div>
                  <div className="wr-actions">
                    {run.lots.some((l) => l.id === e.lotId) ? (
                      <button onClick={() => inspect(e.lotId, from, e)}>
                        {e.lotId} <ArrowRight size={13} />
                      </button>
                    ) : (
                      <span>{e.lotId}</span>
                    )}
                    {station && (
                      <button
                        aria-label={"Show " + resource + " at " + clock(from)}
                        onClick={() => jump(from, e.assetId, e)}
                      >
                        <MapPin size={15} />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {log.rows.length > 20 && (
            <button className="wr-action" onClick={() => expand(!expanded)}>
              {expanded
                ? "Show first 20"
                : "Show all " + log.rows.length + " events"}
            </button>
          )}
        </>
      )}
    </>
  );
}

export function TimingTrace({
  site,
  run,
  plan,
  lot,
  inspect,
  edit,
  jump,
  showShift,
  fromReview,
}: Common & {
  lot: WeekLot;
  edit?: (modelId: string, blockId?: string) => void;
  showShift: (s: ShiftSelection) => void;
  fromReview?: boolean;
}) {
  const [chosen, pick] = useState("");
  const order = plan.orders.find((o) => o.id === lot.orderId);
  if (!order) return null;
  const { output, rows } = timingSteps(lot, run, chosen);
  const orders = new Map(plan.orders.map((o) => [o.id, o]));
  const sourceOrders = new Map(
    run.lots.map((l) => [l.id, orders.get(l.orderId)]),
  );
  const names = new Map(site.assets.map((a) => [a.id, a.name]));
  const reason =
    lot.status === "complete" && lot.end !== undefined
      ? lot.end > order.due
        ? duration(lot.end - order.due) + " late"
        : "Finished by due date"
      : lot.status === "partial"
        ? "Partial handover"
        : lot.status === "blocked"
          ? "Held"
          : lot.status === "expired"
            ? "Expired"
            : "Open at week end";
  return (
    <details className="wr wr-timing" open={fromReview}>
      <summary>
        <Clock3 size={16} />
        Trace timing · {reason}
        <ChevronDown size={16} />
      </summary>
      <div className="wr-head wr-count">
        <b>
          {lot.id} · Due {clock(order.due)}
        </b>
        <span>
          {lot.end !== undefined
            ? "Ended " + clock(lot.end)
            : "No finish recorded"}
        </span>
      </div>
      <p>
        Read backwards from the selected output. The two films can progress in
        parallel. Each step shows recorded waits, handovers and work. Times can
        overlap.
      </p>
      {!!output && (
        <select
          aria-label="Trace output"
          value={output.id}
          onChange={(e) => pick(e.target.value)}
        >
          {lot.items
            .slice()
            .reverse()
            .map((i) => (
              <option key={i.id} value={i.id}>
                {i.id} ·{" "}
                {i.release === undefined
                  ? pendingItem(lot, i.id)
                  : "Released " + clock(i.release)}
              </option>
            ))}
        </select>
      )}
      {!rows.length && <p>{lot.reason || "No recorded steps for this lot."}</p>}
      {rows.map(({ title, item, events, at, note, shared }, i) => {
        const longest = events
          .filter(delay)
          .sort((a, b) => b.end - b.start - (a.end - a.start))[0];
        const stepName = Object.hasOwn(stageName, title)
          ? stageName[title as keyof typeof stageName]
          : title;
        if (!events.length && !shared)
          return (
            <div className="wr-step wr-marker" key={title + item}>
              <span className="wr-number">{i + 1}</span>
              <b>
                {stepName}
                {item ? " · " + item : ""}
                <small>
                  {note ?? "Recorded"}
                  {at !== undefined ? " · " + clock(at) : ""}
                </small>
              </b>
            </div>
          );
        return (
          <details className="wr-step" key={title + item}>
            <summary>
              <span className="wr-number">{i + 1}</span>
              <span>
                {stepName}
                {item ? " · " + item : ""}
                <small>
                  {note ?? "Recorded"}
                  {at !== undefined ? " · " + clock(at) : ""}
                  {longest
                    ? " · " +
                      longest.label +
                      " (" +
                      duration(longest.end - longest.start) +
                      ")"
                    : ""}
                </small>
              </span>
              <ChevronDown size={15} />
            </summary>
            {shared && (
              <button
                className="wr-action"
                onClick={() => inspect(shared, at ?? 0)}
              >
                Checked once · {shared} <ArrowRight size={14} />
              </button>
            )}
            {events
              .slice()
              .sort((a, b) => b.end - a.end)
              .map((e, j) => {
                const prior = precedingUse(e, run.events, site);
                const role = eventRole(site, e);
                const source = sourceOrders.get(e.lotId);
                const model =
                  source && e.processStage
                    ? orderProcesses(source).find(
                        (b) => b.stage === e.processStage,
                      )
                    : undefined;
                const block =
                  e.blockId &&
                  site.workflows
                    ?.find((m) => m.id === model?.modelId)
                    ?.graph.blocks.find((b) => b.id === e.blockId);
                return (
                  <div key={j} className="wr-event" data-delay={delay(e)}>
                    <div>
                      <strong>{e.label}</strong>
                      <small>
                        {clock(e.start)}
                        {e.kind !== "loss" &&
                          " – " +
                            clock(e.end) +
                            " · " +
                            duration(e.end - e.start)}{" "}
                        · {e.resource ?? names.get(e.assetId) ?? e.assetId}
                        {e.processOwner && e.assetId !== e.processOwner
                          ? " · " + e.processOwner
                          : ""}
                        {e.crew?.length ? " · " + jobNames(e.crew) : ""}
                      </small>
                    </div>
                    <div className="wr-actions">
                      {names.has(e.assetId) && (
                        <button onClick={() => jump(e.start, e.assetId, e)}>
                          <MapPin size={13} />
                          Plant
                        </button>
                      )}
                      {role && (
                        <button
                          onClick={() =>
                            showShift({ index: shiftAt(e.start), role })
                          }
                        >
                          <UsersRound size={13} />
                          Shift
                        </button>
                      )}
                      {edit && model && block && (
                        <button onClick={() => edit(model.modelId, block.id)}>
                          <Pencil size={13} />
                          Step
                        </button>
                      )}
                    </div>
                    {prior && run.lots.some((l) => l.id === prior.lotId) && (
                      <button
                        className="wr-action"
                        onClick={() => inspect(prior.lotId, prior.start, prior)}
                      >
                        Previous reservation · {prior.lotId} until{" "}
                        {clock(prior.end)} <ArrowRight size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
          </details>
        );
      })}
    </details>
  );
}
