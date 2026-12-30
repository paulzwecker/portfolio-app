import { roomWaypoints, type RoomWaypoint } from "./room-gate-geometry";
import { sourceId } from "./storage-uses";
import type { Asset, Site } from "./model";
import type { TravelLeg as Override, WeekOptions } from "./week-model";
import { weekRoutes } from "./week-routes";

export type TravelLeg = Override & { variable?: true; gates?: RoomWaypoint[] };

export function travelKey({ from, to }: Pick<Override, "from" | "to">) {
  return JSON.stringify([from, to]);
}

// Keep nominal flow times on the product. A plant override only replaces
// travel on this exact directed leg, including a deliberate zero minutes.
export function travelTime(
  options: WeekOptions,
  from: Asset,
  to: Asset,
  nominal: number,
) {
  return (
    options.travelTimes?.find(
      (leg) => leg.from === sourceId(from.id) && leg.to === sourceId(to.id),
    )?.minutes ?? nominal
  );
}

// Enumerate physical moves, including freezer detours that have no separate
// product flow. Two products may share a path and have different nominal times.
export function travelLegs(site: Site): TravelLeg[] {
  const legs = new Map<string, TravelLeg>();
  function add(from: Asset, to: Asset, minutes: number) {
    const leg = { from: sourceId(from.id), to: sourceId(to.id), minutes };
    const key = travelKey(leg);
    const previous = legs.get(key);
    if (!previous) {
      const gates = roomWaypoints(site, from, to);
      legs.set(key, gates.length ? { ...leg, gates } : leg);
    } else if (previous.minutes !== minutes) previous.variable = true;
  }
  const { routes, sales } = weekRoutes(site);
  for (const { upper } of [...routes, ...sales]) {
    add(upper.mixer, upper.outbound, upper.unload);
    add(upper.outbound, upper.freezer, upper.inbound);
  }
  for (const { upper, shipping } of sales)
    add(upper.freezer, shipping, upper.outboundMinutes);
  for (const route of routes) {
    const { upper, tape, slitter, dispatch, filmMove, rollMove, dispatchMove } =
      route;
    const { freezer, thaw, film } = upper;
    add(freezer, thaw, upper.outboundMinutes);
    add(thaw, film, upper.feed);
    for (const [from, to, travel] of [
      [film, tape, filmMove],
      [tape, slitter, rollMove],
    ] as const) {
      add(from, to, travel);
      add(from, freezer, travel);
      add(freezer, thaw, travel);
      add(thaw, to, travel);
    }
    add(slitter, dispatch, dispatchMove);
    if (dispatch.kind !== "freezer") {
      add(slitter, freezer, dispatchMove);
      add(freezer, dispatch, dispatchMove);
    }
  }
  return [...legs.values()];
}
