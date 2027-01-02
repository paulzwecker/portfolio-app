import { nominalSignoff, compareJobs } from "./nominal-mixer";
import type { ProductionPlanner, Site } from "./model";
import type { WeekCalendar } from "./week-calendar";
import { WEEK, type WeekLot, type WeekOrder } from "./week-model";

export type PlanningDecision = {
  at: number;
  reason: string;
  finished?: number;
  action?: string;
  assetId?: string;
  lotId?: string;
  from?: number;
  to?: number;
};
export type PlanningSlot = {
  lotId: string;
  assetId: string;
  at: number;
  manual: boolean;
  revision?: number;
  readyAt?: number;
  releasedAt?: number;
};
export type PlanningLog = {
  scheduled?: number;
  signedAt?: number;
  decisions: PlanningDecision[];
  slots: PlanningSlot[];
};
// A vehicle delay alone does not interrupt work on the vessel.
const mixerRunning = ({ lot, slot }: Ticket) =>
  slot.releasedAt === undefined &&
  lot.status === "open" &&
  lot.start !== undefined &&
  (lot.filling
    ? lot.mixerFree === undefined && !lot.filling.waiting
    : lot.batchEnd === undefined);
type Call = () => void;
type Ticket = {
  slot: PlanningSlot;
  cadence: number;
  duration: number;
  fits: (until: number) => boolean;
  lot: WeekLot;
  order: WeekOrder;
  // Only prepared work can use a vacant mixer. Work in progress and an
  // order merely forecast to be ready are deliberately not interchangeable.
  submit?: (at: number) => void;
  dispatched?: boolean;
  filled?: boolean;
};
type Mixer = {
  queue: Ticket[];
  pins: Ticket[];
  review?: PlanningDecision;
  stopped?: { batch: Ticket; at: number };
};
const target = (t: Ticket) => t.slot.revision ?? t.slot.at;
const pending = (t: Ticket) =>
  t.slot.releasedAt === undefined &&
  !t.dispatched &&
  t.lot.status === "open" &&
  t.lot.start === undefined;

// One plan for the whole horizon. Only callbacks on the plant clock reveal
// actual arrivals, test failures and machine availability to this process.
export class PlannerRuntime {
  readonly report: PlanningLog;
  private tickets = new Map<string, Ticket>();
  private machines = new Map<string, Mixer>();
  private subscribers: Call[] = [];
  private serial = 0;
  constructor(
    private cal: WeekCalendar,
    private policy: ProductionPlanner,
    site: Site,
  ) {
    this.report = cal.result.planning = {
      scheduled: nominalSignoff(site),
      decisions: [],
      slots: [],
    };
  }

  afterSignoff = (call: Call) => {
    if (this.report.signedAt === undefined) this.subscribers.push(call);
    else call();
  };

  register(
    lot: WeekLot,
    order: WeekOrder,
    assetId: string,
    batch: number,
    fits: (until: number) => boolean,
    frozen: boolean,
  ) {
    const b = order.bookings?.find(
      (v) => v.batch === batch && v.step === "mix",
    );
    const slot: PlanningSlot = {
      lotId: lot.id,
      assetId,
      at: b ? order.release - (order.release % WEEK) + b.at : order.release,
      manual: frozen || !b?.derived,
    };
    const ticket: Ticket = {
      lot,
      order,
      slot,
      cadence: b?.cadence ?? 0,
      duration: b?.duration ?? 0,
      fits,
    };
    this.tickets.set(lot.id, ticket);
    this.report.slots.push(slot);
    let mixer = this.machines.get(assetId);
    if (!mixer) {
      mixer = { queue: [], pins: [] };
      this.machines.set(assetId, mixer);
    }
    mixer.queue.push(ticket);
    if (slot.manual) mixer.pins.push(ticket);
    lot.reason = "Waiting for production planning";
  }

  start() {
    const { cal, report, policy } = this;
    for (const mixer of this.machines.values()) {
      mixer.pins.sort((a, b) => a.slot.at - b.slot.at);
      mixer.queue.sort((a, b) => a.slot.at - b.slot.at);
    }
    if (!this.tickets.size) {
      report.signedAt = 0;
      this.publish();
      return;
    }
    cal.at(0, () => {
      const decision: PlanningDecision = {
        at: 0,
        reason: "Create production plan",
      };
      report.decisions.push(decision);
      cal.processes!.plan(
        "Production plan",
        policy.minutes,
        false,
        (approved) => {
          decision.finished = cal.now;
          decision.action = approved
            ? "Release approved · keep individual order windows"
            : "Plan not released";
          if (!approved) return;
          report.signedAt = cal.now;
          this.publish();
          for (const t of this.tickets.values()) {
            if (t.lot.reason === "Waiting for production planning")
              t.lot.reason = "Waiting for order release";
            this.wake(t);
          }
        },
      );
    });
  }

