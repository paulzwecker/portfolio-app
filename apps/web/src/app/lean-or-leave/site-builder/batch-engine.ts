import { mixingProgram, mixDescription } from "./mixing-sequence";
import { containersPerSlot } from "./material-policy";
import type { BatchRoute } from "./batch-routes";
import { packBatch, validPackaging } from "./packaging";
import type { Packaging } from "./model";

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
  const packing = packBatch(
    kg,
    material.quantity,
    opt.packaging,
    containersPerSlot(material),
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
  const procedure =
    mixingProgram(route.mixRecipe)?.map(({ phase, mix }) => ({
      ...phase,
      name: mix ? mixDescription(route.mixRecipe, mix) : phase.name,
    })) ?? route.mixRecipe.phases;
  for (const phase of procedure) {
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
    trips: 0,
    usedKg: 0,
    remainingKg: kg,
    pickupWait: 0,
    labHold: 0,
    status: "blocked",
    reason: "",
  };
  const departures: number[] = [];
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
      result.events = events
        .filter(
          (e) => e.start < first.at || (e.end === first.at && e.lane === "lab"),
        )
        .map((e) =>
          e.end <= first.at
            ? e
            : {
                ...e,
                end: first.at,
                detail: e.detail + " · ended early",
              },
        );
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
        "lastArrival",
        "coldExit",
        "ready",
      ] as const) {
        if ((result[field] ?? 0) > first.at) delete result[field];
      }
      if (result.mixerFree === first.at) delete result.mixerFree;
      if (result.filmStart === first.at) delete result.filmStart;
      if (result.filmStart === undefined) delete result.remainingAtStart;
      result.pickupWait = Math.min(
        result.pickupWait,
        Math.max(0, first.at - batchEnd - route.unload),
      );
      result.labHold =
        result.ready === undefined
          ? 0
          : Math.min(result.labHold, first.at - result.ready);
    }
    result.trips = departures.filter(
      (t) => t < first.at || first.status === "complete",
    ).length;
    if (result.filmStart !== undefined) {
      result.usedKg = demand;
      result.remainingKg = kg - demand;
    }
    result.events.sort((a, b) => a.start - b.start || a.end - b.end);
    return result;
  }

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
  if (loads > 100)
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
  let depart = release,
    arrival = release;
  const entries: number[] = [];
  for (let i = 0; i < loads; i++) {
    const n = Math.min(perTrip, required - i * perTrip);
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
          : containersPerSlot(material) > 1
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
    departures.push(depart);
    add("pickup", depart, 0, "Pickup " + (i + 1) + " of " + loads, detail);
    arrival = add("transport", depart, route.inbound, "Put away", detail);
    entries.push(arrival);
    if (i + 1 < loads) {
      depart = opt.returnMinutes
        ? add(
            "transport",
            arrival,
            opt.returnMinutes,
            "Empty trip",
            "Return to " + outbound.name,
          )
        : arrival;
    }
  }
  result.mixerFree = depart;
  result.pickupWait = depart - release;
  if (depart > release)
    add(
      "mixer",
      release,
      depart - release,
      "Waiting for pickup",
      mixer.name + " remains occupied until the last departure.",
      "wait",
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
  if (required > thaw.capacity)
    return finish(
      "blocked",
      arrival,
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
  result.labHold = Math.max(0, (result.labEnd ?? 0) - time);
  if (result.labHold)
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
  const pause =
    r.lastArrival !== undefined
      ? Math.max(0, Math.min(r.coldExit ?? r.end, t) - r.lastArrival)
      : 0;
  return Math.max(0, t - r.batchEnd - pause);
}
