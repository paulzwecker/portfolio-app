import { mixingProgram, mixDescription } from "./mixing-sequence";
import { containersPerSlot } from "./material-policy";
import type { BatchRoute } from "./batch-routes";
import { packBatch, qty, validPackaging } from "./packaging";
import { fillingIssue, fillingPack, fillingPlan } from "./resin-filling";
import { eligibleSlots, roomForMaterial } from "./storage-layout";
import { sourceAsset } from "./storage-uses";
import type { Packaging, Site } from "./model";

export type BatchEvent = {
  lane: "mixer" | "pickup" | "transport" | "freezer" | "thaw" | "lab" | "film";
  start: number;
  end: number;
  name: string;
  detail: string;
  kind: "work" | "wait" | "cold" | "test" | "stop";
};

export type BatchOptions = {
  packaging?: Packaging;
  slots: number;
  vehicleSlots?: number;
  split: boolean;
  returnMinutes: number;
  coldMinutes: number;
  labWait: number;
  earlyPlanning: boolean;
  verdict: "pass" | "repeat" | "reject";
};

export type BatchResult = {
  status: "complete" | "blocked" | "expired" | "rejected";
  reason: string;
  events: BatchEvent[];
  trips: number;
  packing: ReturnType<typeof packBatch>;
  containers: number;
  batchEnd: number;
  filmStart?: number;
  filmEnd?: number;
  labEnd?: number;
  remainingAtStart?: number;
  end: number;
  usedKg: number;
  remainingKg: number;
  filled?: {
    kg: number;
    containers: number;
    ready: number;
    pickup?: number;
    frozen?: number;
  }[];
  lastPickup?: number;
  mixerFree?: number;
  lastArrival?: number;
  coldExit?: number;
  ready?: number;
  limit: number;
  pickupWait: number;
  labHold: number;
};

export function clock(minute: number) {
  const absolute = 360 + Math.round(minute);
  const day = Math.floor(absolute / 1440);
  const time = [Math.floor(absolute / 60) % 24, absolute % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return (
    (day >= 7 ? "W" + (1 + Math.floor(day / 7)) + " " : "") +
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][day % 7] +
    " " +
    time
  );
}
export function duration(minutes: number) {
  const n = Math.round(minutes * 100) / 100;
  const h = Math.floor(n / 60),
    m = Math.round((n - h * 60) * 100) / 100;
  return [h ? h + " h" : "", m || !h ? m.toLocaleString("en-GB") + " min" : ""]
    .filter(Boolean)
    .join(" ");
}

export function defaultsFor(route: BatchRoute): BatchOptions {
  return {
    packaging: route.mixRecipe.packaging,
    slots: route.outbound.capacity,
    split: true,
    returnMinutes: 15,
    coldMinutes: 0,
    labWait: 0,
    earlyPlanning: false,
    verdict: "pass",
  };
}

// Changing a load carrier in a trial can change the number of usable slots.
// Check the same physical handoff and rooms without editing the saved recipe.
export function fillingTrials(site: Site, route: BatchRoute) {
  const { material, mixRecipe, outbound, thaw, freezer } = route;
  const spec = mixRecipe.filling;
  if (!spec) return [];
  return [material, ...(material.packVariants ?? [])].flatMap((p, index) => {
    const container = index ? p.container.trim() : undefined;
    const pack = fillingPack(material, container);
    if (!pack) return [];
    const current =
      container === spec.container ||
      (!index && spec.container === material.container.trim());
    const trial = current
      ? route
      : {
          ...route,
          mixRecipe: { ...mixRecipe, filling: { ...spec, container } },
          outbound: {
            ...outbound,
            capacity: eligibleSlots(site, outbound, pack),
          },
          freezer: roomForMaterial(site, sourceAsset(site, freezer), pack),
          thaw: roomForMaterial(site, sourceAsset(site, thaw), pack),
        };
    return [{ route: trial, container: pack.container, current }];
  });
}

