import { useRef, useState } from "react";
import { RuleBuffer } from "./planning-rules-panel";
import { MapPanel } from "./map-panel";
import { ArrowRight, Clock3, Snowflake } from "lucide-react";
import { clock, duration } from "./batch-engine";
import { WEEK, type WeekLot, type WeekPlan } from "./week-model";
import type { Site } from "./model";
import type {
  ScheduledOperation as Operation,
  MachineCapacity,
} from "./week-capacity";
import {
  lotConstraints,
  type PlanningReport,
  type MoveScope,
} from "./production-plan";
import { replayPoint, type ReplayFocus } from "./week-review";
import { SAT22, SUN22 } from "./week-calendar";

type Edit = (op: Operation, at: number | undefined, scope: MoveScope) => void;
type Filter = { day: number; order?: string };
type Props = {
  filterState: Filter;
  setFilter: (filter: Filter) => void;
  initialFocus?: ReplayFocus;
  review: (point: ReplayFocus) => void;
  clearTrace: () => void;
  site: Site;
  plan: WeekPlan;
  report: PlanningReport;
  showRun: boolean;
  toggleOverlay: () => void;
  week: number;
  asset: string;
  rows: MachineCapacity[];
  production24: boolean;
  selection: string;
  pick: (id: string) => void;
  choose: (id: string) => void;
  inspect: (id: string) => void;
  edit: Edit;
  cold: () => void;
};
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const two = (n: number) => String(n).padStart(2, "0");
const label = (o: Operation) => o.lotId + " · " + o.step + " · " + o.label;
const stamp = (t?: number) => (t === undefined ? "Pending" : clock(t));
const starts = (o: Operation) =>
  o.skipped
    ? "Skipped"
    : !o.planned.length
      ? "No target"
      : o.actualStart === undefined
        ? "No start"
        : o.actualStart === o.plannedStart
          ? "On time"
          : duration(Math.abs(o.actualStart - o.plannedStart)) +
            (o.actualStart > o.plannedStart ? " later" : " earlier");

// A vehicle event can point at a secondary roll rather than its machine.
// Prefer the producing operation or, when it lies outside the visible week,
// the operation that actually consumed this item's material.
export function cargoOperation(
  operations: Operation[],
  lot?: WeekLot,
  point?: ReplayFocus,
) {
  if (!lot || !point?.itemId?.startsWith(point.lotId + "-")) return;
  const id = lot.id + point.itemId.slice(point.lotId.length);
  const own = lot.items.find((row) => row.id === id);
  const step = lot.units.some((u) => u.id === id)
    ? "mix"
    : (own?.workId ?? id).slice(lot.id.length + 1);
  const producer = operations.find(
    (op) => op.lotId === lot.id && op.step === step,
  );
  if (producer) return producer;
  const consumers = new Set(
    lot.items
      .filter((row) => row.parents.includes(id))
      .map((row) => row.workId ?? row.id),
  );
  return operations.find(
    (op) => op.lotId === lot.id && consumers.has(lot.id + "-" + op.step),
  );
}

