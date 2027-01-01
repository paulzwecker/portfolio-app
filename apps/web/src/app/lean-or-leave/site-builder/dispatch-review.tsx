import { ExpiryTrace } from "./outtime-review";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChartGantt, MapPin } from "lucide-react";
import { clock, duration } from "./batch-engine";
import { qty } from "./packaging";
import { WeekMap } from "./week-map";
import { WEEK, type WeekEvent, type WeekLot } from "./week-model";
import {
  cargoLabel,
  delay,
  deliveryEvidence,
  focusedEvent,
  replayPoint,
  type ReplayFocus,
} from "./week-review";
import type { Site } from "./model";
import type { PlanningReport } from "./production-plan";
import "./dispatch-review.css";

const categories = {
  work: "Work",
  wait: "Wait",
  expiry: "Outtime",
  scrap: "Quality scrap",
  stop: "Defect cut",
  storage: "Storage",
  lab: "Lab",
  signal: "Signals",
  pickup: "Handling",
  loaded: "Loaded",
  empty: "Empty",
};
type Category = keyof typeof categories;
// Keep the recorded event as the anchor when the user scrubs the map
// outside its time interval or switches back to the full event stream.
type DispatchFocus = ReplayFocus & {
  streamLane?: Category;
  mapMinute?: number;
};
export function streamCategory(e: WeekEvent): Category {
  if (e.stopIndex !== undefined) return "stop";
  if (e.kind === "loss") return e.scrapKg === undefined ? "expiry" : "scrap";
  if (delay(e)) return "wait";
  if (e.signal || e.label.startsWith("Notification ·")) return "signal";
  if (e.kind === "thaw" || e.kind === "storage") return "storage";
  if (e.transportPhase === "pickup" || e.transportPhase === "dropoff")
    return "pickup";
  if (e.kind === "move") return e.units === 0 ? "empty" : "loaded";
  if (e.kind === "lab" || e.kind === "sample" || e.processOwner === "Lab")
    return "lab";
  return "work";
}

type StreamProps = {
  site: Site;
  lot: WeekLot;
  due?: number;
  events: WeekEvent[];
  from?: number;
  initialFocus?: DispatchFocus;
  schedule?: (point: DispatchFocus) => void;
  onFocus?: (point: DispatchFocus) => void;
  map: (event: WeekEvent, at: number, lane?: Category) => void;
};

