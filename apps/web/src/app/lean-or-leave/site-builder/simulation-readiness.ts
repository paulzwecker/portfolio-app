import { nextDutyChange, onDuty } from "./shift-model";
import { resolveResources, resourceSources } from "./resource-sources";
import { teamCoverageNotes } from "./team-coverage";
import { processFindings, type BacklogEntry } from "./assistant-backlog";
import { processId, processModels } from "./assistant-process";
import { isEntry } from "./backlog-records";
import {
  defaultOwner,
  departmentStaff,
  validDepartmentStaff,
} from "./department-staff";
import { variablesFor } from "./experiment-design";
import { inventorySources } from "./inventory-runtime";
import { validPlanner, type Site } from "./model";
import { effectiveBlock } from "./process-v7-validation";
import type { ProcessGraph } from "./process-v7";
import { staffedSample } from "./sample-plan";
import type { PlanningHorizon } from "./production-plan";
import { projectHorizon } from "./horizon";
import { runOrderId } from "./event-draws";
import { scheduleRules } from "./planning-rules";
import { plannedPurchases } from "./procurement-plan";
import { routeForOrder } from "./commitment";
import { planningRoutes } from "./week-defaults";
import {
  isSale,
  orderProcesses,
  WEEK,
  type ProcessBinding,
  type WeekPlan,
} from "./week-model";
import { compileProcesses, type ScheduledProcess } from "./week-process";
import {
  planningIssue,
  validOptions,
  validPlan,
  type WeekStudy,
} from "./week-study";

export type Scope = "lab" | "receipt" | "planning" | "production";
export type ReadinessCheck = {
  label: string;
  detail: string;
  level: "ok" | "warning" | "blocked";
};
export type Readiness = {
  checks: ReadinessCheck[];
  findings: BacklogEntry[];
  blocked: boolean;
};

// Use the same group boundaries, release exits and physical stock allocation as
// the calendar. Merely having a process in the component library is insufficient.
function weeklyLinks(study: WeekStudy, plans: WeekPlan[]) {
  const { site, plan, options } = study;
  // Compile the actual book, including checks applied to eligible pool orders.
  const current =
    plans.length === 1
      ? plan
      : {
          ...plan,
          orders: plans.flatMap((p, i) =>
            p.orders.map((o) => ({
              ...o,
              id: runOrderId(site, i, o.id),
              due: o.due + i * WEEK,
              release: o.release + i * WEEK,
            })),
          ),
        };
  const { models, issues } = compileProcesses(site, current);
  const links: ScheduledProcess[] = [];
  for (const stages of models.values())
    for (const process of stages.values()) links.push(process);
  if (site.inventory?.length && !issues.length) {
    const purchases = plannedPurchases(
      site,
      scheduleRules(site, plans, options).plans,
    );
    issues.push(...purchases.inventoryIssues);
    const sources = inventorySources(site, models, issues, purchases);
    for (const [material, source] of sources) {
      // A receipt that only replenishes unused stock cannot gate one of these
      // orders. Conversely, opening stock may already meet their entire demand.
      const used = purchases.lots.filter(
        (lot) => lot.materialId === material && lot.uses.length,
      );
      if (used.length && source.issue) links.push(source.issue);
      if (used.some((lot) => lot.source === "purchase") && source.approval)
        links.push(source.approval);
      if (
        used.some(
          (lot) =>
            lot.source !== "stock" && lot.plannedAt < plans.length * WEEK,
        )
      )
        links.push(source.receiving);
    }
  }
  return { issues, links };
}

export function labWork(site: Site, graph: ProcessGraph) {
  const tasks = graph.blocks.filter((original) => {
    const b = effectiveBlock(graph, original);
    const needsLab = b.owner
      ? b.owner === "Lab"
      : [b.assetId, ...(b.alternatives ?? [])].some(
          (id) =>
            defaultOwner(
              b,
              site.assets.find((a) => a.id === id),
            ) === "Lab",
        );
    if (!needsLab) return false;
    if (b.times?.length)
      return b.times.some((row) => row.people && row.minutes);
    return (
      b.people &&
      (b.minutes || b.maxMinutes || b.states?.some((s) => s.minutes))
    );
  });
  const transfers = graph.edges.filter(
    (e) => e.owner === "Lab" && e.minutes && e.people,
  );
  return { tasks, transfers };
}

