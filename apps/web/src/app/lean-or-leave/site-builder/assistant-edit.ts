import { shiftValue } from "./assistant-rotation";
import { nestedRows } from "./assistant-nested";
import { teamLetter } from "./shift-model";
import { defaultService, scheduled } from "./maintenance-policy";
import { inspectionEvents } from "./inspection-triggers";
import { testFields } from "./assistant-inspection";
import { heightOf, isRoom } from "./storage-layout";
import { rackArea } from "./assistant-storage";
import { usageAt } from "./storage-uses";
import { createContext, useContext } from "react";
import type { ProcessDraft } from "./assistant-process";
import type { ModelTarget } from "./assistant-model";
import type { Proposal } from "./assistant-review";
import type { ReviewChange } from "./assistant-types";
import { type Asset, type Person, type Material, type Site } from "./model";
import {
  containersPerSlot,
  deliveryLeadDays,
  materialType,
} from "./material-policy";

export type InputPatch = Record<string, string | undefined>;
export type EditorOption = {
  id: string;
  label: string;
  field: ModelTarget["field"];
  resourceId?: string;
  materialId?: string;
  asset?: Asset;
};
type Editor = {
  target: ModelTarget;
  review: ReviewChange;
  asset?: Asset;
  rotation?: import("./shift-model").ShiftModel;
  breaks?: Site["shiftPolicy"];
  process?: ProcessDraft & { site: Site };
  material?: Material;
  person?: Person;
  values: Record<string, string>;
  options: EditorOption[];
  changed: boolean;
  physicalEdit?: boolean;
  disabled: boolean;
  error?: string;
  active?: { id: string };
  select: () => void;
  reveal: () => void;
  edit: (patch: InputPatch) => void;
  reset: () => void;
};
export const ProposalEditorContext = createContext<
  (id: string) => Editor | undefined
>(() => undefined);
export function useProposalEditor(id: string) {
  return useContext(ProposalEditorContext)(id);
}

