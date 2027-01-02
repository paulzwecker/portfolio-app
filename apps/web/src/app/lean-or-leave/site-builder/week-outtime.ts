import type { Material } from "./model";
import type { Unit, WeekItem, WeekLot } from "./week-model";

const limit = (material: Material) =>
  material.outtime === undefined ? Infinity : material.outtime * 60;

// A slot reservation does not pause the clock. Only time physically
// between cold receipt and withdrawal is excluded from exposure.
export function resinMinutesLeft(
  lot: WeekLot,
  unit: Unit,
  material: Material,
  at: number,
) {
  const budget = limit(material);
  if (lot.batchEnd === undefined || at <= lot.batchEnd) return budget;
  const cold =
    unit.frozen === undefined
      ? 0
      : Math.max(0, Math.min(at, unit.exit ?? at) - unit.frozen);
  return Math.max(0, budget - (at - lot.batchEnd - cold));
}

// All units of one batch share the shortest remaining budget. A reservation
// or a journey to the freezer never counts as physical cold storage.
export function resinDeadline(lot: WeekLot, material: Material) {
  let at = Infinity;
  let unitId: string | undefined;
  if (lot.batchEnd !== undefined) {
    const initial = lot.batchEnd + limit(material);
    for (const u of lot.units) {
      if (u.frozen !== undefined && u.exit === undefined) continue;
      const expires = initial + ((u.exit ?? 0) - (u.frozen ?? 0));
      if (expires < at) {
        at = expires;
        unitId = u.id;
      }
    }
  }
  return { at, unitId };
}

// A tighter limit can be introduced at any step. A material transition
// never replenishes an input's remaining budget, including direct routes.
export function rollDeadline(
  lot: WeekLot,
  material: Material,
  parents: string[],
  now: number,
  films?: WeekItem[],
  consume = true,
) {
  const sources = films ?? lot.items.filter((p) => parents.includes(p.id));
  const inherited = sources.length
    ? Math.min(...sources.map((p) => p.expires))
    : (lot.expires ?? Infinity);
  if (consume) for (const p of sources) p.consumed = now;
  return Math.min(inherited, now + limit(material));
}

export function runningClock(row: WeekItem, deadline: number) {
  return (
    row.removedAt === undefined &&
    row.consumed === undefined &&
    deadline === row.expires &&
    (row.frozen === undefined || row.exit !== undefined)
  );
}
