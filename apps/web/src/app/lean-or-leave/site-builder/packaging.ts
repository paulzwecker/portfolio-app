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
  n.toLocaleString("de-DE", { maximumFractionDigits: 6 });

// A crate is weighed as a whole. We do not infer a weight or count per mould.
// Partial load units occupy a full slot. Never allocate arrays of user-supplied size.
export function packBatch(
  kg: number,
  containerKg: number,
  packaging?: Packaging,
) {
  const drums = packaging?.kind === "drums" ? packaging : undefined;
  const box = packaging?.kind === "moulds";
  const size = box ? packaging.kgPerBox : (drums?.kgPerDrum ?? containerKg);
  const perSlot = drums?.drumsPerPallet ?? 1;
  const containers = batchContainers(kg, size);
  const slots = batchContainers(containers, perSlot);
  const lastKg = Number((kg - (containers - 1) * size).toPrecision(12));
  const lastSlotKg = Number(
    (kg - (slots - 1) * size * perSlot).toPrecision(12),
  );
  const summary = drums
    ? qty(containers) +
      (containers === 1 ? " Fass" : " Fässer") +
      " auf " +
      qty(slots) +
      (slots === 1 ? " Palette" : " Paletten")
    : box
      ? "Gussformen in " + qty(slots) + (slots === 1 ? " Kiste" : " Kisten")
      : qty(containers) + " Gebinde";
  const detail = drums
    ? "Bis " +
      qty(size) +
      " kg je Fass · " +
      qty(perSlot) +
      (perSlot === 1 ? " Fass" : " Fässer") +
      " je Palette · letztes Fass " +
      qty(lastKg) +
      " kg"
    : box
      ? "Bis " +
        qty(size) +
        " kg netto je Kiste · letzte Kiste " +
        qty(lastKg) +
        " kg"
      : "Bis " +
        qty(size) +
        " kg je Gebinde · letztes Gebinde " +
        qty(lastKg) +
        " kg";
  return { containers, slots, lastKg, lastSlotKg, summary, detail };
}
