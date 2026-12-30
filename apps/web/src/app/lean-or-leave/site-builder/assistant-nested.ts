import { objectFieldGroups } from "@/app/api/lean-or-leave/assistant-contract";
import { componentReview } from "./assistant-maintenance";
import { packInfo } from "./assistant-packs";
import { gateText } from "./assistant-storage";
import type { ChatChange } from "./assistant-types";
import type { Asset, Material, Site } from "./model";

// Map each "new" entry to its actual position in the preview. Neither the
// underlying change nor the reset target ever receives these temporary IDs.
export function nestedRows(
  change: ChatChange,
  asset?: Asset,
  material?: Material,
) {
  if (!("fields" in change) || !change.fields.some((f) => f.key.includes("#")))
    return;
  const rows = objectFieldGroups(
    new Map(change.fields.map(({ key, value }) => [key, value.trim()])),
  );
  const count = (field: string) =>
    rows.filter((row) => row.get(field) === "new").length;
  let gate = (asset?.gates?.length ?? 0) - count("gate") + 1;
  let pack = (material?.packVariants?.length ?? 0) - count("pack") + 2;
  for (const row of rows) {
    if (row.get("gate") === "new") row.set("gate", "G" + gate++);
    if (row.get("pack") === "new") row.set("pack", "P" + pack++);
  }
  return rows;
}

export function nestedReview(
  site: Site,
  change: ChatChange,
  before: string,
  after: string,
  asset?: Asset,
  material?: Material,
) {
  const rows = nestedRows(change, asset, material);
  if (!rows) return;
  const oldAsset = asset && site.assets.find((a) => a.id === asset.id);
  const oldMaterial =
    material && site.materials?.find((m) => m.id === material.id);
  function summary(a?: Asset, m?: Material) {
    return rows!
      .map((row) => {
        const pack = row.get("pack"),
          gate = row.get("gate");
        if (pack) {
          const entry = m?.packVariants?.[Number(pack.slice(1)) - 2];
          return m && entry
            ? pack + " · " + packInfo(entry, m.unit)
            : "New pack";
        }
        if (gate) {
          const index = Number(gate.slice(1)) - 1;
          const entry = a?.gates?.[index];
          return a && entry ? gateText(a, entry, index) : "No opening";
        }
        return componentReview(a, row.get("component")!);
      })
      .join(" / ");
  }
  // Keep the rest of a room or machine proposal visible when its size,
  // parent, name or other settings are changing in the same decision.
  const includeObject =
    !material &&
    [...rows[0].keys()].some((key) =>
      [
        "name",
        "kind",
        "width",
        "height",
        "x",
        "y",
        "parent",
        "hall",
        "heightM",
        "capacity",
        "crew",
        "temperatureC",
        "allowed",
      ].includes(key),
    );
  return {
    before:
      (includeObject ? before + " · " : "") + summary(oldAsset, oldMaterial),
    after: (includeObject ? after + " · " : "") + summary(asset, material),
  };
}
