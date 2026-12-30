import { canStaff } from "./staffing";
import type { Asset, Person, Shift, Site } from "./model";
import { dutyWindow, nextDutyChange } from "./shift-model";
import { shiftMinutes, type BreakMode, type ShiftPolicy } from "./shift-policy";

export type ShiftEvent = {
  kind: "regular" | "flexible" | "walk" | "handover" | "conflict";
  personId: string;
  start: number;
  end: number;
  from?: string;
  station?: string;
  lotId?: string;
  reason?: string;
};
export type ShiftReport = {
  mode: BreakMode;
  required: number;
  taken: number;
  breakMinutes: number;
  walkMinutes: number;
  handoverMinutes: number;
  reliefs: number;
  conflicts: number;
  events: ShiftEvent[];
};
const shifts: Shift[] = ["Früh", "Spät", "Nacht"];
const shiftStart = (now: number) =>
  Math.floor(now / shiftMinutes) * shiftMinutes;
type Pause = {
  kind: "regular" | "flexible";
  start: number;
  end: number;
  earliest: number;
  pending: boolean;
};
type Booking = {
  station: string;
  lotId: string;
  until: number;
  handover: boolean;
};
export type ShiftAssignment = {
  workedAt?: number;
  crew?: string[];
  waiting?: string[];
  held?: boolean;
  reason?: string;
};

