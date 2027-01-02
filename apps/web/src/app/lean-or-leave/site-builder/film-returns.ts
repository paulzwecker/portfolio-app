import { minimumRemainder } from "./material-policy";
import { recordRest } from "./material-balance";
import type { WeekCalendar } from "./week-calendar";
import { rollFlow } from "./week-flow";
import type { FilmPair } from "./film-pairing";
import type { TapeRun, WeekItem, WeekLot } from "./week-model";

// Returned film has its own slot, vehicle and remaining exposure budget.
// Shipping the order must neither cancel the return nor empty that slot.
export function returnFilm(
  calendar: WeekCalendar,
  pair: FilmPair,
  tape: TapeRun,
) {
  const { storage, result } = calendar;
  for (const input of pair) {
    const { route, run, row, lot } = input;
    const top = run.stage === "upper";
    const metres =
      run.roll!.lengthM - (top ? tape.upperUsedM : tape.lowerUsedM);
    if (!(metres > 1e-8)) continue;
    const material = top ? route.upperMaterial : route.lowerMaterial;
    const part: NonNullable<TapeRun["returns"]>[number] = {
      id: row.id + "-rest",
      side: run.stage,
      metres,
      status: "waiting",
    };
    (tape.returns ??= []).push(part);
    if (metres + 1e-8 < minimumRemainder(material, "m")) {
      part.status = "scrap";
      if (result.remainders)
        recordRest(result.remainders, material, metres, "m");
      continue;
    }
    const remnant: WeekItem = {
      id: part.id,
      kind: run.stage,
      parents: [row.id],
      assetId: route.tape.id,
      at: calendar.now,
      area: (row.area * metres) / run.roll!.lengthM,
      expires: row.expires,
      release: row.release,
    };
    const job: WeekLot = {
      ...lot,
      status: "open",
      items: [remnant],
      units: [],
    };
    const flow = rollFlow(
      calendar,
      storage,
      job,
      route.upper.freezer,
      route.upper.thaw,
      (delay, call) =>
        calendar.at(calendar.now + Math.ceil(delay), () => {
          if (job.status === "open") call();
        }),
      () => {},
    );
    flow.freeze(route.tape, remnant, route.filmMove, () => {
      part.frozen = calendar.now;
      part.status = "frozen";
      if (result.remainders)
        recordRest(result.remainders, material, metres, "m");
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
}
