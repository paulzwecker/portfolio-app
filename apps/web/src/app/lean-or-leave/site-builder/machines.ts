import { usageAt } from "./storage-uses";
import { contained, portLocation } from "./geometry";
import {
  isMachine,
  setProducts,
  type Asset,
  type Site,
  type Product,
  type Step,
} from "./model";
import { assignMachines } from "./process-helpers";

export function requiredKg(a: Asset) {
  return (a.recipes ?? []).reduce(
    (max, r) =>
      Math.max(
        max,
        r.inputs.reduce(
          (sum, i) =>
            sum + (i.unit.trim().toLowerCase() === "kg" ? i.amount : 0),
          0,
        ),
      ),
    0,
  );
}

// Candidate origins at obstacle edges also find tight gaps without a grid scan.
export function positionMachine(site: Site, machine: Asset, hall?: Asset) {
  const building = machine.kind === "hall";
  const halls = building ? [] : site.assets.filter((a) => a.kind === "hall");
  const obstacles = site.assets.filter((a) => building || a.kind !== "hall");
  // For a delivery/pickup point, start near the corresponding machine
  // port. A manually selected building takes precedence.
  const owner =
    machine.place?.machineId &&
    site.assets.find((a) => a.id === machine.place!.machineId);
  const port =
    owner &&
    owner.ports.find(
      (p) => p.type === (usageAt(machine).role === "outbound" ? "out" : "in"),
    );
  const at =
    owner &&
    (port
      ? portLocation(owner, port)
      : { x: owner.x + owner.width / 2, y: owner.y + owner.height / 2 });
  const buildingAtMachine = owner && halls.find((h) => contained(owner, h));
  const preferred = hall || buildingAtMachine;
  const areas = preferred
    ? [preferred]
    : [...halls, { x: 0, y: 0, width: site.width, height: site.height }];
  for (const area of areas) {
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
      if (at) {
        xs.add(at.x - machine.width / 2);
        ys.add(at.y - machine.height / 2);
        xs.add(at.x - machine.width - clearance);
        ys.add(at.y - machine.height - clearance);
      }
      let nearest: Asset | undefined;
      let distance = Infinity;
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
          ) {
            if (!at) return candidate;
            const d = Math.hypot(
              x + machine.width / 2 - at.x,
              y + machine.height / 2 - at.y,
            );
            if (d < distance) {
              nearest = candidate;
              distance = d;
            }
          }
        }
      if (nearest) return nearest;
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
