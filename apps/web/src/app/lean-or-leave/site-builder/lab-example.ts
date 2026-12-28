import type { Workflow } from "./werk-process";
import type { WeekStudy } from "./week-study";

// Opt-in teaching case. Both sides of the comparison receive the same
// inspection, so the variant changes only the Lab roster.
export function labExample(study: WeekStudy): WeekStudy {
  const { site, plan, options } = study;
  const lab = site.assets.find((a) => a.kind === "lab");
  const workflows = site.workflows ?? [];
  const id = "example-lot-release";
  if (
    !lab ||
    site.inventory?.length ||
    workflows.length >= 64 ||
    workflows.some((w) => w.id === id) ||
    !plan.orders.length ||
    plan.orders.some((o) => o.process || o.additionalProcesses)
  )
    throw Error("Open a fresh example plant to try the Lab comparison.");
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
