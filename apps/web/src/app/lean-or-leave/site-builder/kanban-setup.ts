import type { Asset, Site, Place, UseScope } from "./model";
import { eligibleUseSlots, equipmentMaterials } from "./storage-layout";
import { asLocation, handoffs } from "./storage-uses";
import { kanbanRoute, productionMachine, kanbanConsumers } from "./places";
import { containersPerSlot } from "./material-policy";

// Use the same eligibility checks and starting values in the inspector and in a proposal.
export function kanbanSetup(
  site: Site,
  a: Asset,
  scope: UseScope,
  p: Place,
  capacity: number,
  inherited = false,
) {
  const bin = asLocation(a, { ...scope, place: p, role: "kanban" }, capacity);
  const { source, minutes } = kanbanRoute(site, bin);
  const other = handoffs(site).find(
    (b) =>
      b.id !== bin.id &&
      b.place?.replenishment &&
      b.place.machineId === p.machineId &&
      b.place.materialId === p.materialId,
  );
  const m = site.materials?.find((x) => x.id === p.materialId);
  const machine = site.assets.find((x) => x.id === p.machineId);
  const issue = !capacity
    ? "All slots have their own usage."
    : !m
      ? "Choose one Kanban material."
      : other
        ? "Already supplied by " + other.name + "."
        : (
              p.machineId
                ? !productionMachine(machine) ||
                  !equipmentMaterials(site, p.machineId).has(m.id)
                : !kanbanConsumers(site, m.id).length
            )
          ? "Link this material to a consuming machine in a recipe or material flow before simulating supply."
          : !inherited && eligibleUseSlots(site, a, scope, m) !== capacity
            ? "Check carrier dimensions, temperature and permissions for these slots."
            : !source
              ? "Add a supply room, rack or incoming flow."
              : "";
  const defaults = m
    ? {
        unitsPerSlot: Math.min(
          1_000_000_000,
          Math.max(0.01, m.quantity * containersPerSlot(m)),
        ),
        leadMinutes:
          minutes && minutes > 0 ? Math.min(10080, Math.ceil(minutes)) : 60,
      }
    : undefined;
  return { source, m, issue, defaults };
}
