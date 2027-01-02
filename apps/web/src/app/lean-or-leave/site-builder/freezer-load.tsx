import { carries } from "./week-cargo";
import { ChartGantt, MapPin, Route } from "lucide-react";
import { clock, duration } from "./batch-engine";
import type { PairMargin } from "./buffer-history";
import type { Site } from "./model";
import type { Unit, WeekEvent, WeekLot } from "./week-model";
import { replayPoint, type ReplayFocus } from "./week-review";

export type OpenTrace = (
  point: ReplayFocus,
  target: "dispatch" | "schedule" | "map",
) => void;

// Keep the evidence for the selected load. Resin storage is a lot-level
// reservation. A film can have several legs, including thawing on the way.
export function loadJourney(
  lot: WeekLot,
  id: string | undefined,
  events: WeekEvent[],
  at: number,
  freezer: string,
) {
  const item = lot.items.find((row) => row.id === id);
  const load = item ?? lot.units.find((row) => row.id === id);
  const activity = events.filter((e) => e.lotId === lot.id && e.end > e.start);
  const storage = activity.find(
    (e) =>
      e.kind === "storage" &&
      e.assetId === freezer &&
      e.itemId === item?.id &&
      e.start <= at &&
      e.end > at,
  );
  const travel = activity.filter(
    (e) =>
      id &&
      carries(e, id) &&
      e.kind === "move" &&
      (e.transportPhase === "loaded" || (!e.transportPhase && e.units !== 0)) &&
      e.from &&
      e.to,
  );
  const trip = travel.at(-1);
  const current =
    storage ??
    activity.find(
      (e) => e.start <= at && e.end > at && (!id || carries(e, id)),
    );
  const event =
    trip ??
    current ??
    activity.find((e) => (id ? carries(e, id) : !e.itemId)) ??
    (!item ? activity.find((e) => !e.itemId) : undefined);
  const point =
    event &&
    replayPoint(lot, event, event === current && !trip ? at : event.start);
  if (point && event && id && carries(event, id)) point.itemId = id;
  return { load, trip, storage, point };
}

const stamp = (value?: number) =>
  value === undefined ? "Pending" : clock(value);

// Unlike the planned route, the stock view follows the selected minute.
// Cold disposal waits for the last vehicle and can fall in a later week.
export function heldLoadLabel(lot: WeekLot, unit: Unit, at: number) {
  const fill = lot.filling;
  if (fill?.heldAt === undefined || at < fill.heldAt) return;
  const departed = unit.pickup !== undefined && unit.pickup <= at;
  const clearance = departed ? fill.coldClearedAt : fill.mixerClearedAt;
  if (clearance !== undefined && clearance <= at)
    return "Scrapped " + stamp(clearance);
  if (departed)
    return unit.frozen !== undefined && unit.frozen <= at
      ? "Quarantined in freezer · Frozen " + stamp(unit.frozen)
      : "On hold in transit";
  return unit.fill?.ready !== undefined && unit.fill.ready <= at
    ? "Quarantined at pickup"
    : "On hold at mixer";
}

const margin = (target: number, actual?: number) =>
  actual === undefined
    ? "Pending"
    : actual === target
      ? "On time"
      : duration(Math.abs(actual - target)) +
        (actual > target ? " late" : " early");

export function FreezerLoad({
  site,
  lot,
  events,
  at,
  freezer,
  present,
  margins,
  selected,
  pick,
  open,
}: {
  site: Site;
  lot: WeekLot;
  events: WeekEvent[];
  at: number;
  freezer: string;
  present?: Set<string>;
  margins?: PairMargin[];
  selected?: string;
  pick: (id: string) => void;
  open: OpenTrace;
}) {
  const ids = present
    ? Array.from(present)
    : [...lot.units.map((unit) => unit.id), ...lot.items.map((row) => row.id)];
  const id = selected && ids.includes(selected) ? selected : ids[0];
  const { load, trip, storage, point } = loadJourney(
    lot,
    id,
    events,
    at,
    freezer,
  );
  const part = id?.slice(lot.id.length + 1);
  const pair = /^[OU]\d+$/.test(part)
    ? margins?.find((row) => row.step === "T" + part.slice(1))
    : undefined;
  const place = (id?: string) =>
    site.assets.find((a) => a.id === id)?.name ?? id;
  const hold = load && "slots" in load && heldLoadLabel(lot, load, at);
  return (
    <section className="pp-load" aria-label="Load journey">
      {id && (
        <label>
          {present ? "In freezer at " + clock(at) : "Load in this lot"}
          <select
            aria-label="Selected load"
            value={id}
            onChange={(e) => pick(e.target.value)}
          >
            {ids.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </label>
      )}
      {hold ? (
        <small>{hold}</small>
      ) : (
        load?.frozen !== undefined && (
          <small>
            Frozen {stamp(load.frozen)} · Left {stamp(load.exit)}
          </small>
        )
      )}
      {pair && (
        <div className="pp-pair">
          <div>
            <small>Both films released</small>
            <b>{margin(pair.target, pair.release)}</b>
            <small>{stamp(pair.release)}</small>
          </div>
          <div>
            <small>Planned tape start</small>
            <b>{stamp(pair.target)}</b>
          </div>
          <div
            data-late={
              pair.available !== undefined && pair.available > pair.target
            }
          >
            <small>Both films at line</small>
            <b>{margin(pair.target, pair.available)}</b>
            <small>{stamp(pair.available)}</small>
          </div>
        </div>
      )}
      {trip && (
        <div>
          <b>
            Recorded trip · {place(trip.from)} → {place(trip.to)}
          </b>
          <small>
            {clock(trip.start)} – {clock(trip.end)}
          </small>
          <small>
            {[trip.resource, trip.driverId].filter(Boolean).join(" · ")}
          </small>
        </div>
      )}
      {point && (
        <div className="pp-tools">
          <button
            className="pp-button pp-cta"
            onClick={() => open(point, "map")}
          >
            <MapPin size={15} /> Show on map
          </button>
          <button className="pp-button" onClick={() => open(point, "schedule")}>
            <ChartGantt size={15} /> Open machine plan
          </button>
          <button className="pp-link" onClick={() => open(point, "dispatch")}>
            <Route size={15} /> {trip ? "Trip details" : "Lot history"}
          </button>
          {trip && storage && (
            <button
              className="pp-link"
              onClick={() => open(replayPoint(lot, storage, at), "dispatch")}
            >
              Inspect storage at {clock(at)}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
