import { ChevronDown, MapPin } from "lucide-react";
import { clock, duration } from "./batch-engine";
import type { PickFilm } from "./film-campaign-panel";
import { qty } from "./packaging";
import type { FilmRun, WeekLot } from "./week-model";

const returnStatus = {
  waiting: "Awaiting freezer",
  frozen: "In freezer",
  expired: "Outtime exceeded",
  scrap: "Scrapped",
  reserved: "Reserved",
  withdrawn: "Withdrawn",
  used: "Used",
};
const stamp = (at?: number) => (at === undefined ? "–" : clock(at));

function findFilm(lots: WeekLot[], matches: (film: FilmRun) => boolean) {
  for (const lot of lots) {
    const film = lot.filmRuns?.find(matches);
    if (film) return { lotId: lot.id, film };
  }
}

export function TapeRunTrace({
  lots,
  run,
  machineId,
  pick,
  jump,
}: {
  lots: WeekLot[];
  run: FilmRun;
  machineId: string;
  pick: PickFilm;
  jump: (minute: number, station?: string) => void;
}) {
  if (!run.roll?.campaign && !run.roll?.tapeId) return null;
  // Either film may be assigned to a tape run in a different batch.
  const owner = lots.find((lot) =>
    lot.tapeRuns?.some((tape) => tape.parents.includes(run.id)),
  );
  const tape = owner?.tapeRuns?.find((tape) => tape.parents.includes(run.id));
  if (!owner || !tape)
    return (
      <section className="film-roll-journey" aria-label="Tape production">
        <strong>Tape production</strong>
        <p>No tape run recorded for {run.id}.</p>
      </section>
    );
  const outputs = owner.items.filter(
    (i) => i.kind === "tape" && i.workId === tape.id,
  );
  const metres = tape.draws.reduce((sum, d) => sum + d.metres, 0);
  const inputs = [
    {
      label: "Top film",
      id: tape.parents[0],
      stock: tape.upperStockM,
      used: tape.upperUsedM,
    },
    {
      label: "Bottom film",
      id: tape.parents[1],
      stock: tape.lowerStockM,
      used: tape.lowerUsedM,
    },
    {
      label: "Fibre",
      id: undefined,
      stock: tape.fibreM,
      used: tape.fibreUsedM,
    },
  ].map((input) => ({
    ...input,
    source: input.id ? findFilm(lots, (f) => f.id === input.id) : undefined,
  }));
  const usesRemnants = inputs.some(
    ({ source }) => source?.film.reuse?.reserved !== undefined,
  );
  return (
    <section
      className="film-roll-journey tape-run"
      aria-label="Tape production"
    >
      <strong>Tape production · {tape.id}</strong>
      <p>
        {tape.wound.length} of {tape.rolls} rolls wound · {qty(metres)} of{" "}
        {qty(tape.rolls * tape.lengthM)} m run
      </p>
      <dl className="film-run-metrics">
        <div>
          <dt>Film pair ready</dt>
          <dd>{stamp(tape.readyAt)}</dd>
        </div>
        <div>
          <dt>Creel ready</dt>
          <dd>{stamp(tape.creelAt)}</dd>
        </div>
        <div>
          <dt>Tape line start</dt>
          <dd>{stamp(tape.started)}</dd>
        </div>
        <div>
          <dt>Run complete</dt>
          <dd>{stamp(tape.finished)}</dd>
        </div>
        {!!tape.startupTargetM && (
          <div>
            <dt>Startup scrap</dt>
            <dd>
              {qty(tape.startupScrapM ?? 0)} of {qty(tape.startupTargetM)} m
            </dd>
          </div>
        )}
        {!!tape.changeoverTargetM && (
          <div>
            <dt>Changeover scrap</dt>
            <dd>
              {qty(tape.changeoverScrapM ?? 0)} of {qty(tape.changeoverTargetM)}{" "}
              m
            </dd>
          </div>
        )}
        {(usesRemnants || tape.remnantMinutes !== undefined) && (
          <div>
            <dt>Remnant change time</dt>
            <dd>{duration(tape.remnantMinutes ?? 0)}</dd>
          </div>
        )}
        <div>
          <dt>Tape roll changes</dt>
          <dd>
            {tape.changes} · {duration(tape.changeMinutes)}
          </dd>
        </div>
      </dl>
      <p>
        Creel waiting for films ·{" "}
        {duration(Math.max(0, tape.readyAt - tape.creelAt))}
      </p>
      <table aria-label="Tape input balance">
        <thead>
          <tr>
            <th scope="col">Input</th>
            <th scope="col">Used</th>
            <th scope="col">Left</th>
          </tr>
        </thead>
        <tbody>
          {inputs.map(({ label, id, stock, used, source }) => {
            const use = source?.film.reuse;
            return (
              <tr key={label}>
                <th scope="row">
                  {label}
                  {source && id && id !== run.id ? (
                    <button
                      className="tape-source"
                      type="button"
                      onClick={() => pick(source.lotId, id)}
                    >
                      {id}
                    </button>
                  ) : (
                    id && <small>{id}</small>
                  )}
                  {use?.reserved !== undefined && (
                    <small>
                      From {use.sourceId} · {qty(use.usedM)} m
                    </small>
                  )}
                </th>
                <td>{qty(used)} m</td>
                <td>{qty(Math.max(0, stock - used))} m</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <small>
        Film left on the input rolls. Fibre left to draw for this run.
        {tape.fibreKg !== undefined && (
          <>
            {" "}
            Fibre used · {qty(tape.fibreUsedKg ?? 0)} of {qty(tape.fibreKg)} kg.
          </>
        )}
      </small>
      {!!tape.returns?.length && (
        <ul className="tape-returns" aria-label="Remaining film">
          {tape.returns.map((rest) => {
            const recipient =
              rest.target &&
              findFilm(
                lots,
                (f) =>
                  f.reuse?.sourceId === rest.id &&
                  f.reuse.reserved !== undefined,
              );
            return (
              <li key={rest.id}>
                <b>
                  {rest.side === "upper" ? "Top" : "Bottom"} ·{" "}
                  {qty(rest.metres)} m
                </b>
                <small>
                  {rest.id} · {returnStatus[rest.status]}
                  {rest.frozen !== undefined &&
                    (rest.status === "frozen" ? " · " : " · Freezer in ") +
                      clock(rest.frozen)}
                </small>
                {recipient ? (
                  <button
                    className="tape-source"
                    type="button"
                    onClick={() => pick(recipient.lotId, recipient.film.id)}
                  >
                    Follow to {rest.target}
                  </button>
                ) : (
                  rest.target && <small>Assigned to {rest.target}</small>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!!tape.wound.length && (
        <ol aria-label="Wound tape rolls">
          {tape.wound.map((at, i) => {
            const id = tape.id + "." + (i + 1);
            const output = outputs.find((item) => item.id === id);
            return (
              <li key={id}>
                <button type="button" onClick={() => jump(at, machineId)}>
                  <b>{id}</b> · {qty(tape.lengthM)} m
                  {output && usesRemnants && (
                    <small>{output.parents.join(" + ")}</small>
                  )}
                  <small>
                    Wound {clock(at)} <MapPin size={12} />
                  </small>
                  <small>Release {stamp(output?.release)}</small>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {!!tape.draws.length && (
        <details className="wtrace-stock film-run-details">
          <summary>
            Tape consumption by interval <ChevronDown size={16} />
          </summary>
          <ol aria-label="Tape consumption">
            {tape.draws.map((draw, index) => (
              <li key={index}>
                <button
                  type="button"
                  onClick={() => jump(draw.start, machineId)}
                >
                  <span>
                    <b>
                      {draw.startupScrapM !== undefined
                        ? "Startup scrap · " + qty(draw.startupScrapM)
                        : draw.changeoverScrapM !== undefined
                          ? "Changeover scrap · " + qty(draw.changeoverScrapM)
                          : "Roll " + draw.roll + " · " + qty(draw.metres)}{" "}
                      m
                    </b>
                    <small>
                      {clock(draw.start)} – {clock(draw.end)}
                    </small>
                  </span>
                  <span>
                    Top {qty(draw.upperM)} m · Bottom {qty(draw.lowerM)} m
                    <small>
                      Fibre {qty(draw.fibreM)} m
                      {draw.fibreKg !== undefined &&
                        " · " + qty(draw.fibreKg) + " kg"}
                    </small>
                  </span>
                  <MapPin size={14} />
                </button>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
