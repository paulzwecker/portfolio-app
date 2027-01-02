import { minimumRemainder } from "./material-policy";
import { recordRest } from "./material-balance";
import type { WeekCalendar } from "./week-calendar";
import { rollFlow } from "./week-flow";
import type { ReleasedFilm } from "./film-pairing";
import type { FilmFeed, FilmStock, FilmChoice } from "./film-reuse";
import type {
  FilmRun,
  TapeRun,
  WeekItem,
  WeekLot,
  WeekRoute,
} from "./week-model";

function transfer(
  calendar: WeekCalendar,
  job: WeekLot,
  route: WeekRoute,
  expire: (row: WeekItem) => void,
) {
  return rollFlow(
    calendar,
    calendar.storage,
    job,
    route.upper.freezer,
    route.upper.thaw,
    (delay, call) =>
      calendar.at(calendar.now + Math.ceil(delay), () => {
        if (job.status === "open") call();
      }),
    expire,
  );
}

// A return has its own transport and freezer reservation. Shipping the
// source order neither cancels this trip nor releases the reserved slot.
export function returnFilm(
  calendar: WeekCalendar,
  pool: FilmStock,
  input: ReleasedFilm,
  tape: TapeRun,
  portion?: FilmFeed,
) {
  const { storage, result } = calendar;
  const { route, run, lot, returned } = input;
  const top = run.stage === "upper";
  const used = returned?.use.usedM ?? 0;
  const total = top ? tape.upperUsedM : tape.lowerUsedM;
  const row = portion?.row ?? input.row;
  const length = portion?.use.metres ?? run.roll!.lengthM;
  const metres = length - (portion ? used : total - used);
  portion?.finish();
  if (!(metres > 1e-8)) return;
  const material = top ? route.upperMaterial : route.lowerMaterial;
  const part: NonNullable<TapeRun["returns"]>[number] = {
    id: row.id + "-rest",
    side: run.stage,
    metres,
    status: "waiting",
  };
  (tape.returns ??= []).push(part);
  // The tail can keep the input on the machine beyond the last good roll.
  // An expired remainder cannot travel or schedule a timer in the past.
  if (row.expires <= calendar.now) {
    part.status = "expired";
    return;
  }
  if (metres + 1e-8 < minimumRemainder(material, "m")) {
    part.status = "scrap";
    if (result.remainders) recordRest(result.remainders, material, metres, "m");
    return;
  }
  const remnant: WeekItem = {
    id: part.id,
    kind: run.stage,
    parents: [row.id],
    assetId: route.tape.id,
    at: calendar.now,
    area: (row.area * metres) / length,
    expires: row.expires,
    release: row.release,
  };
  const job: WeekLot = { ...lot, status: "open", items: [remnant], units: [] };
  const flow = transfer(calendar, job, route, () => {});
  flow.freeze(route.tape, remnant, route.filmMove, () => {
    part.frozen = calendar.now;
    part.status = "frozen";
    if (result.remainders) recordRest(result.remainders, material, metres, "m");
    pool.put({
      part,
      job,
      route,
      row: remnant,
      source: lot,
      filmId: run.id,
      batch: portion?.batch ?? lot.id,
    });
  });
  if (Number.isFinite(row.expires))
    calendar.at(
      row.expires,
      () => {
        if (part.status !== "waiting") return;
        part.status = "expired";
        job.status = "expired";
        remnant.removedAt = calendar.now;
        storage.cancel(job, remnant.id);
        calendar.log(
          job,
          route.tape.id,
          "loss",
          "Expired film remainder",
          calendar.now,
          calendar.now + 1,
          { itemId: remnant.id },
        );
      },
      true,
    );
}

export function retrieveFilm(
  calendar: WeekCalendar,
  pool: FilmStock,
  choice: FilmChoice,
  route: WeekRoute,
  lot: WeekLot,
  run: FilmRun,
  target: number | undefined,
  expire: (row: WeekItem) => void,
  ready: () => void,
) {
  const { stock, use } = choice;
  const { row: rest, job, part, batch } = stock;
  const material =
    part.side === "upper" ? route.upperMaterial : route.lowerMaterial;
  // Keep the original item and reservation under the returning order until
  // pickup. The new input inherits the actual (paused) deadline and release.
  const row: WeekItem = {
    id: run.id + (use.replacesFilm ? "" : "-R"),
    parents: [rest.id],
    assetId: route.tape.id,
    kind: part.side,
    release: rest.release,
    area: rest.area,
    at: calendar.now,
    expires: rest.expires,
  };
  const flow = transfer(calendar, job, route, () => {
    if (!Number.isFinite(rest.expires)) return;
    calendar.at(
      rest.expires,
      () => {
        if (part.status !== "withdrawn") return;
        use.expired = calendar.now;
        part.status = "expired";
        rest.removedAt = calendar.now;
        job.status = "expired";
        calendar.storage.cancel(job, rest.id);
      },
      true,
    );
  });
  const cancel = flow.retrieve(
    route.tape,
    route.tapeRecipe,
    rest,
    material,
    route.filmMove,
    target,
    () => {
      use.picked = row.at = calendar.now;
      row.expires = rest.expires;
      part.status = "withdrawn";
      const balance = calendar.result.remainders?.find(
        (x) => x.materialId === material.id && x.unit === "m",
      );
      if (balance) balance.kept = Math.max(0, balance.kept - part.metres);
      lot.items.push(row);
      expire(row);
    },
    () => {
      use.arrived = row.available = calendar.now;
      ready();
    },
  );
  const feed: FilmFeed = {
    batch,
    row,
    use,
    finish: () => {
      part.status = "used";
      use.finished = row.consumed = rest.consumed = calendar.now;
      job.status = "complete";
    },
  };
  return {
    feed,
    cancel: () => {
      if (part.status !== "reserved" || !cancel()) return;
      pool.cancel(choice);
    },
  };
}
