import { useState, useCallback, useEffect, useMemo } from "react";
import {
  Factory,
  FlaskConical,
  PackageOpen,
  Pause,
  Play,
  Scroll,
  SkipBack,
  SkipForward,
  Snowflake,
  ThermometerSun,
} from "lucide-react";
import { type BatchResult, clock, duration, exposureAt } from "./batch-engine";
import { type BatchRoute } from "./batch-routes";
import { BatchTimeline } from "./batch-timeline";
import { qty } from "./packaging";

function milestones(route: BatchRoute, r: BatchResult) {
  const first = (lane: string) =>
    r.events.find((e) => e.lane === lane && e.kind !== "stop")?.start;
  return [
    { icon: Factory, name: route.mixer.name, at: 0, tag: "Mixing starts" },
    {
      icon: PackageOpen,
      name: route.outbound.name,
      at: r.lastPickup,
      tag: "Last departure",
    },
    {
      icon: Snowflake,
      name: route.freezer.name,
      at: r.lastArrival,
      tag: "Complete",
    },
    {
      icon: ThermometerSun,
      name: route.thaw.name,
      at: first("thaw"),
      tag: "Thawing starts",
    },
    {
      icon: Scroll,
      name: route.film.name,
      at: r.filmStart,
      tag: "Film production starts",
    },
    ...(route.sample
      ? [
          {
            icon: FlaskConical,
            name: route.lab!.name,
            at: r.labEnd,
            tag: r.status === "rejected" ? "Hold" : "Release",
          },
        ]
      : []),
  ];
}

export function BatchReplay({
  run,
  route,
}: {
  run: BatchResult;
  route: BatchRoute;
}) {
  const [minute, move] = useState(0);
  const [playing, play] = useState(false);
  const seek = useCallback((at: number) => {
    play(false);
    move(at);
  }, []);
  const atEnd = minute >= run.end;
  const times = useMemo(
    () =>
      [...new Set(run.events.flatMap((e) => [e.start, e.end]))].sort(
        (a, b) => a - b,
      ),
    [run],
  );
  const prev = times.filter((t) => t < minute).at(-1);
  const next = times.find((t) => t > minute);
  useEffect(() => {
    if (!playing || atEnd) return;
    const id = window.setInterval(
      () =>
        move((m) =>
          Math.min(run.end, m + Math.max(1, Math.ceil(run.end / 360))),
        ),
      60,
    );
    return () => window.clearInterval(id);
  }, [playing, atEnd, run.end]);
  const running = playing && !atEnd;
  const ready = run.filled?.filter((load) => load.ready <= minute);
  const picked = ready?.filter(
    (load) => load.pickup !== undefined && load.pickup <= minute,
  );
  const firstPickup = run.filled?.[0]?.pickup;
  const frozen = picked?.filter(
    (load) => load.frozen !== undefined && load.frozen <= minute,
  );
  const kg = (loads: NonNullable<BatchResult["filled"]>) =>
    loads.reduce((sum, load) => sum + load.kg, 0);
  const held =
    run.status === "rejected" &&
    run.labEnd !== undefined &&
    minute >= run.labEnd;
  const stages = milestones(route, run);
  const now = stages
    .slice(0, 5)
    .filter((s) => s.at !== undefined && s.at <= minute)
    .at(-1);
  return (
    <>
      <section className="bsim-panel bsim-player" aria-label="Replay">
        <div className="bsim-stations">
          {stages.map((s, i) => (
            <button
              key={i}
              title={s.tag}
              disabled={s.at === undefined}
              onClick={() => seek(s.at!)}
              data-done={s.at !== undefined && s.at <= minute}
              data-current={s === now}
            >
              <span>
                <s.icon size={18} />
              </span>
              <b>{s.name}</b>
              <small>{s.tag}</small>
              <strong>{s.at !== undefined ? clock(s.at) : "–"}</strong>
            </button>
          ))}
        </div>
        <div className="bsim-console">
          <button
            aria-label="Previous event"
            disabled={prev === undefined}
            onClick={() => seek(prev!)}
          >
            <SkipBack size={15} />
          </button>
          <button
            aria-label={running ? "Pause" : "Play"}
            onClick={() => {
              if (atEnd) move(0);
              play(!running);
            }}
          >
            {running ? (
              <Pause size={15} fill="currentColor" />
            ) : (
              <Play size={15} fill="currentColor" />
            )}
          </button>
          <button
            aria-label="Next event"
            disabled={next === undefined}
            onClick={() => seek(next!)}
          >
            <SkipForward size={15} />
          </button>
          <b>{clock(minute)}</b>
          <input
            aria-label="Simulation time"
            type="range"
            min={0}
            step="any"
            max={run.end}
            value={minute}
            aria-valuetext={clock(minute)}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <span>End · {clock(run.end)}</span>
        </div>
        <p>
          Outtime used · {duration(exposureAt(run, minute))} of{" "}
          {duration(run.limit)}
        </p>
        {ready && picked && frozen && (
          <p>
            Packed · {qty(kg(ready))} of {qty(route.kg)} kg
            {minute >= run.batchEnd &&
              (run.coldExit === undefined || minute < run.coldExit) && (
                <>
                  {" "}
                  · To pack {qty(route.kg - kg(ready))} kg · At pickup{" "}
                  {qty(kg(ready) - kg(picked))} kg · In transit{" "}
                  {qty(kg(picked) - kg(frozen))} kg ·{" "}
                  {held ? "Frozen on hold" : "In freezer"} {qty(kg(frozen))} kg
                </>
              )}
            {firstPickup !== undefined && (
              <>
                {" "}
                ·{" "}
                <button type="button" onClick={() => seek(firstPickup)}>
                  First pickup · {clock(firstPickup)}
                </button>
              </>
            )}
            {run.mixerFree !== undefined && (
              <>
                {" "}
                ·{" "}
                <button type="button" onClick={() => seek(run.mixerFree!)}>
                  Mixer free · {clock(run.mixerFree)}
                </button>
              </>
            )}
          </p>
        )}
      </section>
      <BatchTimeline events={run.events} minute={minute} seek={seek} />
    </>
  );
}