// Match links by the same ids used by the chat, including placeholders for
// objects being created together. Never derive references from display names.
export function editorOptions(
  site: Site,
  catalogue: ModelTarget[],
  proposals: Proposal[],
  reviews: ReviewChange[],
) {
  const options: EditorOption[] = [];
  for (const t of catalogue) {
    if (t.kind !== "object" || t.field === "operator") continue;
    const index = proposals.findIndex((p) => p.source.id === t.id);
    const proposed =
      index >= 0 && !reviews[index].conflict ? proposals[index] : undefined;
    if ((t.create && !proposed) || proposed?.review.kind === "remove") continue;
    if (t.field === "rotation") {
      const model =
        proposed?.previewRotation ??
        site.shiftModels?.find((m) => m.id === t.modelId);
      if (model)
        for (let i = 0; i < model.teams; i++)
          options.push({
            id: t.id + "/" + teamLetter(i),
            label: model.name + " · Team " + teamLetter(i),
            field: "rotation",
          });
      continue;
    }
    const resource =
      proposed?.previewResource ??
      (t.resourceId
        ? (t.field === "vehicle" ? site.vehicles : site.labDevices)?.find(
            (r) => r.id === t.resourceId,
          )
        : undefined);
    const asset =
      proposed?.previewAsset ??
      (t.assetId ? site.assets.find((a) => a.id === t.assetId) : undefined);
    const label =
      resource?.name ??
      asset?.name ??
      proposed?.previewMaterial?.name ??
      site.materials?.find((m) => m.id === t.materialId)?.name;
    if (label)
      options.push({
        id: t.id,
        label,
        field: t.field,
        asset,
        resourceId: resource?.id,
        materialId: t.materialId,
      });
  }
  return options;
}
export function editorValues(
  site: Site,
  p: Proposal,
  options: EditorOption[],
): Record<string, string> {
  const {
    change,
    previewAsset: asset,
    previewMaterial: original,
    previewPerson: person,
    previewResource: resource,
  } = p;
  const values: Record<string, string> = {};
  const rows = nestedRows(change, asset, original);
  if (rows && "fields" in change) {
    for (const [i, row] of rows.entries()) {
      const fields = Array.from(row, ([key, value]) => ({ key, value }));
      const entry = editorValues(
        site,
        { ...p, draft: undefined, change: { ...change, fields } },
        options,
      );
      for (const [key, value] of Object.entries(entry))
        values[key + (i ? "#" + (i + 1) : "")] = value;
    }
    for (const [key, value] of Object.entries(p.draft?.input ?? {}))
      if (value !== undefined) values[key] = value;
    return values;
  }
  const link = (id?: string) =>
    options.find(
      (o) =>
        id !== undefined &&
        (p.source.field === "warehouse" || p.source.field === "labstaff"
          ? o.field ===
              (p.source.field === "warehouse" ? "vehicle" : "device") &&
            o.resourceId === id
          : o.asset?.id === id),
    )?.id ?? "none";
  if ("operations" in change) {
    for (const op of change.operations)
      for (const f of op.fields) values[op.ref + "." + f.key] = f.value;
  } else if ("fields" in change) {
    if (asset) {
      for (const k of [
        "name",
        "kind",
        "capacity",
        "crew",
        "width",
        "height",
        "x",
        "y",
      ] as const)
        values[k] = String(asset[k]);
      const component = change.fields.find((f) => f.key === "component")?.value;
      if (component) {
        const part = asset.parts.find(
          (p) =>
            p.name.trim().normalize("NFC").toLowerCase() ===
            component.trim().normalize("NFC").toLowerCase(),
        );
        if (part) values.intervalHours = String(part.hours);
        if (part) {
          const service = part.maintenance ?? defaultService;
          values.lastService = service.lastService ?? "none";
          values.serviceStaff = String(service.staff ?? 1);
          values.scheduleService = scheduled(service) ? "yes" : "no";
          values.serviceMinutes = String(service.duration);
          values.elapsedHours = String(service.elapsed);
          values.stopRequired = service.requiresStop === false ? "no" : "yes";
          values.cleanFirst = service.requiresCleaning ? "yes" : "no";
        }
      }
      if (asset.kind === "rack" || isRoom(asset))
        values.heightM = String(heightOf(site, asset));
      if (asset.storage) {
        values.parent = link(asset.storage.parentId);
        if (asset.storage.heightM != null)
          values.heightM = String(asset.storage.heightM);
        if (asset.storage.layout) {
          const { bays, levels, slots } = asset.storage.layout;
          Object.assign(values, {
            bays: String(bays),
            levels: String(levels),
            slotsPerLevel: String(slots),
          });
        }
      }
      const scope = change.fields.find((f) => f.key === "scope")?.value.trim();
      const area =
        scope && asset.kind === "rack"
          ? rackArea(asset, scope, change.rackSelection)
          : undefined;
      const place = area
        ? area.length === 1
          ? usageAt(asset, area[0]).place
          : undefined
        : asset.place;
      if (place) {
        values.machine = link(place.machineId);
        values.material =
          (place.materialIds ?? [place.materialId])
            .map(
              (id) =>
                options.find((o) => o.materialId && o.materialId === id)?.id,
            )
            .filter(Boolean)
            .join(",") || "none";
        for (const k of ["occupied", "incoming", "reorderAt"] as const)
          if (place[k] != null) values[k] = String(place[k]);
        if (
          place.replenishment &&
          change.fields.some((f) =>
            ["replenishment", "unitsPerSlot", "leadMinutes"].includes(f.key),
          )
        ) {
          values.unitsPerSlot = String(place.replenishment.unitsPerSlot);
          values.leadMinutes = String(place.replenishment.leadMinutes);
        }
      }
    }
    if (original) {
      const key = change.fields.find((f) => f.key === "pack")?.value;
      const selected =
        key === "new"
          ? original.packVariants?.at(-1)
          : key
            ? original.packVariants?.[Number(key.slice(1)) - 2]
            : undefined;
      const material = selected
        ? {
            ...original,
            ...selected,
            massKg: selected.massKg,
            spoolLengthM: selected.spoolLengthM,
            twoSigmaPct: selected.twoSigmaPct,
            carrier: selected.carrier,
            containersPerSlot: selected.containersPerSlot ?? 1,
          }
        : original;
      for (const k of [
        "name",
        "container",
        "quantity",
        "unit",
        "storage",
        "resinSystem",
        "thaw",
        "warm",
        "minRest",
        "supplierLeadHours",
        "purchaseReviewHours",
        "outtime",
        "minTemperatureC",
        "maxTemperatureC",
        "spoolLengthM",
        "massKg",
        "minRestUnit",
        "twoSigmaPct",
      ] as const)
        if (material[k] != null) values[k] = String(material[k]);
      if (material.inspection)
        Object.assign(values, testFields(material.inspection), {
          testTriggers: inspectionEvents(site, material).join(","),
        });
      if (material.carrier?.tareKg !== undefined)
        values.tareKg = String(material.carrier.tareKg);
      values.hazards = material.hazards.join(", ");
      values.carrierType = material.carrier?.kind ?? "none";
      if (material.carrier)
        for (const k of ["widthMm", "heightMm", "depthMm", "grossKg"] as const)
          values[k] = String(material.carrier[k]);
      values.materialType = materialType(site, material);
      values.containersPerSlot = String(containersPerSlot(material));
      const days = deliveryLeadDays(site, material);
      if (days != null) values.deliveryLeadDays = String(days);
    }
    if (resource) {
      values.name = resource.name;
      values.status = resource.status;
      if ("type" in resource) {
        values.vehicleType = resource.type;
        values.slots = String(resource.slots);
        values.refrigerated = resource.refrigerated ? "yes" : "no";
        for (const k of ["payloadKg", "speedKmh"] as const)
          if (resource[k] != null) values[k] = String(resource[k]);
      } else values.lab = link(resource.labId);
    }
    if (person) {
      values.shift = shiftValue(person);
      values.assignment = link(person.assignment);
      values.training = person.training?.map(link).join(",") || "none";
      if (person.absence) values.absencePct = person.absence.params.join(";");
      values.skills = person.skills.map(link).join(",") || "none";
    }
    for (const f of change.fields) values[f.key] = f.value;
  } else {
    const keys =
      p.source.kind === "triangular" ? ["min", "mode", "max"] : ["value"];
    change.values.forEach((v, i) => {
      values[keys[i]] = String(v);
    });
  }
  for (const [k, v] of Object.entries(p.draft?.input ?? {}))
    if (v !== undefined) values[k] = v;
  return values;
}

// Reuse the ordinary form for every entry, writing corrections back only to
// the corresponding row of this single proposal.
export function entryEditors(form: Editor): Editor[] {
  const editors = [form];
  for (let i = 2; ; i++) {
    const suffix = "#" + i;
    const fields = Object.entries(form.values).filter(([key]) =>
      key.endsWith(suffix),
    );
    if (!fields.length) return editors;
    editors.push({
      ...form,
      values: Object.fromEntries(
        fields.map(([key, value]) => [key.slice(0, -suffix.length), value]),
      ),
      edit: (patch) =>
        form.edit(
          Object.fromEntries(
            Object.entries(patch).map(([key, value]) => [key + suffix, value]),
          ),
        ),
    });
  }
}
