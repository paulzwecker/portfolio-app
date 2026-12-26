import { useMemo, useRef, useState } from "react";
import { ArrowRight, Timer } from "lucide-react";
import { clock, duration } from "./batch-engine";
import { LotStream } from "./dispatch-review";
import type { Replay, ReplaySide } from "./monte-carlo-engine";
import { WeekMap } from "./week-map";
import { WEEK, orderProcesses, type WeekEvent } from "./week-model";
import { WeekProcessRuns } from "./week-process-runs";
import { deliveryEvidence, focusedEvent, replayPoint } from "./week-review";
import {
  eventsInWeek,
  playbackIndex,
  playbackWeek,
  type PlaybackLot,
} from "./trial-playback-index";
import "./week-trace.css";
import "./trial-playback.css";

const labels = { a: "Baseline", b: "Variant" };

type Selection = {
  side: keyof Replay;
  week: number;
  key?: string;
  at?: number;
  event?: WeekEvent;
};

function finish({ lot }: PlaybackLot) {
  const outcome =
    lot.status === "complete" && lot.end !== undefined
      ? "Completed " + clock(lot.end)
      : lot.reason || lot.status;
  return "Lot " + lot.id + " · " + outcome;
}

// Keep the map clock local. Advancing playback must not rebuild the lot
// timeline or replay any decisions in the process engine.
function PlantClock({
  result,
  week,
  start,
  event,
  remember,
}: {
  result: ReplaySide;
  week: number;
  start: number;
  event?: WeekEvent;
  remember: (t: number) => void;
}) {
  const [minute, seek] = useState(start);
  return (
    <WeekMap
      site={result.study.site}
      run={result.run}
      week={week}
      focus={event}
      initialStation={event?.assetId}
      minute={minute}
      seek={(t) => {
        remember(t);
        seek(t);
      }}
    />
  );
}

