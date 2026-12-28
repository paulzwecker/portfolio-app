import type { Workflow } from "./werk-process";
import type { WeekStudy } from "./week-study";

const id = "example-lot-release";
export const exampleRequest =
  "Compare Lab shifts and costs with sample inspections over 1 week with 3 trials.";

export function requestsInspections(message: string) {
  return /\bwith sample inspections\b/i.test(message);
}

// Never replace real receiving links or an inventory service with a teaching case.
export function exampleLab({ site, plan }: Pick<WeekStudy, "site" | "plan">) {
  const workflows = site.workflows ?? [];
  if (
    site.inventory?.length ||
    workflows.length >= 64 ||
    workflows.some((w) => w.id === id) ||
    !plan.orders.length ||
    plan.orders.some((o) => o.process || o.additionalProcesses)
  )
    return;
  return site.assets.find((a) => a.kind === "lab");
}

// Both sides receive the same inspection, so only the Lab roster varies.
export function labExample(study: WeekStudy): WeekStudy {
  const { site, plan, options } = study;
  const workflows = site.workflows ?? [];
  const lab = exampleLab(study);
  if (!lab)
    throw Error(
      "Return to the current plant to use your own receiving checks.",
    );
  const inspection: Workflow = {
    id,
    name: "Example · Incoming lot inspection",
    graph: {
      groups: [],
      blocks: [
        {
          id: "sample",
          name: "Take sample",
          kind: "activity",
          minutes: 5,
          people: 1,
          owner: "Warehouse",
        },
        {
          id: "inspect",
          name: "Inspect incoming sample",
          kind: "activity",
          owner: "Lab",
          inputRequired: true,
          assetId: lab.id,
          minutes: 180,
          people: 1,
          durationDistribution: {
            kind: "triangular",
            params: [150, 180, 210],
            origin: "assumption",
          },
        },
      ],
      edges: [
        {
          from: "sample",
          to: "inspect",
          kind: "material",
          name: "Deliver sample",
          owner: "Warehouse",
          minutes: 10,
          people: 1,
        },
      ],
    },
  };
  return {
    ...study,
    site: { ...site, workflows: [...workflows, inspection] },
    options: { ...options, labSlots: Math.min(3, lab.capacity) },
    plan: {
      ...plan,
      orders: plan.orders.map((o) => ({
        ...o,
        process: { stage: "receiving", modelId: id, releaseId: "inspect" },
      })),
    },
  };
}