export function Schedule({
  filterState,
  setFilter,
  site,
  plan,
  initialFocus,
  review,
  clearTrace,
  report,
  showRun,
  toggleOverlay,
  week,
  asset,
  rows,
  selection,
  pick,
  choose,
  inspect,
  edit: save,
  cold,
  production24,
}: Props) {
  const touch = useRef(false);
  const operationField = useRef<HTMLSelectElement>(null);
  const [nearby, showNearby] = useState<Operation[]>();
  const { day } = filterState;
  const zoom = (day: number) => setFilter({ ...filterState, day });
  const point =
    initialFocus &&
    initialFocus.minute >= (week - 1) * WEEK &&
    initialFocus.minute < week * WEEK
      ? initialFocus
      : undefined;
  const order =
    filterState.order ??
    (() => {
      const linked =
        point &&
        report.operations.find(
          (op) =>
            op.week === 1 &&
            (op.lotId === point.lotId || op.lotId === "W1-" + point.lotId),
        );
      return linked &&
        plan.orders.some((o) => o.routeId && o.id === linked.orderId)
        ? linked.orderId
        : "";
    })();
  const filter = (order: string) => setFilter({ ...filterState, order });
  const first = (week - 1) * WEEK;
  const from = first + Math.max(0, day) * 1440;
  const span = day < 0 ? WEEK : 1440;
  const active = rows.filter((row) => !asset || row.asset.id === asset);
  const visible = (op: Operation) =>
    (!order || (op.orderId === order && op.week === 1)) &&
    (showRun || op.planned.some((s) => s.start < from + span && s.end > from));
  const all = active.flatMap((r) => r.operations.filter(visible));
  const options = all.filter(
    (op) =>
      day < 0 ||
      op.planned.some((s) => s.start < from + span && s.end > from) ||
      op.actual.some((s) => s.start < from + span && s.end > from),
  );
  const sameLot = point
    ? options.filter(
        (o) =>
          o.lotId === point.lotId ||
          (o.week === 1 && o.lotId === "W1-" + point.lotId),
      )
    : [];
  const linkedLot = sameLot.length
    ? report.run.lots.find((l) => l.id === sameLot[0].lotId)
    : undefined;
  const selected =
    options.find((o) => o.id === selection) ??
    cargoOperation(sameLot, linkedLot, point) ??
    sameLot.find(
      (o) =>
        o.assetId === point?.assetId &&
        o.step === (point.itemId?.slice(point.lotId.length + 1) ?? "mix"),
    ) ??
    sameLot.find((o) =>
      o.actual.some((e) => e.start <= point!.minute && point!.minute < e.end),
    ) ??
    sameLot.find((o) => o.assetId === point?.assetId) ??
    sameLot[0] ??
    (point
      ? undefined
      : (options.find((o) => o.booked) ??
        options.find((o) => o.editable) ??
        options[0]));
  const currentLot =
    selected && report.run.lots.find((l) => l.id === selected.lotId);
  const rule =
    selected?.booked && (plan.rules || site.planner)
      ? report.targets.find(
          (t) =>
            t.week === selected.week &&
            t.orderId === selected.orderId &&
            t.batch === selected.batch &&
            t.step === selected.step &&
            t.assetId === selected.assetId,
        )
      : undefined;
  const marked =
    point && !selection && selected && sameLot.includes(selected)
      ? point
      : undefined;
  const stops = showRun
    ? (selected?.actual.filter((e) => e.stopIndex !== undefined) ?? [])
    : [];

  const constraints = showRun
    ? lotConstraints(report.run)
    : new Map<string, Set<string>>();
  const conflicts = Array.from(constraints);
  const stations = new Map(site.assets.map((a) => [a.id, a.name]));
  const [drag, dragTo] = useState<{
    id: string;
    pointer: number;
    start: number;
    scale: number;
    at: number;
  }>();
  const width = (n: number) => (n / span) * 100 + "%";
  const stopped = first + SAT22 - from;
  function selectTouch(id: string) {
    pick(id);
    showNearby(undefined);
    requestAnimationFrame(() => {
      operationField.current?.focus({ preventScroll: true });
      operationField.current?.scrollIntoView({ block: "center" });
    });
  }
  const edit: Edit = (op, at, scope) => {
    if (day >= 0 && (at === undefined || at < from || at >= from + span))
      zoom(-1);
    save(op, at, scope);
  };
  function openLot(id: string, weeklyTrace = false) {
    // The standalone week has a dedicated lot inspector. Campaign traces
    // must use the exact run ID, including the demand week prefix.
    if (weeklyTrace && report.plans.length === 1) {
      inspect(id);
      return;
    }
    const op = selected?.lotId === id ? selected : undefined;
    if (op && marked) return review(marked);
    const lot = report.run.lots.find((l) => l.id === id);
    const event = op?.actual.find(
      (e) => e.end > first && e.start < first + WEEK,
    );
    if (lot && event)
      return review(replayPoint(lot, event, Math.max(first, event.start)));
    review({
      lotId: id,
      orderId: lot?.orderId ?? op?.orderId ?? "",
      assetId: op?.assetId ?? "",
      minute: Math.max(
        first,
        Math.min(first + WEEK - 1, op?.plannedStart ?? first),
      ),
    });
  }
  return (
    <section className="pp-card pp-schedule" aria-label="Machine schedule">
      <div className="pp-heading">
        <h3>Week {week} · Machine schedule</h3>
        {day >= 0 && (
          <button className="pp-link" onClick={() => zoom(-1)}>
            ← Full week
          </button>
        )}
        <div className="pp-tools">
          <select
            aria-label="Schedule machine"
            value={asset}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">All machines</option>
            {rows.map((r) => (
              <option key={r.asset.id} value={r.asset.id}>
                {r.asset.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Schedule order"
            value={order}
            onChange={(e) => {
              clearTrace();
              filter(e.target.value);
              pick("");
            }}
          >
            <option value="">All orders</option>
            {plan.orders
              .filter((o) => o.routeId)
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {report.plans.length > 1 ? "W1 · " : ""}
                  {o.id}
                </option>
              ))}
          </select>
          <select
            aria-label="Schedule zoom"
            value={day}
            onChange={(e) => zoom(+e.target.value)}
          >
            <option value={-1}>Full week</option>
            {days.map((d, i) => (
              <option value={i} key={d}>
                {d} · 24 h
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="pp-legend">
        <span>
          <i />
          {site.planner ? "Original plan" : "Target"}
        </span>
        {site.planner && (
          <button type="button" className="pp-link" onClick={toggleOverlay}>
            {showRun
              ? "Hide simulated results"
              : "Compare with simulated results"}
          </button>
        )}
        {showRun && (
          <span>
            <i className="pp-work" />
            Simulated
          </span>
        )}
        {showRun && (
          <span>
            <i className="pp-setup" />
            Changeover
          </span>
        )}
        <span>
          <i className="pp-hit" />
          Overlap
        </span>
        {showRun &&
          report.run.events.some((e) => e.stopIndex !== undefined) && (
            <span>
              <i className="pp-defect" /> Defect cut
            </span>
          )}
        {point && (
          <span className="pp-trace-label">
            {point.lotId} · {clock(point.minute)}
            {point.label && " · " + point.label}
            {point.itemId &&
              !point.label?.includes(point.itemId) &&
              " · " + point.itemId}
          </span>
        )}
        <span>
          {day < 0
            ? "Select a day to zoom in · 06:00 start"
            : weekdays[day] + " 06:00 – " + weekdays[(day + 1) % 7] + " 06:00"}
        </span>
      </div>
      <div
        className="pp-scroll"
        role="region"
        aria-label="Production Gantt"
        tabIndex={0}
      >
        <div
          className="pp-gantt"
          data-week={day < 0}
          style={{ "--columns": day < 0 ? 7 : 6 } as React.CSSProperties}
        >
          <div className="pp-gantt-row pp-axis">
            <span>Machine</span>
            <div>
              {(day < 0
                ? days
                : ["06:00", "10:00", "14:00", "18:00", "22:00", "02:00"]
              ).map((d, i) =>
                day < 0 ? (
                  <button
                    key={d}
                    aria-label={"Zoom to " + weekdays[i]}
                    onClick={() => zoom(i)}
                  >
                    {d}
                  </button>
                ) : (
                  <span key={d}>{d}</span>
                ),
              )}
            </div>
          </div>
          {active.map(({ asset: a, operations, utilization, booked }) => (
            <div className="pp-gantt-row" key={a.id}>
              <button
                title={asset ? "Show all machines" : "Focus on " + a.name}
                aria-pressed={!!asset}
                onClick={() => choose(asset ? "" : a.id)}
              >
                <b>{a.name}</b>
                <small>
                  {!showRun
                    ? duration(booked) + " booked"
                    : utilization === undefined
                      ? "No hours"
                      : Math.round(utilization) + "% booked"}
                </small>
              </button>
              <div
                className="pp-lane"
                onPointerDownCapture={(e) => {
                  touch.current = e.pointerType === "touch";
                }}
                onClickCapture={(e) => {
                  if (!touch.current || !e.detail) return;
                  // A touch can hit an adjacent few-pixel bar or the gap
                  // between two. Resolve the cluster before changing selection.
                  e.stopPropagation();
                  const lane = e.currentTarget.getBoundingClientRect();
                  const choices = nearbyOperations(
                    operations.filter(visible),
                    from,
                    span,
                    (e.clientX - lane.left) / lane.width,
                    16 / lane.width,
                    showRun,
                  );
                  if (!choices.length) return;
                  const hit = (e.target as HTMLElement).closest("button");
                  if (
                    choices.length === 1 &&
                    hit &&
                    hit.getBoundingClientRect().width >= 32
                  )
                    selectTouch(choices[0].id);
                  else showNearby(choices);
                }}
              >
                {point &&
                  point.minute >= from &&
                  point.minute < from + span && (
                    <i
                      className="pp-trace-time"
                      style={{ left: width(point.minute - from) }}
                    />
                  )}
                {!production24 &&
                  a.kind !== "mixer" &&
                  a.kind !== "rewinder" &&
                  stopped < span &&
                  first + SUN22 > from && (
                    <div
                      className="pp-weekend"
                      style={{
                        left: width(stopped),
                        width: width(SUN22 - SAT22),
                      }}
                    />
                  )}
                {operations.filter(visible).map((op) => {
                  const movable = !plan.frozen && op.editable && op.week === 1;
                  const lead =
                    drag?.id === op.id ? drag.at - op.plannedStart : 0;
                  const isSelected = selected?.id === op.id;
                  return (
                    <div
                      key={op.id}
                      className="pp-op"
                      data-selected={isSelected}
                    >
                      {op.planned.map(
                        (s, i) =>
                          s.start < from + span &&
                          s.end > from && (
                            <button
                              type="button"
                              key={i}
                              title={
                                label(op) +
                                " · " +
                                stamp(op.plannedStart + lead)
                              }
                              aria-label={
                                "Target " +
                                op.assetId +
                                " · " +
                                label(op) +
                                " · " +
                                stamp(s.start)
                              }
                              className={
                                "pp-block " +
                                (op.overlap ? "pp-hit " : "") +
                                (op.estimated && !op.booked
                                  ? "pp-estimate"
                                  : "")
                              }
                              data-move={movable}
                              tabIndex={isSelected && i === 0 ? 0 : -1}
                              aria-pressed={isSelected}
                              style={{
                                left: width(s.start + lead - from),
                                width: width(s.end - s.start),
                              }}
                              onClick={() => pick(op.id)}
                              onPointerDown={(e) => {
                                if (
                                  !movable ||
                                  e.button !== 0 ||
                                  e.pointerType === "touch"
                                )
                                  return;
                                const el = e.currentTarget;
                                el.setPointerCapture(e.pointerId);
                                dragTo({
                                  id: op.id,
                                  pointer: e.pointerId,
                                  start: e.clientX,
                                  scale:
                                    span /
                                    el.parentElement!.getBoundingClientRect()
                                      .width,
                                  at: op.plannedStart,
                                });
                              }}
                              onPointerMove={(e) => {
                                if (
                                  !drag ||
                                  drag.pointer !== e.pointerId ||
                                  drag.id !== op.id
                                )
                                  return;
                                const diff = e.clientX - drag.start;
                                const at =
                                  Math.abs(diff) < 4
                                    ? op.plannedStart
                                    : Math.max(
                                        0,
                                        Math.min(
                                          52 * WEEK - 1,
                                          15 *
                                            Math.round(
                                              (op.plannedStart +
                                                diff * drag.scale) /
                                                15,
                                            ),
                                        ),
                                      );
                                dragTo({ ...drag, at });
                              }}
                              onPointerCancel={() => dragTo(undefined)}
                              onPointerUp={(e) => {
                                if (
                                  !drag ||
                                  drag.pointer !== e.pointerId ||
                                  drag.id !== op.id
                                )
                                  return;
                                dragTo(undefined);
                                if (drag.at !== op.plannedStart)
                                  edit(op, drag.at, "operation");
                              }}
                            >
                              {(s.end - s.start) / span > 0.048 ? op.lotId : ""}
                            </button>
                          ),
                      )}
                      {(showRun ? op.actual : []).map(
                        (s, i) =>
                          s.start < from + span &&
                          s.end > from && (
                            <button
                              className={
                                "pp-block " +
                                (s.stopIndex !== undefined
                                  ? "pp-defect"
                                  : s.kind === "work"
                                    ? "pp-work"
                                    : "pp-setup")
                              }
                              key={"a" + i}
                              aria-pressed={isSelected}
                              tabIndex={-1}
                              title={
                                (s.stopIndex !== undefined
                                  ? "Defect cut · "
                                  : "") +
                                label(op) +
                                " · " +
                                stamp(s.start)
                              }
                              aria-label={
                                (s.stopIndex !== undefined
                                  ? "Defect cut "
                                  : "Simulated ") +
                                op.assetId +
                                " · " +
                                label(op) +
                                " · " +
                                stamp(s.start)
                              }
                              onClick={() => pick(op.id)}
                              style={{
                                left: width(s.start - from),
                                width: width(s.end - s.start),
                              }}
                            />
                          ),
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      {nearby && (
        <OperationPicker
          showRun={showRun}
          choices={nearby}
          machine={stations.get(nearby[0].assetId) ?? nearby[0].assetId}
          pick={selectTouch}
          close={() => showNearby(undefined)}
        />
      )}
      <p className="pp-caption" aria-live="polite">
        {drag ? (
          "Target · " + stamp(drag.at)
        ) : (
          <>
            <span className="pp-mouse">
              Select a bar or choose an operation below.{" "}
            </span>
            <span className="pp-touch">
              Tap near a bar to choose an operation.{" "}
            </span>
            {!plan.frozen && (
              <span className="pp-mouse">
                Drag a target in 15-minute steps.{" "}
              </span>
            )}
            {options.some((o) => o.estimated && !o.booked) &&
              "Dashed bars are estimates."}
          </>
        )}
      </p>
      {point && !sameLot.length && (
        <div className="pp-note">
          No machine operation for {point.lotId} in this view.{" "}
          <button className="pp-link" onClick={() => review(point)}>
            Return to value stream →
          </button>
        </div>
      )}
      {selected ? (
        <div className="pp-detail">
          <div className="pp-heading">
            <label>
              Operation · {options.length}
              <select
                ref={operationField}
                aria-label="Schedule operation"
                value={selected.id}
                onChange={(e) => pick(e.target.value)}
              >
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {stations.get(o.assetId)} · {label(o)} ·{" "}
                    {o.planned.length ? clock(o.plannedStart) : "Unscheduled"}
                    {o.booked ? " · Planned" : ""}
                  </option>
                ))}
              </select>
            </label>
            <div className="pp-tools">
              {currentLot && (
                <button
                  className="pp-link"
                  onClick={() => openLot(selected.lotId)}
                >
                  Value stream <ArrowRight size={14} />
                </button>
              )}
              {selected.week === 1 && selected.editable && (
                <button
                  className="pp-link"
                  onClick={() => openLot(selected.lotId, true)}
                >
                  Trace week 1 lot <ArrowRight size={14} />
                </button>
              )}
              <button className="pp-link" onClick={cold}>
                <Snowflake size={14} />
                Check stock
              </button>
            </div>
          </div>
          <div className="pp-facts">
            <div>
              <small>
                {!selected.planned.length
                  ? "Unscheduled"
                  : rule
                    ? {
                        manual: "Manual start",
                        product: "Product exception",
                        plant:
                          site.planner && selected.step === "mix"
                            ? "Production planning"
                            : "Plant rule",
                      }[rule.source]
                    : selected.booked
                      ? "Planned"
                      : selected.estimated
                        ? "Recipe estimate"
                        : "Direct sequence"}
              </small>
              <b>
                {selected.planned.length
                  ? clock(selected.plannedStart) +
                    " – " +
                    clock(selected.plannedEnd)
                  : "No target"}
              </b>
            </div>
            {showRun && (
              <div>
                <small>Simulated · {starts(selected)}</small>
                <b>
                  {selected.skipped
                    ? "Returned film"
                    : stamp(selected.actualStart)}
                  {selected.actualStart !== undefined
                    ? " – " +
                      (selected.complete
                        ? stamp(selected.actualEnd)
                        : "Unfinished")
                    : ""}
                </b>
              </div>
            )}
            {showRun && (
              <div>
                <small>Run time / Changeover</small>
                <b>
                  {selected.actualStart === undefined && !selected.skipped
                    ? "–"
                    : duration(selected.work) +
                      " / " +
                      duration(selected.setup)}
                </b>
              </div>
            )}
          </div>
          {showRun && !selected.skipped && rule && currentLot && (
            <RuleBuffer target={rule} lot={currentLot} />
          )}
          {!!stops.length && (
            <p className="pp-caption">
              {new Set(stops.map((e) => e.stopIndex)).size} defect stops ·{" "}
              {duration(selected.stops)} on the slitter.
            </p>
          )}
          {selected.overlap && (
            <p className="pp-note">
              Another operation is planned on this machine at the same time.
              {(!showRun || !selected.skipped) &&
                " The simulation queues the work."}
            </p>
          )}
          {constraints.get(selected.lotId) && (
            <p className="pp-note">
              {Array.from(constraints.get(selected.lotId)!).join(" · ")}
            </p>
          )}
          {showRun && !selected.complete && (
            <p className="pp-caption">
              {report.run.lots.find((l) => l.id === selected.lotId)?.reason}
            </p>
          )}
          {!plan.frozen &&
            (selected.editable && selected.week === 1 ? (
              <EditStart
                key={selected.id + "-" + selected.plannedStart}
                op={selected}
                rules={!!plan.rules || !!site.planner}
                manual={
                  selected.booked &&
                  ((!plan.rules && !site.planner) || rule?.source === "manual")
                }
                operations={report.operations}
                edit={edit}
              />
            ) : (
              <p className="pp-caption">
                {selected.editable
                  ? "A backlog order follows the selected demand scenario. Assign the order in week 1 to edit its starts."
                  : "This run is scheduled by the model."}
              </p>
            ))}
        </div>
      ) : (
        <div className="pp-empty">
          {!point && (
            <span>No operations match this selection in week {week}.</span>
          )}
          {(point || asset || order || day >= 0) && (
            <button
              className="pp-link"
              onClick={() => {
                clearTrace();
                setFilter({ day: -1, order: "" });
                choose("");
              }}
            >
              Show all operations
            </button>
          )}
        </div>
      )}
      {!!conflicts.length && (
        <details className="pp-conflicts">
          <summary>
            {conflicts.length} lots with a hold, expiry or storage wait
          </summary>
          {conflicts.map(([id, reasons]) => (
            <div key={id}>
              <b>{id}</b> · {Array.from(reasons).join(" · ")}
              {report.operations.some(
                (op) => op.lotId === id && op.week === 1 && op.editable,
              ) && (
                <button className="pp-link" onClick={() => openLot(id, true)}>
                  Trace lot →
                </button>
              )}
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

// Request one row per operation even when shifts split it into several bars.
function nearbyOperations(
  operations: Operation[],
  from: number,
  span: number,
  fraction: number,
  radius: number,
  showRun: boolean,
) {
  const minute = from + span * fraction;
  const nearby: { op: Operation; distance: number }[] = [];
  for (const op of operations) {
    let distance = Infinity;
    for (const s of showRun ? [...op.planned, ...op.actual] : op.planned) {
      if (s.start >= from + span || s.end <= from) continue;
      distance = Math.min(
        distance,
        Math.max(0, s.start - minute, minute - s.end),
      );
    }
    if (distance <= radius * span) nearby.push({ op, distance });
  }
  return nearby.sort((a, b) => a.distance - b.distance).map(({ op }) => op);
}

function OperationPicker({
  showRun,
  machine,
  choices,
  pick,
  close,
}: {
  showRun: boolean;
  machine: string;
  choices: Operation[];
  pick: (id: string) => void;
  close: () => void;
}) {
  const [search, setSearch] = useState("");
  const matches = choices.filter((op) =>
    label(op).toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <MapPanel title={machine + " · Nearby operations"} onClose={close}>
      {choices.length > 6 && (
        <input
          type="search"
          aria-label="Filter nearby operations"
          placeholder="Find lot or operation"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      <div className="pp-nearby">
        {!matches.length && <p>No matching operations nearby.</p>}
        {matches.map((op) => (
          <button key={op.id} onClick={() => pick(op.id)}>
            <b>{label(op)}</b>
            <small>
              {op.planned.length
                ? "Target " +
                  clock(op.plannedStart) +
                  " – " +
                  clock(op.plannedEnd)
                : "Unscheduled"}
              {showRun && (
                <>
                  <br />
                  Simulated{" "}
                  {op.skipped
                    ? "· Skipped for returned film"
                    : stamp(op.actualStart)}
                  {op.actualEnd !== undefined && " – " + clock(op.actualEnd)}
                </>
              )}
            </small>
          </button>
        ))}
      </div>
    </MapPanel>
  );
}

function EditStart({
  op,
  rules,
  manual,
  operations,
  edit,
}: {
  op: Operation;
  rules: boolean;
  manual: boolean;
  operations: Operation[];
  edit: Edit;
}) {
  const offset = (op.plannedStart % WEEK) + 360;
  const [week, choose] = useState(1 + Math.floor(op.plannedStart / WEEK));
  const [day, setDay] = useState(Math.floor(offset / 1440));
  const [time, setTime] = useState(
    two(Math.floor(offset / 60) % 24) + ":" + two(offset % 60),
  );
  const [scope, group] = useState<MoveScope>("operation");
  const groupSize =
    scope === "operation"
      ? 1
      : operations.filter(
          (o) =>
            o.editable &&
            o.week === 1 &&
            o.assetId === op.assetId &&
            o.orderId === op.orderId &&
            (scope === "order" || o.batch === op.batch),
        ).length;
  const [hours, minutes] = time.split(":").map(Number);
  const at = day * 1440 + hours * 60 + minutes - 360;
  const valid = Number.isInteger(at) && at >= 0 && at < WEEK;
  return (
    <form
      className="pp-edit"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) edit(op, (week - 1) * WEEK + at, scope);
      }}
    >
      <strong className="pp-selected">
        {op.assetId} · {op.lotId} · {op.step} · Target {clock(op.plannedStart)}
      </strong>
      <label>
        Move
        <select
          aria-label="Move scope"
          value={scope}
          onChange={(e) => group(e.target.value as MoveScope)}
        >
          <option value="operation">Operation</option>
          <option value="lot">Lot on {op.assetId}</option>
          <option value="order">Order on {op.assetId}</option>
        </select>
      </label>
      <label>
        Week
        <select
          aria-label="Target week"
          value={week}
          onChange={(e) => choose(+e.target.value)}
        >
          {Array.from({ length: 52 }, (_, i) => (
            <option value={i + 1} key={i}>
              {i + 1}
            </option>
          ))}
        </select>
      </label>
      <label>
        Day
        <select
          aria-label="Target day"
          value={day}
          onChange={(e) => setDay(+e.target.value)}
        >
          {[...days, "Next Mon"].map((d, i) => (
            <option key={i} value={i}>
              {d}
            </option>
          ))}
        </select>
      </label>
      <label>
        {scope === "operation" ? "Earliest start" : "First start"}
        <input
          aria-label="Earliest start"
          type="time"
          required
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
      </label>
      <button className="pp-button pp-cta" disabled={!valid}>
        <Clock3 size={14} />
        Set start
      </button>
      {(manual || scope !== "operation") && (
        <button
          type="button"
          className="pp-link"
          onClick={() => edit(op, undefined, scope)}
        >
          {rules ? "Clear manual start" : "Restore direct"}
        </button>
      )}
      {!valid && (
        <span role="alert">
          Choose a time from Monday 06:00 through the following Monday 05:59.
        </span>
      )}
      {valid &&
        (scope !== "operation" ||
          (week - 1) * WEEK + at !== op.plannedStart) && (
          <span className="pp-caption pp-preview" role="status">
            {scope === "order"
              ? "Order " + op.orderId
              : scope === "lot"
                ? "Lot " + op.lotId
                : op.step}{" "}
            · {groupSize} {groupSize === 1 ? "operation" : "operations"} on{" "}
            {op.assetId} · {groupSize > 1 ? "First start" : "Target"}{" "}
            <b>{clock((week - 1) * WEEK + at)}</b>
            {groupSize > 1 && ". Remaining operations follow in sequence."}
          </span>
        )}
    </form>
  );
}