  private publish() {
    const waiting = this.subscribers;
    this.subscribers = [];
    for (const call of waiting) call();
  }

  // The target stays in the original plan. Film supply can now start on
  // this lot without occupying a mixer or establishing a new mixer cadence.
  skipMix(lot: WeekLot) {
    const ticket = this.tickets.get(lot.id);
    if (!ticket || ticket.dispatched || ticket.slot.releasedAt !== undefined)
      return;
    const { slot } = ticket;
    slot.releasedAt = this.cal.now;
    const reason = "Returned film covers the batch";
    this.report.decisions.push({
      at: this.cal.now,
      finished: this.cal.now,
      lotId: lot.id,
      assetId: slot.assetId,
      reason,
      action: "Release mixer slot",
    });
    this.evaluate(slot.assetId, reason);
  }

  private wake(t: Ticket) {
    const at = Math.max(this.cal.now, target(t), t.order.release);
    this.cal.at(
      at,
      () => {
        if (t.dispatched || target(t) > this.cal.now) return;
        if (t.slot.releasedAt !== undefined)
          return this.evaluate(t.slot.assetId, "Released mixer slot");
        if (t.submit && pending(t)) this.send(t);
        else
          this.observe(
            t.slot.assetId,
            t.lot.id +
              (t.lot.status === "open"
                ? " · Mixer slot reached before preparation finished"
                : " · Mixer slot vacant after hold"),
            t.lot.id,
          );
      },
      true,
    );
  }

  private send(t: Ticket) {
    if (
      !pending(t) ||
      !t.submit ||
      t.order.release > this.cal.now ||
      target(t) > this.cal.now
    )
      return;
    t.dispatched = true;
    const { readyAt, assetId } = t.slot;
    if (readyAt !== undefined && readyAt < this.cal.now)
      this.cal.log(
        t.lot,
        assetId,
        "wait",
        "Scheduled mixer start",
        readyAt,
        this.cal.now,
        { plannedAt: t.slot.at },
      );
    t.submit(target(t));
  }

  ready(lot: WeekLot, submit: (at: number) => void) {
    const t = this.tickets.get(lot.id);
    if (!t || !pending(t)) return;
    t.slot.readyAt = this.cal.now;
    t.submit = submit;
    if (target(t) <= this.cal.now) this.send(t);
    else {
      lot.reason = "Ready · waiting for scheduled mixer start";
      this.evaluate(t.slot.assetId, lot.id + " · Alternative batch ready");
    }
  }

  // Log information only when it becomes available. The caller never passes
  // the delayed date, future repair duration or sampled inspection outcome.
  incident(operations: string[], reason: string) {
    const seen = new Set<string>();
    for (const operation of operations) {
      if (!operation.endsWith("-mix")) continue;
      const t = this.tickets.get(operation.slice(0, -4));
      if (
        !t ||
        t.dispatched ||
        t.slot.releasedAt !== undefined ||
        seen.has(t.slot.assetId)
      )
        continue;
      seen.add(t.slot.assetId);
      this.observe(t.slot.assetId, reason, t.lot.id);
    }
  }

  machine(assetId: string, down: boolean) {
    const mixer = this.machines.get(assetId);
    if (!mixer) return;
    this.observe(
      assetId,
      down ? "Technical stop reported" : "Mixer restart confirmed",
    );
    if (this.policy.recovery !== "review" || this.report.signedAt === undefined)
      return;
    if (down) {
      const batch = mixer.queue.find(mixerRunning);
      if (batch) mixer.stopped = { batch, at: this.cal.now };
      return;
    }
    const stop = mixer.stopped;
    mixer.stopped = undefined;
    if (!stop || mixer.review) return;
    // At restart only the elapsed interruption is known. Carry lost time
    // through successive automatic bookings until slack or a pin absorbs it.
    // Never inspect the sampled time remaining on the active job.
    const batch = stop.batch;
    const projectedEnd =
      batch.lot.start! + batch.duration + (this.cal.now - stop.at);
    const affected = () => {
      if (!mixerRunning(batch)) return [];
      const moves: { ticket: Ticket; to: number }[] = [];
      let until = projectedEnd;
      for (const ticket of mixer.queue) {
        if (!pending(ticket) || target(ticket) <= this.cal.now) continue;
        if (ticket.slot.manual || target(ticket) >= until) break;
        const next = until + ticket.duration;
        if (
          mixer.pins.some(
            (p) => pending(p) && target(p) > this.cal.now && target(p) < next,
          )
        )
          break;
        moves.push({ ticket, to: until });
        until = next;
      }
      return moves;
    };
    if (!affected().length) return;
    const decision: PlanningDecision = {
      at: this.cal.now,
      assetId,
      reason: "Review after mixer restart",
    };
    mixer.review = decision;
    this.report.decisions.push(decision);
    this.cal.processes!.plan(
      "Plan review " + ++this.serial,
      this.policy.reviewMinutes,
      true,
      (approved) => {
        mixer.review = undefined;
        decision.finished = this.cal.now;
        const moves = approved ? affected() : [];
        decision.action = moves.length
          ? "Adjust following mixer bookings"
          : "Keep bookings · no remaining conflict";
        for (const { ticket, to } of moves) {
          this.report.decisions.push({
            at: this.cal.now,
            finished: this.cal.now,
            assetId,
            reason: "Confirmed mixer downtime",
            action: "Postpone following batch",
            lotId: ticket.lot.id,
            from: target(ticket),
            to,
          });
          ticket.slot.revision = to;
          this.wake(ticket);
        }
      },
    );
  }

