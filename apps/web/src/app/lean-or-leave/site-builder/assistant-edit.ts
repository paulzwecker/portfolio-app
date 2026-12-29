import { createContext, useContext } from "react";
import type { ProcessDraft } from "./assistant-process";
import type { ModelTarget } from "./assistant-model";
import type { Proposal } from "./assistant-review";
import type { ReviewChange } from "./assistant-types";
import {
  shiftName,
  type Asset,
  type Person,
  type Material,
  type Site,
} from "./model";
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
  materialId?: string;
  asset?: Asset;
};
type Editor = {
  target: ModelTarget;
  review: ReviewChange;
  asset?: Asset;
  process?: ProcessDraft & { site: Site };
  material?: Material;
  person?: Person;
  values: Record<string, string>;
  options: EditorOption[];
  changed: boolean;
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
    if (t.create && !proposed) continue;
    const asset =
      proposed?.previewAsset ??
      (t.assetId ? site.assets.find((a) => a.id === t.assetId) : undefined);
    const label =
      asset?.name ??
      proposed?.previewMaterial?.name ??
      site.materials?.find((m) => m.id === t.materialId)?.name;
    if (label)
      options.push({
        id: t.id,
        label,
        field: t.field,
        asset,
        materialId: t.materialId,
      });
  }
  return options;
}
export function editorValues(site: Site, p: Proposal, options: EditorOption[]) {
  const {
    change,
    previewAsset: asset,
    previewMaterial: material,
    previewPerson: person,
  } = p;
  const values: Record<string, string> = {};
  const link = (id?: string) =>
    options.find((o) => o.asset?.id === id && id !== undefined)?.id ?? "none";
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
      if (asset.place) {
        const place = asset.place;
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
      }
    }
    if (material) {
      for (const k of [
        "name",
        "container",
        "quantity",
        "unit",
        "storage",
        "thaw",
        "warm",
        "minRest",
        "outtime",
      ] as const)
        if (material[k] != null) values[k] = String(material[k]);
      values.materialType = materialType(site, material);
      values.containersPerSlot = String(containersPerSlot(material));
      const days = deliveryLeadDays(site, material);
      if (days != null) values.deliveryLeadDays = String(days);
    }
    if (person) {
      values.shift = shiftName[person.shift].toLowerCase();
      values.assignment = link(person.assignment);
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
