import { travelTime } from "./week-travel";
import { retrievalEstimate } from "./week-flow";
import { grossWebMetres } from "./web-scrap";
import { tapeExposure } from "./tape-progress";
import type { WeekCalendar } from "./week-calendar";
import type {
  FilmRun,
  FilmUse,
  TapeRun,
  WeekItem,
  WeekLot,
  WeekOrder,
  WeekRoute,
} from "./week-model";

type Side = FilmRun["stage"];
export type FrozenFilm = {
  source: WeekLot;
  filmId: string;
  batch: string;
  route: WeekRoute;
  row: WeekItem;
  job: WeekLot;
  part: NonNullable<TapeRun["returns"]>[number];
};
export type FilmFeed = {
  batch: string;
  row: WeekItem;
  use: FilmUse;
  finish: () => void;
};
export type FilmChoice = {
  arrival: number;
  slack: number;
  stock: FrozenFilm;
  use: FilmUse;
};
const budget = (s: FrozenFilm) => s.row.expires - s.row.frozen!;
const byLife = (a: FrozenFilm, b: FrozenFilm) =>
  budget(a) - budget(b) ||
  a.row.frozen! - b.row.frozen! ||
  a.row.id.localeCompare(b.row.id, "en");
const cycle = (r: WeekRoute["tapeRecipe"]) =>
  Math.ceil(r.phases.reduce((v, p) => v + p.minutes, 0));

