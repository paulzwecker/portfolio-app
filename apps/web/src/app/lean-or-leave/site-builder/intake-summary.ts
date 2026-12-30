import { isPlace, isStore, materialUnitIssue } from "./places";
import { hasStorageRequirements, materialType } from "./material-policy";
import { stockLocation, inventoryIssue } from "./inventory-policy";
import { rosterCoverage, teamCoverageGaps } from "./team-coverage";
import { quality } from "./intake-provenance";
import {
  isMachine,
  shiftName,
  type Asset,
  type Site,
  type UseScope,
  type Shift,
} from "./model";
import {
  scopeAllowed,
  eligibleUseSlots,
  equipmentMaterials,
  parentOf,
  reservedFor,
} from "./storage-layout";
import {
  asLocation,
  handoffs,
  sourceAsset,
  sourceScope,
  usesWithCapacity,
} from "./storage-uses";
import { planningRoutes } from "./week-defaults";

export type Finding = {
  label: string;
  message: string;
  tab: number;
  asset?: Asset;
  scope?: UseScope;
  materialId?: string;
  productId?: string;
  shift?: Shift;
  team?: "Lab" | "Warehouse";
  people?: {
    page: import("./team-navigation").TeamPage;
    personId?: string;
    resourceId?: string;
  };
  group?: string;
  field?:
    | "unit"
    | "storage"
    | "machine"
    | "material"
    | "approval"
    | "conditions"
    | "newEquipment"
    | "newMaterial"
    | "newProduct"
    | "recipe";
};

export const findingEditors = [
  "Plant map",
  "Processes",
  "People",
  "Equipment",
  "Materials",
];

function rackFindings(site: Site, stores: Asset[]): Finding[] {
  const findings: Finding[] = [];
  const materials = new Map(site.materials?.map((m) => [m.id, m]));
  for (const asset of stores) {
    if (asset.kind !== "rack") continue;
    for (const { use, capacity } of usesWithCapacity(asset)) {
      if (!capacity || !use.place.materialId) continue;
      const location = asLocation(asset, use, capacity);
      const scope = sourceScope(location);
      for (const id of use.place.materialIds ?? [use.place.materialId]) {
        const m = materials.get(id);
        if (!m) continue;
        const target = {
          tab: 0,
          asset,
          scope,
          label: location.name + " · " + m.name,
        };
        if (!scopeAllowed(site, asset, scope, m)) {
          const room = parentOf(site, asset);
          if (room && !reservedFor(room, id)) {
            findings.push({
              ...target,
              field: "material",
              message:
                "This reservation conflicts with the materials allowed in " +
                room.name +
                ". Review the room or remove the reservation.",
            });
          } else {
            findings.push({
              ...target,
              field: "machine",
              message:
                "The assigned equipment does not use this material. Check the equipment assignment or remove the reservation.",
            });
          }
        } else if (eligibleUseSlots(site, asset, scope, m) === 0) {
          findings.push({
            ...target,
            field: "conditions",
            message:
              "No slot fits this material. Check carrier dimensions, temperature and permissions under Usage & conditions.",
          });
        }
      }
    }
  }
  return findings;
}

