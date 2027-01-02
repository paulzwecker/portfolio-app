import { useId } from "react";
import { clock, duration } from "./batch-engine";
import { lengthLimits, routeForOrder } from "./commitment";
import { Field } from "./fields";
import { trayKg } from "./film-rolls";
import { qty } from "./packaging";
import {
  WEEK,
  type FilmRollPolicy,
  type FilmRun,
  type WeekItem,
  type WeekOrder,
  type WeekRoute,
} from "./week-model";

const initial: FilmRollPolicy = {
  dailyM: 0,
  packMinutes: 0,
  labelMinutes: 0,
  directMinutes: 0,
};

export function RollFields({
  order,
  route,
  frozen,
  save,
}: {
  order: WeekOrder;
  route: WeekRoute;
  frozen?: boolean;
  save: (policy?: FilmRollPolicy) => void;
}) {
  const hint = useId();
  const current = order.filmRolls;
  const kg = trayKg(route.upper);
  const sizes = lengthLimits(route);
  const lower = Math.max(1000, sizes?.minFilm ?? 1000);
  const upper = Math.min(2500, sizes?.maxFilm ?? 2500);
  const issue = !kg
    ? "To track individual film rolls, select a crate of trays for this resin in Materials and the mixer recipe."
    : !sizes
      ? "To track individual film rolls, add web dimensions to both film recipes and the tape recipe."
      : lower > upper
        ? "Individual film rolls require a common length between 1,000 and 2,500 m for both film recipes."
        : undefined;
  function change(patch: Partial<FilmRollPolicy>) {
    if (frozen || !current) return;
    save({ ...current, ...patch });
  }
  return (
    <fieldset
      className="film-roll-settings"
      disabled={frozen}
      data-process-fields={JSON.stringify([
        order.id,
        order.routeId,
        order.filmM,
        order.filmCampaign,
        order.filmReuse,
        kg,
        current,
      ])}
      aria-describedby={hint}
    >
      {(!issue || current) && (
        <label className="film-roll-toggle">
          <input
            type="checkbox"
            checked={!!current}
            onChange={(e) => save(e.target.checked ? initial : undefined)}
          />
          Track individual film rolls
        </label>
      )}
      <p id={hint}>
        {issue ?? (
          <>
            Use tray crates only. The daily target counts both sides together on
            one line. Set “Top and bottom film” in Orders to{" "}
            {lower === upper ? qty(lower) : qty(lower) + "–" + qty(upper)} m per
            roll. Each roll can travel while the lab checks its sample.
          </>
        )}
      </p>
      {current && kg !== undefined && !issue && (
        <>
          <Field
            label="Film metres per day"
            unit="m/day"
            integer
            min={0}
            max={1_000_000}
            value={current.dailyM}
            save={(dailyM) => change({ dailyM })}
          />
          <p className="film-roll-rate">
            {current.dailyM > 0 ? (
              <>
                This order replaces recipe speed and resin demand with a target
                including setup and cleaning. Three {qty(kg)} kg tray crates per
                day give {qty((3 * kg * 1000) / current.dailyM)} kg per 1,000 m.
                Set 0 to restore the recipe.
              </>
            ) : (
              <>
                Enter 0 for recipe speed and resin demand. Try 12000 or 24000
                m/day to replace both for this order using three {qty(kg)} kg
                tray crates per day. The target includes setup and cleaning.
              </>
            )}
          </p>
          {!routeForOrder(route, order) && (
            <p role="alert">
              Check film and tape lengths, batch size and the daily target. Each
              roll needs enough time for setup, coating and cleaning.
            </p>
          )}
          <Field
            label="Wrap roll"
            unit="min"
            integer
            min={0}
            max={WEEK}
            value={current.packMinutes}
            save={(packMinutes) => change({ packMinutes })}
          />
          <Field
            label="Label roll"
            unit="min"
            integer
            min={0}
            max={WEEK}
            value={current.labelMinutes}
            save={(labelMinutes) => change({ labelMinutes })}
          />
          <Field
            label="Direct transfer window"
            unit="min"
            integer
            min={0}
            max={WEEK}
            value={current.directMinutes}
            save={(directMinutes) => change({ directMinutes })}
          />
          <p className="film-roll-rate">
            This is how long a roll can wait at the tape line after its expected
            arrival. A longer wait sends it via the freezer. Only released rolls
            can enter production.
          </p>
        </>
      )}
    </fieldset>
  );
}