// One pool for the entire simulated period. Insert only on physical cold
// receipt. A booking by itself cannot create stock or release a freezer slot.
export class FilmStock {
  private cold = new Set<FrozenFilm>();
  put(stock: FrozenFilm) {
    this.cold.add(stock);
  }
  reserve(stock: FrozenFilm, slot: string) {
    this.cold.delete(stock);
    stock.part.status = "reserved";
    stock.part.target = slot;
  }
  cancel({ stock, use }: FilmChoice) {
    if (stock.part.status !== "reserved") return;
    stock.part.status = "frozen";
    delete stock.part.target;
    this.put(stock);
    use.reason = "Reservation cancelled before collection";
    delete use.reserved;
  }
  plan(
    calendar: WeekCalendar,
    order: WeekOrder,
    r: WeekRoute,
    slot: string,
    target?: number,
    only?: Side,
    // At release every side must replace a whole coating operation.
    // Tentative selections stay private until the entire batch fits.
    trial?: Set<FrozenFilm>,
    cutAt?: number,
  ) {
    const choices: Partial<Record<Side, FilmChoice>> = {};
    const policy = order.filmReuse;
    if (!policy || !order.filmCampaign || !this.cold.size) return choices;
    const { mode, changeMinutes } = policy;
    const { rolls, lengthM } = r.tapeRecipe.web!;
    const gross = grossWebMetres(r.tapeRecipe);
    const startup = r.tapeRecipe.startupScrapM ?? 0;
    const allow = order.filmCampaign.crossBatch;
    const candidates = [...this.cold]
      .filter(
        (s) =>
          !trial?.has(s) &&
          s.part.status === "frozen" &&
          s.row.release !== undefined &&
          s.row.release <= calendar.now &&
          s.row.exit === undefined &&
          s.row.removedAt === undefined &&
          s.row.consumed === undefined &&
          s.route.resin === r.resin &&
          s.route.upper.freezer.id === r.upper.freezer.id,
      )
      .sort(byLife);
    if (!candidates.length) return choices;
    const ready = calendar.machineReadyAt(
      r.tape,
      Math.max(calendar.now, target ?? 0),
      r.tapeRecipe,
    );
    const throughSlitting = tapeExposure(
      r.tapeRecipe,
      travelTime(calendar.options, r.tape, r.slitter, r.rollMove) +
        cycle(r.slitRecipe),
    );
    const options: Record<Side, FilmChoice[]> = { upper: [], lower: [] };
    for (const stock of candidates) {
      const { part, route, source, filmId, row } = stock;
      const { side, metres } = part;
      if (only && only !== side) continue;
      const material = side === "upper" ? r.upperMaterial : r.lowerMaterial;
      if (
        (side === "upper" ? route.upperMaterial : route.lowerMaterial).id !==
          material.id ||
        route[side].filmRecipe.web!.widthM !== r[side].filmRecipe.web!.widthM
      )
        continue;
      const required = r.tapeRecipe.inputs.find(
        (i) => i.materialId === material.id,
      )!.amount;
      // The first input must also feed startup. A full replacement has to
      // cover the tail too. A partial replacement may switch to fresh film
      // only between good rolls, never solely to discard the trailing web.
      const full = metres + 1e-8 >= required;
      const available = ((metres + 1e-8) * gross) / required;
      const count = full
        ? rolls
        : Math.max(
            0,
            Math.min(rolls - 1, Math.floor((available - startup) / lengthM)),
          );
      if (trial && count !== rolls) continue;
      const { arrival, exposure } = retrievalEstimate(
        calendar,
        r.upper.freezer,
        r.upper.thaw,
        r.tape,
        material,
        r.filmMove,
        row.frozen!,
      );
      const saving = full ? cycle(r[side].filmRecipe) : 0;
      // Compare at the receiver. A future booking can absorb some or
      // all of the thaw lead. Charging that lead again would systematically
      // discard useful rolls. Never assume a future QC release or outage.
      const freshAt =
        calendar.now +
        saving +
        r.filmMove +
        order.filmRolls!.packMinutes +
        order.filmRolls!.labelMinutes;
      const wait = Math.max(0, arrival - Math.max(freshAt, ready));
      const use: FilmUse = {
        sourceId: part.id,
        sourceLot: source.id,
        sourceFilm: filmId,
        metres,
        rolls: count,
        usedM: 0,
        replacesFilm: full,
        mode,
        changeMinutes,
        reason: "",
      };
      // Reject a known shortfall before disturbing stock. Delays once
      // dispatched are still subject to the live exposure clock.
      // Each wound roll inherits the same budget through slitting. Even
      // without a queue it must reach the slitter and complete its recipe.
      const need =
        exposure +
        (full ? changeMinutes : 0) +
        throughSlitting(count) +
        (count - 1) * order.filmCampaign.rollChangeMinutes;
      const option = { stock, use, arrival, slack: budget(stock) - need };
      // With no cold buffer a known late cut also consumes outtime.
      const throughCut =
        cutAt === undefined
          ? 0
          : exposure +
            Math.max(0, cutAt - Math.max(arrival, ready)) +
            cycle(r.slitRecipe);
      if (!count) use.reason = "Too short for one complete tape roll";
      else if (budget(stock) <= Math.max(need, throughCut))
        use.reason = "Insufficient remaining outtime";
      else if (!allow && !full) use.reason = "Single resin batch required";
      // Split jobs decide each side on a different lot. Allow enough
      // time for both mounts even when the partner is still undecided.
      else if (
        (!allow || trial || (only && policy.beforeMix)) &&
        option.slack <= changeMinutes
      )
        use.reason = "Insufficient outtime for both changes";
      else if (!trial && mode === "economic" && saving <= changeMinutes + wait)
        use.reason = "Thaw, transport or change takes the time saved";
      else options[side].push(option);
      choices[side] ??= option;
    }
    const { upper, lower } = options;
    const claim = (option: FilmChoice) => {
      const { stock, use } = option;
      if (trial) trial.add(stock);
      else this.reserve(stock, slot);
      use.reserved = calendar.now;
      use.reason = trial
        ? "Reserved before mixing"
        : mode === "economic"
          ? "Saves film time after retrieval and change"
          : use.replacesFilm
            ? "Replaces a new film"
            : "Use first, switch between tape rolls";
      choices[stock.part.side] = option;
    };
    if (allow) {
      // A full replacement is mounted at the start. A partial input
      // switches only after its last roll, possibly before the other ends.
      const fits = (a: FilmChoice, b: FilmChoice) =>
        a.slack >
        (b.use.replacesFilm || b.use.rolls < a.use.rolls ? changeMinutes : 0);
      const [primary, other] =
        !lower.length ||
        (upper.length && byLife(upper[0].stock, lower[0].stock) < 0)
          ? [upper, lower]
          : [lower, upper];
      const first = primary[0];
      if (first) {
        claim(first);
        const partner = other.find((o) => fits(first, o) && fits(o, first));
        if (partner) claim(partner);
        else if (other.length) {
          other[0].use.reason = "Insufficient outtime for both changes";
          choices[other[0].stock.part.side] = other[0];
        }
      }
    } else {
      // The relevant batch survives intermediate orders. The shorter
      // lifetime of either side determines which *pair* to reserve first.
      const earliest = (side: FilmChoice[]) =>
        new Map(
          side
            .slice()
            .reverse()
            .map((o) => [o.stock.batch, o]),
        );
      const tops = earliest(upper),
        bottoms = earliest(lower);
      const first = [...tops.values(), ...bottoms.values()]
        .filter((o) => tops.has(o.stock.batch) && bottoms.has(o.stock.batch))
        .map((o) => o.stock)
        .sort(byLife)[0];
      if (first) {
        claim(tops.get(first.batch)!);
        claim(bottoms.get(first.batch)!);
      } else
        for (const side of [upper, lower])
          if (side.length) {
            side[0].use.reason = "No matching roll from the same resin batch";
            choices[side[0].stock.part.side] = side[0];
          }
    }
    return choices;
  }
}