export function checkIntake(site: Site) {
  const findings: Finding[] = [];
  const issue = (label: string, message: string, tab: number, asset?: Asset) =>
    findings.push({ label, message, tab, asset });
  const machines = site.assets.filter(isMachine);
  if (!machines.length)
    findings.push({
      label: "Equipment",
      message: "Add your first production machine.",
      tab: 3,
      field: "newEquipment",
    });
  if (!site.materials?.length)
    findings.push({
      label: "Materials",
      message: "Add at least one material with a container.",
      tab: 4,
      field: "newMaterial",
    });
  if (!site.products.length)
    findings.push({
      label: "Processes",
      message: "Add a product with operations.",
      tab: 1,
      field: "newProduct",
    });

  const stores = site.assets.filter((a) => isStore(a.kind));
  const linked = new Set<string>();
  const assigned = new Set<string>();
  const mixerOutputs = new Map<string, Set<string>>();
  for (const p of site.products) {
    const processIssue = (label: string, message: string) =>
      findings.push({ label, message, tab: 1, productId: p.id });
    for (const f of p.flows ?? []) {
      if (f.kind !== "material") continue;
      for (const end of [f.from, f.to])
        if ("assetId" in end) linked.add(end.assetId);
      if (!f.materialId)
        processIssue(
          p.name + " · " + f.name,
          "The material flow is missing an entry in the material master.",
        );
    }
    for (const step of p.steps) {
      for (const id of [...step.machines, ...step.rework]) assigned.add(id);
      if (
        site.recipeVersion === 6 &&
        step.kind === "mixer" &&
        step.outputMaterialId
      )
        for (const id of step.machines) {
          const outputs = mixerOutputs.get(id) ?? new Set<string>();
          outputs.add(step.outputMaterialId);
          mixerOutputs.set(id, outputs);
        }
      const label = p.name + " · " + step.name;
      if (!step.machines.length) processIssue(label, "No equipment approved.");
      if (!step.inputs.length || !step.phases.length)
        processIssue(
          label,
          "The operation needs a bill of materials or process phases.",
        );
      else if (step.inputs.some((input) => !input.materialId))
        processIssue(
          label,
          "The bill of materials contains unlinked materials.",
        );
    }
    for (const link of p.links)
      if (!link.pairs.length) {
        const name = (id: string) => p.steps.find((s) => s.id === id)?.name;
        processIssue(
          p.name,
          name(link.from) +
            " → " +
            name(link.to) +
            " has no approved equipment pair.",
        );
      }
  }
  for (const machine of machines) {
    if (
      !assigned.has(machine.id) &&
      machine.kind === "mixer" &&
      site.recipeVersion === 6
    )
      findings.push({
        label: machine.name,
        message: "Select the output material to approve on this mixer.",
        tab: 3,
        asset: machine,
        field: "approval",
      });
    else if (!assigned.has(machine.id))
      issue(machine.name, "No operation assigned.", 1, machine);
    else if (!linked.has(machine.id) && machine.kind !== "rewinder")
      issue(
        machine.name,
        "No material flow to or from this equipment.",
        1,
        machine,
      );
    if (machine.recipes?.some((r) => !r.inputs.length || !r.phases.length))
      findings.push({
        label: machine.name,
        message:
          "The equipment recipe needs a bill of materials or process phases.",
        tab: 3,
        asset: machine,
        field: "recipe",
      });
  }
  findings.push(...rackFindings(site, stores));
  const inputs = new Set<string>();
  const unreserved = new Set<string>();
  for (const point of handoffs(site)) {
    const asset = sourceAsset(site, point);
    const target = {
      label: point.name,
      tab: 0,
      asset,
      ...(asset.kind === "rack" && { scope: sourceScope(point) }),
    };
    if (point.kind === "inbound" && point.place?.materialId)
      for (const id of point.place.materialIds ?? [point.place.materialId])
        inputs.add(id);
    if (!point.place?.materialId) {
      // Delivery and pickup can be shared across equipment. Only a
      // material-specific Kanban bin needs a reservation to be useful.
      if (
        point.kind === "kanban" ||
        (isPlace(asset.kind) && point.place?.machineId)
      )
        findings.push({
          ...target,
          message: isPlace(asset.kind)
            ? "Select Material at location for this handoff point."
            : "Search materials and select one material for Kanban.",
          field: "material",
        });
      else if (point.kind === "inbound" && point.place?.machineId)
        unreserved.add(point.place.machineId);
    } else if (point.kind === "outbound" && point.place.machineId) {
      // Older mixer operations may have no explicit output to compare.
      const machineId = point.place.machineId;
      const outputs = mixerOutputs.get(machineId);
      if (!outputs) continue;
      const mixer = machines.find((a) => a.id === machineId);
      if (!mixer) continue;
      for (const id of point.place.materialIds ?? [point.place.materialId]) {
        if (outputs.has(id)) continue;
        const material = site.materials?.find((m) => m.id === id);
        if (material)
          findings.push({
            label: mixer.name,
            message: `Approve ${material.name} for pickup at ${point.name} or correct the pickup assignment.`,
            tab: 3,
            asset: mixer,
            field: "approval",
          });
      }
    }
  }
  for (const machineId of unreserved)
    for (const id of equipmentMaterials(site, machineId)) inputs.add(id);
  for (const m of site.materials ?? []) {
    const target = { label: m.name, materialId: m.id, tab: 4 };
    if (!hasStorageRequirements(m))
      findings.push({
        ...target,
        field: "storage",
        message: "Specify storage conditions.",
      });
    const issue = materialUnitIssue(site, m);
    if (issue) findings.push({ ...target, field: "unit", message: issue });

    // A compatible store is enough for setup. This never selects a supply
    // location for a process or treats a handoff as its own storage pool.
    if (
      materialType(site, m) === "raw" &&
      inputs.has(m.id) &&
      !stores.some((a) => stockLocation(a, m.id, site))
    ) {
      findings.push({
        label: m.name,
        message:
          "Add compatible storage for this input or review the existing storage conditions.",
        tab: 0,
      });
    }
  }
  const routes = planningRoutes(site);
  for (const message of routes.issues) issue("Production route", message, 1);
  if (site.products.length && !routes.routes.length && !routes.issues.length)
    issue("Production route", "No complete route to slitting or shipping.", 1);
  const { coverage, rotating } = rosterCoverage(site, "Production");
  for (const { shift, filled, required } of coverage) {
    if (filled < required)
      findings.push({
        label: shiftName[shift] + " shift",
        message:
          (rotating ? "First Monday at shift start · " : "") +
          `Full staffing requires another ${required - filled} of ${required} qualified operators.`,
        tab: 2,
        shift,
      });
  }

  findings.push(...teamCoverageGaps(site));
  for (const policy of site.inventory ?? []) {
    const message = inventoryIssue(site, policy);
    if (!message) continue;
    const asset = site.assets.find((item) => item.id === policy.locationId);
    findings.push({
      tab: asset ? 0 : 1,
      asset,
      label: "Inventory",
      message,
    });
  }

  let total = 0,
    documented = 0,
    confirmed = 0,
    examples = 0;
  for (const row of [...site.assets, ...(site.materials ?? [])]) {
    const stats = quality(row);
    total += stats.total;
    documented += stats.documented;
    confirmed += stats.confirmed;
    examples += stats.examples;
  }
  return {
    findings,
    summary: {
      percent: total ? Math.floor((documented / total) * 100) : 0,
      issues: findings.length,
      confirmed,
      documented,
      total,
      examples,
      routes: routes.routes.length,
    },
  };
}

export function intakeSummary(site: Site) {
  return checkIntake(site).summary;
}