export function TrialPlayback({ replay }: { replay: Replay }) {
  const index = useMemo(() => {
    const a = playbackIndex(replay.a);
    return { a, b: replay.a === replay.b ? a : playbackIndex(replay.b) };
  }, [replay]);
  const [selection, select] = useState<Selection>(() => ({
    side: "b",
    week: index.b.first.number,
  }));
  const time = useRef<number | undefined>(undefined);
  const map = useRef<HTMLDivElement>(null);
  const [jump, setJump] = useState(0);
  const [focus, setFocus] = useState<{
    event: WeekEvent;
    at: number;
    revision: number;
  }>();
  const { side, week } = selection;
  const result = replay[side];
  const { site } = result.study;
  const { weeks, byKey, byId } = index[side];
  const { rows, due, missed } = weeks[week - 1];
  const row = selection.key ? byKey.get(selection.key) : rows[0];
  const choices = row && !rows.includes(row) ? [row, ...rows] : rows;
  const other = side === "a" ? "b" : "a";
  const paired = row && index[other].byKey.get(row.key);
  const from = (week - 1) * WEEK;
  const events = row ? eventsInWeek(row.events, week, weeks.length) : [];
  const evidence =
    row &&
    (selection.event ??
      deliveryEvidence(events, selection.at ?? row.order.due));
  const point = selection.at ?? Math.max(from, evidence?.start ?? from);
  const at = focus?.at ?? point;
  const event = focus?.event ?? evidence;
  const wait = row?.longest;
  const bindings = row && orderProcesses(row.order);

  function choose(next: Selection) {
    time.current = undefined;
    setFocus(undefined);
    setJump((n) => n + 1);
    select(next);
  }
  function locate(e: WeekEvent, t: number) {
    time.current = undefined;
    setFocus((previous) => ({
      event: e,
      at: t,
      revision: (previous?.revision ?? 0) + 1,
    }));
  }
  function follow(next: PlaybackLot, target?: WeekEvent) {
    const event = target ?? deliveryEvidence(next.events, next.order.due);
    const week = event
      ? playbackWeek(event.start, weeks.length)
      : Math.min(weeks.length, Math.ceil(next.order.due / WEEK));
    choose({ side, week, key: next.key, event });
  }
  return (
    <section className="tp-playback" aria-label="Trial playback">
      <div className="tp-toolbar">
        <div className="tp-switch" role="group" aria-label="Replay plan">
          {(["b", "a"] as const).map((s) => (
            <button
              type="button"
              key={s}
              aria-pressed={s === side}
              onClick={() => {
                if (s !== side)
                  choose({
                    side: s,
                    week,
                    key: row?.key,
                    at: time.current ?? at,
                  });
              }}
            >
              {labels[s]}
            </button>
          ))}
        </div>
        {weeks.length > 1 && (
          <label>
            Week
            <select
              aria-label="Replay week"
              value={week}
              onChange={(e) => choose({ side, week: +e.target.value })}
            >
              {weeks.map((w) => (
                <option key={w.number} value={w.number}>
                  Week {w.number} · {w.missed} missed
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Order and lot
          <select
            aria-label="Replay lot"
            value={row?.key ?? ""}
            disabled={!choices.length}
            onChange={(e) => choose({ side, week, key: e.target.value })}
          >
            {!row && (
              <option value="" disabled>
                No matching lot
              </option>
            )}
            {choices.map((r) => (
              <option key={r.key} value={r.key}>
                {r.lot.id} · {r.lot.product} · Order {r.status.toLowerCase()}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="tp-summary">
        <span>
          {due
            ? missed + " of " + due + " orders due this week missed OTIF"
            : "No orders due this week"}
        </span>
        {row && <strong>Due {clock(row.order.due)}</strong>}
      </div>
      {row && (
        <>
          <div className="tp-comparison">
            <div>
              <strong>
                {labels[side]} · Order {row.status.toLowerCase()}
              </strong>
              <span>{finish(row)}</span>
            </div>
            <div>
              <strong>
                {labels[other]} ·{" "}
                {paired ? "Order " + paired.status.toLowerCase() : "No match"}
              </strong>
              {paired && <span>{finish(paired)}</span>}
            </div>
          </div>
          {wait && (
            <button
              className="tp-wait"
              type="button"
              title="Across the entire run, excluding planned starts"
              onClick={() => follow(row, wait)}
            >
              <Timer size={15} />
              <span>
                Longest wait in this lot · {duration(wait.end - wait.start)} ·{" "}
                {wait.label} · {clock(wait.start)}
              </span>
              <ArrowRight size={15} />
            </button>
          )}
          <LotStream
            key={jump}
            site={site}
            lot={row.lot}
            from={from}
            events={events}
            due={row.order.due}
            initialFocus={
              evidence &&
              replayPoint(
                row.lot,
                evidence,
                point >= evidence.start && point < evidence.end
                  ? point
                  : Math.max(from, evidence.start),
              )
            }
            onFocus={(p) => {
              const next = focusedEvent(events, p);
              if (next) locate(next, p.minute);
            }}
            map={(e, t) => {
              locate(e, t);
              map.current?.scrollIntoView({ block: "start" });
            }}
          />
          {bindings && bindings.length > 0 && (
            <div className="wtrace">
              <WeekProcessRuns
                key={jump}
                site={site}
                lot={row.lot}
                bindings={bindings}
                focus={evidence}
                select={(id) => {
                  const next = byId.get(id);
                  if (next) follow(next);
                }}
              />
            </div>
          )}
        </>
      )}
      <div className="tp-map" ref={map}>
        <strong>Plant playback · {labels[side]}</strong>
        <span>
          Choose an event to move the map, or play the full plant week.
          Switching plans keeps the same time.
        </span>
        <PlantClock
          key={jump + "-" + (focus?.revision ?? 0)}
          result={result}
          week={week}
          start={at}
          event={event}
          remember={(t) => {
            time.current = t;
          }}
        />
      </div>
    </section>
  );
}
