import { acceptsMaterial, isPlace, isStore, materialUnitIssue } from "./places";
import { materialType } from "./material-policy";
import { stockLocation } from "./inventory-policy";
import { quality } from "./intake-provenance";
import { isMachine, shiftName, type Asset, type Site } from "./model";
import { staffing } from "./staffing";
import { planningRoutes } from "./week-defaults";

export type Finding = {
  label: string;
  message: string;
  tab: number;
  asset?: Asset;
  materialId?: string;
  field?:
    "unit" | "storage" | "machine" | "material" | "additional" | "approval";
};

export function checkIntake(site: Site) {
  const findings: Finding[] = [];
  const issue = (label: string, message: string, tab: number, asset?: Asset) =>
    findings.push({ label, message, tab, asset });
  const machines = site.assets.filter(isMachine);
  if (!machines.length)
    issue("Equipment", "Add your first production machine.", 3);
  if (!site.materials?.length)
    issue("Materials", "Add at least one material with a container.", 4);
  if (!site.products.length)
    issue("Processes", "Add a product with operations.", 1);

  const stores = site.assets.filter((a) => isStore(a.kind));
  const supplied = new Set<string>();
  const linked = new Set<string>();
  const assigned = new Set<string>();
  const mixerOutputs = new Map<string, Set<string>>();
  for (const p of site.products) {
    for (const f of p.flows ?? []) {
      if (f.kind !== "material") continue;
      for (const end of [f.from, f.to])
        if ("assetId" in end) linked.add(end.assetId);
      if (f.materialId && "assetId" in f.from) {
        const { assetId } = f.from;
        const from = stores.find((a) => a.id === assetId);
        if (from && stockLocation(from, f.materialId))
          supplied.add(f.materialId);
      }
      if (!f.materialId)
        issue(
          p.name + " · " + f.name,
          "The material flow is missing an entry in the material master.",
          1,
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
      if (!step.machines.length) issue(label, "No equipment approved.", 1);
      if (!step.inputs.length || !step.phases.length)
        issue(
          label,
          "The operation needs a bill of materials or process phases.",
          1,
        );
      else if (step.inputs.some((input) => !input.materialId))
        issue(label, "The bill of materials contains unlinked materials.", 1);
    }
    for (const link of p.links)
      if (!link.pairs.length) {
        const name = (id: string) => p.steps.find((s) => s.id === id)?.name;
        issue(
          p.name,
          name(link.from) +
            " → " +
            name(link.to) +
            " has no approved equipment pair.",
          1,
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
      issue(
        machine.name,
        "The equipment recipe needs a bill of materials or process phases.",
        3,
        machine,
      );
  }
  const handoffs = site.assets.filter((a) => isPlace(a.kind));
  for (const asset of handoffs) {
    if (!asset.place?.machineId)
      findings.push({
        label: asset.name,
        message: "Select Assigned equipment at this handoff point.",
        tab: 0,
        asset,
        field: "machine",
      });
    else if (!asset.place.materialId)
      findings.push({
        label: asset.name,
        message: "Select Material at location for this handoff point.",
        tab: 0,
        asset,
        field: "material",
      });
    else if (asset.kind === "outbound") {
      // Older mixer operations may have no explicit output to compare.
      const machineId = asset.place.machineId;
      const outputs = mixerOutputs.get(machineId);
      if (!outputs) continue;
      const mixer = machines.find((a) => a.id === machineId);
      if (!mixer) continue;
      for (const id of asset.place.materialIds ?? [asset.place.materialId]) {
        if (outputs.has(id)) continue;
        const material = site.materials?.find((m) => m.id === id);
        if (material)
          findings.push({
            label: mixer.name,
            message: `Approve ${material.name} for pickup at ${asset.name} or correct the pickup assignment.`,
            tab: 3,
            asset: mixer,
            field: "approval",
          });
      }
    }
  }
  for (const m of site.materials ?? []) {
    const target = { label: m.name, materialId: m.id, tab: 4 };
    if (!m.storage.trim())
      findings.push({
        ...target,
        field: "storage",
        message: "Specify storage conditions.",
      });
    const issue = materialUnitIssue(site, m);
    if (issue) findings.push({ ...target, field: "unit", message: issue });

    // A linked delivery is evidence of a need for storage. Do not infer a
    // machine or a storage assignment from the name of a raw material.
    if (
      materialType(site, m) === "raw" &&
      handoffs.some(
        (a) => a.kind === "inbound" && acceptsMaterial(a.place, m.id),
      ) &&
      !supplied.has(m.id) &&
      !stores.some((a) => acceptsMaterial(a.place, m.id)) &&
      !site.inventory?.some(
        (p) =>
          p.materialId === m.id &&
          site.assets.some(
            (a) => a.id === p.locationId && stockLocation(a, m.id),
          ),
      )
    ) {
      const asset =
        stores.find((a) => a.kind === "room" || a.kind === "rack") ?? stores[0];
      findings.push({
        label: m.name,
        message: asset
          ? "No storage location assigned. Review " +
            asset.name +
            " or choose another store."
          : "Add a storage location for this input.",
        tab: 0,
        asset,
        field: asset
          ? asset.place?.materialId
            ? "additional"
            : "material"
          : undefined,
      });
    }
  }
  const routes = planningRoutes(site);
  for (const message of routes.issues) issue("Production route", message, 1);
  if (site.products.length && !routes.routes.length && !routes.issues.length)
    issue("Production route", "No complete route to slitting or shipping.", 1);
  for (const shift of ["Früh", "Spät", "Nacht"] as const) {
    const s = staffing(machines, site.people, shift);
    if (s.filled < s.required)
      issue(
        shiftName[shift] + " shift",
        "Full staffing requires another " +
          (s.required - s.filled) +
          " of " +
          s.required +
          " qualified operators.",
        2,
      );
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