function sources(study: WeekStudy, scope: Scope, links: ScheduledProcess[]) {
  const relevant = variablesFor(study).filter((v) => {
    if (v.inactive || !v.value) return false;
    if (scope === "planning" || scope === "production") return true;
    if (scope === "receipt" && v.id === "receiptDelayHours") return true;
    return links.some(
      (p) =>
        p.binding.modelId === v.modelId &&
        p.graph.blocks.some((b) => b.id === v.blockId),
    );
  });
  const count = (origin: string) =>
    relevant.filter((r) => r.value?.origin === origin).length;
  return {
    measured: count("measured"),
    fitted: count("fitted"),
    expert: count("expert"),
    assumed: count("assumption"),
  };
}

export function assessReadiness(
  study: WeekStudy,
  scope: Scope,
  target?: string,
  period?: PlanningHorizon,
): Readiness {
  const { site, plan } = study;
  const options = resolveResources(site, study.options, plan.frozen);
  const checks: ReadinessCheck[] = [];
  const findings: BacklogEntry[] = [];
  const check = (
    level: ReadinessCheck["level"],
    label: string,
    detail: string,
  ) => checks.push({ level, label, detail });
  const summary = () => ({
    checks,
    findings: findings.filter(isEntry),
    blocked: checks.some((c) => c.level === "blocked"),
  });
  const selected = target
    ? processModels(site, new Set([target]))[0]
    : undefined;

  // New readiness questions have no process-only rule. Owners close these
  // manually. Existing V20.6 checks retain their original auto-resolving IDs.
  function note(
    component: string,
    purpose: string,
    rationale: string,
    question: string,
  ) {
    findings.push({
      id: "readiness:" + JSON.stringify([target ?? "", component]),
      targetId: target ?? "",
      source: "check",
      status: "open",
      kind: "model",
      priority: "high",
      scope: selected?.name ?? "Plant",
      blockId: "",
      rule: "",
      component,
      purpose,
      rationale,
      question,
    });
  }
  if (target && !selected) {
    check(
      "blocked",
      "Process",
      "This process is unavailable. Select a current workflow.",
    );
    return summary();
  }
  if (!plan.orders.length) {
    check(
      "blocked",
      "Demand",
      "Add orders in Plan before comparing delivery or throughput.",
    );
    return summary();
  }
  const { routes } = planningRoutes(site);
  const available = new Set(routes.map((r) => r.id));
  const problem = !validPlan(plan, available)
    ? "Check quantities, due dates and approved routes in Plan."
    : !validOptions(options) ||
        !validPlanner(site.planner) ||
        !validDepartmentStaff(site.departmentStaff)
      ? "Check planning settings and department staffing."
      : planningIssue(site, plan, options, routes);
  if (problem) {
    check("blocked", "Plan", problem);
    return summary();
  }
  for (const message of resourceSources(site, options, plan.frozen).differences)
    check("warning", "Scenario capacity", message);
  for (const note of teamCoverageNotes(site))
    check("warning", "Shift coverage", note);
  const demand = study.period?.demand ?? "carry";
  const horizon: PlanningHorizon = period ?? {
    weeks: study.period?.weeks ?? 1,
    backlog: demand === "pool",
    repeat: demand === "repeat",
  };
  const { weeks, warmupWeeks = 0 } = horizon;
  let plans: WeekPlan[];
  try {
    plans = projectHorizon({ baseline: study, variant: study }, horizon).plans;
  } catch (error) {
    check(
      "blocked",
      "Demand",
      error instanceof Error ? error.message : "Check the selected horizon.",
    );
    return summary();
  }
  const byRoute = new Map(routes.map((r) => [r.id, r]));
  const scheduled = new Set<string>();
  let total = 0,
    batches = 0,
    measuredOrders = 0,
    due = 0;
  const productionStaff = new Set<WeekPlan["orders"][number]>();
  for (const [i, p] of plans.entries()) {
    for (const order of p.orders) {
      total++;
      batches += order.batches;
      if (order.due + i * WEEK > warmupWeeks * WEEK) {
        measuredOrders++;
        if (order.due <= (weeks - i) * WEEK) due++;
      }
      if (order.process?.stage === "delivery") continue;
      const route = byRoute.get(order.routeId);
      if (!route || !routeForOrder(route, order)) {
        check(
          "blocked",
          "Production routes",
          order.id + " · Check route and approved lengths for this order.",
        );
        return summary();
      }
      scheduled.add(route.id);
      if (scope === "lab" && !target) {
        const replaces = new Set(orderProcesses(order).map((b) => b.stage));
        if (
          (!replaces.has("resin") &&
            staffedSample(site, route.upper.mixStep)) ||
          (!isSale(route) &&
            ((!replaces.has("film") &&
              (staffedSample(site, route.upper.filmStep) ||
                staffedSample(site, route.lower.filmStep))) ||
              (!replaces.has("tape") && staffedSample(site, route.tapeStep)) ||
              (!replaces.has("slit") && staffedSample(site, route.slitStep))))
        )
          productionStaff.add(order);
      }
    }
  }
  if (!measuredOrders && warmupWeeks) {
    check(
      "blocked",
      "Demand",
      "No orders due after warm-up. Shorten it or extend demand.",
    );
    return summary();
  }
  const { links, issues } = weeklyLinks(study, plans);
  if (issues.length) {
    check("blocked", "Weekly binding", issues[0]);
    return summary();
  }
  const active = links.filter(
    (p) => !target || processId(p.binding.modelId) === target,
  );
  const ids = new Set(active.map((p) => p.binding.modelId));
  const models = selected
    ? [selected]
    : (site.workflows ?? []).filter((m) => ids.has(m.id));
  const gaps = models.flatMap((m) => processFindings(site, m));
  findings.push(
    ...gaps.filter(
      (g) => scope === "receipt" || scope === "lab" || g.priority === "high",
    ),
  );
  const validation = gaps.find((g) => g.rule === "validation");
  if (validation)
    check(
      selected ? "blocked" : "warning",
      "Process validation",
      validation.rationale,
    );
  const used = routes.filter((r) => scheduled.has(r.id));
  const matching =
    selected &&
    used.some((r) =>
      selected.routeId
        ? r.id === selected.routeId
        : r.upper.product.id === selected.productId,
    );
  check(
    due ? "ok" : "warning",
    "Demand",
    `${total} orders in this horizon · ${due} due. ` +
      (warmupWeeks ? `${measuredOrders} promises after warm-up. ` : "") +
      (due
        ? "Compare OTIF against the same orders."
        : "OTIF for due orders needs a longer horizon."),
  );
  if (!used.some((r) => !isSale(r)))
    check(
      "warning",
      "Throughput",
      "No slit tape demand. Check resin sales or on-time deliveries instead of released area.",
    );
  if (scope === "production" || scope === "planning") {
    if (!used.length || (selected && !matching && !active.length))
      check(
        "blocked",
        "Production routes",
        "No current production order uses this selection.",
      );
    else
      check(
        selected && !active.length ? "warning" : "ok",
        "Production routes",
        used.length +
          " approved routes in demand. The calendar runs recipes and explicitly linked checks only.",
      );
  }
  if (scope === "receipt" || scope === "lab") {
    const receipts = active.filter(
      (p) => p.binding.stage === "receiving" || p.binding.stage === "delivery",
    );
    const hasReceipt = receipts.some((p) =>
      p.graph.blocks.some((b) => b.flowRole === "receipt"),
    );
    const drawnReceipt = selected?.graph.blocks.some(
      (b) => b.flowRole === "receipt",
    );
    const linked = !!receipts.length && (!drawnReceipt || hasReceipt);
    const boundStock = receipts.some((p) => !p.order);
    if (scope === "receipt" || drawnReceipt || receipts.length)
      check(
        !linked
          ? scope === "receipt"
            ? "blocked"
            : "warning"
          : boundStock
            ? "ok"
            : "warning",
        "Goods receipt",
        !linked
          ? "No receiving path linked to current demand. Link the receipt group to a consuming order or to inventory with an incoming lot."
          : boundStock
            ? "Incoming stock is allocated to current demand. Actual release depends on the inspection path."
            : "An order checks this delivery. Its time can delay production, but this link does not reserve stock or place purchases.",
      );
    if (
      !linked &&
      scope === "receipt" &&
      !gaps.some((g) => /^(stock|receipt):/.test(g.rule))
    )
      note(
        "Weekly goods receipt",
        "Run the receipt before the consuming order can start.",
        "No incoming lot or order links the receiving steps to current demand.",
        "Which receiving group and release output should supply this order?",
      );
    const work = active.map(({ graph }) => labWork(site, graph));
    const linkedWork = work.some((w) => w.tasks.length || w.transfers.length);
    const staffed = linkedWork || !!productionStaff.size;
    const relevant =
      scope === "lab"
        ? active.filter(
            (_, i) => work[i].tasks.length || work[i].transfers.length,
          )
        : receipts;
    const key = (b: ProcessBinding) =>
      JSON.stringify([b.modelId, b.groupId, b.stage]);
    const direct = new Set(
      relevant.filter((p) => p.order).map((p) => key(p.binding)),
    );
    if (direct.size || productionStaff.size) {
      let covered = 0,
        coveredBatches = 0,
        measuredChecks = 0;
      for (const [i, p] of plans.entries())
        for (const o of p.orders)
          if (
            productionStaff.has(o) ||
            orderProcesses(o).some((b) => direct.has(key(b)))
          ) {
            covered++;
            coveredBatches += o.batches;
            if (o.due + i * WEEK > warmupWeeks * WEEK) measuredChecks++;
          }
      check(
        covered === total ? "ok" : "warning",
        "Order coverage",
        `${covered} of ${total} orders · ${coveredBatches} of ${batches} batches on linked orders. ` +
          (warmupWeeks
            ? `${measuredChecks} of ${measuredOrders} orders due after warm-up. `
            : "") +
          "Inventory services are counted separately.",
      );
    }
    if (scope === "lab") {
      const workflows = new Set(relevant.map((p) => p.binding.modelId));
      check(
        staffed ? "ok" : "blocked",
        "Lab staffing",
        staffed
          ? "Workflows using Lab staff · " +
              workflows.size +
              (productionStaff.size
                ? " · Orders with staffed production samples · " +
                  productionStaff.size
                : "") +
              ". Branches may skip work. Check observed waits after running."
          : "No linked task requests Lab staff. A test station or recipe measurement alone cannot respond to a staffing change.",
      );
      if (!staffed)
        note(
          "Weekly Lab staffing",
          "Measure the effect of Lab staffing on delivery and release.",
          "No linked, timed task draws on the Lab team for these orders.",
          "Which Lab activity or handover needs people, and what releases the order?",
        );
      const lab = site.teams?.Lab;
      const capacity = `${options.labSlots} station slots per lab at most. Shared test stations can separately constrain throughput.`;
      if (lab?.some((p) => p.rotation)) {
        const end = weeks * WEEK;
        let staffed = 0;
        for (let at = warmupWeeks * WEEK; at < end;) {
          const until = Math.min(end, nextDutyChange(site, at));
          if (lab.some((p) => onDuty(site, p, at))) staffed += until - at;
          at = until;
        }
        const duration = end - warmupWeeks * WEEK;
        check(
          staffed === duration ? "ok" : "warning",
          "Shift coverage",
          `At least one Lab person scheduled for ${Number((staffed / 60).toFixed(2))} of ${duration / 60} measured hours · ${capacity}`,
        );
      } else {
        const team = departmentStaff(site).Lab;
        check(
          team.Früh && team.Spät && team.Nacht ? "ok" : "warning",
          "Shift coverage",
          `Early ${team.Früh} · Late ${team.Spät} · Night ${team.Nacht} · ${capacity}`,
        );
      }
    }
    const sample = gaps.find((g) => g.rule.startsWith("sample:"));
    if (sample || linkedWork) {
      const transport =
        work.some((w) => w.tasks.length) &&
        active.every(({ graph }, i) =>
          work[i].tasks.every((t) =>
            graph.edges.some(
              (e) =>
                e.kind === "material" &&
                e.to === t.id &&
                (e.minutes ||
                  graph.blocks.some(
                    (b) => b.id === e.from && b.kind === "transport",
                  )),
            ),
          ),
        );
      check(
        sample || !transport ? "warning" : "ok",
        "Sample transport",
        sample?.rationale ??
          (transport
            ? "Linked sample delivery includes travel."
            : "Some Lab work has no timed sample journey. Confirm where samples are collected."),
      );
    }
  }
  if (site.planner || scope === "planning" || scope === "receipt") {
    const team = departmentStaff(site).Planning;
    const none = !team.Früh && !team.Spät && !team.Nacht;
    const policy = site.planner;
    check(
      !policy ? "warning" : none ? "blocked" : "ok",
      "Planning decisions",
      !policy
        ? "Production planning is off. No staffed review of disruptions."
        : none
          ? "No planner can sign off the orders. Assign Planning staff in People."
          : (policy.recovery === "review"
              ? "Review reported disruptions"
              : "Keep original slots") +
            " · " +
            policy.minutes +
            " min for sign-off. Unplanned delays are unknown until observed.",
    );
    if (policy && none)
      note(
        "Planning coverage",
        "Release production orders.",
        "The active planning process has no people on any shift.",
        "Which shifts can sign off the plan?",
      );
  }
  const { measured, fitted, expert, assumed } = sources(study, scope, active);
  check(
    assumed || expert || !(measured + fitted) ? "warning" : "ok",
    "Distribution evidence",
    `${measured} measured · ${fitted} fitted · ${expert} expert · ${assumed} assumed. Counts exclude fixed values.`,
  );
  return summary();
}