// The ribbon shows real overlaps. Its lanes are event filters, not sums of
// serial durations. A long storage reservation can coexist with a lab test.
export function LotStream({
  site,
  lot,
  due,
  events,
  initialFocus,
  from = 0,
  schedule,
  onFocus,
  map,
}: StreamProps) {
  const [picked, setPicked] = useState<WeekEvent>();
  const [filter, show] = useState(initialFocus?.streamLane);
  const groups = new Map<Category, WeekEvent[]>();
  for (const e of events) {
    const key = streamCategory(e);
    const list = groups.get(key) ?? [];
    list.push(e);
    groups.set(key, list);
  }
  const active = filter && groups.has(filter) ? filter : undefined;
  const list = active ? groups.get(active)! : events;
  const remembered = focusedEvent(list, initialFocus);
  const event =
    picked && list.includes(picked)
      ? picked
      : (remembered ??
        (due !== undefined ? deliveryEvidence(list, due) : list[0]));
  if (!event)
    return <p>No recorded activity for this lot in the selected week.</p>;
  const index = list.indexOf(event);
  const at = Math.max(
    from,
    remembered === event && initialFocus ? initialFocus.minute : event.start,
  );
  function pick(next: WeekEvent, streamLane?: Category) {
    setPicked(next);
    onFocus?.({
      ...replayPoint(
        lot,
        next,
        next === event ? at : Math.max(from, next.start),
        initialFocus?.itemId,
      ),
      streamLane,
    });
  }
  const timelineStart = Math.max(from, events[0].start);
  const timelineEnd = Math.min(
    from + WEEK,
    events.reduce((end, e) => Math.max(end, e.end), 0),
  );
  const pct = (t: number) =>
    (100 * (t - timelineStart)) / Math.max(1, timelineEnd - timelineStart) +
    "%";
  const names = new Map(site.assets.map((a) => [a.id, a.name]));
  const place = (id: string) => names.get(id) ?? id;
  const marker =
    event.from && event.to
      ? place(event.from) + " → " + place(event.to)
      : place(event.assetId);
  return (
    <section className="wd-stream" aria-label="Lot value stream">
      <header>
        <strong>Value stream · {lot.id}</strong>
        <span>
          {clock(timelineStart)} – {clock(timelineEnd)}
        </span>
      </header>
      <div
        className="wd-lanes"
        role="group"
        aria-label="Filter recorded events"
      >
        {(Object.keys(categories) as Category[]).map((key) => {
          const lane = groups.get(key);
          return (
            lane && (
              <button
                key={key}
                data-kind={key}
                aria-pressed={key === active}
                onClick={() => {
                  const next = key === active ? undefined : key;
                  show(next);
                  pick(next && !lane.includes(event) ? lane[0] : event, next);
                }}
              >
                <span>{categories[key]}</span>
                <span aria-hidden="true">
                  {lane.map((e, i) => (
                    <i
                      key={i}
                      style={{
                        left: pct(Math.max(e.start, from)),
                        width: pct(
                          timelineStart +
                            Math.min(e.end, from + WEEK) -
                            Math.max(e.start, from),
                        ),
                      }}
                    />
                  ))}
                  <b style={{ left: pct(at) }} />
                </span>
              </button>
            )
          );
        })}
      </div>
      <div className="wd-picker">
        <button
          aria-label="Previous stream event"
          disabled={!index}
          onClick={() => pick(list[index - 1], active)}
        >
          <ArrowLeft size={16} />
        </button>
        <select
          aria-label="Stream event"
          value={index}
          onChange={(e) => pick(list[+e.target.value], active)}
        >
          {list.map((e, i) => (
            <option key={i} value={i}>
              {clock(e.start)} · {e.label} · {place(e.assetId)}
              {cargoLabel(e) && e.kind !== "loss" && " · " + cargoLabel(e)}
            </option>
          ))}
        </select>
        <button
          aria-label="Next stream event"
          disabled={index >= list.length - 1}
          onClick={() => pick(list[index + 1], active)}
        >
          <ArrowRight size={16} />
        </button>
      </div>
      <div className="wd-event">
        <div>
          <strong>
            {event.transportPhase === "loaded" ? "Loaded trip" : event.label} ·{" "}
            {marker}
          </strong>
          <small>
            {event.kind === "loss"
              ? (event.scrapKg === undefined ? "Expired " : "Scrapped ") +
                clock(event.start)
              : clock(event.start) +
                " – " +
                clock(event.end) +
                " · " +
                duration(event.end - event.start)}
            {event.machineHold === "unavailable"
              ? " · No qualified shift"
              : event.machineHold &&
                event.plannedAt !== undefined &&
                " · Expected machine start " + clock(event.plannedAt)}
            {event.start < from && " · Carried in"}
            {event.end > from + WEEK && " · Continues"}
          </small>
          <small>
            {[
              event.kind === "loss" ? undefined : cargoLabel(event),
              event.resource,
              event.driverId ?? event.crew?.join(", "),
              event.processOwner,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
        <div>
          {names.has(event.assetId) && (
            <button onClick={() => map(event, at, active)}>
              <MapPin size={15} /> Map at {clock(at)}
            </button>
          )}
          {schedule && (
            <button
              onClick={() =>
                schedule({
                  ...replayPoint(lot, event, at, initialFocus?.itemId),
                  streamLane: active,
                })
              }
            >
              <ChartGantt size={15} /> Machine plan
            </button>
          )}
        </div>
      </div>
      {event.kind === "loss" && event.scrapKg === undefined && (
        <ExpiryTrace lot={lot} events={events} itemId={event.itemId} />
      )}
      <small>
        Select a row to filter events. Select it again to see all. Activities
        can overlap.
      </small>
    </section>
  );
}

export function dispatchWeek(report: PlanningReport, week: number) {
  const from = (week - 1) * WEEK,
    until = from + WEEK;
  const clip = (s: { start: number; end: number }) =>
    Math.max(0, Math.min(until, s.end) - Math.max(from, s.start));
  const events = new Map<string, WeekEvent[]>();
  const deadlines = new Map<string, number>();
  for (const [w, plan] of report.plans.entries())
    for (const o of plan.orders) {
      const id = report.plans.length === 1 ? o.id : "W" + (w + 1) + "-" + o.id;
      deadlines.set(id, w * WEEK + o.due);
    }
  let planned = 0,
    work = 0,
    setup = 0,
    stop = 0,
    loaded = 0,
    empty = 0,
    handling = 0;
  for (const op of report.operations) {
    for (const s of op.planned) planned += clip(s);
    for (const e of op.actual) {
      if (e.stopIndex !== undefined) stop += clip(e);
      else if (e.kind === "setup") setup += clip(e);
      else if (e.kind === "work") work += clip(e);
    }
  }
  for (const e of report.run.events) {
    const n = clip(e);
    if (!n) continue;
    const list = events.get(e.lotId) ?? [];
    list.push(e);
    events.set(e.lotId, list);
    if (e.transportPhase === "pickup" || e.transportPhase === "dropoff")
      handling += n;
    else if (e.kind === "move" && e.resource?.startsWith("Vehicle ")) {
      if (e.units === 0) empty += n;
      else loaded += n;
    }
  }
  const lots = report.run.lots
    .flatMap((lot) => {
      const due = deadlines.get(lot.orderId);
      if (
        !events.has(lot.id) &&
        !(due !== undefined && due > from && due <= until)
      )
        return [];
      const missed =
        due !== undefined &&
        due <= report.plans.length * WEEK &&
        (lot.status !== "complete" || lot.end === undefined || lot.end > due);
      return [{ lot, due, missed }];
    })
    .sort((a, b) => Number(b.missed) - Number(a.missed));
  return {
    from,
    events,
    lots,
    planned,
    work,
    setup,
    stop,
    loaded,
    empty,
    handling,
  };
}

type ReviewProps = {
  site: Site;
  report: PlanningReport;
  week: number;
  initialFocus?: DispatchFocus;
  initialMap?: boolean;
  onFocus: (point: DispatchFocus, map?: boolean) => void;
  schedule: (point: DispatchFocus) => void;
};

export function DispatchReview(props: ReviewProps) {
  return <DispatchWeek key={props.week} {...props} />;
}

function DispatchWeek({
  site,
  report,
  week,
  initialFocus,
  initialMap,
  onFocus,
  schedule,
}: ReviewProps) {
  const summary = useMemo(() => dispatchWeek(report, week), [report, week]);
  const {
    lots,
    events,
    from,
    planned,
    work,
    setup,
    stop,
    loaded,
    empty,
    handling,
  } = summary;
  const mapContainer = useRef<HTMLDivElement>(null);
  // An operation can be planned for a week with no recorded activity.
  // Never substitute the first active lot for an explicit trace.
  const selected = initialFocus
    ? lots.find(({ lot }) => lot.id === initialFocus.lotId)
    : lots[0];
  const lot = selected?.lot;
  const stream = lot ? (events.get(lot.id) ?? []) : [];
  const [view, replay] = useState<
    { event: WeekEvent; minute: number } | undefined
  >(() => {
    const event = initialMap && focusedEvent(stream, initialFocus);
    if (event && initialFocus)
      return { event, minute: initialFocus.mapMinute ?? initialFocus.minute };
  });
  useEffect(() => {
    if (initialMap) mapContainer.current?.scrollIntoView({ block: "start" });
  }, [initialMap]);
  const hours = (t: number) => qty(Math.round(t / 0.6) / 100) + " h";
  const activity = view && stream.includes(view.event) ? view : undefined;
  return (
    <section className="pp-card wd" aria-label="Dispatch review">
      <div className="pp-heading">
        <h3>Week {week} · Equipment and transfers</h3>
        <small>
          {lots.length} lots active or due this week ·{" "}
          {lots.filter((row) => row.missed).length} missed their deadline in
          this run
        </small>
      </div>
      <div className="wd-numbers">
        <div>
          <small>Planned machine time</small>
          <strong>{hours(planned)}</strong>
          <small>Including changeovers and estimates</small>
        </div>
        <div>
          <small>Production time</small>
          <strong>{hours(work)}</strong>
          <small>
            Plus {hours(setup)} CO/C and {duration(stop)} for defect cuts
          </small>
        </div>
        <div>
          <small>Loaded vehicle time</small>
          <strong>{hours(loaded)}</strong>
          <small>Plus {duration(handling)} for handling</small>
        </div>
        <div>
          <small>Empty vehicle time</small>
          <strong>{hours(empty)}</strong>
          <small>
            {empty + loaded
              ? Math.round((100 * empty) / (loaded + empty)) +
                "% of driving time"
              : "No vehicle travel recorded"}
          </small>
        </div>
      </div>
      {(lots.length > 0 || initialFocus) && (
        <label>
          Order and lot
          <select
            aria-label="Dispatch lot"
            value={lot?.id ?? initialFocus?.lotId}
            onChange={(e) => {
              const next = lots.find((row) => row.lot.id === e.target.value);
              if (!next) return;
              replay(undefined);
              const list = events.get(next.lot.id) ?? [];
              const event =
                next.due === undefined
                  ? list[0]
                  : deliveryEvidence(list, next.due);
              // A due lot can have no recorded activity yet. Remember its
              // identity without fabricating a production event.
              onFocus(
                event
                  ? replayPoint(next.lot, event, Math.max(from, event.start))
                  : {
                      lotId: next.lot.id,
                      orderId: next.lot.orderId,
                      minute: from,
                      assetId: "",
                    },
              );
            }}
          >
            {!lot && initialFocus && (
              <option value={initialFocus.lotId} disabled>
                {initialFocus.lotId} · No activity in week {week}
              </option>
            )}
            {lots.map(({ lot, missed }) => (
              <option key={lot.id} value={lot.id}>
                {lot.id} · {lot.product} ·{" "}
                {missed ? "Missed deadline" : lot.status}
              </option>
            ))}
          </select>
        </label>
      )}
      {lot && selected ? (
        <>
          <p className="pp-caption">
            {selected.due !== undefined && "Due " + clock(selected.due) + " · "}
            {lot.shipReady !== undefined &&
              "Ready " + clock(lot.shipReady) + " · "}
            {lot.pickupAt !== undefined &&
              "Pickup slot " + clock(lot.pickupAt) + " · "}
            {lot.status === "complete" && lot.end !== undefined
              ? "Completed " + clock(lot.end)
              : lot.reason || lot.status}
          </p>
          <LotStream
            key={lot.id}
            {...{ site, from, lot, schedule }}
            initialFocus={initialFocus}
            events={stream}
            due={selected.due}
            onFocus={(point) => {
              replay(undefined);
              onFocus(point);
            }}
            map={(event, minute, streamLane) => {
              onFocus(
                {
                  ...replayPoint(lot, event, minute, initialFocus?.itemId),
                  streamLane,
                },
                true,
              );
              replay({ event, minute });
              requestAnimationFrame(() =>
                mapContainer.current?.scrollIntoView({ block: "start" }),
              );
            }}
          />
          {activity && (
            <div ref={mapContainer}>
              <WeekMap
                key={stream.indexOf(activity.event)}
                site={site}
                run={report.run}
                week={week}
                focus={activity.event}
                initialStation={activity.event.assetId}
                minute={activity.minute}
                seek={(minute) => {
                  replay({ ...activity, minute });
                  const event = activity.event;
                  const at =
                    minute >= event.start &&
                    minute < event.end &&
                    minute < from + WEEK
                      ? minute
                      : Math.max(from, event.start);
                  onFocus(
                    {
                      ...replayPoint(lot, event, at, initialFocus?.itemId),
                      streamLane: initialFocus?.streamLane,
                      mapMinute: minute,
                    },
                    true,
                  );
                }}
              />
            </div>
          )}
        </>
      ) : initialFocus ? (
        <p className="pp-note" role="status">
          No recorded activity for {initialFocus.lotId} in week {week}. Choose
          another week or return to the plan to review the target.
        </p>
      ) : (
        <p>
          No lots are active or due this week. Choose another week to review
          recorded events.
        </p>
      )}
    </section>
  );
}
