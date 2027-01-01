import type { WeekLot } from "./week-model";

// Snapshot at the resin decision, before any retrieval or disposal. A load
// stays on the mixer side until the whole handling unit has been packed.
export function resinBalance(lot: WeekLot, at: number) {
  const kg = { mixer: 0, pickup: 0, transit: 0, frozen: 0 };
  for (const unit of lot.units) {
    if (unit.frozen !== undefined && unit.frozen <= at) kg.frozen += unit.kg;
    else if (unit.pickup !== undefined && unit.pickup <= at)
      kg.transit += unit.kg;
    else if (unit.fill?.ready !== undefined && unit.fill.ready <= at)
      kg.pickup += unit.kg;
    else kg.mixer += unit.kg;
  }
  return kg;
}

export function resinDecision(lot: WeekLot) {
  const filling = lot.filling;
  const at = filling?.heldAt ?? lot.labEnd;
  if (!filling || at === undefined) return;
  const kg = resinBalance(lot, at);
  const held = filling.heldAt !== undefined;
  const disposition = held
    ? [
        {
          location: "Mixer and pickup",
          kg: kg.mixer + kg.pickup,
          clearedAt: filling.mixerClearedAt,
        },
        {
          location: "Transport and freezer",
          kg: kg.transit + kg.frozen,
          clearedAt: filling.coldClearedAt,
        },
      ].filter((stock) => stock.kg > 0)
    : [];
  const scrapped = disposition.reduce(
    (sum, stock) => sum + (stock.clearedAt === undefined ? 0 : stock.kg),
    0,
  );
  return { at, kg, held, disposition, scrapped };
}
