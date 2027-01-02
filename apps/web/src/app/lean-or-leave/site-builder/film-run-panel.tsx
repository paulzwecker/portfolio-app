import { ChevronDown, MapPin, PaintRoller } from "lucide-react";
import { clock, duration } from "./batch-engine";
import { Field } from "./fields";
import {
  CampaignFields,
  CampaignTrace,
  type PickFilm,
} from "./film-campaign-panel";
import { FilmReuseFields, FilmReuseTrace } from "./film-reuse-panel";
import { TapeRunTrace } from "./tape-run-panel";
import { RollFields, RollJourney } from "./film-roll-panel";
import { qty } from "./packaging";
import { stoppedAt } from "./week-isolation";
import {
  WEEK,
  type FilmCampaign,
  type FilmReuse,
  type FilmRun,
  type FilmRollPolicy,
  type FilmTrial,
  type WeekEvent,
  type WeekLot,
  type WeekOrder,
  type WeekRoute,
} from "./week-model";
import "./film-run.css";

export function FilmRunPanel({
  order,
  route,
  frozen,
  save,
  saveRolls,
  saveCampaign,
  saveReuse,
}: {
  order: WeekOrder;
  route: WeekRoute;
  frozen?: boolean;
  save: (trial?: FilmTrial) => void;
  saveRolls: (rolls?: FilmRollPolicy) => void;
  saveCampaign: (campaign?: FilmCampaign) => void;
  saveReuse: (policy?: FilmReuse) => void;
}) {
  const trial = order.filmTrial ?? { stagingMinutes: 0, changeMinutes: 0 };
  function change(patch: Partial<FilmTrial>) {
    if (frozen) return;
    const next = { ...trial, ...patch };
    save(next.stagingMinutes || next.changeMinutes ? next : undefined);
  }
  return (
    <details className="film-run-trial">
      <summary>
        <PaintRoller size={16} />
        Film production trial · {order.id}
        {(order.filmTrial || order.filmRolls) && <small>Custom settings</small>}
        <ChevronDown size={16} />
      </summary>
      <p>
        Extra staging time applies once per run with additional recipe inputs.
        Kanban stock is checked at dispatch. Container changes take time only
        when switching to another container in the same batch.
      </p>
      {frozen && <p>Unlock this week to change the trial.</p>}
      <fieldset disabled={frozen} data-process-fields={order.id}>
        <Field
          label="Extra staging time"
          unit="min"
          min={0}
          max={WEEK}
          integer
          value={trial.stagingMinutes}
          save={(stagingMinutes) => change({ stagingMinutes })}
        />
        <Field
          label="Container change"
          unit="min"
          min={0}
          max={WEEK}
          integer
          value={trial.changeMinutes}
          save={(changeMinutes) => change({ changeMinutes })}
        />
        {order.filmTrial && (
          <button type="button" className="ft-back" onClick={() => save()}>
            Reset film trial
          </button>
        )}
      </fieldset>
      <RollFields
        route={route}
        order={order}
        frozen={frozen}
        save={saveRolls}
      />
      <CampaignFields order={order} frozen={frozen} save={saveCampaign} />
      <FilmReuseFields
        order={order}
        route={route}
        frozen={frozen}
        save={saveReuse}
      />
    </details>
  );
}

const stamp = (at?: number) => (at === undefined ? "–" : clock(at));
const needsCoating = (run: FilmRun) =>
  !run.reuse?.replacesFilm || run.reuse.reserved === undefined;

type TraceProps = {
  lot: WeekLot;
  lots: WeekLot[];
  picked?: string;
  pick: PickFilm;
  route: WeekRoute;
  events: WeekEvent[];
  jump: (minute: number, station?: string) => void;
};

export function FilmRunTrace({
  lots,
  picked,
  pick,
  lot,
  route,
  events,
  jump,
}: TraceProps) {
  const runs = lot.filmRuns;
  if (!runs?.length) return null;
  // A later booking for the first planned roll can put another roll first.
  const run =
    runs.find((r) => r.id === picked) ??
    runs.reduce((first, r) =>
      (r.started ?? Infinity) < (first.started ?? Infinity) ? r : first,
    );
  return (
    <section className="wtrace-box film-run" aria-label="Film production">
      <div className="wtrace-head">
        <h4>
          <PaintRoller size={16} />
          Film production · {route.upper.film.name}
        </h4>
        <select
          aria-label="Film run"
          value={run.id}
          onChange={(e) => pick(lot.id, e.target.value)}
        >
          {runs.map((r) => (
            <option key={r.id} value={r.id}>
              {r.id} · {r.stage === "upper" ? "Top film" : "Bottom film"}
              {r.reuse?.reserved !== undefined &&
                (needsCoating(r) ? " · Returned + new" : " · Returned")}
            </option>
          ))}
        </select>
      </div>
      {run.reuse && <FilmReuseTrace use={run.reuse} lots={lots} pick={pick} />}
      {needsCoating(run) && (
        <CoatingTrace
          {...{ lot, lots, route, events, jump, pick, run }}
          runs={runs.filter(needsCoating)}
        />
      )}
      <TapeRunTrace
        key={run.id}
        lots={lots}
        run={run}
        pick={pick}
        machineId={route.tape.id}
        jump={jump}
      />
    </section>
  );
}

