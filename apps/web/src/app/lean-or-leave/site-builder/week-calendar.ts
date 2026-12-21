import {
  isMachine,
  type Asset,
  type Site,
  type Recipe,
  type Shift,
} from "./model";
import { staffing } from "./staffing";
import {
  WEEK,
  type WeekResult,
  type WeekEvent,
  type WeekOptions,
  type WeekLot,
} from "./week-model";

export const SAT22 = 5 * 1440 + 16 * 60;
export const SUN22 = SAT22 + 1440;
export const minutes = (n: number) => Math.max(0, Math.ceil(n));
type Call = () => void;
type Task = {
  lot: WeekLot;
  at: number;
  machine: Asset;
  recipe: Recipe;
  resin: string;
  priority: number;
  begin: Call;
  done: Call;
  itemId?: string;
  label: string;
};
type Active = Task & {
  left: number;
  setup: number;
  transition: string;
  started: boolean;
  processing: boolean;
};
type Deferred = { at: number; call: Call; last: boolean };
type Service = "lab" | "logistics";

export class WeekCalendar {
  now = 0;
  private timers: Deferred[] = [];
  private queued = new Map<string, Task[]>();
  private active = new Map<string, Active>();
  private previous = new Map<
    string,
    { resin: string; count: number; lotId: string }
  >();
  private workers: Site["people"];
  private available = new Map<string, number>();
  private services: { lot: WeekLot; tryStart: () => boolean; stop: Call }[] =
    [];
  private lastEvent = new Map<string, WeekEvent>();
  held = new Set<string>();
  constructor(
    site: Site,
    readonly options: WeekOptions,
    readonly result: WeekResult,
    private campaign: number,
  ) {
    this.workers = site.people.slice();
    const skills = site.assets.filter(isMachine).map((a) => a.id);
    for (const shift of ["Früh", "Spät", "Nacht"] as Shift[]) {
      for (let i = 0; i < options.crewBonus; i++) {
        const name = "Springer " + shift + " " + (i + 1);
        this.workers.push({ id: name, name, skills, shift });
      }
    }
  }
  at(at: number, call: Call, last = false) {
    if (at <= WEEK) this.timers.push({ at, call, last });
  }
  log(
    lot: WeekLot,
    assetId: string,
    kind: WeekEvent["kind"],
    label: string,
    start: number,
    end: number,
    extra: Partial<WeekEvent> = {},
  ) {
    if (start >= WEEK || start >= end) return;
    const event = {
      assetId,
      kind,
      lotId: lot.id,
      label,
      start,
      end: Math.min(WEEK, end),
      ...extra,
    };
    const key = JSON.stringify([
      assetId,
      lot.id,
      kind,
      label,
      extra.crew,
      extra.itemId,
      extra.resource,
    ]);
    const prev = this.lastEvent.get(key);
    if (prev && prev.end === start && extra.crew) {
      prev.end = event.end;
      return;
    }
    this.lastEvent.set(key, event);
    this.result.events.push(event);
  }
  weekend(t: number) {
    return t >= SAT22 && t < SUN22;
  }
  // FCFS reservations are made only when a request is actually ready.
  // A job that crosses the scheduled stop resumes at the next staffed minute.
  service(
    lot: WeekLot,
    kind: Service,
    asset: Asset,
    count: number,
    duration: number,
    label: string,
    done: Call,
    move?: { from: string; to: string; units: number; depart: Call },
    itemId?: string,
  ) {
    const open = kind === "lab" ? this.options.lab24 : this.options.logistics24;
    const pool = kind === "lab" ? "Labor " + asset.id : "Fahrzeug";
    const slots = Array.from({ length: count }, (_, i) => pool + " " + (i + 1));
    const queued = this.now;
    const wait = kind === "lab" ? "Prüfplatz belegt" : "Fahrzeug belegt";
    const stop = () => {
      const end = lot.end ?? this.now;
      if (!open && queued < SUN22 && end > SAT22) {
        this.log(lot, asset.id, "wait", wait, queued, Math.min(end, SAT22), {
          itemId,
        });
        this.log(
          lot,
          asset.id,
          "closed",
          (kind === "lab" ? "Labor" : "Logistik") + " im Wochenendstopp",
          Math.max(queued, SAT22),
          Math.min(end, SUN22),
          { itemId },
        );
        this.log(lot, asset.id, "wait", wait, Math.max(queued, SUN22), end, {
          itemId,
        });
      } else this.log(lot, asset.id, "wait", wait, queued, end, { itemId });
    };
    const tryStart = () => {
      if (!open && this.weekend(this.now)) return false;
      const resource = slots.find(
        (k) => (this.available.get(k) ?? 0) <= this.now,
      );
      if (!resource) return false;
      stop();
      let time = this.now;
      const extra = { resource, itemId };
      const start = time;
      const step = (n: number, back: boolean) => {
        const segment = (length: number) => {
          this.log(
            lot,
            asset.id,
            move ? "move" : "lab",
            back ? "Leerfahrt" : label,
            time,
            time + length,
            move
              ? {
                  ...extra,
                  from: back ? move.to : move.from,
                  to: back ? move.from : move.to,
                  units: back ? 0 : move.units,
                }
              : extra,
          );
          time += length;
        };
        if (!open && time <= SAT22 && time + n > SAT22) {
          const part = SAT22 - time;
          segment(part);
          n -= part;
          this.log(
            lot,
            asset.id,
            "closed",
            "Wochenendstopp · " + pool,
            time,
            SUN22,
            { itemId },
          );
          time = SUN22;
        }
        segment(n);
      };
      step(minutes(duration), false);
      const arrival = time;
      if (move) step(minutes(this.options.returnMinutes), true);
      this.available.set(resource, time);
      if (move)
        this.at(start, () => {
          if (lot.status === "open") move.depart();
        });
      this.at(arrival, () => {
        if (lot.status === "open") done();
      });
      if (time !== arrival) this.at(time, () => {});
      return true;
    };
    this.services.push({ lot, tryStart, stop });
  }
  enqueue(task: Omit<Task, "at">) {
    const q = this.queued.get(task.machine.id) ?? [];
    q.push({ ...task, at: this.now });
    this.queued.set(task.machine.id, q);
  }
  private choose(id: string, queue: Task[]) {
    const prior = this.previous.get(id);
    queue.sort((a, b) => a.priority - b.priority || a.at - b.at);
    if (!prior || queue[0].machine.kind !== "mixer") return queue[0];
    const same = prior.count < this.campaign;
    return (
      queue.find(
        (t) =>
          t.priority === queue[0].priority &&
          (t.resin === prior.resin) === same,
      ) ?? queue[0]
    );
  }
  private dispatch() {
    for (const [id, q] of this.queued) {
      if (!q.length || this.active.has(id) || this.held.has(id)) continue;
      const task = this.choose(id, q);
      q.splice(q.indexOf(task), 1);
      const { machine, recipe, lot, resin } = task;
      this.log(
        lot,
        id,
        "wait",
        machine.name + " belegt · " + task.label,
        task.at,
        this.now,
        { itemId: task.itemId },
      );
      const prior = this.previous.get(id);
      const change = prior && prior.lotId !== lot.id;
      const rule = change
        ? machine.changeovers?.find(
            (x) =>
              x.from === prior.resin &&
              x.to === resin &&
              x.people === machine.crew,
          )
        : undefined;
      const setup = rule ? minutes(rule.cleaning + rule.setup) : 0;
      if (change && !rule) {
        const note =
          machine.name +
          " · " +
          prior.resin +
          " → " +
          resin +
          " ohne Matrixwert für " +
          machine.crew +
          " Personen. Nur Rezeptzeiten berücksichtigt.";
        if (!this.result.issues.includes(note)) this.result.issues.push(note);
      }
      this.active.set(id, {
        ...task,
        left: Math.max(
          1,
          minutes(
            (recipe.phases.reduce((v, p) => v + p.minutes, 0) *
              (this.options.fasterAsset === id ? 90 : 100)) /
              100,
          ),
        ),
        setup,
        started: false,
        processing: false,
        transition: rule ? rule.from + " → " + rule.to : "",
      });
    }
  }
  private advance() {
    const shift = (["Früh", "Spät", "Nacht"] as Shift[])[
      Math.floor(this.now / 480) % 3
    ];
    const working: Asset[] = [];
    const paused = new Map<string, "staff" | "closed">();
    for (const [id, t] of this.active) {
      if (
        t.machine.kind !== "mixer" &&
        !this.options.production24 &&
        this.weekend(this.now)
      ) {
        paused.set(id, "closed");
        continue;
      }
      working.push(t.machine);
      const fit = staffing(working, this.workers, shift);
      if (fit.filled < fit.required) {
        working.pop();
        paused.set(id, "staff");
      }
    }
    const { assigned } = staffing(working, this.workers, shift);
    let until = Math.min(WEEK, (Math.floor(this.now / 480) + 1) * 480);
    for (const e of this.timers) until = Math.min(until, e.at);
    for (const [id, t] of this.active) {
      if (paused.has(id)) continue;
      if (!t.started) {
        t.started = true;
        const prior = this.previous.get(id);
        this.previous.set(id, {
          resin: t.resin,
          lotId: t.lot.id,
          count: prior?.resin === t.resin ? prior.count + 1 : 1,
        });
        if (t.machine.kind === "mixer") t.lot.start = this.now;
      }
      if (!t.setup && !t.processing) {
        t.processing = true;
        t.begin();
      }
      until = Math.min(until, this.now + (t.setup || t.left));
    }
    for (const e of this.timers) until = Math.min(until, e.at);
    for (const [id, t] of this.active) {
      const reason = paused.get(id);
      if (reason) {
        this.log(
          t.lot,
          id,
          reason,
          reason === "staff"
            ? "Qualifikation fehlt · " + shift
            : "Wochenendstopp",
          this.now,
          until,
          { crew: [], itemId: t.itemId },
        );
        continue;
      }
      const change = t.setup > 0;
      this.log(
        t.lot,
        id,
        change ? "setup" : "work",
        change ? "Loswechsel " + t.transition : t.label,
        this.now,
        until,
        {
          crew: assigned.get(id)!.map((person) => person.id),
          itemId: t.itemId,
        },
      );
      if (change) {
        t.setup -= until - this.now;
        this.result.setup += until - this.now;
      } else t.left -= until - this.now;
    }
    this.now = until;
  }
  run() {
    for (;;) {
      for (const [id, t] of this.active) {
        if (!t.left) {
          this.active.delete(id);
          if (t.lot.status === "open") t.done();
        }
      }
      // Finishes and releases precede expiry and new processing at a tie.
      for (;;) {
        let index = this.timers.findIndex((t) => t.at === this.now && !t.last);
        if (index < 0) index = this.timers.findIndex((t) => t.at === this.now);
        if (index < 0) break;
        this.timers.splice(index, 1)[0].call();
      }
      for (const [id, t] of this.active)
        if (t.lot.status !== "open") this.active.delete(id);
      for (const [id, q] of this.queued) {
        if (q.length)
          this.queued.set(
            id,
            q.filter((t) => t.lot.status === "open"),
          );
      }
      for (let i = 0; i < this.services.length;) {
        const entry = this.services[i];
        if (entry.lot.status !== "open" || this.now === WEEK) entry.stop();
        else if (!entry.tryStart()) {
          i++;
          continue;
        }
        this.services.splice(i, 1);
      }
      if (this.now === WEEK) break;
      if (this.timers.some((t) => t.at === this.now)) continue;
      this.dispatch();
      this.advance();
    }
    for (const [id, q] of this.queued)
      for (const t of q)
        this.log(
          t.lot,
          id,
          "wait",
          t.machine.name + " belegt · " + t.label,
          t.at,
          WEEK,
          { itemId: t.itemId },
        );
  }
}
