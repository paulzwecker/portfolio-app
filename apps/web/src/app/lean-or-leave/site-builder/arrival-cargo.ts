import type { Material, Site } from "./model";
import { blankMaterial } from "./materials";
import type { CargoUnit } from "./process-cargo";

// The example uses editable catalogue entries. A second insertion can reuse
// matching sample packs, but must never overwrite a pack edited by the user.
export function arrivalCargo(site: Site) {
  const materials = [...(site.materials ?? [])];
  function sample(
    name: string,
    container: string,
    quantity: number,
    count: number,
    heightMm: number,
  ) {
    const ibc = container === "IBC";
    const tareKg = ibc ? 60 : 25;
    const material: Material = {
      ...blankMaterial(),
      name,
      container,
      quantity,
      materialType: "raw",
      containersPerSlot: count,
      carrier: {
        kind: ibc ? "ibc" : "euro-pallet",
        widthMm: 1200,
        depthMm: ibc ? 1000 : 800,
        heightMm,
        tareKg,
        grossKg: tareKg + count * quantity,
      },
    };
    for (let n = 1; ; n++) {
      material.name = n === 1 ? name : name + " " + n;
      const used = materials.find(
        (m) => m.name.trim().toLowerCase() === material.name.toLowerCase(),
      );
      if (!used) break;
      if (
        used.container === container &&
        used.unit === "kg" &&
        used.quantity === quantity &&
        used.containersPerSlot === count &&
        used.carrier?.kind === material.carrier!.kind &&
        !used.packVariants?.some(
          (p) => p.container === container && p.quantity === quantity,
        )
      )
        return used;
    }
    materials.push(material);
    return material;
  }
  const liquid = sample("Demo · Liquid resin", "IBC", 1000, 1, 1160);
  const additive = sample("Demo · Liquid additive", "Drum", 200, 2, 1030);
  const dry = sample("Demo · Dry filler", "Bag", 25, 4, 500);
  function unit(
    m: Material,
    lot: string,
    id: string,
    carrierId = id,
  ): CargoUnit {
    return {
      materialId: m.id,
      lot,
      id,
      carrierId,
      container: m.container,
      unit: m.unit,
      expected: m.quantity,
    };
  }
  const manifests: CargoUnit[][] = [
    [
      unit(liquid, "R-101", "IBC-01"),
      unit(liquid, "R-101", "IBC-02"),
      { ...unit(additive, "A-201", "DRUM-01", "EUR-01"), damaged: true },
      { ...unit(additive, "A-201", "DRUM-02", "EUR-01"), actual: 190 },
    ],
    [unit(liquid, "R-102", "IBC-03")],
    [1, 2, 3, 4].map((n) => unit(dry, "F-301", "BAG-0" + n, "EUR-02")),
  ];
  return { materials, manifests, additive: unit(additive, "A-301", "DRUM") };
}
