import { processJob } from "./week-process-runtime";
import { lotFacts, receiptCounter } from "./receipt-rule";
import type { ProcessFacts } from "./process-data";
import type { Site } from "./model";
import { materialChains } from "./material-flow";
import { purchasePath } from "./purchase-workflow";
import type { InventoryLot } from "./inventory-ledger";
import {
  inventoryIssue,
  type InventoryPolicy,
  type InventoryRecord,
  type StockUse,
} from "./inventory-policy";
import type { plannedPurchases } from "./procurement-plan";
import type { WeekCalendar } from "./week-calendar";
import { stopped } from "./week-isolation";
import type { WeekLot, WeekOrder } from "./week-model";
import {
  inspectProcess,
  type ScheduledProcess,
  type ProcessSchedule,
} from "./week-process";
import { WeekProcesses } from "./week-process-runtime";

type Call = () => void;
type Source = {
  policy: InventoryPolicy;
  receiving: ScheduledProcess;
  approval?: ScheduledProcess;
  issue?: ScheduledProcess;
  name: string;
};
type Stock = {
  row: InventoryRecord;
  source: Source;
  waiting: Set<Call>;
  index: number;
};
type Allocation = { stock: Stock; use: StockUse };
type Purchases = ReturnType<typeof plannedPurchases>;

// Do not let an unavailable delivery fact turn into a lost lot at runtime.
// The purchasing and receiving services can be shared by multiple orders.
function dataSourceIssue(
  graph: ScheduledProcess["graph"],
  materialId: string,
  stage: "Receiving" | "Purchasing" | "Material supply",
) {
  for (const block of graph.blocks) {
    const read = block.read;
    if (!read) continue;
    const label = stage + " · " + block.name + " · ";
    if (block.materialId && block.materialId !== materialId)
      return label + "Select the material linked to this inventory.";
    if (
      (read === "orderDue" || read === "orderRelease") &&
      stage !== "Material supply"
    )
      return (
        label +
        "A delivery can serve several orders. Read order dates from preparation."
      );
    if (
      (read === "inspectionDue" || read === "deliveryNumber") &&
      stage !== "Receiving"
    )
      return label + "Count actual arrivals inside Receiving.";
    if (read === "supplierQualified" && stage === "Material supply")
      return (
        label +
        "One issue can combine several suppliers. Check qualification inside Receiving."
      );
  }
}

