import { useId } from "react";
import { clock, duration } from "./batch-engine";
import { routeForOrder } from "./commitment";
import { Field } from "./fields";
import type { PickFilm } from "./film-campaign-panel";
import { minimumRemainder } from "./material-policy";
import { qty } from "./packaging";
import {
  WEEK,
  isSale,
  type FilmReuse,
  type FilmUse,
  type WeekLot,
  type WeekOrder,
  type WeekRoute,
} from "./week-model";

const initial: FilmReuse = { mode: "prefer", changeMinutes: 0 };
const policies = { prefer: "Prefer remnants", economic: "Save time" };

export function FilmReuseFields({
  order,
  route,
  frozen,
  save,
}: {
  order: WeekOrder;
  route: WeekRoute;
  frozen?: boolean;
  save: (policy?: FilmReuse) => void;
}) {
  const hint = useId();
  if (!order.filmRolls || !order.filmCampaign) return null;
  const current = order.filmReuse;
  const selected = routeForOrder(route, order);
  const recipe =
    selected && !isSale(selected) ? selected.tapeRecipe : undefined;
  const rolls = recipe?.web?.rolls;
  const inputs = [route.upperMaterial, route.lowerMaterial].map(
    (material, i) => {
      const amount = recipe?.inputs.find(
        (x) => x.materialId === material.id,
      )?.amount;
      return {
        side: i === 0 ? "Top" : "Bottom",
        id: material.id,
        minimum: minimumRemainder(material, "m"),
        needed: amount !== undefined && rolls ? amount / rolls : undefined,
      };
    },
  );
  return (
    <fieldset
      className="film-roll-settings"
      disabled={frozen}
      data-process-fields={JSON.stringify([
        order.id,
        order.routeId,
        order.batches,
        order.filmM,
        order.tapeM,
        order.filmRolls,
        order.filmCampaign,
        inputs,
        current,
      ])}
    >
      <label className="film-roll-toggle">
        <input
          type="checkbox"
          checked={!!current}
          onChange={(e) => save(e.target.checked ? initial : undefined)}
        />
        Use returned film
      </label>
      {current ? (
        <>
          <label className="sbi-field">
            Film reuse policy
            <select
              aria-label="Film reuse policy"
              aria-describedby={hint}
              value={current.mode}
              onChange={(e) =>
                save({ ...current, mode: e.target.value as FilmReuse["mode"] })
              }
            >
              {Object.entries(policies).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <Field
            label="Remnant change"
            min={0}
            max={WEEK}
            integer
            unit="min"
            value={current.changeMinutes}
            save={(changeMinutes) => save({ ...current, changeMinutes })}
          />
          <label className="film-roll-toggle">
            <input
              type="checkbox"
              checked={current.beforeMix ?? false}
              onChange={(e) =>
                save({ ...current, beforeMix: e.target.checked })
              }
            />
            Check before mixing
          </label>
          {current.beforeMix && (
            <p>
              At order release, skip the mix only if frozen, released rolls
              cover every film. Otherwise preparation starts then and may delay
              mixing. Manual mixer bookings stay in place.
            </p>
          )}
          <p id={hint}>
            {current.mode === "prefer"
              ? "Use compatible frozen film with the least remaining outtime first."
              : current.beforeMix
                ? "Compare mixing and coating time saved with extra waits and mounting time."
                : "Use returned film only when skipping a full coating run saves time after retrieval and mounting."}{" "}
            Allow extra minutes per remnant mounted. The original film release
            still applies.
          </p>
          <p>
            {order.filmCampaign.crossBatch
              ? "Each remnant must cover at least one full tape roll."
              : "To keep one resin batch, both remnants must come from the same batch and cover the entire pair."}{" "}
            Set minimum remainders in Materials → Handling &amp; delivery.
          </p>
          {inputs.map(({ side, minimum, needed }) => (
            <p key={side} className="film-roll-rate">
              <b>{side} film</b> · Minimum remainder {qty(minimum)} m
              <br />
              Per tape roll · {needed === undefined ? "–" : qty(needed) + " m"}
            </p>
          ))}
        </>
      ) : (
        <p>
          Check released film remaining in the freezer before coating new rolls.
        </p>
      )}
    </fieldset>
  );
}

function reuseState(use: FilmUse) {
  if (use.reserved === undefined) return "Skipped";
  if (use.expired !== undefined) return "Outtime exceeded";
  if (use.finished !== undefined) return "Used";
  if (use.usedM > 0) return "In use";
  if (use.arrived !== undefined) return "At tape line";
  if (use.picked !== undefined) return "Withdrawn";
  return "Reserved";
}

export function FilmReuseTrace({
  use,
  lots,
  pick,
}: {
  use: FilmUse;
  lots: WeekLot[];
  pick: PickFilm;
}) {
  const lot = lots.find((l) => l.id === use.sourceLot);
  const source = lot?.filmRuns?.find((f) => f.id === use.sourceFilm);
  const piece = lot?.items.find((i) => i.id + "-rest" === use.sourceId);
  const selected = use.reserved !== undefined;
  const milestones: [string, number | undefined][] = [
    ["Original release", piece?.release],
    ["Reserved", use.reserved],
    ["Freezer out", use.picked],
    ["At tape line", use.arrived],
    use.expired !== undefined
      ? ["Outtime exceeded", use.expired]
      : ["Use complete", use.finished],
  ];
  return (
    <section className="film-roll-journey film-reuse" aria-label="Film reuse">
      <strong>Film reuse · {reuseState(use)}</strong>
      <p>
        {policies[use.mode]} · {use.reason}
      </p>
      <p>
        Remnant {use.sourceId} · {qty(use.metres)} m
      </p>
      {source ? (
        <button
          className="tape-source"
          type="button"
          onClick={() => pick(use.sourceLot, use.sourceFilm)}
        >
          Source film · {source.id}
        </button>
      ) : (
        <p>Source film · {use.sourceFilm}</p>
      )}
      {selected && (
        <>
          {use.expired === undefined && (
            <p>
              {use.replacesFilm
                ? "Replaces the full film. No new coating or sample."
                : "Start on returned film and switch to new film between tape rolls."}{" "}
              The original release still applies.
            </p>
          )}
          <dl className="film-run-metrics">
            <div>
              <dt>Used from remnant</dt>
              <dd>{qty(use.usedM)} m</dd>
            </div>
            <div>
              <dt>
                {use.finished === undefined
                  ? "Tape rolls planned"
                  : "Tape rolls covered"}
              </dt>
              <dd>{use.rolls}</dd>
            </div>
            <div>
              <dt>Change allowance</dt>
              <dd>{duration(use.changeMinutes)}</dd>
            </div>
            {milestones.map(([label, at]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{at === undefined ? "–" : clock(at)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
