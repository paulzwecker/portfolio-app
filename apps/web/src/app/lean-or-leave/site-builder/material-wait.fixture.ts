import { inspectProcess } from "./week-process";
import { baselineV7Study } from "./baseline-v7";
import { materialFlow } from "./material-flow";
import type { WeekStudy } from "./week-study";

export type MaterialDelay = "approval" | "unload" | "inspection";

// One physical receipt, one batch, one changed block. Use a single 60 min
// review window so only the extra purchasing time can delay dispatch.
export function materialWaitStudy(delay?: MaterialDelay): WeekStudy {
  const study = baselineV7Study();
  const { site, plan } = study;
  const first = plan.orders[0];
  plan.orders = [
    {
      ...first,
      release: 180,
      target: first.target! / first.batches,
      batches: 1,
    },
  ];
  const base = site.materials!.find((m) => m.id === "base")!;
  base.deliveryLeadDays = 0;
  base.supplierLeadHours = 1;
  base.purchaseReviewHours = 1;

  const graph = materialFlow(site, site.products[0]);
  const stock = graph.blocks.find((b) => b.id === "inventory")!;
  stock.materialId = base.id;
  stock.amount = 125; // Match the A01 mixer call in an isolated process trial.
  stock.to = "stock";
  const lab = graph.blocks.find((b) => b.id === "inspection")!;
  delete lab.maxMinutes;
  lab.minutes = 60;
  lab.outcomes!.forEach((outcome, i) => {
    const branch = graph.edges.find((e) => e.when === outcome.id)!;
    outcome.id = branch.when = "result-" + i;
    outcome.probability = i ? 0 : 100;
  });

  graph.blocks.push(
    {
      id: "approval",
      groupId: "flow",
      kind: "activity",
      name: "Purchase approval",
      owner: "Purchasing",
      minutes: 60,
      people: 1,
    },
    {
      id: "unload",
      groupId: "receiving",
      kind: "activity",
      name: "Unload truck",
      owner: "Warehouse",
      minutes: 60,
      people: 1,
      inputRequired: true,
    },
  );
  graph.edges.find((e) => e.from === "open" && e.when === "no")!.to =
    "approval";
  graph.edges.find((e) => e.from === "receipt")!.to = "unload";
  graph.edges.push(
    { from: "approval", to: "purchase", kind: "information" },
    { from: "unload", to: "sample", kind: "material" },
  );
  if (delay) graph.blocks.find((b) => b.id === delay)!.minutes = 180;
  site.workflows!.push({ id: "goods", name: "Material flow", graph });
  site.inventory = [
    {
      modelId: "goods",
      groupId: "receiving",
      releaseId: inspectProcess(site, {
        stage: "receiving",
        modelId: "goods",
        groupId: "receiving",
        releaseId: "",
      }).exits.find((e) => !e.hold)!.id,
      inventoryId: stock.id,
      materialId: base.id,
      locationId: "stock",
      opening: 0,
    },
  ];
  return study;
}