// One material policy applies plant-wide, including orders for other products.
// Only its receipt group is scheduled on arrival. Picking belongs to the consumer.
export function inventorySources(
  site: Site,
  models: ProcessSchedule,
  issues: string[],
  purchases?: Purchases,
) {
  const policies = new Map<string, Source>();
  for (const p of site.inventory ?? []) {
    const problem = inventoryIssue(site, p);
    if (problem) {
      issues.push(problem);
      continue;
    }
    const name = site.materials!.find((m) => m.id === p.materialId)!.name;
    const binding = {
      stage: "receiving" as const,
      modelId: p.modelId,
      groupId: p.groupId,
      releaseId: p.releaseId,
      seed: p.seed,
    };
    const check = inspectProcess(site, binding);
    if (check.graph?.blocks.some((b) => b.cargoAction === "supply"))
      check.issues.push(
        "A material demand cannot also credit a purchase. Bind it to the consuming order.",
      );
    if (check.issues.length || !check.graph || !check.releaseBlock) {
      issues.push(
        name +
          " · Receiving · " +
          (check.issues[0] ?? "Choose a release step."),
      );
      continue;
    }
    const { graph, releaseBlock, productId } = check;
    if (
      graph.blocks.some((b) => b.materialId && b.materialId !== p.materialId)
    ) {
      issues.push(name + " · Check the material on the receiving group.");
      continue;
    }
    if (
      !p.inventoryId &&
      site.workflows
        ?.find((m) => m.id === p.modelId)
        ?.graph.groups.find((g) => g.id === p.groupId)?.shared &&
      !graph.blocks.some(
        (b) =>
          b.kind === "transport" &&
          b.to === p.locationId &&
          b.materialId === p.materialId,
      )
    ) {
      issues.push(
        name +
          " · Update the linked receiving material and destination in Processes.",
      );
      continue;
    }
    const receivingIssue = dataSourceIssue(graph, p.materialId, "Receiving");
    if (receivingIssue) {
      issues.push(name + " · " + receivingIssue);
      continue;
    }
    const receiving: ScheduledProcess = {
      graph,
      releaseBlock,
      productId,
      binding,
      materials: new Set([p.materialId]),
    };
    const entry: Source = { receiving, name, policy: p };
    if (p.inventoryId) {
      const workflow = site.workflows!.find((m) => m.id === p.modelId)!;
      const flow = workflow.graph;
      const chains = materialChains(flow);
      const path = purchasePath(flow, p.inventoryId, chains);
      if (path.issue) {
        issues.push(name + " · Purchasing · " + path.issue);
        continue;
      }
      if (path.approval) {
        // Apply the same resource, signal and release checks as any other
        // service. The projection is ephemeral, never a second saved model.
        const purchase = {
          ...binding,
          groupId: undefined,
          releaseId: path.approval.releaseBlock,
        };
        const checked = inspectProcess(
          { ...site, workflows: [{ ...workflow, graph: path.approval.graph }] },
          purchase,
        );
        if (checked.issues.length) {
          issues.push(name + " · Purchasing · " + checked.issues[0]);
          continue;
        }
        const approvalIssue = dataSourceIssue(
          path.approval.graph,
          p.materialId,
          "Purchasing",
        );
        if (approvalIssue) {
          issues.push(name + " · " + approvalIssue);
          continue;
        }
        entry.approval = { ...receiving, ...path.approval, binding: purchase };
      }
      const {
        pick,
        issue,
        ready,
        receiving: group,
        release: putaway,
      } = chains.get(p.inventoryId) ?? {};
      // A standalone inventory node may use a manually chosen receiving
      // process and the standard plant supply service.
      if (!pick && !issue && !ready && !group) {
        policies.set(p.materialId, entry);
        continue;
      }
      if (!pick || !issue || !group || group.id !== p.groupId) {
        issues.push(
          name +
            " · Reconnect the pick, issue and receiving steps in Processes.",
        );
        continue;
      }
      if (
        !putaway ||
        !graph.edges.some((e) => e.from === putaway.id && e.to === releaseBlock)
      ) {
        issues.push(
          name + " · Select the Putaway output to release received stock.",
        );
        continue;
      }
      const supply = {
        stage: "preparation" as const,
        modelId: p.modelId,
        groupId: pick.groupId,
        releaseId: "",
        seed: p.seed,
      };
      const exit = inspectProcess(site, supply).exits.filter((e) => !e.hold);
      // One readiness signal can feed several ports on a product route.
      // All of those ports fire together, so one is enough for the calendar.
      const outputs = ready
        ? exit.filter(
            (e) =>
              e.id === ready.id ||
              e.id.startsWith("out:[" + JSON.stringify(ready.id) + ","),
          )
        : exit;
      if (
        !pick.groupId ||
        pick.groupId !== issue.groupId ||
        !outputs.length ||
        outputs.length !== exit.length ||
        (!ready && outputs.length !== 1)
      ) {
        issues.push(
          name +
            " · Keep pick and issue in one supply group with a single release.",
        );
        continue;
      }
      supply.releaseId = outputs[0].id;
      const task = inspectProcess(site, supply);
      if (task.issues.length || !task.graph || !task.releaseBlock) {
        issues.push(
          name +
            " · Material supply · " +
            (task.issues[0] ?? "Check the release."),
        );
        continue;
      }
      if (entry.approval) {
        const used = new Set(
          [...graph.blocks, ...task.graph.blocks].map((b) => b.id),
        );
        const duplicate = entry.approval.graph.blocks.find((b) =>
          used.has(b.id),
        );
        if (duplicate) {
          issues.push(
            duplicate.name +
              " · Keep purchasing steps outside the receiving and supply groups to run them only once.",
          );
          continue;
        }
      }
      const issueProblem = dataSourceIssue(
        task.graph,
        p.materialId,
        "Material supply",
      );
      if (issueProblem) {
        issues.push(name + " · " + issueProblem);
        continue;
      }
      entry.issue = {
        ...receiving,
        binding: supply,
        releaseBlock: task.releaseBlock,
        graph: task.graph,
      };
    }
    policies.set(p.materialId, entry);
  }
  for (const [order, stages] of models) {
    const check = stages.get("receiving");
    if (!check) continue;
    const conflict = Array.from(policies.values()).find(
      (s) =>
        check.materials.has(s.policy.materialId) ||
        (!check.materials.size &&
          purchases?.lots.some(
            (l) =>
              l.materialId === s.policy.materialId &&
              l.uses.some(
                (u) =>
                  u.operation.startsWith(order.id + "-") &&
                  u.operation.endsWith("-mix"),
              ),
          )),
    );
    if (conflict)
      issues.push(
        order.id +
          " · " +
          conflict.name +
          " already uses a delivery workflow. Restore the standard order check to avoid duplicate receiving.",
      );
  }
  return policies;
}

