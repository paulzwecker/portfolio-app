import type {
  FilmRun,
  TapeRun,
  WeekItem,
  WeekLot,
  WeekRoute,
} from "./week-model";
import type { FilmFeed } from "./film-reuse";
import { fibreId } from "./changeovers";
import { stopped } from "./week-isolation";

export type ReleasedFilm = {
  lot: WeekLot;
  route: WeekRoute;
  run: FilmRun;
  row: WeekItem;
  slot: string;
  returned?: FilmFeed;
  allowExchange: boolean;
  consumed: () => void;
  lost: (input: WeekItem, pair: FilmPair) => void;
  accept: (pair: FilmPair) => void;
};
export type FilmPair = [ReleasedFilm, ReleasedFilm];

// A tape order stays with its upper film. Only interchange the bottom
// stock for the same approved BOM, resin system, destination and web.
// Different lengths or material IDs cannot silently replace a planned roll.
function compatible(a: ReleasedFilm, b: ReleasedFilm) {
  const first = a.route,
    second = b.route;
  return (
    first.tape.id === second.tape.id &&
    first.resin === second.resin &&
    first.upperMaterial.id === second.upperMaterial.id &&
    first.lowerMaterial.id === second.lowerMaterial.id &&
    first.lower.filmRecipe.web?.widthM ===
      second.lower.filmRecipe.web?.widthM &&
    first.lower.filmRecipe.web?.lengthM === second.lower.filmRecipe.web?.lengthM
  );
}
const released = (row: WeekItem) =>
  row.consumed === undefined &&
  row.removedAt === undefined &&
  row.release !== undefined &&
  row.available !== undefined;
function live({ lot, row, run, returned }: ReleasedFilm) {
  return (
    lot.status === "open" &&
    released(row) &&
    (!returned || released(returned.row)) &&
    run.roll?.heldAt === undefined &&
    run.roll?.tapeId === undefined &&
    !stopped(lot, row.id)
  );
}

// A pool belongs to one calendar, never to the site or a later replay.
export class FilmPool {
  private waiting = new Map<string, ReleasedFilm[]>();
  readonly claims = new Map<WeekItem, FilmPair>();
  offer(film: ReleasedFilm) {
    if (!live(film)) return;
    const queue = this.waiting.get(film.route.tape.id) ?? [];
    const candidates = queue.filter(
      (other) =>
        other.run.stage !== film.run.stage &&
        live(other) &&
        compatible(film, other),
    );
    const partner =
      candidates.find((other) => other.slot === film.slot) ??
      candidates.find((other) => film.allowExchange && other.allowExchange);
    if (!partner) {
      queue.push(film);
      this.waiting.set(film.route.tape.id, queue);
      return;
    }
    queue.splice(queue.indexOf(partner), 1);
    const pair: FilmPair =
      film.run.stage === "upper" ? [film, partner] : [partner, film];
    for (const input of pair) {
      input.run.roll!.tapeId = pair[0].slot;
      this.claims.set(input.row, pair);
      if (input.returned) this.claims.set(input.returned.row, pair);
    }
    pair[0].accept(pair);
  }
}

export function tapeBalance(pair: FilmPair, creelAt: number): TapeRun {
  const { slot, route } = pair[0];
  const recipe = route.tapeRecipe;
  const { rolls, lengthM } = recipe.web!;
  const amount = (id: string) =>
    recipe.inputs.find((i) => i.materialId === id)!.amount;
  const stock = ({ run, returned }: ReleasedFilm) =>
    run.roll!.lengthM +
    (returned && !returned.use.replacesFilm ? returned.use.metres : 0);
  return {
    id: slot,
    parents: pair.map((i) => i.row.id),
    rolls,
    lengthM,
    upperStockM: stock(pair[0]),
    lowerStockM: stock(pair[1]),
    upperM: amount(route.upperMaterial.id),
    lowerM: amount(route.lowerMaterial.id),
    fibreM: fibreId(recipe) ? rolls * lengthM : 0,
    fibreKg: recipe.inputs.find((i) => i.unit.trim().toLowerCase() === "kg")
      ?.amount,
    fibreUsedKg: 0,
    upperUsedM: 0,
    lowerUsedM: 0,
    fibreUsedM: 0,
    readyAt: Math.max(
      ...pair.flatMap(({ row, returned }) => [
        row.available!,
        row.release!,
        returned?.row.available ?? 0,
        returned?.row.release ?? 0,
      ]),
    ),
    creelAt,
    changes: 0,
    changeMinutes: 0,
    draws: [],
    wound: [],
  };
}
