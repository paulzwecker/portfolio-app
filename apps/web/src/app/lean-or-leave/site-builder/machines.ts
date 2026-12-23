import { contained } from "./geometry";
import {
  isMachine,
  setProducts,
  type Asset,
  type Site,
  type Product,
  type Step,
} from "./model";
import { assignMachines } from "./process-helpers";

// Candidate origins at obstacle edges also find tight gaps without a grid scan.
export function positionMachine(site: Site, machine: Asset) {
  const halls = site.assets.filter((a) => a.kind === "hall");
  const obstacles = site.assets.filter((a) => a.kind !== "hall");
  for (const area of [
    ...halls,
    { x: 0, y: 0, width: site.width, height: site.height },
  ]) {
    if (area.width < machine.width || area.height < machine.height) continue;
    const nearby = obstacles.filter(
      (a) =>
        a.x < area.x + area.width &&
        a.y < area.y + area.height &&
        a.x + a.width > area.x &&
        a.y + a.height > area.y,
    );
    for (const clearance of [1, 0]) {
      const xs = new Set([
        area.x + clearance,
        ...nearby.map((a) => a.x + a.width + clearance),
      ]);
      const ys = new Set([
        area.y + clearance,
        ...nearby.map((a) => a.y + a.height + clearance),
      ]);
      for (const y of ys)
        for (const x of xs) {
          const candidate = { ...machine, x, y };
          if (
            contained(candidate, area) &&
            nearby.every(
              (a) =>
                a.x + a.width + clearance <= x ||
                x + machine.width + clearance <= a.x ||
                a.y + a.height + clearance <= y ||
                y + machine.height + clearance <= a.y,
            )
          )
            return candidate;
        }
    }
  }
}

export function assignQualification(
  site: Site,
  machineId: string,
  productId: string,
  stepId: string,
  field: "machines" | "rework",
  qualified: boolean,
) {
  const machine = site.assets.find((a) => a.id === machineId);
  const product = site.products.find((p) => p.id === productId);
  const step = product?.steps.find((s) => s.id === stepId);
  if (
    !machine ||
    !isMachine(machine) ||
    !product ||
    !step ||
    step[field].includes(machineId) === qualified
  )
    return site;
  if (
    field === "machines"
      ? machine.kind !== step.kind
      : machine.kind === "mixer" || step.kind === "mixer"
  )
    return site;
  const ids = qualified
    ? [...step[field], machineId]
    : step[field].filter((id) => id !== machineId);
  const updated =
    field === "machines"
      ? assignMachines(product, step, ids)
      : {
          ...product,
          steps: product.steps.map((s) =>
            s === step ? { ...s, rework: ids } : s,
          ),
        };
  return setProducts(
    site,
    site.products.map((p) => (p === product ? updated : p)),
  );
}

// Apply a material group together so a shared source recipe remains shared.
export function qualifyGroup(
  site: Site,
  machine: Asset,
  group: { product: Product; step: Step }[],
  approved: boolean,
) {
  const products = site.products.map((product) => {
    const steps = group.filter((g) => g.product === product).map((g) => g.step);
    return steps.reduce((next, step) => {
      if (
        step.kind !== machine.kind ||
        step.machines.includes(machine.id) === approved
      )
        return next;
      return assignMachines(
        next,
        step,
        approved
          ? [...step.machines, machine.id]
          : step.machines.filter((id) => id !== machine.id),
      );
    }, product);
  });
  return setProducts(site, products);
}
