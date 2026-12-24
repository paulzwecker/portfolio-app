import type { Site } from "./model";
import type {
  ProcessBlock,
  ProcessEdge,
  ProcessEvent,
  ProcessGraph,
  ProcessOptions,
  ProcessResult,
  ProcessState,
  ProcessStatus,
  ProcessStep,
} from "./process-v7";
import { validateProcess } from "./process-v7-validation";
import { processResources } from "./process-v7-resources";

type Task = {
  block: ProcessBlock;
  step: ProcessStep;
  index: number;
  outgoing: ProcessEdge[];
  remaining: number;
  inputs: Task[];
  due?: number;
  waitingSince?: number;
  resumed?: number;
  state?: ProcessState;
  visits: number;
};

function ordered(a: Task, b: Task) {
  return (
    (b.block.priority ?? 0) - (a.block.priority ?? 0) ||
    (a.step.ready ?? 0) - (b.step.ready ?? 0) ||
    a.index - b.index
  );
}

function timingChain(tasks: Map<string, Task>, duration: number) {
  const ids = new Set<string>();
  const pending = [...tasks.values()].filter(
    (t) => t.step.state === "done" && t.step.end === duration,
  );
  while (pending.length) {
    const t = pending.pop()!;
    if (ids.has(t.block.id)) continue;
    ids.add(t.block.id);
    // Only the predecessor which actually released work at this instant
    // matters. All equal-time causes remain visible.
    const causes = (t.step.blockedBy ?? [])
      .map((id) => tasks.get(id)!)
      .filter((source) => source.step.end === t.resumed);
    pending.push(
      ...(causes.length
        ? causes
        : t.inputs.filter((source) => source.step.end === t.step.ready)),
    );
  }
  return [...ids].reverse();
}

// One lot, a fixed shift pool and one snapshot of the graph. Every step
// has one activation. Retries live inside an explicitly bounded automaton.
export function simulateProcess(
  site: Site,
  graph: ProcessGraph,
  options: ProcessOptions = {},
): ProcessResult {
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
  const product =
    options.productId === undefined
      ? site.products[0]
      : site.products.find((p) => p.id === options.productId);
  if (options.productId !== undefined && !product)
    issues.push("The selected product is missing.");
  if (issues.length) return result;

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
  const resources = processResources(site, graph, options);
  const inputs = new Set(
    product?.steps.flatMap((s) => s.inputs.map((i) => i.materialId)),
  );
  const warm =
    options.warm ??
    !!site.materials?.some((m) => inputs.has(m.id) && m.warm > 0);
  const tasks = new Map<string, Task>();
  graph.blocks.forEach((block, index) => {
    const step: ProcessStep = {
      blockId: block.id,
      state: "idle",
      crew: [],
      reason: "",
      wait: 0,
    };
    steps.push(step);
    tasks.set(block.id, {
      block,
      step,
      index,
      outgoing: [],
      inputs: [],
      remaining: 0,
      visits: 0,
    });
  });
  for (const edge of graph.edges) {
    tasks.get(edge.from)!.outgoing.push(edge);
    tasks.get(edge.to)!.remaining++;
  }

  const queue = new Set<Task>();
  const running = new Set<Task>();
  let now = 0;
  let dispatch = true;
  let transitions = 0;
  let iterations = 0;

  function record(
    t: Task,
    state: ProcessStatus,
    reason: string,
    outcome?: ProcessEvent["outcome"],
  ) {
    t.step.state = state;
    events.push({
      blockId: t.block.id,
      state,
      at: now,
      reason,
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
    if (!t.inputs.length && t.step.state === "skipped") {
      record(t, "skipped", "Path skipped");
      propagate(t);
      return;
    }
    t.step.ready = now;
    record(t, "ready", "Prerequisites met");
    queue.add(t);
  }
  function propagate(source: Task) {
    for (const edge of source.outgoing) {
      const target = tasks.get(edge.to)!;
      if (
        source.step.state === "done" &&
        (!edge.when || edge.when === source.step.outcome)
      )
        target.inputs.push(source);
      if (!--target.remaining) {
        if (!target.inputs.length) target.step.state = "skipped";
        activate(target);
      }
    }
  }

  function finish(t: Task) {
    const { block, step } = t;
    running.delete(t);
    dispatch = true;
    const move = resources.release(block, step.crew);
    step.end = now;
    let summary = move || "Complete";
    if (block.kind === "decision") {
      step.outcome = evaluate(t, block) ? "yes" : "no";
      summary = step.outcome === "yes" ? "Yes" : "No";
    } else if (block.kind === "message" || block.kind === "event") {
      if (block.signal?.trim()) {
        const signal = block.signal.trim();
        signals.set(signal, block.id);
        scopes.get(block.id)?.sent.set(signal, block.id);
        summary = "Signal · " + signal;
      }
    }
    if (!step.reason && summary !== "Complete") step.reason = summary;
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

  function start(t: Task) {
    const { block, step } = t;
    const signal = block.kind === "wait" && block.signal?.trim();
    if (signal && !inbox(t, signal).has(signal)) {
      wait(t, "Waiting for " + signal);
      return;
    }
    const slot = resources.reserve(block);
    if ("wait" in slot) {
      wait(t, slot.wait, slot.blockers);
      return;
    }
    stopWaiting(t, signal || undefined);
    if (step.wait === 0) {
      step.reason = "";
      step.blockedBy = undefined;
    }
    step.start = now;
    step.crew = slot.crew;
    queue.delete(t);
    running.add(t);
    const first = block.states?.[0];
    if (first) enterState(t, first);
    else {
      record(t, "active", block.name);
      t.due = now + slot.minutes;
    }
  }

  for (const t of tasks.values()) if (!t.remaining) activate(t);
  while ((queue.size || running.size) && !issues.length) {
    if (++iterations > 20000) {
      issues.push("Too many simultaneous transitions. Check the process.");
      break;
    }
    // Commit all completions and messages at a timestamp before evaluating
    // state guards, routing newly ready work or allocating any new capacity.
    const due = [...running].filter((t) => t.due === now);
    for (const t of due) {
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
    // Retry queued work only after a completion, a message or a pickup.
    const ready = dispatch ? [...queue].sort(ordered) : [];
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
    const gates = ready.filter((t) =>
      ["split", "join", "decision"].includes(t.block.kind),
    );
    if (gates.length) {
      for (const t of gates) start(t);
      continue;
    }
    let pickup = false;
    for (const t of ready) {
      start(t);
      if (t.step.start === now && t.block.kind === "transport") pickup = true;
      if (
        t.due === now &&
        (t.block.kind === "message" || t.block.kind === "event")
      )
        break;
    }
    // A pickup frees a place at departure, not when the vehicle arrives.
    if (pickup && queue.size) continue;
    dispatch = false;
    if (!running.size && !queue.size) break;
    const next = Math.min(...[...running].map((t) => t.due ?? Infinity));
    if (!Number.isFinite(next)) break;
    now = next;
  }

  for (const t of tasks.values()) {
    const step = t.step;
    stopWaiting(t);
    if (step.start !== undefined)
      result.personMinutes +=
        step.crew.length * ((step.end ?? now) - step.start);
    if (step.state === "done" || step.state === "skipped") continue;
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
  if (result.complete) result.criticalPath = timingChain(tasks, now);
  return result;
}
