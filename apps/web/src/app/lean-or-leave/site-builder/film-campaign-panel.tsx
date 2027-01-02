import { useId } from "react";
import { duration } from "./batch-engine";
import { Field } from "./fields";
import {
  WEEK,
  type FilmCampaign,
  type FilmRun,
  type WeekLot,
  type WeekOrder,
} from "./week-model";

const initial: FilmCampaign = {
  mode: "alternate",
  setSize: 2,
  minLeadMinutes: 0,
  crossBatch: false,
  rollChangeMinutes: 0,
};

const modes = {
  alternate: "Alternate",
  fixed: "Fixed sets",
  adaptive: "Adaptive sets",
};

export function CampaignFields({
  order,
  frozen,
  save,
}: {
  order: WeekOrder;
  frozen?: boolean;
  save: (policy?: FilmCampaign) => void;
}) {
  const hint = useId();
  if (!order.filmRolls) return null;
  const current = order.filmCampaign;
  function change(patch: Partial<FilmCampaign>) {
    if (!frozen && current) save({ ...current, ...patch });
  }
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
        order.filmReuse,
        current,
      ])}
    >
      <label className="film-roll-toggle">
        <input
          type="checkbox"
          checked={!!current}
          onChange={(e) => save(e.target.checked ? initial : undefined)}
        />
        Plan film campaigns
      </label>
      {current ? (
        <>
          <label className="sbi-field">
            Film sequence
            <select
              aria-label="Film sequence"
              aria-describedby={hint}
              value={current.mode}
              onChange={(e) =>
                change({ mode: e.target.value as FilmCampaign["mode"] })
              }
            >
              {Object.entries(modes).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {current.mode !== "alternate" && (
            <Field
              label="Films per set"
              integer
              min={1}
              max={160}
              unit="rolls"
              value={current.setSize}
              save={(setSize) => change({ setSize })}
            />
          )}
          {current.mode === "adaptive" && (
            <Field
              label="Minimum tape lead"
              integer
              min={0}
              max={WEEK}
              unit="min"
              value={current.minLeadMinutes}
              save={(minLeadMinutes) => change({ minLeadMinutes })}
            />
          )}
          <p id={hint}>
            {current.mode === "alternate"
              ? "Alternate one top and one bottom film to supply pairs early."
              : current.mode === "fixed"
                ? "Make a set of top films, then a set of bottom films. Switching sides changes the paper grade."
                : "Films per set caps each side. Minimum tape lead reserves time to supply the tape line. A larger reserve can trigger an earlier switch."}
            {current.mode !== "alternate" &&
              " Grouping films saves roll changes only if the backing paper lasts for more than one film."}
          </p>
          <label className="film-roll-toggle">
            <input
              type="checkbox"
              checked={current.crossBatch}
              onChange={(e) => change({ crossBatch: e.target.checked })}
            />
            Allow different resin batches
          </label>
          <p>
            Both films must use the same resin system. Each needs its own
            release and must reach the tape line before use.
            {current.crossBatch &&
              " If one batch only yields one side, plan two batches per pair."}
          </p>
          <Field
            label="Tape roll change"
            integer
            min={0}
            max={WEEK}
            unit="min"
            value={current.rollChangeMinutes}
            save={(rollChangeMinutes) => change({ rollChangeMinutes })}
          />
          <p className="film-roll-rate">
            Time between two tape rolls made from the same film pair. Inspect
            the winding times and remaining film in Replay → Lot tracking.
          </p>
        </>
      ) : (
        <p>Choose the film sequence and follow individual tape rolls.</p>
      )}
    </fieldset>
  );
}

export type PickFilm = (lotId: string, filmId: string) => void;

export function CampaignTrace({
  lot,
  lots,
  run,
  pick,
}: {
  lot: WeekLot;
  lots: WeekLot[];
  run: FilmRun;
  pick: PickFilm;
}) {
  const decision = run.roll?.campaign;
  const sequence = lots
    .filter((l) => l.orderId === lot.orderId)
    .flatMap((l) =>
      (l.filmRuns ?? []).flatMap((film) =>
        film.started !== undefined && film.roll?.campaign
          ? [
              {
                lotId: l.id,
                film,
                at: film.started,
                changes: film.roll.campaign.paperChanges,
              },
            ]
          : [],
      ),
    )
    .sort((a, b) => a.at - b.at);
  if (!sequence.length && !decision) return null;
  const changes = sequence.reduce((sum, step) => sum + step.changes, 0);
  const switches = sequence.filter(
    (step) => step.film.roll?.campaign?.paperSwitch,
  ).length;
  return (
    <section className="film-campaign" aria-label="Film campaign">
      <strong>Film campaign · {lot.orderId}</strong>
      <p>
        Paper switches · {switches} · Paper roll changes · {changes}
      </p>
      <p>
        Paper switches count changes of grade. Roll changes include exhausted
        rolls. Select a film in actual start order to inspect the decision.
      </p>
      <ol aria-label="Film sequence in production">
        {sequence.map(({ film, lotId }) => (
          <li key={film.id}>
            <button
              type="button"
              aria-pressed={film.id === run.id}
              onClick={() => pick(lotId, film.id)}
              data-stage={film.stage}
            >
              {film.stage === "upper" ? "Top" : "Bottom"}{" "}
              <small>{film.id}</small>
            </button>
          </li>
        ))}
      </ol>
      {decision ? (
        <>
          <p>
            <b>{modes[decision.mode]}</b> · {decision.reason}
          </p>
          <dl className="film-run-metrics">
            <div>
              <dt>Set limit</dt>
              <dd>{decision.size}</dd>
            </div>
            <div>
              <dt>Tape lead</dt>
              <dd>
                {Number.isFinite(decision.leadMinutes)
                  ? duration(decision.leadMinutes)
                  : "–"}
              </dd>
            </div>
            <div>
              <dt>Paper roll changes for this film</dt>
              <dd>{decision.paperChanges}</dd>
            </div>
          </dl>
        </>
      ) : (
        <p>This film has not started yet.</p>
      )}
    </section>
  );
}
