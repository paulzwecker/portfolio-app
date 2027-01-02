import { palletLoad } from "./one-slot-receiving";
import { incomingLoad } from "./receiving-demand";
import type { Material, Site } from "./model";
import { blankMaterial } from "./materials";
import type { CargoUnit } from "./process-cargo";

export type ArrivalVariant =
  boolean | "demand" | "competing" | "preparation" | "mixing";

// The example uses editable catalogue entries. A second insertion can reuse
// matching sample packs, but must never overwrite a pack edited by the user.
export function arrivalCargo(site: Site, variant: ArrivalVariant = false) {
  if (variant === "mixing") variant = "preparation";
  const materials = [...(site.materials ?? [])];
  function sample(
    name: string,
    container: string,
    quantity: number,
    count: number,
    heightMm: number,
    warm = 0,
  ) {
    const ibc = container === "IBC";
    const tareKg = ibc ? 60 : 25;
    const material: Material = {
      ...blankMaterial(),
      name,
      container,
      quantity,
      warm,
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
        (variant !== "preparation" || used.warm === warm) &&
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
  if (variant === "preparation") {
    const resin = sample("Demo · Resin A", "Drum", 150, 2, 1030, 8);
    const filler = sample("Demo · Filler B", "Sack", 20, 4, 500);
    const contents = [1, 2, 3, 4];
    return {
      materials,
      manifests: [
        contents.map((n) =>
          unit(resin, "A-401", "DRUM-" + n, "PAL-" + Math.ceil(n / 2)),
        ),
        contents.map((n) => unit(filler, "B-402", "SACK-" + n, "PAL-1")),
      ],
    };
  }
  const liquidAdditive = () =>
    sample("Demo · Liquid additive", "Drum", 200, 2, 1030);
  if (variant) {
    const pack = unit(liquidAdditive(), "A-301", "DRUM");
    return {
      materials,
      manifests:
        variant === true
          ? [palletLoad(pack)]
          : [incomingLoad(pack, 0), incomingLoad(pack, 1)],
    };
  }
  const liquid = sample("Demo · Liquid resin", "IBC", 1000, 1, 1160);
  const additive = liquidAdditive();
  const dry = sample("Demo · Dry filler", "Bag", 25, 4, 500);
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
  return { materials, manifests };
}