function CoatingTrace({
  lot,
  lots,
  route,
  events,
  jump,
  pick,
  run,
  runs,
}: TraceProps & { run: FilmRun; runs: FilmRun[] }) {
  const { film, material } = route.upper;
  const container = run.roll ? "tray crate" : "container";
  const output = lot.items.find((item) => item.id === run.id);
  const stop = stoppedAt(lot, run.id) ?? lot.end;
  const at = run.finished ?? stop ?? WEEK;
  const interruptions = events.filter(
    (e) =>
      e.itemId === run.id &&
      e.assetId === film.id &&
      run.started !== undefined &&
      e.start >= run.started &&
      e.start < at &&
      (e.kind === "closed" || e.kind === "staff") &&
      !e.service &&
      !e.rollHandling &&
      !e.processStage,
  );
  const downtime = interruptions.reduce(
    (minutes, e) => minutes + Math.min(at, e.end) - e.start,
    0,
  );
  const started = run.started !== undefined;
  const left =
    lot.expires === undefined ? undefined : Math.max(0, lot.expires - at);
  const metrics = [
    ["Staging complete", stamp(run.stagedAt)],
    ["Line start", stamp(run.started)],
    ["Coating start", stamp(run.coatingAt)],
    ["Coating end", stamp(run.coatedAt)],
    ["Run complete", stamp(run.finished)],
    ["Resin used", qty(run.usedKg) + " of " + qty(run.demandKg) + " kg"],
    ...(run.webDraw
      ? [
          ["Startup scrap", qty(run.webDraw.startupM) + " m"],
          ["Good web", qty(run.webDraw.goodM) + " m"],
          ["Changeover scrap", qty(run.webDraw.changeoverM) + " m"],
        ]
      : []),
    ["Setup", started ? duration(run.setupMinutes) : "–"],
    ["Coating", started ? duration(run.coatingMinutes) : "–"],
    [
      run.roll ? "Crate changes" : "Container changes",
      started ? run.changes + " · " + duration(run.changeMinutes) : "–",
    ],
    ["Cleaning", started ? duration(run.cleanMinutes) : "–"],
    ["Downtime", started ? duration(downtime) : "–"],
    [
      "Resin outtime left",
      material.outtime === undefined
        ? "No limit"
        : left === undefined
          ? "–"
          : duration(left),
    ],
  ];
  return (
    <>
      <p>
        {run.finished !== undefined
          ? "Run complete"
          : stop !== undefined
            ? "Stopped"
            : started
              ? "In progress at week end"
              : "Pending at week end"}{" "}
        · {clock(at)}
        {output && (
          <>
            {" "}
            · {qty(output.area)} m² produced
            {!run.roll &&
              (output.release === undefined
                ? " · No release recorded"
                : " · Released " + clock(output.release))}
          </>
        )}
      </p>
      {runs.some((f) => f.roll?.campaign) && (
        <CampaignTrace lot={lot} lots={lots} run={run} pick={pick} />
      )}
      {run.roll && (
        <RollJourney roll={run.roll} runs={runs} output={output} stop={stop} />
      )}
      <dl className="film-run-metrics">
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <details className="wtrace-stock film-run-details">
        <summary>
          Inputs and resin draws
          {!!interruptions.length && (
            <small className="film-run-flag">
              Downtime · {duration(downtime)}
            </small>
          )}
          <ChevronDown size={16} />
        </summary>
        <p>
          Setup includes changeovers and other preparation steps. Downtime
          pauses coating while outtime continues.
        </p>
        {run.inputs.length ? (
          <>
            <p>Required by the recipe. Kanban stock is checked at dispatch.</p>
            <ul aria-label="Film inputs">
              {run.inputs.map((input, index) => (
                <li key={index}>
                  {input.name}{" "}
                  <strong>
                    {qty(input.amount)} {input.unit}
                  </strong>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>No additional inputs specified.</p>
        )}
        {run.stagingAt !== undefined && (
          <p>Staging started {clock(run.stagingAt)}.</p>
        )}
        {!!interruptions.length && (
          <ol className="film-run-stops" aria-label="Film interruptions">
            {interruptions.map((e, i) => (
              <li key={i}>
                <button type="button" onClick={() => jump(e.start, film.id)}>
                  <b>
                    {e.label} · {duration(Math.min(at, e.end) - e.start)}
                  </b>
                  <span>
                    {clock(e.start)} – {clock(Math.min(at, e.end))}
                  </span>
                  <MapPin size={14} />
                </button>
              </li>
            ))}
          </ol>
        )}
        {run.draws.length ? (
          <>
            <p>
              Select a draw to locate the line at that time.{" "}
              {run.roll ? "Crate" : "Container"} numbers refer to each load
              unit.
            </p>
            <ol aria-label="Resin draws">
              {run.draws.map((draw, index) => (
                <li key={index}>
                  <button
                    type="button"
                    onClick={() => jump(draw.start, film.id)}
                  >
                    <span>
                      <b>
                        {draw.unitId} ·{" "}
                        {draw.first === draw.last
                          ? (run.roll ? "Tray crate " : "Container ") +
                            draw.first
                          : (run.roll ? "Tray crates " : "Containers ") +
                            draw.first +
                            "–" +
                            draw.last}
                      </b>
                      <small>
                        {clock(draw.start)} – {clock(draw.end)}
                      </small>
                    </span>
                    <span>
                      {qty(draw.kg)} kg drawn
                      <small>
                        {qty(draw.leftKg)} kg left in{" "}
                        {draw.first === draw.last
                          ? container
                          : "last " + container}
                      </small>
                    </span>
                    <MapPin size={14} />
                  </button>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p>No resin drawn for this run.</p>
        )}
      </details>
    </>
  );
}