export function linkIssue(site: Site, policy: InventoryPolicy) {
  const issues: string[] = [];
  inventorySources({ ...site, inventory: [policy] }, new Map(), issues);
  return issues[0];
}

export function startInventory(
  site: Site,
  calendar: WeekCalendar,
  purchases: Purchases,
  models: ProcessSchedule,
  orders: WeekOrder[] = [],
  planner?: import("./planner-runtime").PlannerRuntime,
  dynamic?: ReturnType<typeof import("./dynamic-materials").dynamicMaterials>,
  purchasing?: import("./purchase-timing").Purchasing,
) {
  const orderBook = new Map(orders.map((o) => [o.id, o]));
  const { result } = calendar;
  result.issues.push(...purchases.inventoryIssues);
  const profiles = inventorySources(site, models, result.issues, purchases);
  if (result.issues.length || !profiles.size) return;
  const processes = (calendar.processes = new WeekProcesses(
    site,
    calendar,
    models,
    Array.from(profiles.values()).flatMap((s) => [
      s.receiving,
      ...(s.issue ? [s.issue] : []),
      ...(s.approval ? [s.approval] : []),
    ]),
  ));
  const records: InventoryRecord[] = (result.inventory = []);
  const stocks = new Map<string, Stock>();
  const allocation = new Map<string, Allocation[]>();
  // A pick freezes the actual allocations. Until then the ledger may change.
  function assignedTo(operation: string): Allocation[] {
    return (
      allocation.get(operation) ??
      purchases.reservations
        .get(operation)
        ?.flatMap(({ lotId, amount }) => {
          const stock = stocks.get(lotId);
          return stock ? [{ stock, use: { operation, lotId, amount } }] : [];
        })
        .sort((a, b) => a.stock.index - b.stock.index) ??
      []
    );
  }
  const earlier: { at: number; start: Call }[] = [];
  const countReceipt = receiptCounter();
  // Only released, non-expired physical stock is visible to an executing
  // block. Scheduled receipts and other products never become free stock.
  function stockAt(materialId: string) {
    return records.reduce(
      (n, r) =>
        n +
        (r.materialId === materialId &&
        r.status === "released" &&
        (r.expires === undefined || r.expires > calendar.now)
          ? r.remaining
          : 0),
      0,
    );
  }
  const sequence = new Map<string, number>();
  const indices = new Map<string, number>();
  // Delay draws can change arrival order. Keep the trial seed tied to
  // the planned delivery even if another truck overtakes it.
  for (const item of [...purchases.lots].sort(
    (a, b) => a.plannedAt - b.plannedAt || a.id.localeCompare(b.id),
  )) {
    if (item.source === "stock" || !profiles.has(item.materialId)) continue;
    const index = sequence.get(item.materialId) ?? 0;
    sequence.set(item.materialId, index + 1);
    indices.set(item.id, index);
  }
  const operations = new Map(
    Array.from(purchases.reservations.keys())
      .sort()
      .map((id, i) => [id, i]),
  );
  const pendingWaits = new Set<Call>();

  function delivery(lot: InventoryLot, source: Source) {
    const { policy, name, receiving } = source;
    const inStore = lot.source === "stock";
    const timed = lot.purchase && purchasing;
    const approval = lot.source === "purchase" ? source.approval : undefined;
    const row: InventoryRecord = {
      id: lot.id,
      source: lot.source,
      materialId: lot.materialId,
      quantity: lot.quantity,
      status: inStore ? "released" : "due",
      arrival: (planner && !inStore) || timed ? lot.plannedAt : lot.arrival,
      ...(planner &&
        lot.source === "purchase" && { reason: "Awaiting production plan" }),
      remaining: lot.quantity,
      issued: 0,
      readyAt: inStore ? 0 : undefined,
      expires:
        !timed && (!planner || inStore) && !approval && policy.shelfLifeHours
          ? lot.arrival + policy.shelfLifeHours * 60
          : undefined,
    };
    records.push(row);
    const stock: Stock = {
      row,
      source,
      waiting: new Set(),
      index: stocks.size,
    };
    stocks.set(row.id, stock);
    dynamic?.register(row);
    timed?.register(lot, row);
    if (inStore) return;
    const schedule = (at: number, start: Call) => {
      if (at < 0) {
        // A pre-week approval can schedule a new inbound event while the
        // earlier queue is already running. Insert after same-time arrivals.
        if (calendar.now < 0) {
          const next = earlier.findIndex((e) => e.at > at);
          earlier.splice(next < 0 ? earlier.length : next, 0, { at, start });
        } else earlier.push({ at, start });
      } else
        calendar.at(at, () => {
          if (lot.quantity > 0) start();
        });
    };
    const observed = (reason: string) =>
      planner?.incident(
        lot.uses.map((u) => u.operation),
        name + " · " + reason,
      );
    if (planner && lot.source === "confirmed") {
      // A missed promise is known at the due minute, not at plan creation.
      calendar.at(
        Math.max(0, lot.plannedAt),
        () => {
          if (row.status === "due") observed("Confirmed delivery overdue");
        },
        true,
      );
    }
    const notify = () => {
      for (const wake of [...stock.waiting]) wake();
      stock.waiting.clear();
    };
    const n = indices.get(lot.id)!;

    // A purchase approval concerns the entire requirement that triggered
    // this order, even when part of it comes from already released stock.
    const requirement = approval
      ? purchases.lines.find(
          (line) =>
            line.containers > 0 && line.shares.some((r) => r.lotId === lot.id),
        )
      : undefined;
    const base = (requested?: number): ProcessFacts =>
      lotFacts(lot, stockAt(lot.materialId), requested);
    const receive = () => {
      row.status = "checking";
      row.arrival = calendar.now;
      if (policy.shelfLifeHours)
        row.expires = calendar.now + policy.shelfLifeHours * 60;
      // Independent of any consuming batch, including one that never starts.
      const inbound = processJob(lot.id, name);
      const { facts, supplierId } = countReceipt(policy, lot);
      row.deliveryNumber = facts.deliveryNumber;
      row.supplierId = supplierId;
      if (receiving.graph.blocks.some((b) => b.read === "inspectionDue"))
        row.inspectionDue = !!facts.inspectionDue;

      processes.start(
        inbound,
        receiving,
        n,
        (run) => {
          row.status = run.released ? "released" : "held";
          if (run.released) {
            row.readyAt = calendar.now;
            dynamic?.received(lot);
          } else
            row.reason =
              run.result.issues[0] ?? "Quarantined · Release not reached";
          notify();
        },
        lot.id,
        () => ({ ...base(), ...facts }),
      );
      row.inspection = inbound.process;
    };
    const orderPurchase = () => {
      if (planner && lot.source === "purchase") {
        row.reason = undefined;
        row.arrival = Math.max(calendar.now, lot.plannedAt);
        calendar.at(
          row.arrival,
          () => {
            if (lot.quantity > 0 && row.status === "due")
              observed("Planned delivery outstanding");
          },
          true,
        );
      }

      const earliest = planner ? calendar.now : -Infinity;
      const requestAt = Math.max(
        earliest,
        lot.purchase?.requestAt ?? lot.plannedAt,
      );
      // Untimed purchases retain the original independent arrival and
      // approval gates. Timed shipments cannot depart before approval.
      let arrived = false;
      let approved = !approval;
      const cleared = () => {
        if (timed) {
          const at = timed.approve(lot, calendar.now);
          if (at === calendar.now) receive();
          else schedule(at, receive);
        } else {
          approved = true;
          if (arrived) receive();
        }
      };
      if (approval || timed) {
        schedule(requestAt, () => {
          if (!approval) {
            timed!.request(lot);
            return cleared();
          }
          const purchase = processJob(lot.id, name);
          timed?.request(lot, () => {
            // The process engine releases staff and any held resources
            // on its next dispatch, retaining only work already performed.
            purchase.status = "blocked";
            purchase.reason = "Purchase no longer required";
          });
          processes.start(
            purchase,
            approval,
            n,
            (run) => {
              if (!run.released) {
                timed?.reject(lot);
                row.status = "held";
                row.reason = run.result.issues[0] ?? "Purchase not approved";
                notify();
                return;
              }
              cleared();
            },
            lot.id,
            () => ({
              ...base(requirement?.quantity),
              supplierQualified: Number(!!policy.suppliers?.[0]?.qualified),
            }),
          );
          row.approval = purchase.process;
        });
      }
      if (timed) return;
      const inbound =
        planner && lot.source === "purchase"
          ? Math.max(calendar.now, lot.plannedAt) +
            (lot.arrival - lot.plannedAt)
          : lot.arrival;
      schedule(inbound, () => {
        arrived = true;
        if (approved) receive();
      });
    };
    if (planner && lot.source === "purchase")
      planner.afterSignoff(orderPurchase);
    else orderPurchase();
  }
  for (const lot of purchases.lots) {
    const source = profiles.get(lot.materialId);
    if (source) delivery(lot, source);
  }
  processes.beforeWeek(earlier.sort((a, b) => a.at - b.at));

  function gate(
    lot: WeekLot,
    operation: string,
    at: number,
    next: Call,
    stop: (reason: string) => void,
    mixerId?: string,
  ) {
    if (stopped(lot, operation)) return;
    const allocations = assignedTo(operation);
    if (!allocations.length) return next();
    dynamic?.lock(operation);
    allocation.set(operation, allocations);
    const supplies = [...new Set(allocations.map((a) => a.stock))];
    (lot.stockUses ??= []).push(...allocations.map((a) => a.use));
    const begin = Math.max(calendar.now, at);
    function recordWait(
      status: "released" | "held" | "pending",
      end: number,
      blockingId?: string,
    ) {
      if (end <= begin) return;
      calendar.log(
        lot,
        supplies[0].source.policy.locationId,
        "wait",
        "Material release · " + operation,
        begin,
        end,
        mixerId
          ? {
              materialWait: {
                machineId: mixerId,
                operation,
                status,
                ...(blockingId && { blockingId }),
              },
            }
          : {},
      );
    }
    function close() {
      pendingWaits.delete(endWait);
      for (const s of supplies) s.waiting.delete(wake);
    }
    let finished = false;
    const fail = (reason: string) => {
      close();
      finished = true;
      stop(reason);
    };
    function usable() {
      if (finished || lot.status !== "open" || stopped(lot, operation)) {
        close();
        return false;
      }
      for (const { row, source } of supplies) {
        if (
          row.status === "held" ||
          (row.expires !== undefined && calendar.now >= row.expires)
        ) {
          if (row.status !== "held") row.status = "expired";
          // An inspection can stop a waiting batch. Do not lose elapsed time
          // or include time spent picking after the release.
          if (mixerId && pendingWaits.has(endWait))
            recordWait("held", calendar.now, row.id);
          fail(
            source.name +
              " · " +
              row.id +
              " · " +
              (row.reason ?? "Shelf life expired"),
          );
          return false;
        }
      }
      return true;
    }
    function wake() {
      if (!usable()) return;
      const pending = supplies.find((s) => s.row.status !== "released");
      if (pending) {
        pendingWaits.add(endWait);
        lot.reason =
          "Inbound · " + pending.source.name + " · " + pending.row.id;
        for (const s of supplies)
          if (s.row.status !== "released") s.waiting.add(wake);
        return;
      }
      close();
      recordWait("released", calendar.now);
      const tasks = [...new Set(supplies.map((s) => s.source))].filter(
        (s) => s.issue,
      );
      let left = tasks.length;
      const issue = () => {
        if (!usable()) return;
        finished = true;
        for (const {
          stock: { row },
          use,
        } of allocations) {
          row.issued += use.amount;
          row.remaining = Math.max(0, row.quantity - row.issued);
          use.issuedAt = calendar.now;
          const ready =
            purchases.byInput.get(operation) ?? new Map<string, number>();
          ready.set(row.materialId, calendar.now);
          purchases.byInput.set(operation, ready);
        }
        next();
      };
      if (!left) return issue();
      lot.reason = "Picking materials · " + operation;
      for (const source of tasks) {
        const work = processJob(lot.id, source.name);
        const materialId = source.policy.materialId;
        const assigned = allocations.filter((a) => a.stock.source === source);
        const quantity = assigned.reduce((n, a) => n + a.use.amount, 0);
        const matchingOrder = orderBook.get(lot.orderId);
        const specific =
          assigned.length === 1 ? assigned[0].stock.row : undefined;
        processes.start(
          work,
          source.issue!,
          operations.get(operation) ?? 0,
          (run) => {
            if (!usable()) return;
            if (!run.released) fail("Issue blocked · " + source.name);
            else if (--left === 0) issue();
          },
          operation,
          () => ({
            materialId,
            inventory: stockAt(materialId),
            demand: quantity,
            reserved: quantity,
            lotQuantity: specific?.quantity,
            orderRelease: matchingOrder?.release,
            orderDue: matchingOrder?.due,
          }),
        );
        if (work.process) (lot.stockRuns ??= []).push(work.process);
      }
    }
    if (begin > calendar.now) calendar.at(begin, wake);
    else wake();
    function endWait() {
      if (
        !finished &&
        lot.status === "open" &&
        begin < calendar.end &&
        supplies.some((s) => s.waiting.has(wake))
      )
        recordWait("pending", calendar.end);
      close();
    }
  }
  function close() {
    for (const waiting of pendingWaits) waiting();
    if (dynamic) result.inventory = records.filter((row) => row.quantity > 0);
    for (const row of records)
      if (
        row.status === "released" &&
        row.remaining > 0 &&
        row.expires !== undefined &&
        row.expires <= calendar.end
      )
        row.status = "expired";
  }
  const names = new Map(site.materials?.map((m) => [m.id, m.name]));
  return {
    // The gate observes real receipts, including delay and refusal. Never
    // postpone its call to a sampled future arrival for the same input.
    otherArrival(operation: string) {
      let latest: { at: number; material: string } | undefined;
      for (const [id, at] of purchases.byInput.get(operation) ?? [])
        if (!profiles.has(id) && (!latest || latest.at < at))
          latest = { at, material: names.get(id) ?? id };
      return latest;
    },
    gate,
    close,
    picked: (operation: string) => allocation.has(operation),
    uses: (operation: string) => assignedTo(operation).length > 0,
    read(operation: string, materialId: string) {
      if (!profiles.has(materialId)) return {};
      const current = assignedTo(operation).filter(
        (a) => a.stock.row.materialId === materialId,
      );
      return {
        inventory: stockAt(materialId),
        reserved: current.reduce(
          (sum, a) => sum + (a.use.issuedAt === undefined ? a.use.amount : 0),
          0,
        ),
      };
    },
  };
}