type Lane = BatchEvent["lane"];
type Activity = (
  lane: Lane,
  start: number,
  minutes: number,
  name: string,
  detail: string,
  kind?: BatchEvent["kind"],
) => number;

// The sample path does not reserve the material. It gates first use at the film line.
function scheduleLab(
  route: BatchRoute,
  opt: BatchOptions,
  start: number,
  add: Activity,
) {
  const s = route.sample!;
  const label = route.lab!.name;
  let time = start;
  for (let i = 0; i < (opt.verdict === "repeat" ? 2 : 1); i++) {
    const taken = add(
      "lab",
      time,
      s.sampling,
      i ? "Resample" : "Sampling",
      route.mixer.name +
        " · Operators handling the retained sample · " +
        s.people,
      "test",
    );
    const delivered = add(
      "lab",
      taken,
      s.transport,
      "Sample transport",
      "To lab “" + label + "”",
      "test",
    );
    const notified = add(
      "lab",
      taken,
      s.notification,
      "Sample notification",
      s.recipients + " · " + s.channel,
      "test",
    );
    const planned = add(
      "lab",
      opt.earlyPlanning ? notified : Math.max(delivered, notified),
      s.scheduling,
      "Schedule test",
      opt.earlyPlanning
        ? "Schedule when the notification arrives."
        : "Schedule when both the sample and notification arrive.",
      "test",
    );
    let available = Math.max(delivered, planned);
    const work = s.labWork;
    const labTeam = work ? "Lab staff · " + work.people : "";
    if (work?.preparation)
      available = add(
        "lab",
        available,
        work.preparation,
        "Prepare sample for measurement",
        labTeam,
        "test",
      );
    if (opt.labWait)
      available = add(
        "lab",
        available,
        opt.labWait,
        "Test station busy",
        "Additional wait per test in " + label + ".",
        "wait",
      );
    const measured = add(
      "lab",
      available,
      s.measurement,
      "Measurement",
      work ? label + " · " + (work.attended ? labTeam : "Automatic") : label,
      "test",
    );
    const reviewed = work?.review
      ? add("lab", measured, work.review, "Review test result", labTeam, "test")
      : measured;
    const reply =
      opt.verdict === "reject"
        ? "On hold"
        : opt.verdict === "repeat" && !i
          ? "Resample needed"
          : "Release";
    time = add(
      "lab",
      reviewed,
      s.feedback,
      reply,
      "Result sent to " +
        route.mixer.name +
        " · " +
        (s.feedbackChannel ?? "analog"),
      "test",
    );
  }
  return time;
}

