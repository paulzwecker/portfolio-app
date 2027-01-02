import { editMaterialStorage } from "./assistant-physical";
import { containersPerSlot, materialPackIssue } from "./material-policy";
import {
  copyPack,
  packDraft,
  packInUnit,
  packValues,
} from "./material-pack-draft";
import { saveMaterial } from "./materials";
import type { Material, MaterialPack, Site } from "./model";

type Fields = Map<string, string>;

// The primary pack is stored on the row. Explicitly list its pack fields so
// promoting a variant also clears optional values missing from that variant.
function packFields(pack: MaterialPack): MaterialPack {
  const {
    container,
    quantity,
    spoolLengthM,
    massKg,
    twoSigmaPct,
    carrier,
    containersPerSlot,
  } = pack;
  return {
    container,
    quantity,
    spoolLengthM,
    massKg,
    twoSigmaPct,
    carrier,
    containersPerSlot,
  };
}

export function additionalPack(site: Site, item: Material, fields: Fields) {
  const key = fields.get("pack")!;
  const variants = [...(item.packVariants ?? [])];
  const index = key === "new" ? variants.length : Number(key.slice(1)) - 2;
  if (key !== "new" && !variants[index])
    throw Error("That pack is unavailable. Check Allowed packs in Materials.");
  if (fields.has("packRemove")) {
    variants.splice(index, 1);
  } else if (fields.has("packDefault")) {
    const [selected] = variants.splice(index, 1);
    variants.unshift({
      ...packFields(item),
      containersPerSlot: containersPerSlot(item),
    });
    Object.assign(item, packFields(selected), {
      containersPerSlot: selected.containersPerSlot ?? 1,
    });
  } else {
    // Match Add pack. A new load has no inferred mass, length or height.
    const original =
      variants[index] ??
      packValues(
        copyPack(packDraft(item, item.unit, containersPerSlot(item))),
        item.unit,
      );
    const edited = { ...item, ...packFields(original) };
    if (fields.has("container")) edited.container = fields.get("container")!;
    for (const k of ["quantity", "containersPerSlot"] as const)
      if (fields.has(k)) edited[k] = Number(fields.get(k)!.replace(",", "."));
    editMaterialStorage(edited, fields);
    variants[index] = packFields(edited);
  }
  item.packVariants = variants.length ? variants : undefined;
  const next = saveMaterial(site, item);
  const issue = materialPackIssue(
    next.materials!.find((m) => m.id === item.id)!,
  );
  if (issue) throw Error(issue);
  return next;
}

// Prevent a unit edit on the default from reinterpreting saved metre lengths
// as kilograms or vice versa.
export function switchPackUnit(item: Material, unit: string) {
  if (item.unit.toLowerCase() === unit.toLowerCase()) return;
  const convert = (pack: MaterialPack, count?: number) => {
    const draft = packInUnit(packDraft(pack, item.unit, count), unit);
    return packValues(draft, unit);
  };
  if (item.packVariants?.length) {
    const from = item.unit.toLowerCase();
    const to = unit.toLowerCase();
    if (
      ![item, ...item.packVariants].every(
        (p) =>
          (from === "m" && to === "kg" && p.massKg) ||
          (from === "kg" && to === "m" && p.spoolLengthM),
      )
    )
      throw Error(
        "Check the conversion for every allowed pack in Materials before changing units.",
      );
    item.packVariants = item.packVariants.map((p) => convert(p));
  }
  if (
    (item.unit.toLowerCase() === "m" &&
      unit.toLowerCase() === "kg" &&
      item.massKg) ||
    (item.unit.toLowerCase() === "kg" &&
      unit.toLowerCase() === "m" &&
      item.spoolLengthM)
  )
    Object.assign(item, convert(item, containersPerSlot(item)));
}

export function packContext(item: Material) {
  const variants = item.packVariants;
  if (!variants?.length) return;
  const parts: string[] = [];
  for (const [i, pack] of variants.entries()) {
    const label =
      "P" +
      (i + 2) +
      " " +
      pack.quantity +
      " " +
      item.unit +
      " per " +
      pack.container +
      " · " +
      (pack.containersPerSlot ?? 1) +
      " per slot";
    if (parts.join(", ").length + label.length > 160) break;
    parts.push(label);
  }
  return (
    variants.length +
    " additional packs · " +
    parts.join(", ") +
    (parts.length < variants.length ? " …" : "")
  );
}

export function packInfo(p: MaterialPack, unit: string) {
  const c = p.carrier;
  return [
    p.container + " · " + p.quantity + " " + unit,
    p.massKg && p.massKg + " kg net",
    p.spoolLengthM && p.spoolLengthM + " m",
    (p.containersPerSlot ?? 1) + " per slot",
    p.twoSigmaPct ? "±" + p.twoSigmaPct + "% at 2σ" : "Fixed",
    c && c.kind + " " + [c.widthMm, c.depthMm, c.heightMm].join(" × ") + " mm",
    c?.tareKg !== undefined && c.tareKg + " kg tare",
    c && c.grossKg + " kg gross",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function packReview(old: Material, next: Material, fields: Fields) {
  const key = fields.get("pack")!;
  const variants = next.packVariants ?? [];
  const index = key === "new" ? variants.length - 1 : Number(key.slice(1)) - 2;
  const before =
    key === "new"
      ? "New pack"
      : key + " · " + packInfo(old.packVariants![index], old.unit);
  const after = fields.has("packRemove")
    ? "Remove pack " + key + " · Keep the default pack"
    : fields.has("packDefault")
      ? "Make " +
        key +
        " the default · " +
        packInfo(next, next.unit) +
        " · Keep the previous default as P2"
      : "P" + (index + 2) + " · " + packInfo(variants[index], next.unit);
  return { before, after };
}
