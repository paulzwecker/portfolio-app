import { linkIssue } from "./inventory-runtime";
import { materialChains } from "./material-flow";
import { deliveryLeadDays } from "./material-policy";
import { isMachine, shiftName, type Shift, type Site } from "./model";
import type { ProcessBlock, ProcessGraph } from "./process-v7";
import { processResources } from "./process-v7-resources";
import { effectiveBlock, validateProcess } from "./process-v7-validation";
import { hierarchy } from "./v7-editor-layout";
import type { Workflow } from "./werk-process";

export type WorkflowFinding = {
  key: string;
  blockId?: string;
  component: string;
  purpose: string;
  priority: "high" | "medium" | "low";
  rationale: string;
  kind: "component" | "model" | "evidence";
  question: string;
};

// Use immutable local references, not the current caption or ordering. Imported
// identifiers can exceed the length of a finding key even without the rule.
function key(rule: string, id: string) {
  const full = rule + ":" + id;
  if (full.length <= 150 && /^[\w:./-]+$/.test(full)) return full;
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++)
    hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return rule + ":~" + (hash >>> 0).toString(36);
}

function short(value: string, limit = 58) {
  const label = value.replace(/[\p{Cc}\p{Cf}\p{Cs}\s]+/gu, " ").trim();
  return label.length <= limit
    ? label
    : label.slice(0, limit - 1).replace(/\p{Cs}$/u, "") + "…";
}

// Count only people actually eligible at each step. This is a feasibility
// check on an empty shift, not a forecast of concurrent resource contention.
function staffing(site: Site, graph: ProcessGraph, blocks: ProcessBlock[]) {
  const shifts = (Object.keys(shiftName) as Shift[]).map((shift) => ({
    label: shiftName[shift],
    pool: processResources(site, graph, { shift }),
  }));
  const assets = new Map(site.assets.map((a) => [a.id, a]));
  const needs = new Map<
    string,
    { block: ProcessBlock; required: number; label: string }
  >();
  function work(block: ProcessBlock) {
    const required = block.times?.length
      ? Math.min(...block.times.map((t) => t.people))
      : block.people;
    if (!required) return;
    const owner = shifts[0].pool.ownerOf(block);
    const asset = assets.get(block.assetId ?? "");
    const station = asset && isMachine(asset) ? asset.id : block.skillId;
    const skill =
      owner === "Production" ? (block.skillId ?? station) : undefined;
    const scope = skill ? JSON.stringify([station, skill]) : owner;
    if ((needs.get(scope)?.required ?? 0) >= required) return;
    needs.set(scope, {
      block,
      required,
      label: skill
        ? "Qualification · " + short(assets.get(skill)!.name)
        : owner + " staffing",
    });
  }
  blocks.forEach(work);
  for (const edge of graph.edges)
    if (edge.minutes && edge.people) {
      work({
        id: edge.from,
        kind: "activity",
        name: edge.name || "Handover",
        people: edge.people,
        owner:
          edge.owner ?? (edge.kind === "material" ? "Warehouse" : undefined),
      });
    }
  const findings: WorkflowFinding[] = [];
  for (const [scope, { block, required, label }] of needs) {
    const missing = shifts.filter(
      ({ pool }) => pool.available(block).length < required,
    );
    if (!missing.length) continue;
    findings.push({
      key: key("staff", scope),
      blockId: block.id,
      kind: "model",
      priority: missing.length === shifts.length ? "high" : "medium",
      component: label,
      purpose:
        "Cover the minimum crew for “" +
        short(block.name) +
        "” when it is scheduled.",
      rationale:
        "Minimum crew of " +
        required +
        " unavailable before any other work starts · " +
        missing.map((s) => s.label).join(", ") +
        ".",
      question:
        "Which shifts should cover this step, and who is qualified and available then?",
    });
  }
  return findings;
}