// Single-lot event calendar. Each activity takes the finish times of its own
// predecessors. Parallel paths join at explicit gates. Stop at the first blocker.
export function simulateBatch(
  route: BatchRoute,
  patch: Partial<BatchOptions> = {},
): BatchResult {
  const opt = { ...defaultsFor(route), ...patch };
  const { mixer, outbound, freezer, thaw, film, material, kg, demand } = route;
  const recipe = route.mixRecipe;
  const filling = fillingPlan(recipe, material, kg);
  const pack = fillingPack(material, recipe.filling?.container) ?? material;
  const packing = packBatch(
    kg,
    pack.quantity,
    recipe.filling ? undefined : opt.packaging,
    containersPerSlot(pack),
  );
  const { containers, slots: required } = packing;
  const limit = (material.outtime ?? 0) * 60;
  const events: BatchEvent[] = [];
  const add: Activity = (lane, start, minutes, name, detail, kind = "work") => {
    const end = start + minutes;
    events.push({ lane, start, end, name, detail, kind });
    return end;
  };
  let batchEnd = 0;
  const mixRecipe = filling?.mix ?? recipe;
  const procedure =
    mixingProgram(mixRecipe)?.map(({ phase, mix }) => ({
      ...phase,
      name: mix ? mixDescription(mixRecipe, mix) : phase.name,
    })) ?? mixRecipe.phases;
  const invalidFill =
    recipe.filling && (!filling || opt.packaging !== undefined);
  for (const phase of invalidFill ? [] : procedure) {
    batchEnd = add(
      "mixer",
      batchEnd,
      phase.minutes,
      phase.name,
      mixer.name + " · " + route.mixRecipe.name,
    );
  }
  const result: BatchResult = {
    packing,
    containers,
    batchEnd,
    end: batchEnd,
    limit,
    events,
    ...(filling && { filled: [] }),
    trips: 0,
    usedKg: 0,
    remainingKg: kg,
    pickupWait: 0,
    labHold: 0,
    status: "blocked",
    reason: "",
  };
  const departures: { at: number; units: number }[] = [];
  // The last group spends longest outside cold storage before entry. All
  // groups leave together, so its remaining time governs the entire lot.
  function finish(
    status: BatchResult["status"],
    at: number,
    reason: string,
    lane: Lane,
  ) {
    const stops: {
      status: BatchResult["status"];
      at: number;
      reason: string;
      lane: Lane;
    }[] = [{ status, at, reason, lane }];
    if (opt.verdict === "reject" && result.labEnd !== undefined) {
      stops.push({
        status: "rejected",
        at: result.labEnd,
        reason: "The lab test failed. The entire lot stays on hold.",
        lane: "lab",
      });
    }
    const expiry = expiryMinute(result);
    if (expiry < at - 1e-8) {
      stops.push({
        status: "expired",
        at: expiry,
        reason: "Outtime expired. The lot cannot continue to the next step.",
        lane:
          events.find(
            (e) =>
              e.start <= expiry &&
              expiry < e.end &&
              e.lane !== "lab" &&
              e.lane !== "mixer" &&
              e.lane !== "freezer",
          )?.lane ?? "pickup",
      });
    }
    const first = stops.sort((a, b) => a.at - b.at)[0];
    result.status = first.status;
    result.reason = first.reason;
    result.end = first.at;
    if (first.status !== "complete") {
      // A quality hold prevents new pickups. A departed vehicle must still
      // reach frozen quarantine, and an emptied mixer can finish cleaning.
      const hold = !!result.filled && first.status === "rejected";
      const emptied =
        hold && result.lastPickup !== undefined && result.lastPickup < first.at;
      const settle = (e: BatchEvent) =>
        (hold && e.lane === "transport" && e.start < first.at) ||
        (emptied && e.lane === "mixer" && e.start >= result.lastPickup!);
      result.events = events
        .filter(
          (e) =>
            e.start < first.at ||
            (e.end === first.at && e.lane === "lab") ||
            settle(e),
        )
        .map((e) =>
          e.end <= first.at || settle(e)
            ? e
            : {
                ...e,
                end: first.at,
                detail: e.detail + " · ended early",
              },
        );
      if (hold) {
        result.end = result.events.reduce(
          (end, e) => Math.max(end, e.end),
          first.at,
        );
        delete result.coldExit;
      }
      result.events.push({
        lane: first.lane,
        start: first.at,
        end: first.at,
        kind: "stop",
        name: "Stop",
        detail: first.reason,
      });
      for (const field of [
        "labEnd",
        "filmStart",
        "filmEnd",
        "mixerFree",
        "lastPickup",
        "lastArrival",
        "coldExit",
        "ready",
      ] as const) {
        if (emptied && (field === "lastArrival" || field === "mixerFree"))
          continue;
        if ((result[field] ?? 0) > first.at) delete result[field];
      }
      if (result.lastPickup === first.at) delete result.lastPickup;
      if (result.mixerFree === first.at && !emptied) delete result.mixerFree;
      if (result.filmStart === first.at) delete result.filmStart;
      if (result.filmStart === undefined) delete result.remainingAtStart;
      if (result.filled) {
        result.filled = result.filled.filter((u) => u.ready <= first.at);
        for (const unit of result.filled) {
          if (unit.pickup !== undefined && unit.pickup >= first.at)
            delete unit.pickup;
          if (unit.pickup === undefined || (unit.frozen ?? 0) > result.end)
            delete unit.frozen;
        }
        if (hold && !emptied) delete result.lastArrival;
      }
      const waitFrom = filling
        ? (result.lastArrival ?? Infinity) + opt.coldMinutes
        : result.ready;
      result.labHold =
        waitFrom === undefined
          ? 0
          : Math.max(0, Math.min(result.labHold, first.at - waitFrom));
    }
    // A hold can interrupt a load in progress. Count only elapsed idle
    // intervals, never the active filling or cleaning time.
    result.pickupWait = result.events.reduce(
      (total, e) =>
        e.lane === "mixer" && e.kind === "wait"
          ? total + e.end - e.start
          : total,
      0,
    );
    if (first.status === "complete")
      result.end = Math.max(first.at, result.mixerFree ?? 0);
    result.trips = departures.filter(
      (trip) => trip.at < first.at || first.status === "complete",
    ).length;
    if (result.filmStart !== undefined) {
      result.usedKg = demand;
      result.remainingKg = kg - demand;
    }
    result.events.sort((a, b) => a.start - b.start || a.end - b.end);
    return result;
  }

  if (invalidFill)
    return finish(
      "blocked",
      batchEnd,
      fillingIssue(recipe, material, kg) ??
        "Choose a container from the output material for this filling recipe.",
      "mixer",
    );
  if (filling && outbound.capacity < 1)
    return finish(
      "blocked",
      batchEnd,
      outbound.name + " has no suitable slot for this load carrier.",
      "pickup",
    );
  if (
    (opt.vehicleSlots !== undefined &&
      (!Number.isInteger(opt.vehicleSlots) ||
        opt.vehicleSlots < 1 ||
        opt.vehicleSlots > 1_000_000)) ||
    !Number.isInteger(opt.slots) ||
    opt.slots < 1 ||
    opt.slots > 1_000_000 ||
    [opt.returnMinutes, opt.coldMinutes, opt.labWait].some(
      (n) => !Number.isFinite(n) || n < 0 || n > 1_000_000,
    ) ||
    (opt.packaging !== undefined && !validPackaging(opt.packaging)) ||
    !Number.isSafeInteger(containers) ||
    containers < 1 ||
    !Number.isFinite(limit) ||
    limit <= 0
  ) {
    return finish(
      "blocked",
      batchEnd,
      "Check capacity, times, containers and outtime.",
      "pickup",
    );
  }
  if (route.sample) {
    if (!route.lab || route.sample.people > mixer.crew) {
      return finish(
        "blocked",
        batchEnd,
        !route.lab
          ? "Missing destination lab."
          : "Sampling requires " +
              route.sample.people +
              " people. Staffing at " +
              mixer.name +
              " · " +
              mixer.crew +
              ".",
        "lab",
      );
    }
    result.labEnd = scheduleLab(route, opt, batchEnd, add);
  }
  const free = opt.slots - (outbound.place?.occupied ?? 0);
  if (free <= 0 || (!opt.split && required > free)) {
    return finish(
      "blocked",
      batchEnd,
      outbound.name +
        " has " +
        Math.max(0, free) +
        " free slots. The lot requires " +
        required +
        ". " +
        (free > 0
          ? "Allow partial pickup or increase capacity."
          : "Free up a slot first."),
      "pickup",
    );
  }
  if (required > freezer.capacity) {
    return finish(
      "blocked",
      batchEnd,
      freezer.name +
        " needs space for the whole lot. Additional slots required · " +
        (required - freezer.capacity),
      "freezer",
    );
  }
  const perTrip = Math.min(free, opt.vehicleSlots ?? free);
  if (!opt.split && perTrip < required) {
    return finish(
      "blocked",
      batchEnd,
      "The vehicle can carry only " +
        perTrip +
        " of " +
        required +
        " load units. Allow partial pickup or choose a larger vehicle.",
      "transport",
    );
  }
  const loads = Math.ceil(required / perTrip);
  if (!filling && loads > 100)
    return finish(
      "blocked",
      batchEnd,
      "The preview supports up to 100 pickup trips per batch. Check containers and free slots.",
      "pickup",
    );
  const release = route.unload
    ? add(
        "pickup",
        batchEnd,
        route.unload,
        "Prepare handoff",
        mixer.name + " → " + outbound.name,
      )
    : batchEnd;
  let filledAt = release;
  if (filling && recipe.filling && result.filled) {
    // Loads are filled and picked up in order. A slot can be reused at
    // departure, including while its previous load is still on the road.
    for (const [index, unit] of filling.loads.entries()) {
      const slotFree = result.filled[index - free]?.pickup ?? release;
      if (slotFree > filledAt)
        filledAt = add(
          "mixer",
          filledAt,
          slotFree - filledAt,
          "Pickup slots full",
          "Waiting for pickup space at " + outbound.name,
          "wait",
        );
      filledAt = add(
        "mixer",
        filledAt,
        unit.containers * recipe.filling.minutesPerContainer,
        "Fill load " + (index + 1) + " of " + required,
        unit.containers +
          " × " +
          filling.container +
          " · " +
          qty(unit.kg) +
          " kg · last container " +
          qty(unit.lastKg) +
          " kg",
      );
      if (recipe.filling.minutesPerSlot)
        filledAt = add(
          "mixer",
          filledAt,
          recipe.filling.minutesPerSlot,
          "Prepare load unit",
          "Load " + (index + 1) + " of " + required + " · " + outbound.name,
        );
      result.filled.push({
        kg: unit.kg,
        containers: unit.containers,
        ready: filledAt,
      });
      if (!opt.split) continue;
      // The first ready pallet calls the vehicle. Additional ready loads
      // can share the return pickup without delaying its departure.
      const last = departures.at(-1);
      if (last && last.at >= filledAt && last.units < perTrip) last.units++;
      else
        departures.push({
          at: last
            ? Math.max(filledAt, last.at + route.inbound + opt.returnMinutes)
            : filledAt,
          units: 1,
        });
      result.filled[index].pickup = departures.at(-1)!.at;
    }
  }
  if (!filling || !opt.split) {
    let at = filledAt;
    for (let left = required; left > 0; left -= perTrip) {
      departures.push({ at, units: Math.min(perTrip, left) });
      at += route.inbound + opt.returnMinutes;
    }
  }
  const depart = departures.at(-1)!.at;
  let arrival = release;
  const entries: number[] = [];
  let loaded = 0;
  for (const [i, { at, units: n }] of departures.entries()) {
    const detail =
      n +
      (opt.packaging?.kind === "drums"
        ? n === 1
          ? " pallet"
          : " pallets"
        : opt.packaging?.kind === "moulds"
          ? n === 1
            ? " crate"
            : " crates"
          : containersPerSlot(pack) > 1
            ? n === 1
              ? " slot"
              : " slots"
            : n === 1
              ? " container"
              : " containers") +
      " · " +
      outbound.name +
      " → " +
      freezer.name;
    add(
      "pickup",
      at,
      0,
      "Pickup " + (i + 1) + " of " + departures.length,
      detail,
    );
    arrival = add("transport", at, route.inbound, "Put away", detail);
    entries.push(arrival);
    if (result.filled)
      for (const unit of result.filled.slice(loaded, loaded + n)) {
        unit.pickup = at;
        unit.frozen = arrival;
      }
    loaded += n;
    if (i + 1 < departures.length && opt.returnMinutes)
      add(
        "transport",
        arrival,
        opt.returnMinutes,
        "Empty trip",
        "Return to " + outbound.name,
      );
  }
  result.lastPickup = depart;
  if (depart > filledAt)
    add(
      "mixer",
      filledAt,
      depart - filledAt,
      "Waiting for pickup",
      mixer.name + " needs the last pickup before it can continue.",
      "wait",
    );
  result.mixerFree = depart;
  for (const phase of filling?.cleaning ?? [])
    result.mixerFree = add(
      "mixer",
      result.mixerFree,
      Math.ceil(phase.minutes),
      phase.name,
      mixer.name + " · Routine cleaning after final pickup",
    );
  result.lastArrival = arrival;
  result.coldExit = arrival + opt.coldMinutes;
  if (entries[0] < arrival)
    add(
      "freezer",
      entries[0],
      arrival - entries[0],
      "Partial lot chilled",
      "Stored containers pause their outtime. The last container still determines the limit.",
      "cold",
    );
  add(
    "freezer",
    arrival,
    opt.coldMinutes,
    "Lot complete",
    packing.summary + " in " + freezer.name + " · Outtime paused.",
    "cold",
  );
  if (filling && result.labEnd !== undefined) {
    if (result.labEnd > result.coldExit) {
      result.labHold = result.labEnd - result.coldExit;
      result.coldExit = add(
        "freezer",
        result.coldExit,
        result.labHold,
        "Waiting for result",
        "Resin stays frozen until the lab releases the lot.",
        "cold",
      );
    }
    if (opt.verdict === "reject")
      return finish(
        "rejected",
        result.labEnd,
        "The lab test failed. The entire lot stays on hold.",
        "lab",
      );
  }
  if (required > thaw.capacity)
    return finish(
      "blocked",
      filling ? result.coldExit : arrival,
      thaw.name +
        " has " +
        thaw.capacity +
        " slots. The lot requires " +
        required +
        ".",
      "thaw",
    );
  let time = add(
    "transport",
    result.coldExit,
    route.outboundMinutes,
    "Retrieve",
    freezer.name + " → " + thaw.name + " · whole lot",
  );
  time = add(
    "thaw",
    time,
    material.thaw * 60,
    "Thaw",
    thaw.name + " · " + material.name,
  );
  if (material.warm)
    time = add(
      "thaw",
      time,
      material.warm * 60,
      "Preheat",
      "In addition to thawing time",
    );
  if (route.feed)
    time = add(
      "transport",
      time,
      route.feed,
      "Stage material",
      thaw.name + " → " + film.name,
    );
  result.ready = time;
  if (!filling) result.labHold = Math.max(0, (result.labEnd ?? 0) - time);
  if (!filling && result.labHold)
    time = add(
      "film",
      time,
      result.labHold,
      "Waiting for result",
      "The material is ready. Lab release is pending.",
      "wait",
    );
  if (opt.verdict === "reject" && result.labEnd !== undefined)
    return finish(
      "rejected",
      time,
      "The lab test failed. The entire lot stays on hold.",
      "lab",
    );
  result.filmStart = time;
  result.remainingAtStart = limit - exposureAt(result, time);
  for (const phase of route.filmRecipe.phases) {
    time = add(
      "film",
      time,
      phase.minutes,
      phase.name,
      film.name + " · " + route.filmStep.name,
    );
  }
  result.filmEnd = time;
  return finish(
    "complete",
    time,
    "First operation at " + film.name + " complete.",
    "film",
  );
}

function expiryMinute(r: BatchResult) {
  const at = r.batchEnd + r.limit;
  return r.lastArrival !== undefined &&
    r.coldExit !== undefined &&
    at >= r.lastArrival
    ? at + r.coldExit - r.lastArrival
    : at;
}

export function exposureAt(r: BatchResult, t: number) {
  // Cleaning on the mixer may outlast the first film run.
  t = Math.min(t, r.filmEnd ?? t);
  const pause =
    r.lastArrival !== undefined
      ? Math.max(0, Math.min(r.coldExit ?? r.end, t) - r.lastArrival)
      : 0;
  return Math.max(0, t - r.batchEnd - pause);
}