const stamp = (at?: number) => (at === undefined ? "–" : clock(at));

export function RollJourney({
  roll,
  runs,
  output,
  stop,
}: {
  roll: NonNullable<FilmRun["roll"]>;
  runs: FilmRun[];
  output?: WeekItem;
  stop?: number;
}) {
  const finished = runs.flatMap(({ roll }) =>
    roll?.wound === undefined ? [] : [roll],
  );
  const metres = finished.reduce((sum, r) => sum + r.lengthM, 0);
  const arrival = output?.available;
  const release = roll.heldAt === undefined ? output?.release : undefined;
  const usable =
    arrival !== undefined && release !== undefined
      ? Math.max(arrival, release)
      : undefined;
  const removed =
    output?.removedAt ?? (usable === undefined ? stop : undefined);
  // Bookings can reorder a batch. Identify the next actual coating start.
  let next: FilmRun | undefined;
  if (roll.wound !== undefined) {
    for (const run of runs) {
      if (
        run.roll !== roll &&
        run.coatingAt !== undefined &&
        run.coatingAt >= roll.wound &&
        run.coatingAt < (next?.coatingAt ?? Infinity)
      )
        next = run;
    }
  }
  function status() {
    if (roll.heldAt !== undefined)
      return "Quality hold · " + clock(roll.heldAt);
    if (removed !== undefined) return "Stopped · " + clock(removed);
    if (arrival === undefined && release === undefined)
      return roll.sampled !== undefined
        ? "Sample taken · Awaiting lab release"
        : "Handover pending";
    if (release === undefined) return "At the tape line · Awaiting lab release";
    if (arrival === undefined)
      return "Released · Awaiting delivery to the tape line";
    if (arrival < release)
      return (
        "At the tape line for " +
        duration(release - arrival) +
        " before lab release."
      );
    if (arrival > release)
      return (
        "Released " +
        duration(arrival - release) +
        " before arrival at the tape line."
      );
    return "Released on arrival at the tape line.";
  }
  const route =
    roll.destination === "tape"
      ? "Direct to tape"
      : roll.destination === "freezer"
        ? "Via freezer"
        : "–";
  const milestones = [
    ["Wound", stamp(roll.wound)],
    ["Wrapped", stamp(roll.wrapped)],
    ["Labelled", stamp(roll.labelled)],
    ["Sample taken", stamp(roll.sampled)],
    ["Lab release", stamp(release)],
    ["Planned route", route],
    ["Tape demand", stamp(roll.demandAt)],
    ["Freezer in", stamp(output?.frozen)],
    ["Freezer out", stamp(output?.exit)],
    ["At tape line", stamp(arrival)],
    ["Usable at tape line", stamp(usable)],
  ];
  return (
    <section className="film-roll-journey" aria-label="Film roll handover">
      <strong>Roll handover · {qty(roll.lengthM)} m</strong>
      <p>
        Batch · {finished.length} of {runs.length} rolls wound · {qty(metres)} m
        · {qty(roll.crateKg)} kg per tray crate
      </p>
      <dl className="film-roll-milestones">
        {milestones.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p
        className="film-roll-status"
        data-ready={usable !== undefined && removed === undefined}
        data-hold={roll.heldAt !== undefined}
      >
        {status()}
        {next?.coatingAt !== undefined && (
          <small>
            Next coating in this batch · {next.id} · {clock(next.coatingAt)}
            {release !== undefined && next.coatingAt < release && (
              <>
                {" "}
                · {duration(release - next.coatingAt)} before this roll’s
                release
              </>
            )}
          </small>
        )}
      </p>
    </section>
  );
}
