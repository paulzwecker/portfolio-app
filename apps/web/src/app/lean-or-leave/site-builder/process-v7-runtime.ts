import {
  compareReadings,
  readProcessData,
  readingLabel,
  type Reading,
} from "./process-data";
import { materialTrial } from "./material-trial";
import { cargoTransfer } from "./process-cargo";
import { isPreparation } from "./cargo-stock";
import { holdsLot } from "./process-ports";
import { cargoStockRuntime } from "./cargo-stock-runtime";
import type { Site } from "./model";
import type {
  ProcessBlock,
  ProcessCycle,
  ProcessEdge,
  ProcessEvent,
  ProcessGraph,
  ProcessOptions,
  ProcessResult,
  ProcessState,
  ProcessStatus,
  ProcessStep,
} from "./process-v7";
import {
  compareMeasurement,
  drawResult,
  retryPaths,
  sampledDuration,
} from "./process-results";
import { effectiveBlock, validateProcess } from "./process-v7-validation";
import { processResources } from "./process-v7-resources";

type DurationDraw = (
  block: ProcessBlock,
  attempt: number,
) => number | undefined;

type WaitCause = { resumed?: number; blockedBy?: string[] };

type Task = {
  repeat?: {
    request: ProcessBlock;
    index: number;
    ready: number;
    current?: ProcessCycle;
    releases: Map<number, WaitCause>;
  };
  block: ProcessBlock;
  step: ProcessStep;
  index: number;
  outgoing: ProcessEdge[];
  remaining: number;
  inputs: Task[];
  due?: number;
  paused?: number;
  accounted?: number;
  waitingSince?: number;
  resumed?: number;
  state?: ProcessState;
  visits: number;
  attempt: number;
  handover?: ProcessEdge;
  gates?: Set<string>;
  delivered?: boolean;
  reading?: Reading;
  cargo?: { minutes: number; checked: number; exceptions: number };
};

export function visitName(block: ProcessBlock, visit: number) {
  if (block.carriersPerTrip) return block.name + " · Trip " + visit;
  if (block.repeatCount) return block.name + " · Cycle " + visit;
  return visit > 1 ? block.name + " · Retry " + (visit - 1) : block.name;
}

function ordered(a: Task, b: Task) {
  return (
    (b.block.priority ?? 0) - (a.block.priority ?? 0) ||
    (a.repeat?.ready ?? a.step.ready ?? 0) -
      (b.repeat?.ready ?? b.step.ready ?? 0) ||
    a.index - b.index
  );
}

function timingChain(tasks: Map<string, Task>, duration: number) {
  const ids = new Set<string>();
  const visited = new Set<Task | WaitCause>();
  const pending = [...tasks.values()]
    .filter((t) => t.step.state === "done" && t.step.end === duration)
    .map((task) => ({ task, at: duration }));
  while (pending.length) {
    const { task: t, at } = pending.pop()!;
    // Two jobs may alternate on one resource. Follow the wait that led to
    // this release, never a later wait recorded in the aggregate step.
    const release = t.repeat?.releases.get(at);
    if (visited.has(release ?? t)) continue;
    visited.add(release ?? t);
    ids.add(t.block.id);
    const { resumed, blockedBy } = release ?? {
      resumed: t.resumed,
      blockedBy: t.step.blockedBy,
    };
    let blocked = false;
    if (resumed !== undefined)
      for (const id of blockedBy ?? []) {
        const task = tasks.get(id);
        if (
          !task ||
          (task.step.end !== resumed && !task.repeat?.releases.has(resumed))
        )
          continue;
        blocked = true;
        pending.push({ task, at: resumed });
      }
    if (!blocked)
      for (const task of t.inputs)
        if (task.step.end !== undefined && task.step.end === t.step.ready)
          pending.push({ task, at: task.step.end });
  }
  return [...ids].reverse();
}

// A standalone trial has no future arrivals or shift changes. If no task has
// a remaining deadline, nothing else can unblock this lot.
export function simulateProcess(
  site: Site,
  graph: ProcessGraph,
  options: ProcessOptions = {},
  drawMinutes?: DurationDraw,
): ProcessResult {
  const run = createScheduledProcess(
    site,
    graph,
    options,
    undefined,
    drawMinutes,
  );
  let next = 0;
  while (Number.isFinite(next)) next = run.advance(next);
  run.stop();
  return run.result;
}

