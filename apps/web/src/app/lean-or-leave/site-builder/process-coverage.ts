import { inventorySources, linkIssue } from "./inventory-runtime";
import { plannedPurchases } from "./material-needs";
import { compileProcesses } from "./week-process";
import { materialChains } from "./material-flow";
import type { Site } from "./model";
import type { ProcessGraph, ProcessBlock } from "./process-v7";
import { purchasePath } from "./purchase-workflow";
import { hierarchy } from "./v7-editor-layout";
import { orderProcesses, type WeekPlan } from "./week-model";

// Inventory and order-level receiving can each be valid in isolation, but
// the same ingredient must never be credited by both. Reuse the calendar
// checks, including group boundaries and the actual selected release.
export function weeklyLinkIssues(site: Site, plan: WeekPlan) {
  const { models, issues } = compileProcesses(site, plan);
  if (
    !issues.length &&
    site.inventory?.length &&
    [...models.values()].some((stages) => stages.has("receiving"))
  ) {
    inventorySources(site, models, issues, plannedPurchases(site, [plan]));
  }
  return issues;
}

// Describe the executable boundary of this particular use. A second copy of
// the same library definition has its own bindings and is not implicitly live.
export function processCoverage(
  site: Site,
  model: ProcessGraph,
  modelId: string,
  block: ProcessBlock,
  plan: WeekPlan,
  operation = false,
  routeBased = false,
) {
  const groups = new Set(
    hierarchy(model)
      .path(block.groupId)
      .map((g) => g.id),
  );
  const uses = plan.orders.filter((o) =>
    orderProcesses(o).some(
      (p) => p.modelId === modelId && (!p.groupId || groups.has(p.groupId)),
    ),
  );
  if (uses.length) {
    // Keep siblings in the same delivery together when validating their
    // releases, even when the selected block belongs to only one group.
    const deliveries = new Set(
      uses.flatMap((o) =>
        orderProcesses(o).flatMap((p) => (p.deliveryId ? [p.deliveryId] : [])),
      ),
    );
    const orders = deliveries.size
      ? plan.orders.filter(
          (o) =>
            uses.includes(o) ||
            orderProcesses(o).some(
              (p) => p.deliveryId && deliveries.has(p.deliveryId),
            ),
        )
      : uses;
    const hint = weeklyLinkIssues(site, { ...plan, orders })[0];
    if (hint) return { label: "Check weekly link", hint };
  }
  const links = site.inventory?.filter((p) => p.modelId === modelId) ?? [];
  if (links.length) {
    const chains = materialChains(model);
    for (const policy of links) {
      const inventory = policy.inventoryId;
      const supply = inventory && chains.get(inventory)?.pick?.groupId;
      const approval =
        inventory &&
        purchasePath(model, inventory, chains).approval?.graph.blocks.some(
          (b) => b.id === block.id,
        );
      // Reads may inherit a material from their enclosing inventory. Only
      // executing services and the ledger's actual roles run in the week.
      const ledger =
        block.flowRole &&
        block.flowRole !== "reorder" &&
        inventory &&
        chains.get(block.id)?.inventory?.id === inventory;
      const receiving = groups.has(policy.groupId);
      const picking = supply && groups.has(supply);
      if (!receiving && !picking && !ledger && !approval) continue;
      const problem = linkIssue(site, policy);
      if (problem) return { label: "Check weekly link", hint: problem };
      const name =
        site.materials?.find((m) => m.id === policy.materialId)?.name ??
        policy.materialId;
      if (receiving || picking || approval)
        return {
          label: "Linked to week",
          hint:
            name +
            " · " +
            (receiving
              ? "Receipt and release"
              : picking
                ? "Picking and supply"
                : "New purchases only"),
        };
      return {
        label: "Inventory rule",
        hint:
          name +
          " · The week uses quantities, reservations and due dates. The inventory rule controls these branches.",
      };
    }
  }
  if (uses.length)
    return {
      label: "Linked to week",
      hint:
        "Assigned to " +
        uses
          .map((o) => o.id)
          .slice(0, 4)
          .join(", ") +
        (uses.length > 4 ? " and " + (uses.length - 4) + " more" : "") +
        ". The run checks the selected release step.",
    };
  if (operation)
    return {
      label: "Equipment recipe",
      hint: "Weekly machine work uses the approved recipe. Local block overrides apply to the process test.",
    };
  if (
    routeBased &&
    block.kind === "event" &&
    ["order", "planned"].includes(block.id)
  )
    return {
      label: "Plan event",
      hint:
        block.id === "order"
          ? "The order sets the earliest start. The operation must still wait for resources and material."
          : "The plan reserves inputs before the production release.",
    };
  return {
    label: "Process test",
    hint: "This block has no weekly assignment. The week uses plant rules and explicitly linked processes.",
  };
}