// Independent draws by roster position. No effect on quality or outage seeds,
// and coding the roster on export never changes a person's break.
function draw(seed: number, shift: number, index: number, second: boolean) {
  let x =
    seed ^
    Math.imul(shift + 1, 0x9e3779b1) ^
    Math.imul(index + 1, 0x85ebca6b) ^
    (second ? 0x27d4eb2d : 0);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export class ShiftCalendar {
  readonly report: ShiftReport;
  private groups: Person[][];
  private start = -1;
  private boundary = -Infinity;
  private duties = new Map<string, { start: number; end: number }>();
  private pauses = new Map<string, Pause[]>();
  private pinned = new Map<number, Set<string>>();
  private locations = new Map<string, string>();
  private movements = new Map<string, Booking>();
  private lastBusy = new Set<string>();
  private reported = new Set<string>();
  private unresolved = new Map<
    object,
    { station: string; at: number; lotId: string; reason: string }
  >();
  next = Infinity;
  constructor(
    readonly policy: ShiftPolicy,
    private people: Person[],
    private end: number,
    private attendance?: (at: number) => Person[],
    private site?: Site,
  ) {
    if (!people.some((p) => p.rotation)) this.site = undefined;
    this.groups = shifts.map((s) => people.filter((p) => p.shift === s));
    this.report = {
      mode: policy.mode,
      required: 0,
      taken: 0,
      breakMinutes: 0,
      walkMinutes: 0,
      handoverMinutes: 0,
      reliefs: 0,
      conflicts: 0,
      events: [],
    };
  }
  private roster(at: number) {
    const site = this.site;
    return site
      ? this.people.filter((p) => dutyWindow(site, p, at)?.start === at)
      : this.groups[(at / shiftMinutes) % 3];
  }
  private breaks(at: number, index: number, pin: boolean, size: number) {
    const { policy } = this;
    return (["regular", "flexible"] as const).map((kind) => {
      const { earliest, latest, duration } = policy[kind];
      const width = latest - earliest;
      const pending = policy.mode === "adaptive" && !pin;
      const offset =
        policy.mode === "staggered"
          ? Math.round((width * index) / Math.max(1, size - 1))
          : policy.mode === "random"
            ? Math.floor(
                (width + 1) *
                  draw(
                    policy.seed,
                    at / shiftMinutes,
                    index,
                    kind === "flexible",
                  ),
              )
            : pending
              ? width
              : 0;
      const start = at + earliest + offset;
      return {
        kind,
        earliest: at + earliest,
        start,
        end: start + duration,
        pending,
      };
    });
  }
  // Stock rework reserves whole shifts ahead of time. Its roster must use
  // the exact intervals already subtracted from the rewinder's calendar.
  windows(id: string, at: number) {
    const person = this.people.find((p) => p.id === id);
    const start =
      this.site && person
        ? (dutyWindow(this.site, person, at)?.start ?? at)
        : at;
    const cohort = this.roster(start);
    const index = cohort.findIndex((p) => p.id === id);
    if (index < 0) return [];
    const ids = this.pinned.get(start) ?? new Set<string>();
    ids.add(id);
    this.pinned.set(start, ids);
    return this.breaks(start, index, true, cohort.length)
      .filter((p) => p.end > at && p.start < at + shiftMinutes)
      .map((p) => ({
        start: Math.max(at, p.start),
        end: Math.min(at + shiftMinutes, p.end),
      }));
  }
  tick(now: number, continuing: Set<string>) {
    if (now >= this.boundary) {
      const site = this.site;
      const at = shiftStart(now);
      this.start = site ? now : at;
      this.boundary = site ? nextDutyChange(site, now) : at + shiftMinutes;
      // Changing one team must not erase a continuing worker's breaks,
      // walking time or current location on another shift pattern.
      for (const [id, duty] of this.duties) {
        if (duty.end > now) continue;
        this.duties.delete(id);
        this.pauses.delete(id);
        this.movements.delete(id);
        this.locations.delete(id);
        this.lastBusy.delete(id);
      }
      const present =
        this.attendance && new Set(this.attendance(now).map((p) => p.id));
      const cohorts = new Map<number, Person[]>();
      for (const person of site ? this.people : this.roster(at)) {
        const { id } = person;
        if (this.duties.has(id) || (present && !present.has(id))) continue;
        const duty = site
          ? dutyWindow(site, person, now)
          : { start: at, end: at + shiftMinutes };
        if (!duty) continue;
        const { start, end } = duty;
        this.duties.set(id, duty);
        // Keep nominal roster positions stable when colleagues are absent.
        const group = cohorts.get(start) ?? this.roster(start);
        cohorts.set(start, group);
        const slots = this.breaks(
          start,
          group.findIndex((p) => p.id === id),
          this.pinned.get(start)?.has(id) ?? false,
          group.length,
        ).filter((slot) => slot.end <= end && slot.end > now);
        for (const slot of slots) slot.start = Math.max(now, slot.start);
        this.pauses.set(id, slots);
        this.report.required += slots.filter((p) => p.start < this.end).length;
      }
    }
    this.next = this.boundary;
    for (const [id, slots] of this.pauses) {
      const moving = this.movements.get(id)?.until ?? 0;
      if (moving > now) this.next = Math.min(this.next, moving);
      for (const slot of slots) {
        if (slot.end <= now) continue;
        if (slot.pending) {
          if (slot.earliest > now)
            this.next = Math.min(this.next, slot.earliest);
          else if (
            now === slot.start ||
            (!continuing.has(id) && !this.lastBusy.has(id) && moving <= now)
          ) {
            slot.pending = false;
            slot.end -= slot.start - now;
            slot.start = now;
          }
        }
        if (slot.start === now) {
          const end = Math.min(slot.end, this.end);
          if (end === slot.end) this.report.taken++;
          this.report.breakMinutes += end - now;
          this.report.events.push({
            kind: slot.kind,
            personId: id,
            start: now,
            end,
            station: this.locations.get(id),
          });
        }
        this.next = Math.min(
          this.next,
          slot.start > now ? slot.start : slot.end,
        );
      }
    }
    this.lastBusy.clear();
  }
  busy(ids: string[]) {
    for (const id of ids) this.lastBusy.add(id);
  }
  onBreak(id: string, now: number) {
    return (
      this.pauses.get(id)?.some((p) => p.start <= now && now < p.end) ?? false
    );
  }
  available(id: string, now: number) {
    return (
      !this.onBreak(id, now) && (this.movements.get(id)?.until ?? 0) <= now
    );
  }
  private limit(id: string, now: number) {
    let limit = this.duties.get(id)?.end ?? this.boundary;
    for (const p of this.pauses.get(id) ?? [])
      if (p.start > now) limit = Math.min(limit, p.start);
    return limit;
  }
  arrive(ids: string[], station: string) {
    if (station) for (const id of ids) this.locations.set(id, station);
  }
  conflict(station: string, now: number, lotId: string, reason: string) {
    const key = JSON.stringify([station, lotId, reason]);
    if (this.reported.has(key)) return;
    this.reported.add(key);
    this.report.conflicts++;
    this.report.events.push({
      kind: "conflict",
      station,
      start: now,
      end: now,
      lotId,
      reason,
      personId: "",
    });
  }
  private cost(
    id: string,
    station: string,
    lotId: string,
    previous?: string[],
  ) {
    const from = this.locations.get(id);
    const walk =
      from && station && station !== from ? this.policy.walkMinutes : 0;
    const booking = this.movements.get(id);
    const covered =
      booking?.lotId === lotId &&
      booking.station === station &&
      booking.handover;
    const relief = !!previous?.length && !previous.includes(id) && !covered;
    return {
      from,
      walk,
      relief,
      brief: relief ? this.policy.handoverMinutes : 0,
    };
  }
  // A replacement operator reads the station handover after walking there.
  // Both intervals occupy that person and neither earns production minutes.
  prepare(
    ids: string[],
    station: string,
    now: number,
    lotId: string,
    previous?: string[],
  ) {
    if (ids.some((id) => !this.available(id, now))) return false;
    const costs = ids.map((id) => this.cost(id, station, lotId, previous));
    if (
      costs.some(
        ({ walk, brief }, i) => now + walk + brief >= this.limit(ids[i], now),
      )
    )
      return false;
    let ready = true;
    const outgoing = previous?.filter((p) => !ids.includes(p)) ?? [];
    for (const [i, id] of ids.entries()) {
      const { from, walk, relief, brief } = costs[i];
      const start = now + walk;
      const until = start + brief;
      if (until > now) {
        this.next = Math.min(this.next, until);
        ready = false;
      }
      if (walk) {
        const end = Math.min(this.end, start);
        this.report.events.push({
          kind: "walk",
          personId: id,
          station,
          lotId,
          from,
          start: now,
          end,
        });
        this.report.walkMinutes += end - now;
      }
      const replaced = previous?.includes(id) ? undefined : outgoing.shift();
      if (relief && start < this.end) {
        this.report.reliefs++;
        const end = Math.min(this.end, until);
        this.report.handoverMinutes += end - start;
        this.report.events.push({
          kind: "handover",
          personId: id,
          station,
          lotId,
          start,
          end,
          from: replaced,
        });
      }
      if (station) this.locations.set(id, station);
      const old = this.movements.get(id);
      this.movements.set(id, {
        station,
        lotId,
        until,
        handover:
          relief ||
          !!(
            old?.handover &&
            old.station === station &&
            old.lotId === lotId &&
            previous?.length &&
            !previous.includes(id)
          ),
      });
    }
    return ready;
  }

  // Keep the existing crew whenever possible. A non-interruptible phase may
  // start only with a full crew that can cover it until completion.
  assign(
    job: ShiftAssignment,
    people: Person[],
    machine: Asset,
    count: number,
    now: number,
    lotId: string,
    continuous = 0,
    stop = Infinity,
  ): Person[] | undefined {
    job.reason = undefined;
    const station = machine.id;
    const previous = job.crew;
    const wait = (reason: string) => {
      job.reason = reason;
      return undefined;
    };
    if (
      job.waiting?.some(
        (id) => !this.available(id, now) && !this.onBreak(id, now),
      )
    )
      return wait("Walking or taking over");
    const locked =
      !this.policy.relief &&
      job.workedAt !== undefined &&
      previous?.every(
        (id) => (this.duties.get(id)?.start ?? Infinity) <= job.workedAt!,
      );
    const preferred = job.waiting ?? previous;
    const duration = Math.max(continuous, 1);
    const fits: {
      person: Person;
      priority: number;
      ready: number;
      latest: number;
    }[] = [];
    for (const person of people) {
      const id = person.id;
      if (
        (locked && !previous?.includes(id)) ||
        !canStaff(person, station) ||
        !this.available(id, now)
      )
        continue;
      const { walk, brief } = this.cost(id, station, lotId, previous);
      const ready = now + walk + brief;
      const latest = Math.min(this.limit(id, now), stop) - duration;
      if (ready > latest) continue;
      const priority = preferred?.includes(id)
        ? 0
        : person.assignment
          ? 1
          : walk
            ? 3
            : 2;
      fits.push({ person, priority, ready, latest });
    }
    fits.sort((a, b) => a.priority - b.priority);
    // A fast arrival can be due on break before a colleague arrives. Try
    // the other qualified combinations at each distinct arrival time.
    let team = fits.slice(0, count);
    const arrival = Math.max(now, ...team.map((p) => p.ready));
    if (team.some((p) => p.latest < arrival)) {
      for (const at of new Set(fits.map((p) => p.ready))) {
        team = fits
          .filter((p) => p.ready <= at && at <= p.latest)
          .slice(0, count);
        if (team.length === count) break;
      }
    }
    if (team.length < count) {
      if (
        !(this.site ? [this.people] : this.groups).some(
          (group) => group.filter((p) => canStaff(p, station)).length >= count,
        )
      ) {
        const reason = "No shift has enough qualified staff";
        this.conflict(station, now, lotId, reason);
        return wait(reason);
      }
      if (continuous) {
        const reason = "No uninterrupted crew window";
        if (!this.unresolved.has(job))
          this.unresolved.set(job, { station, lotId, at: now, reason });
        if (job.held)
          this.conflict(station, now, lotId, "Continuous phase lost coverage");
        return wait(reason);
      }
      return wait(
        previous?.some((id) => this.onBreak(id, now))
          ? "Crew on break"
          : "Waiting for qualified crew",
      );
    }
    const selected = team.map((p) => p.person);
    const ids = selected.map((p) => p.id);
    if (!this.prepare(ids, station, now, lotId, previous)) {
      job.waiting = ids;
      return wait("Walking or taking over");
    }
    this.unresolved.delete(job);
    job.waiting = undefined;
    for (const id of ids) this.movements.delete(id);
    job.crew = ids;
    job.workedAt = this.start;
    job.held = continuous > 0;
    return selected;
  }
  finish() {
    for (const { station, lotId, at, reason } of this.unresolved.values())
      this.conflict(station, at, lotId, reason + " before cutoff");
    this.report.events.sort((a, b) => a.start - b.start);
  }
}