// One instance per lot. Signal scopes, retry counters and draws stay local.
// The calendar can supply a plant-wide resource pool and revisit waiting work
// when another lot frees a reservation or a new shift becomes available.
export function createScheduledProcess(
  site: Site,
  graph: ProcessGraph,
  options: ProcessOptions,
  pool?: ReturnType<typeof processResources> & {
    cancelWait?(block: ProcessBlock): void;
    requested?(blockId: string): boolean;
    deferPickup?(blockId: string): boolean;
    stagingChanged?(): void;
  },
  drawMinutes?: DurationDraw,
) {
  const issues = validateProcess(site, graph);
  const steps: ProcessStep[] = [];
  const events: ProcessEvent[] = [];
  const result: ProcessResult = {
    issues,
    steps,
    events,
    complete: false,
    personMinutes: 0,
    duration: 0,
    criticalPath: [],
  };
  if (
    [options.crewLimit, options.extraPeople].some(
      (n, i) =>
        n !== undefined &&
        (!Number.isInteger(n) || n < 0 || n > (i ? 30 : 10000)),
    )
  )
    issues.push("Invalid staffing level.");
  const seed = options.seed ?? 1;
  if (!Number.isSafeInteger(seed))
    issues.push("Use a whole number for the simulation seed.");
  const product =
    options.productId === undefined
      ? site.products[0]
      : site.products.find((p) => p.id === options.productId);
  if (options.productId !== undefined && !product)
    issues.push("The selected product is missing.");
  if (issues.length)
    return {
      result,
      finished: true,
      requeuedAt: undefined,
      advance: () => Infinity,
      delay: () => Infinity,
      continues: () => false,
      take: () => false,
      snapshot() {},
      stop() {},
    };

  const stock = materialTrial(site, graph, product);
  const signals = new Map<string, string | undefined>(
    options.signals?.map((s) => [s.trim(), undefined]),
  );
  // An internal sender releases only its own instance. Explicit initial
  // signals and messages without a local sender remain workflow-wide.
  const scopes = new Map<
    string,
    { declared: Set<string>; sent: Map<string, string | undefined> }
  >();
  const byId = new Map(graph.blocks.map((b) => [b.id, b]));
  for (const g of graph.groups) {
    if (!g.shared) continue;
    const scope = { declared: new Set<string>(), sent: new Map(signals) };
    for (const member of g.shared.members) {
      const b = byId.get(member.id);
      if (!b) continue;
      scopes.set(b.id, scope);
      if ((b.kind === "message" || b.kind === "event") && b.signal?.trim())
        scope.declared.add(b.signal.trim());
    }
  }
  function inbox(t: Task, signal: string) {
    const scope = scopes.get(t.block.id);
    return scope?.declared.has(signal) ? scope.sent : signals;
  }
  const resources = pool ?? processResources(site, graph, options);
  const cargo = graph.blocks.some((b) => b.cargo)
    ? cargoStockRuntime(result, resources, graph)
    : undefined;
  if (cargo && pool) pool.registerCargo(graph.blocks);
  const inputs = new Set(
    product?.steps.flatMap((s) => s.inputs.map((i) => i.materialId)),
  );
  const warm =
    options.warm ??
    !!site.materials?.some((m) => inputs.has(m.id) && m.warm > 0);
  const tasks = new Map<string, Task>();
  const retries = retryPaths(graph, issues);
  const returns = new Set([...retries.values()].map((r) => r.back));
  function sample(block: ProcessBlock, attempt: number, index: number) {
    // Exclude synthetic handover tasks, whose names are local to the run.
    const minutes =
      index < graph.blocks.length ? drawMinutes?.(block, attempt) : undefined;
    if (minutes !== undefined) return { ...block, minutes };
    const visit = sampledDuration(block, seed, attempt);
    if (block.maxMinutes !== undefined)
      options.observeDraw?.(block, attempt, "minutes", visit.minutes ?? 0);
    return visit;
  }
  function task(block: ProcessBlock, index: number, attempt = 0): Task {
    const step: ProcessStep = {
      blockId: block.id,
      state: "idle",
      crew: [],
      reason: "",
      wait: 0,
    };
    // A repeated activity draws a fresh duration only once each visit
    // actually starts. Waiting for capacity must not consume extra draws.
    const visit =
      block.repeatCount || block.carriersPerTrip
        ? block
        : sample(block, attempt, index);
    // If the operator did not specify a department, derive it from the
    // asset actually selected, which can vary across simultaneous visits.
    const owner = visit.alternatives?.length
      ? visit.owner
      : resources.ownerOf(visit);
    const t: Task = {
      block: pool || visit.owner !== owner ? { ...visit, owner } : visit,
      step,
      index,
      attempt,
      outgoing: [],
      inputs: [],
      remaining: 0,
      visits: 0,
    };
    tasks.set(block.id, t);
    return t;
  }
  graph.blocks.forEach((block, index) => {
    steps.push(task(effectiveBlock(graph, block), index).step);
  });
  for (const edge of graph.edges) {
    const from = tasks.get(edge.from)!;
    from.outgoing.push(edge);
    if (returns.has(edge)) continue;
    const target = tasks.get(edge.to)!;
    target.remaining++;
    if (from.block.kind === "decision" && target.block.kind !== "join")
      (target.gates ??= new Set()).add(from.block.id);
  }
  let handovers = 0;
  const queue = new Set<Task>();
  const running = new Set<Task>();
  let now = 0;
  let dispatch = true;
  let transitions = 0;
  let finished = false;

  // Ownership is confined to this run. Even two uses of the same model
  // on the same calendar must release only their own capacity units.
  const holds = new Map<string, ProcessBlock[]>();
  function releaseHolds(id: string) {
    const held = holds.get(id);
    if (!held) return;
    holds.delete(id);
    return held.map((block) => {
      resources.releaseAsset(block);
      return { blockId: block.id, resourceId: block.assetId! };
    });
  }

  function record(
    t: Task,
    state: ProcessStatus,
    reason: string,
    outcome?: ProcessEvent["outcome"],
  ) {
    const releases =
      !t.handover &&
      (state === "done" || state === "skipped" || state === "blocked")
        ? releaseHolds(t.block.id)
        : undefined;
    t.step.state = state;
    events.push({
      ...(t.step.resourceId && { resourceId: t.step.resourceId }),
      ...(releases && { releases }),
      blockId: t.handover?.to ?? t.block.id,
      state,
      at: now,
      reason: t.handover ? t.block.name + " · " + reason : reason,
      stateId: t.state?.id,
      outcome,
    });
  }

  function wait(t: Task, reason: string, blockers?: string[]) {
    t.waitingSince ??= now;
    if (t.step.state !== "waiting" || reason !== t.step.reason)
      record(t, "waiting", reason);
    t.step.reason = reason;
    t.step.blockedBy = blockers;
  }
  function stopWaiting(t: Task, signal?: string) {
    if (t.waitingSince === undefined) return;
    t.step.wait += now - t.waitingSince;
    t.waitingSince = undefined;
    t.resumed = now;
    const sender = signal && inbox(t, signal).get(signal);
    if (sender && !t.step.blockedBy) t.step.blockedBy = [sender];
  }

  function evaluate(t: Task, rule: ProcessBlock | ProcessState) {
    switch (rule.condition) {
      case "inventory":
        return stock.get(t.block.id)?.outcome ?? false;
      case "warm":
        return warm;
      case "product":
        return product?.id === rule.value;
      case "crew":
        return resources.available(t.block).length >= Number(rule.value);
      case "signal":
        return inbox(t, rule.value!.trim()).has(rule.value!.trim());
      case "suspect":
        return !!options.suspect;
      default:
        return true;
    }
  }

  // Resolve both the taken and the discarded branch. A merge consumes
  // completed active inputs only, even after nested decisions and splits.
  function activate(t: Task) {
    if (t.remaining) return;
    if (t.step.state === "skipped") {
      record(t, "skipped", "Path skipped");
      propagate(t);
      return;
    }
    // A scheduled call-off cannot join the queue on behalf of an order
    // that has yet to be released. Its age starts at the later event.
    if (
      t.block.cargoAction === "supply" &&
      pool?.requested &&
      !pool.requested(t.block.id)
    ) {
      t.step.reason = "Waiting for the production order to be released.";
      record(t, "waiting", t.step.reason);
      queue.add(t);
      return;
    }
    t.step.ready = now;
    record(t, "ready", "Prerequisites met");
    if (
      (t.block.carriersPerTrip || t.block.cargoAction === "return") &&
      cargo!.emptyPutaway(t.block)
    ) {
      t.step.start = t.step.end = now;
      record(
        t,
        "done",
        t.block.cargoAction === "return"
          ? "No remainder to return"
          : "No carriers to put away",
      );
      propagate(t);
      return;
    }
    if (t.block.repeatCount || t.block.carriersPerTrip)
      t.repeat = {
        request: t.block,
        index: 1,
        ready: now,
        releases: new Map(),
      };
    queue.add(t);
  }

  function passedGate(target: Task) {
    if (!target.gates) return true;
    // A branch can bypass an optional operation. The active input can reach
    // this merge directly from the decision or through that operation.
    const pending = [...target.inputs];
    const seen = new Set<Task>();
    while (pending.length) {
      const current = pending.pop()!;
      if (target.gates.has(current.block.id)) return true;
      if (seen.has(current)) continue;
      seen.add(current);
      pending.push(...current.inputs);
    }
    return false;
  }

  // A transfer can carry explicit extra work. Schedule it against the same
  // people as the blocks, without moving another load or cloning its transport.
  function deliver(source: Task, edge: ProcessEdge, chosen: boolean) {
    const target = tasks.get(edge.to)!;
    // A completed hold is a disposition, never permission to dispense.
    if (isPreparation(target.block.cargoAction) && holdsLot(source.block))
      chosen = false;
    if (chosen && edge.minutes && !source.handover) {
      let id: string;
      do {
        id = "handover-" + ++handovers;
      } while (tasks.has(id));
      const transfer = task(
        {
          id,
          kind: "activity",
          name: edge.name || "Handover from " + source.block.name,
          owner:
            edge.owner ?? (edge.kind === "material" ? "Warehouse" : undefined),
          minutes: edge.minutes,
          people: edge.people,
        },
        graph.blocks.length + handovers,
      );
      transfer.inputs.push(source);
      transfer.handover = edge;
      (result.handovers ??= []).push({
        step: transfer.step,
        label: transfer.block.name,
        owner: transfer.block.owner,
      });
      activate(transfer);
      return;
    }
    if (chosen) {
      target.inputs.push(source);
      if (edge.kind === "material") target.delivered = true;
    }
    // Every required material must be ready. A skipped input on this edge
    // means a quarantined delivery and cannot be bypassed by another input.
    // A call-off needs both the reservation and the order release. A
    // release message alone must not start picking after a failed test.
    if (
      !chosen &&
      (isPreparation(target.block.cargoAction) ||
        (isPreparation(source.block.cargoAction) && edge.kind === "material") ||
        source.block.flowRole === "ready" ||
        target.block.flowRole === "released" ||
        (target.block.kind === "event" && target.block.inputRequired))
    )
      target.step.state = "skipped";
    if (--target.remaining) return;
    // A held lot may already be in storage. Its arrival alone must never
    // release it when the gate selected a different disposition.
    if (
      !target.inputs.length ||
      !passedGate(target) ||
      (target.block.inputRequired && !target.attempt && !target.delivered)
    )
      target.step.state = "skipped";
    activate(target);
  }

  function propagate(source: Task) {
    if (source.handover) {
      deliver(source, source.handover, true);
      return;
    }
    const done = source.step.state === "done";
    const retry = retries.get(source.block.id);
    if (retry && done && retry.branch.when === source.step.outcome) {
      if (source.attempt >= retry.branch.retryLimit!) {
        issues.push(
          source.block.name +
            " · Retry limit reached. The lot has not been released.",
        );
        return;
      }
      // Preserve the history and reservations of each attempt. The model
      // timeline shows the latest visit, the event log shows all visits.
      for (const id of retry.members) {
        const previous = tasks.get(id)!;
        const next = task(
          effectiveBlock(graph, byId.get(id)!),
          previous.index,
          source.attempt + 1,
        );
        next.remaining = 1;
        next.outgoing = previous.outgoing;
        steps[next.index] = next.step;
      }
      deliver(source, retry.branch, true);
      return;
    }
    for (const edge of source.outgoing) {
      const chosen = done && (!edge.when || edge.when === source.step.outcome);
      if (!chosen && (returns.has(edge) || (edge.retryLimit && source.attempt)))
        continue;
      deliver(source, edge, chosen);
    }
  }

  function account(t: Task) {
    const { block, step, paused = 0, accounted = 0 } = t;
    const start = t.repeat ? t.repeat.current?.start : step.start;
    if (start === undefined || !step.crew.length) return;
    const total =
      step.crew.length * Math.max(0, (step.end ?? now) - start - paused);
    const minutes = total - accounted;
    t.accounted = total;
    result.personMinutes += minutes;
    if (block.owner) {
      result.ownerMinutes ??= {};
      result.ownerMinutes[block.owner] =
        (result.ownerMinutes[block.owner] ?? 0) + minutes;
    }
  }

  // One sampled duration covers the entire manifest. Round cumulative work
  // so even 10 checks in 3 minutes consume exactly 3 minutes. Each pause
  // shifts the next deadline, and all later checks inherit that shift.
  function checkCargo(t: Task) {
    const units = t.block.cargo!;
    const work = t.cargo!;
    const offset = (count: number) =>
      Math.ceil((count * work.minutes) / units.length);
    while (t.due !== undefined && t.due <= now) {
      const row = cargoTransfer(t.block.id, units[work.checked], t.due);
      (result.cargo ??= []).push(row);
      cargo!.receive(row);
      if (row.status !== "matched") work.exceptions++;
      work.checked++;
      if (work.checked === units.length) {
        t.due = undefined;
        return;
      }
      t.due += offset(work.checked + 1) - offset(work.checked);
    }
  }

  let requeuedAt: number | undefined;
  function finish(t: Task) {
    const { block, step } = t;
    running.delete(t);
    dispatch = true;
    const move = resources.release(
      block,
      step.crew,
      block.holdUntil && byId.get(block.holdUntil)?.name,
    );
    step.end = now;
    account(t);
    let summary = move || stock.get(block.id)?.reason || "Complete";
    function fail(message: string) {
      issues.push(block.name + " · " + message);
      step.reason = message;
      record(t, "blocked", message);
    }
    if (t.cargo) {
      summary =
        t.cargo.checked + " checked · " + t.cargo.exceptions + " flagged";
    } else if (block.read) {
      const current =
        typeof options.facts === "function"
          ? options.facts(block)
          : options.facts;
      const local = !pool ? stock.get(block.id)?.facts : undefined;
      const reading = readProcessData(
        block,
        local && current ? { ...local, ...current } : (current ?? local),
        {
          site,
          graph,
          product,
          standalone: !pool,
          elapsed: now,
          crew: () => resources.available(block).length,
        },
      );
      if (typeof reading === "string") return fail(reading);
      t.reading = reading;
      summary = readingLabel(reading);
    } else if (block.predicate) {
      // The order of completion is not the order of the operands. A lengthy
      // information handover can cause the second value to arrive first.
      const [first, second] = graph.edges
        .filter((e) => e.to === block.id)
        .map((e) => tasks.get(e.from)?.reading);
      if (!first || (block.predicate.value === undefined && !second))
        return fail("A required comparison input was skipped.");
      const comparison = compareReadings(block.predicate, first, second);
      if (typeof comparison === "string") return fail(comparison);
      step.outcome = comparison.outcome;
      summary = comparison.reason;
    } else if (block.outcomes) {
      const chosen = drawResult(block, block.outcomes, options, t.attempt);
      if (!chosen) {
        cargo?.finish(block, now, undefined, true);
        issues.push(
          block.name + " · Select an available result for the scenario.",
        );
        return;
      }
      step.outcome = chosen.id;
      summary = chosen.name;
    } else if (block.measurement) {
      const m = block.measurement;
      summary = (m.name + " · " + m.value + " " + m.unit).trim();
    } else if (block.kind === "decision") {
      const input = t.inputs[0]?.handover ? t.inputs[0].inputs[0] : t.inputs[0];
      if (block.condition === "cargo") {
        const work = input?.cargo;
        if (!work || work.checked !== input.block.cargo?.length)
          return fail("The cargo check is incomplete.");
        step.outcome = work.exceptions ? "no" : "yes";
        summary = work.exceptions ? "Cargo requires review" : "Cargo matched";
      } else if (!block.condition && !block.compare) {
        step.outcome = input.step.outcome;
        summary = input.block.outcomes!.find(
          (o) => o.id === step.outcome,
        )!.name;
      } else {
        const yes = block.compare
          ? compareMeasurement(input.block.measurement!.value, block.compare)
          : evaluate(t, block);
        step.outcome = yes ? "yes" : "no";
        summary = yes ? "Yes" : "No";
      }
    } else if (block.kind === "message" || block.kind === "event") {
      if (block.signal?.trim()) {
        const signal = block.signal.trim();
        signals.set(signal, block.id);
        scopes.get(block.id)?.sent.set(signal, block.id);
        summary = "Signal · " + signal;
      }
    }
    if (block.cargoAction) cargo!.finish(block, now, step.outcome);
    const repeat = t.repeat;
    if (repeat) {
      repeat.current!.end = now;
      if (
        block.carriersPerTrip
          ? cargo!.more(block)
          : repeat.index < block.repeatCount!
      ) {
        // The next visit competes from this instant. Reconsider all eligible
        // resources and leave the aggregate step open until the last visit.
        record(
          t,
          "ready",
          (block.carriersPerTrip ? "Trip " : "Cycle ") +
            repeat.index +
            " complete",
        );
        repeat.releases.set(now, {
          resumed: t.resumed,
          blockedBy: step.blockedBy,
        });
        repeat.index++;
        requeuedAt = repeat.ready = now;
        repeat.current = undefined;
        t.block = repeat.request;
        t.paused = t.accounted = undefined;
        step.resourceId = undefined;
        step.crew = [];
        step.end = undefined;
        queue.add(t);
        return;
      }
    }
    if (summary !== "Complete")
      step.reason = step.reason ? step.reason + " · " + summary : summary;
    record(t, "done", summary, step.outcome);
    propagate(t);
  }

  function enterState(t: Task, state: ProcessState) {
    t.state = state;
    if (++t.visits > 128 || ++transitions > 8192) {
      issues.push(
        t.block.name + " · State transition limit reached. Check the loops.",
      );
      return;
    }
    if (
      state.signal?.trim() &&
      !inbox(t, state.signal.trim()).has(state.signal.trim())
    ) {
      wait(t, "Waiting for " + state.signal);
      return;
    }
    record(t, "active", state.name);
    t.due = now + state.minutes;
  }

  function nextState(t: Task) {
    const s = t.state!;
    const accepted = evaluate(t, s);
    const target = accepted ? s.next : s.otherwise;
    if (s.condition)
      record(
        t,
        "active",
        s.name + (accepted ? " · Yes" : " · No"),
        accepted ? "yes" : "no",
      );
    const next = target && t.block.states!.find((state) => state.id === target);
    if (next) enterState(t, next);
    else finish(t);
  }

  let releasedPoint = false;
  function take(id: string, at: number): boolean {
    if (!cargo?.take(id, at)) return false;
    pool?.stagingChanged?.();
    return true;
  }
  function start(t: Task) {
    const { block, step } = t;
    const signal = block.kind === "wait" && block.signal?.trim();
    if (signal && !inbox(t, signal).has(signal)) {
      wait(t, "Waiting for " + signal);
      return;
    }
    if (block.cargoAction === "supply") {
      if (block.to) cargo!.earmark(block, now);
    }
    const slot = resources.reserve(
      block,
      block.cargoAction ? () => cargo!.begin(block, now) : undefined,
    );
    if ("wait" in slot) {
      wait(t, slot.wait, slot.blockers);
      return;
    }
    if (!pool?.deferPickup?.(block.id) && take(block.id, now))
      releasedPoint = true;
    stopWaiting(t, signal || undefined);
    if (step.wait === 0) {
      step.reason = "";
      step.blockedBy = undefined;
    }
    step.start ??= now;
    step.crew = slot.crew;
    queue.delete(t);
    running.add(t);
    if (slot.selected) t.block = slot.selected;
    if (t.block.assetId) step.resourceId = t.block.assetId;
    if (t.block.holdUntil) {
      const owned = holds.get(t.block.holdUntil) ?? [];
      owned.push(t.block);
      holds.set(t.block.holdUntil, owned);
    }
    const repeat = t.repeat;
    let minutes = slot.minutes;
    if (repeat) {
      minutes = sample(block, repeat.index - 1, t.index).minutes ?? minutes;
      repeat.current = {
        blockId: block.id,
        index: repeat.index,
        ready: repeat.ready,
        start: now,
        crew: [...slot.crew],
        ...(step.resourceId && { resourceId: step.resourceId }),
        ...(block.carriersPerTrip && cargo!.tripLoad(block)),
      };
      (result.cycles ??= []).push(repeat.current);
    }
    const first = block.states?.[0];
    if (first) enterState(t, first);
    else {
      record(t, "active", visitName(block, repeat?.index ?? t.attempt + 1));
      if (block.cargo) {
        t.cargo = { minutes: slot.minutes, checked: 0, exceptions: 0 };
        t.due = now + Math.ceil(slot.minutes / block.cargo.length);
      } else {
        const receipt = stock.get(block.id);
        // Calendar-backed runs already receive the shipment via inventory.
        const purchase = !pool && receipt?.purchase;
        let arrival = Math.max(now, receipt?.arrival ?? 0);
        if (purchase) {
          const commitment = Math.max(now, purchase.commitAt);
          arrival = Math.max(arrival, commitment + purchase.transitMinutes);
          step.reason =
            "Supplier commitment at " +
            commitment +
            " min · Last arrival at " +
            arrival +
            " min";
        }
        t.due = arrival + minutes;
      }
    }
  }

  for (const t of tasks.values()) if (!t.remaining) activate(t);
  function nextDeadline() {
    let next = Infinity;
    for (const t of running) next = Math.min(next, t.due ?? Infinity);
    return next;
  }

  // Parallel withdrawals can both finish a trip and queue for the same
  // remaining pallet. Once it is claimed, settle only requests that have
  // already moved stock. This needs neither a free worker nor another draw.
  function settleWithdrawals(claim: ProcessBlock) {
    let settled = false;
    for (const t of [...queue]) {
      const { block, repeat, step } = t;
      if (
        !repeat ||
        repeat.index === 1 ||
        (claim.cargoAction === "supply"
          ? block.cargoAction !== "issue"
          : block.cargoSource !== claim.cargoSource ||
            block.cargoAction !== claim.cargoAction) ||
        cargo!.more(block)
      )
        continue;
      queue.delete(t);
      pool?.cancelWait?.(block);
      stopWaiting(t);
      step.end = now;
      record(t, "done", "Complete");
      propagate(t);
      settled = true;
    }
    return settled;
  }

  function dispatchNow(completionsOnly: boolean) {
    // Limit instantaneous work, not the number of unrelated plant events.
    let iterations = 0;
    while ((queue.size || running.size) && !issues.length) {
      if (++iterations > 20000) {
        issues.push("Too many simultaneous transitions. Check the process.");
        break;
      }
      // Commit all completions and messages at a timestamp before evaluating
      // state guards, routing newly ready work or allocating any new capacity.
      const due = [...running].filter((t) => t.due === now);
      for (const t of due) {
        if (t.cargo) {
          checkCargo(t);
          if (t.due !== undefined) continue;
        }
        t.due = undefined;
        if (!t.state) finish(t);
      }
      for (const t of due) if (t.state) nextState(t);
      for (const t of running) {
        const signal = t.state?.signal?.trim();
        if (
          t.step.state === "waiting" &&
          signal &&
          inbox(t, signal).has(signal)
        ) {
          stopWaiting(t, signal);
          record(t, "active", t.state!.name);
          t.due = now + t.state!.minutes;
        }
      }
      if (issues.length) break;

      // Run instantaneous routing before positive-duration allocations. This
      // also preserves priorities across simultaneous paths of different depth.
      // State transitions inside running activities hold all reservations.
      // Retry after a completion, a message, a pickup or a calendar wakeup.
      const ready: Task[] = [];
      if (dispatch) {
        for (const t of queue) {
          if (t.step.ready === undefined) {
            if (!pool?.requested?.(t.block.id)) continue;
            activate(t);
          }
          ready.push(t);
        }
        ready.sort(ordered);
      }
      // A zero-duration notification is visible to an independent decision
      // at this time. A nonzero transmission still has to finish first.
      const signalsNow = ready.filter(
        ({ block: b }) =>
          (b.kind === "message" || b.kind === "event") &&
          !b.minutes &&
          !b.times?.length &&
          !b.people &&
          !b.assetId,
      );
      if (signalsNow.length) {
        for (const t of signalsNow) start(t);
        continue;
      }
      const gates = ready.filter(
        (t) =>
          t.block.read || ["split", "join", "decision"].includes(t.block.kind),
      );
      if (gates.length) {
        for (const t of gates) start(t);
        continue;
      }
      // A shared calendar can settle the work and routing due in every
      // process before a new request chooses between possible resources.
      if (completionsOnly) return nextDeadline();
      let redispatch = false;
      for (const t of ready) {
        start(t);
        // A pickup frees a place at departure, not when the vehicle arrives.
        if (t.step.start === now && t.block.kind === "transport")
          redispatch = true;
        if (
          (t.block.cargoAction === "issue" ||
            t.block.cargoAction === "supply" ||
            t.block.cargoAction === "remove") &&
          running.has(t) &&
          settleWithdrawals(t.block)
        ) {
          redispatch = true;
          break;
        }
        if (
          t.due === now &&
          (t.block.kind === "message" || t.block.kind === "event")
        )
          break;
      }
      if (releasedPoint) {
        releasedPoint = false;
        redispatch = true;
      }
      if (redispatch && queue.size) {
        dispatch = true;
        continue;
      }
      dispatch = false;
      if (!running.size && !queue.size) break;
      const next = nextDeadline();
      if (next !== now) return next;
    }
    return Infinity;
  }

  // All times are elapsed minutes since this lot entered its process. Infinity
  // means no internal deadline. A waiting instance may still be resumed.
  let due = 0;
  function checkTime(minute: number) {
    if (!Number.isFinite(minute) || minute < now)
      throw new RangeError(
        "Process time must be finite and cannot move backwards.",
      );
  }
  function advance(minute: number, completionsOnly = false): number {
    if (finished) return Infinity;
    checkTime(minute);
    if (completionsOnly && due !== minute) return due;
    do {
      now = Math.min(due, minute);
      if (pool) dispatch = true;
      due = dispatchNow(completionsOnly);
      result.duration = now;
      if (issues.length || (!queue.size && !running.size)) {
        stop();
        return Infinity;
      }
    } while (now < minute);
    return due;
  }

  // Predict only the release of this reservation, without advancing any
  // guards or signals ahead of the other completions at that timestamp.
  function continues(block: ProcessBlock, minute: number) {
    for (const t of running) {
      if (t.block !== block) continue;
      if (t.cargo)
        return minute < t.step.start! + t.cargo.minutes + (t.paused ?? 0);
      return t.due !== minute || !!(t.state?.next || t.state?.otherwise);
    }
    return false;
  }

  // Called for the next calendar interval only. Keep the reservation through
  // a shutdown or missed shift, without charging work to the absent crew.
  function delay(block: ProcessBlock, minutes: number): number {
    if (finished) return Infinity;
    if (!Number.isFinite(minutes) || minutes < 0)
      throw new RangeError("Process delays must be finite and non-negative.");
    for (const t of running) {
      if (t.block !== block) continue;
      t.paused = (t.paused ?? 0) + minutes;
      if (t.repeat?.current) t.repeat.current.paused = t.paused;
      // A state awaiting a signal already accrues waiting time in stopWaiting.
      if (t.due !== undefined) {
        t.step.wait += minutes;
        t.due += minutes;
        due = nextDeadline();
      }
      break;
    }
    return due;
  }

  // Count work and waits up to a reporting boundary, without releasing
  // capacity, completing a task or counting the same interval on resumption.
  function snapshot(atMinute: number) {
    if (!finished && atMinute !== now) advance(atMinute);
    if (finished) return;
    for (const t of running) account(t);
    for (const t of tasks.values()) {
      if (t.waitingSince === undefined) continue;
      t.step.wait += now - t.waitingSince;
      t.waitingSince = now;
    }
  }

  // An external interruption (e.g. expiry) occurs at the current plant time.
  // Account for the last interval without dispatching newly ready work.
  function stop(atMinute = now) {
    if (finished) return;
    checkTime(atMinute);
    now = atMinute;
    finished = true;
    for (const t of running) {
      if (t.cargo) checkCargo(t);
      if (t.repeat?.current) t.repeat.current.cancelledAt = now;
      if (t.block.cargoAction) cargo!.finish(t.block, now, undefined, true);
      resources.abort(t.block, t.step.crew);
    }
    cargo?.cancelRequests(now);
    for (const t of tasks.values()) {
      const step = t.step;
      stopWaiting(t);
      if (step.end === undefined) account(t);
      // A discarded branch may be awaiting a second input when the run
      // is cancelled. It has not yet emitted its terminal skip event.
      if (step.state === "skipped" && holds.has(t.block.id))
        record(t, "skipped", "Path skipped");
      if (
        step.state === "done" ||
        step.state === "skipped" ||
        step.state === "blocked"
      )
        continue;
      const waiting = step.state === "waiting";
      const reason = waiting ? step.reason : "Previous step incomplete";
      if (waiting) issues.push(t.block.name + " · " + reason);
      step.reason = reason;
      record(t, "blocked", reason);
    }
    result.duration = now;
    result.complete =
      !issues.length &&
      steps.every((s) => s.state === "done" || s.state === "skipped");
    if (result.complete) {
      const path = timingChain(tasks, now);
      // The canvas highlights actual blocks. The material trace can also
      // distinguish limiting handovers from shorter parallel branches.
      result.criticalPath = path.filter((id) => !tasks.get(id)?.handover);
      if (result.handovers) {
        const critical = new Set(path);
        for (const link of result.handovers)
          if (critical.has(link.step.blockId)) link.critical = true;
      }
    }
    if (handovers)
      for (const step of steps)
        if (step.blockedBy)
          step.blockedBy = step.blockedBy.map(
            (id) => tasks.get(id)?.handover?.from ?? id,
          );
  }
  return {
    result,
    take,
    get finished() {
      return finished;
    },
    get requeuedAt() {
      return requeuedAt;
    },
    advance,
    delay,
    continues,
    snapshot,
    stop,
  };
}
