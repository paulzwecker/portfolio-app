import type { Packaging } from "./model";
import { batchContainers } from "./places";

export const drumPacking = {
  kind: "drums",
  kgPerDrum: 80,
  drumsPerPallet: 2,
} as const;
export const mouldPacking = { kind: "moulds", kgPerBox: 250 } as const;

export function validPackaging(value: unknown): value is Packaging {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<Packaging>;
  const weight = (n: unknown) =>
    typeof n === "number" && Number.isFinite(n) && n >= 0.01 && n <= 1_000_000;
  if (p.kind === "moulds") return weight(p.kgPerBox);
  return (
    p.kind === "drums" &&
    weight(p.kgPerDrum) &&
    typeof p.drumsPerPallet === "number" &&
    Number.isInteger(p.drumsPerPallet) &&
    p.drumsPerPallet >= 1 &&
    p.drumsPerPallet <= 1_000_000
  );
}

export const qty = (n: number) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: 6 });

// A crate is weighed as a whole. We do not infer a weight or count per mould.
// Partial load units occupy a full slot. Never allocate arrays of user-supplied size.
export function packBatch(
  kg: number,
  containerKg: number,
  packaging?: Packaging,
  containersPerSlot = 1,
) {
  const drums = packaging?.kind === "drums" ? packaging : undefined;
  const box = packaging?.kind === "moulds";
  const size = box ? packaging.kgPerBox : (drums?.kgPerDrum ?? containerKg);
  const perSlot = drums?.drumsPerPallet ?? (box ? 1 : containersPerSlot);
  const containers = batchContainers(kg, size);
  const slots = batchContainers(containers, perSlot);
  const lastKg = Number((kg - (containers - 1) * size).toPrecision(12));
  const lastSlotKg = Number(
    (kg - (slots - 1) * size * perSlot).toPrecision(12),
  );
  const summary = drums
    ? qty(containers) +
      (containers === 1 ? " Drum" : " Drums") +
      " on " +
      qty(slots) +
      (slots === 1 ? " Pallet" : " Pallets")
    : box
      ? "Moulds in " + qty(slots) + (slots === 1 ? " Crate" : " Crates")
      : qty(containers) +
        (containers === 1 ? " container" : " containers") +
        (perSlot > 1
          ? " on " + qty(slots) + (slots === 1 ? " slot" : " slots")
          : "");
  const detail = drums
    ? "Up to " +
      qty(size) +
      " kg per drum · " +
      qty(perSlot) +
      (perSlot === 1 ? " Drum" : " Drums") +
      " per pallet · last drum " +
      qty(lastKg) +
      " kg"
    : box
      ? "Up to " +
        qty(size) +
        " kg net per crate · last crate " +
        qty(lastKg) +
        " kg"
      : "Up to " +
        qty(size) +
        " kg per container · last container " +
        qty(lastKg) +
        " kg";
  return { containers, slots, lastKg, lastSlotKg, summary, detail };
}
