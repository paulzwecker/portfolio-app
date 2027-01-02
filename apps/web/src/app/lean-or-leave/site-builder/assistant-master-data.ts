import { operationReview } from "./assistant-operations";
import { packReview } from "./assistant-packs";
import { inspectionSummary } from "./assistant-inspection";
import { hasStorageRequirements, materialType } from "./material-policy";
import { materialUnitIssue } from "./places";
import { usageAt } from "./storage-uses";
import { targetId, type ChatChange, type ChatTarget } from "./assistant-types";
import type { ModelTarget } from "./assistant-model";
import type { Asset, Material, Site } from "./model";

export const objectLinks = new Set([
  "machine",
  "recipeOutput",
  "ingredient",
  "phaseCharge",
  "phaseCheck",
  "bottomPaper",
  "recipeSource",
  "lab",
  "parent",
  "hall",
  "material",
  "skills",
  "training",
  "assignment",
]);
const normalized = (name: string) => name.trim().normalize("NFC").toLowerCase();

// Resolve a repeated creation request once, against precisely the catalogue
// shared for that turn. Never guess from a substring, a hidden item or a
// different type. Subsequent corrections and acceptance use stable IDs only.
export function matchExisting(
  site: Site,
  shared: ChatTarget[],
  changes: ChatChange[],
) {
  const aliases = new Map<string, string>();
  for (const change of changes) {
    if (!("fields" in change) || !change.id.startsWith("create:")) continue;
    const field = change.id.split(":")[1];
    if (["operator", "warehouse", "labstaff"].includes(field)) continue;
    const fields = new Map(
      change.fields.map(({ key, value }) => [key, value.trim()]),
    );
    const name = fields.get("name");
    if (!name) continue;
    const rows =
      field === "material"
        ? (site.materials ?? [])
        : field === "vehicle"
          ? (site.vehicles ?? [])
          : field === "device"
            ? (site.labDevices ?? [])
            : site.assets;
    const matches = rows.filter(
      (item) => normalized(item.name) === normalized(name),
    );
    if (!matches.length) continue;
    const item = matches[0];
    const id = targetId(field, item.id);
    const target = shared.find((t) => t.id === id);
    if (
      field === "vehicle" &&
      "type" in item &&
      item.type !== fields.get("vehicleType")
    )
      throw Error(
        "A vehicle with this name already has a different type. Edit it directly or choose another name.",
      );
    if (
      matches.length !== 1 ||
      !target ||
      target.pending ||
      shared.find((t) => t.id === change.id)?.pending ||
      ("kind" in item &&
        item.kind !== fields.get("kind") &&
        usageAt(item).role !== fields.get("kind")) ||
      ("hazards" in item &&
        fields.has("materialType") &&
        materialType(site, item) !== fields.get("materialType"))
    )
      throw Error(
        "Check the existing entry for “" +
          name +
          "” and select its exact name and type before trying again.",
      );
    aliases.set(change.id, id);
  }
  if (!aliases.size) return changes;
  const result: ChatChange[] = [];
  for (const change of changes) {
    if (!("fields" in change)) {
      result.push(change);
      continue;
    }
    const match = aliases.get(change.id);
    const fields = change.fields
      .filter((f) => !match || (f.key !== "kind" && f.key !== "name"))
      .map((f) =>
        objectLinks.has(f.key)
          ? {
              ...f,
              value: f.value
                .split(",")
                .map((key) => aliases.get(key.trim()) ?? key.trim())
                .join(","),
            }
          : f,
      );
    if (fields.length)
      result.push({
        ...change,
        id: match ?? change.id,
        fields,
        reason: match
          ? "Matched existing entry by name. " + change.reason
          : change.reason,
      });
  }
  return result;
}

// Keep an inconsistent draft editable. Check the entire proposed plant so
// links created later in the same response also constrain the package unit.
export function masterDataReview(
  site: Site,
  next: Site,
  source: ModelTarget,
  change: ChatChange,
  material?: Material,
  asset?: Asset,
) {
  const notes: string[] = [];
  let inputError: string | undefined;
  let details: { before: string; after: string } | undefined;
  if (asset && source.field === "equipment" && "fields" in change)
    details = operationReview(site, next, change, asset);
  if (material) {
    inputError = materialUnitIssue(next, material);
    const old = site.materials?.find((m) => m.id === material.id);
    if ("fields" in change) {
      const fields = new Map(
        change.fields.map(({ key, value }) => [key, value.trim()]),
      );
      if (
        old &&
        [...fields.keys()].every(
          (key) => key === "supplierLeadHours" || key === "purchaseReviewHours",
        )
      ) {
        const times = (m: Material) =>
          "Supplier lead time " +
          (m.supplierLeadHours ?? 0) +
          " h · Purchase review window " +
          (m.purchaseReviewHours ?? 0) +
          " h";
        details = { before: times(old), after: times(material) };
      }
      if (old && fields.has("pack"))
        details = packReview(old, material, fields);
      if (old?.inspection && fields.has("testRemove"))
        details = {
          before: inspectionSummary(old.inspection),
          after: "Remove test plan · Keep the material",
        };
      else if (
        material.inspection &&
        JSON.stringify(material.inspection) !== JSON.stringify(old?.inspection)
      ) {
        const after = "Test plan · " + inspectionSummary(material.inspection);
        if (
          old &&
          [...fields.keys()].every((key) =>
            /^(test|sample|sampling|labMinutes|shelfLifeDays|agePercent)/.test(
              key,
            ),
          )
        ) {
          details = {
            before: old.inspection
              ? inspectionSummary(old.inspection)
              : "No test plan",
            after,
          };
        } else notes.push(after);
      }
    }
    if (old && old.unit !== material.unit)
      notes.push(
        "Unit changed from " +
          old.unit +
          " to " +
          material.unit +
          ". Check quantities for every allowed pack.",
      );
    if (!hasStorageRequirements(material))
      notes.push("Storage conditions are unspecified.");
  }
  if (asset && source.field === "location") {
    const old = site.assets.find((a) => a.id === asset.id)?.place;
    const ids = asset.place?.materialIds ?? [asset.place?.materialId];
    const removed = (old?.materialIds ?? [old?.materialId]).filter(
      (id) => id && !ids.includes(id),
    );
    if (removed.length) {
      const names = site.materials
        ?.filter((m) => removed.includes(m.id))
        .map((m) => m.name);
      notes.push(
        "This replaces the material list and removes " +
          names?.join(", ") +
          " from " +
          asset.name +
          ".",
      );
    }
    const linked = new Set(ids);
    for (const use of asset.storage?.uses ?? []) {
      for (const id of use.place.materialIds ?? [use.place.materialId])
        linked.add(id);
    }
    for (const id of linked) {
      const row = next.materials?.find((m) => m.id === id);
      if (row) inputError = materialUnitIssue(next, row);
      if (inputError) break;
    }
  }
  if (source.create && source.field === "equipment" && "fields" in change) {
    const missing = ["capacity", "crew"].filter(
      (k) => !change.fields.some((f) => f.key === k),
    );
    if (missing.length)
      notes.push(
        "Check the equipment defaults for " + missing.join(" and ") + ".",
      );
  }
  if (
    change.assumption &&
    (material || source.field === "capacity" || source.field === "equipment")
  )
    notes.push(
      "These values are estimates. Check them against the source before accepting.",
    );
  return { ...details, inputError, note: notes.join(" ") || undefined };
}