  private observe(assetId: string, reason: string, lotId?: string) {
    const at = this.cal.now;
    if (at < 0 || at >= this.cal.end) return;
    const action =
      this.report.signedAt === undefined
        ? "Await plan sign-off"
        : this.policy.recovery === "fixed"
          ? "Keep original bookings"
          : this.cal.technicalStop(assetId)
            ? "Wait for confirmed restart"
            : "Check released work at the mixer";
    this.report.decisions.push({
      at,
      finished: at,
      reason,
      action,
      assetId,
      lotId,
    });
    this.evaluate(assetId, reason);
  }

  private candidate(mixer: Mixer) {
    const now = this.cal.now;
    // A released job already waiting on this station has precedence. A
    // manual appointment is never moved, or deliberately overrun to fill a gap.
    const opening = mixer.queue.find(
      (t) =>
        !t.filled &&
        !t.dispatched &&
        !t.submit &&
        (t.slot.releasedAt !== undefined || target(t) <= now),
    );
    if (!opening) return;
    const pin = mixer.pins.find((t) => pending(t) && target(t) > now);
    const options = mixer.queue.filter(
      (t) =>
        pending(t) &&
        t.submit &&
        !t.slot.manual &&
        t.order.release <= now &&
        target(t) > now &&
        t.duration > 0 &&
        t.fits(pin ? target(pin) : Infinity) &&
        (!t.cadence ||
          !mixer.queue.some(
            (other) =>
              other.slot.releasedAt === undefined &&
              other.order.id !== t.order.id &&
              ((other.lot.start !== undefined &&
                other.lot.start + t.cadence > now) ||
                (other.slot.manual &&
                  pending(other) &&
                  target(other) > now &&
                  target(other) < now + t.cadence)),
          )),
    );
    const next = options.sort(
      (a, b) =>
        compareJobs(this.policy.sequence, a.order, b.order) ||
        target(a) - target(b),
    )[0];
    return next ? { next, opening } : undefined;
  }

  private evaluate(assetId: string, reason: string) {
    if (
      this.policy.recovery !== "review" ||
      this.report.signedAt === undefined ||
      this.cal.now >= this.cal.end
    )
      return;
    const mixer = this.machines.get(assetId)!;
    if (mixer.review || !this.cal.mixerIdle(assetId) || !this.candidate(mixer))
      return;
    const decision: PlanningDecision = { at: this.cal.now, assetId, reason };
    this.report.decisions.push(decision);
    mixer.review = decision;
    this.cal.processes!.plan(
      "Plan review " + ++this.serial,
      this.policy.reviewMinutes,
      true,
      (approved) => {
        mixer.review = undefined;
        const now = this.cal.now;
        decision.finished = now;
        // Every decision is checked twice. During the review the missing order
        // may have become ready or an outage may have started.
        const choice =
          approved && this.cal.mixerIdle(assetId) && this.candidate(mixer);
        if (!choice) {
          decision.action = "Keep bookings · opening no longer available";
          return;
        }
        const { next, opening } = choice;
        opening.filled = true;
        decision.from = target(next);
        decision.to = now;
        decision.lotId = next.lot.id;
        decision.action = "Bring prepared batch forward";
        next.slot.revision = now;
        this.send(next);
      },
    );
  }

  finish() {
    for (const t of this.tickets.values()) {
      if (!pending(t)) continue;
      if (this.report.signedAt === undefined)
        t.lot.reason = "Production plan awaiting Planning staff or sign-off";
      else if (t.slot.readyAt !== undefined)
        this.cal.log(
          t.lot,
          t.slot.assetId,
          "wait",
          "Scheduled mixer start",
          t.slot.readyAt,
          this.cal.end,
          { plannedAt: t.slot.at },
        );
    }
  }
}