export function checkWorkflow(site: Site, model: Workflow): WorkflowFinding[] {
  const { graph } = model;
  const [problem] = validateProcess(site, graph);
  if (problem)
    return [
      {
        key: "validation",
        kind: "model",
        priority: "high",
        component: "Process validation",
        purpose:
          "Make the workflow executable before checking its dependencies.",
        rationale: short(problem, 240),
        question:
          "Can we correct the first issue in the process editor and run the checks again?",
      },
    ];
  const blocks = graph.blocks.map((b) => effectiveBlock(graph, b));
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const assets = new Map(site.assets.map((a) => [a.id, a]));
  const materials = new Map(site.materials?.map((m) => [m.id, m]));
  const chains = materialChains(graph);
  const groups = hierarchy(graph);
  const findings = staffing(site, graph, blocks);
  // Follow actual wiring across group boundaries. A retry leads back into
  // the same test and must not count as another supply path.
  const next = new Map(blocks.map((b) => [b.id, [] as ProcessBlock[]]));
  for (const edge of graph.edges)
    if (!edge.retryLimit) next.get(edge.from)!.push(byId.get(edge.to)!);
  function downstream(block: ProcessBlock) {
    const seen = new Set(next.get(block.id));
    for (const step of seen)
      for (const child of next.get(step.id)!) seen.add(child);
    return seen;
  }
  const receipts = blocks
    .filter((b) => b.flowRole === "receipt")
    .map((block) => {
      const inventory = chains.get(block.id)?.inventory;
      const path = groups.path(block.groupId);
      const policy = site.inventory?.find(
        (p) => p.modelId === model.id && path.some((g) => g.id === p.groupId),
      );
      return {
        block,
        inventory,
        policy,
        materialId:
          inventory?.materialId ?? block.materialId ?? policy?.materialId,
        after: downstream(block),
      };
    });
  // A deleted group can leave the plant-wide service attached to this
  // canvas even after the last visible receipt was removed. Preserve its
  // confirmed purchases and report the broken link for explicit repair.
  for (const policy of site.inventory ?? []) {
    if (
      policy.modelId !== model.id ||
      receipts.some((r) => r.policy === policy)
    )
      continue;
    const issue = linkIssue(site, policy);
    if (issue)
      findings.push({
        key: key("binding", policy.materialId),
        kind: "model",
        priority: "high",
        component: "Receiving link",
        purpose:
          "Keep the saved inventory and its confirmed purchases linked to a valid receipt.",
        rationale: short(issue, 240),
        question:
          "Which receiving group and release should supply the existing inventory?",
      });
  }
  const machine = (id?: string) => {
    const a = assets.get(id ?? "");
    return a && isMachine(a);
  };

  // A plant-wide receiving policy may deliberately live on another canvas.
  // Never advise adding a duplicate goods receipt for the same input.
  const checked = new Set<string>();
  for (const block of blocks) {
    if (block.kind !== "transport" || !machine(block.to)) continue;
    const m = materials.get(block.materialId ?? "");
    if (!m || deliveryLeadDays(site, m) === undefined || checked.has(m.id))
      continue;
    if (assets.get(block.from ?? "")?.place?.replenishment) continue;
    if (receipts.some((r) => r.materialId === m.id && r.after.has(block)))
      continue;
    checked.add(m.id);
    const existing = site.inventory?.find((p) => p.materialId === m.id);
    const issue = existing && linkIssue(site, existing);
    if (existing && !issue) continue;
    findings.push({
      key: key("receipt", m.id),
      blockId: block.id,
      kind: "model",
      priority: "high",
      component: "Goods receipt · " + short(m.name),
      purpose:
        "Supply " +
        short(assets.get(block.to!)!.name) +
        " only with approved material.",
      rationale: issue
        ? short(issue, 240)
        : "This route supplies purchased material without a matching upstream receipt or a linked inventory policy.",
      question:
        "Which receipt and release steps make this material available, or is it already approved at the start?",
    });
  }

  const holds = new Map<ProcessBlock, boolean>();
  for (const { block, inventory, policy, after } of receipts) {
    const problem = policy && linkIssue(site, policy);
    if (problem || (!inventory && !policy))
      findings.push({
        key: key("stock", block.id),
        blockId: block.id,
        kind: "model",
        priority: "high",
        component: "Stock and purchase coverage",
        purpose:
          "Check released stock and confirmed deliveries before creating a new purchase.",
        rationale: problem
          ? short(problem, 240)
          : "This receipt has no inventory binding. A successful process test alone does not reserve stock for weekly orders.",
        question:
          "What stock is already approved, which deliveries are confirmed and when should Purchasing order the shortage?",
      });
    const production = [...after].some(
      (b) => b.kind === "activity" && machine(b.assetId),
    );
    for (const step of after) {
      if (step.flowRole === "quarantine")
        holds.set(step, production || !!holds.get(step));
    }
  }

  for (const [step, production] of holds) {
    const response = [...downstream(step)];
    const notice = graph.edges.some(
      (e) =>
        e.from === step.id &&
        e.kind === "information" &&
        e.owner === "Planning" &&
        !!e.minutes,
    );
    if (!notice && !response.some((b) => b.owner === "Planning"))
      findings.push({
        key: key("feedback", step.id),
        blockId: step.id,
        kind: "model",
        priority: "medium",
        component: "Quarantine notice to Planning",
        purpose: "Give Planning a confirmed reason to review affected orders.",
        rationale: "The hold has no downstream Planning step on this canvas.",
        question:
          "Who tells Planning about the hold, and how long after the result does the planner learn of it?",
      });
    if (
      production &&
      !response.some(
        (b) =>
          b.flowRole === "purchase" ||
          b.flowRole === "reserve" ||
          b.owner === "Purchasing",
      )
    )
      findings.push({
        key: key("replacement", step.id),
        blockId: step.id,
        kind: "component",
        priority: "medium",
        component: "Replacement lot after quarantine",
        purpose:
          "Reassign a blocked order to an approved substitute lot or request a replacement.",
        rationale:
          "The hold path does not request or reserve a replacement. A weekly allocation can stop when its lot is held.",
        question:
          "Should the order remain blocked, or do we need a reusable rule for selecting and approving a replacement lot?",
      });
  }

  for (const b of blocks) {
    if (b.flowRole === "inventory") {
      const material = materials.get(b.materialId!)!;
      if (material.deliveryLeadDays === undefined)
        findings.push({
          key: key("lead", material.id),
          blockId: b.id,
          kind: "evidence",
          priority: "medium",
          component: "Supplier lead time · " + short(material.name),
          purpose:
            "Schedule purchases early enough to cover production demand.",
          rationale:
            "The material uses the default purchase lead time of " +
            deliveryLeadDays(site, material) +
            " days.",
          question:
            "What lead time does the supplier commit to before any unplanned delay?",
        });
    }
    if (
      b.flowRole === "await" &&
      b.minutes &&
      !b.signal &&
      !b.maxMinutes &&
      !b.durationDistribution &&
      !b.times?.length
    ) {
      findings.push({
        key: key("delivery", b.id),
        blockId: b.id,
        kind: "evidence",
        priority: "medium",
        component: "Delivery delay evidence",
        purpose:
          "Separate the promised arrival from any delay observed during execution.",
        rationale:
          "This process uses a fixed wait of " +
          b.minutes +
          " min for delivery.",
        question:
          "What are the confirmed delivery time and the observed frequency and length of delays?",
      });
    }
    if (!b.outcomes) continue;
    if (!b.outcomeSource || b.outcomeSource.origin === "assumption")
      findings.push({
        key: key("outcomes", b.id),
        blockId: b.id,
        kind: "evidence",
        priority: "low",
        component: "Outcome probabilities · " + short(b.name),
        purpose: "Ground the simulated result frequencies in observed data.",
        rationale:
          "The probabilities are assumptions or have no recorded source.",
        question:
          "What records or expert estimates support the probabilities for each outcome?",
      });
    if (!b.inputRequired || !b.assetId || assets.get(b.assetId)?.kind !== "lab")
      continue;
    const sample = graph.edges.some((e) => {
      if (e.to !== b.id || e.kind !== "material" || e.minutes) return false;
      const source = byId.get(e.from)!;
      return source.kind !== "transport" && source.assetId !== b.assetId;
    });
    if (sample)
      findings.push({
        key: key("sample", b.id),
        blockId: b.id,
        kind: "model",
        priority: "medium",
        component: "Sample transport to the lab",
        purpose: "Account for travel and the person carrying the sample.",
        rationale:
          "Material reaches “" +
          short(b.name) +
          "” directly with no transfer time or explicit transport step.",
        question:
          "Is the sample taken in the lab, or who delivers it and how long does the trip take?",
      });
  }
  const order = { high: 0, medium: 1, low: 2 };
  return Array.from(new Map(findings.map((f) => [f.key, f])).values()).sort(
    (a, b) => order[a.priority] - order[b.priority],
  );
}
