import { memo, useCallback, useMemo, useState } from "react";
import { ChartGantt, ChevronDown, ListOrdered } from "lucide-react";
import { clock, duration, type BatchEvent } from "./batch-engine";
import "./batch-timeline.css";

const stations = {
  mixer: "Mischer",
  pickup: "Abholung",
  transport: "Transport",
  freezer: "Freezer",
  thaw: "Auftauen",
  lab: "Labor",
  film: "Film Line",
} satisfies Record<BatchEvent["lane"], string>;

const kinds = {
  work: "Prozess",
  wait: "Warten",
  cold: "Kühlung",
  test: "Prüfung",
  stop: "Stopp",
} satisfies Record<BatchEvent["kind"], string>;

function times(event: BatchEvent) {
  return event.start === event.end
    ? clock(event.start)
    : clock(event.start) + " – " + clock(event.end);
}

// Parallel work, e.g. carrying a sample and notifying the lab, needs separate
// tracks within one lane. Touching intervals can share the same track.
function tracks(rows: BatchEvent[]) {
  const result: BatchEvent[][] = [];
  for (const event of rows) {
    const row = result.find(
      (track) => track[track.length - 1].end <= event.start,
    );
    if (row) row.push(event);
    else result.push([event]);
  }
  return result;
}

type ViewProps = {
  events: BatchEvent[];
  select: (event: BatchEvent) => void;
};

// The bars and journal stay fixed as the playback cursor moves.
const Chart = memo(function Chart({
  events,
  total,
  select,
}: ViewProps & { total: number }) {
  const span = total || 1;
  return (
    <>
      <div className="sbt-axis" aria-hidden="true">
        <span>{clock(0)}</span>
        {total >= 2 && <span>{clock(Math.round(total / 2))}</span>}
        {total > 0 && <span>{clock(total)}</span>}
      </div>
      {Object.entries(stations).map(([lane, label]) => {
        const lines = tracks(events.filter((e) => e.lane === lane));
        return (
          lines.length > 0 && (
            <div className="sbt-lane" key={lane}>
              <span>{label}</span>
              <div>
                {lines.map((line, i) => (
                  <div className="sbt-track" key={i}>
                    {line.map((e, j) => {
                      const title = [
                        label,
                        e.name,
                        kinds[e.kind],
                        times(e),
                      ].join(" · ");
                      const width = (e.end - e.start) / span;
                      return (
                        <button
                          key={j}
                          type="button"
                          className="sbt-bar"
                          title={title}
                          aria-label={title}
                          data-kind={e.kind}
                          style={{
                            left:
                              "min(" +
                              (e.start / span) * 100 +
                              "%, 100% - 4px)",
                            width: width * 100 + "%",
                          }}
                          onClick={() => select(e)}
                        >
                          {width >= 0.12 && (
                            <span>{duration(e.end - e.start)}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )
        );
      })}
    </>
  );
});

const Journal = memo(function Journal({ events, select }: ViewProps) {
  return (
    <details className="sbt-journal">
      <summary>
        <ListOrdered size={16} /> Ereignisprotokoll · {events.length}{" "}
        <ChevronDown size={16} />
      </summary>
      <ol>
        {events.map((event, i) => (
          <li key={i}>
            <button
              type="button"
              data-kind={event.kind}
              onClick={() => select(event)}
            >
              <span>{times(event)}</span>
              <span>
                <b>{event.name}</b> · {stations[event.lane]}
                <small>{event.detail}</small>
              </span>
              <span>
                {event.start === event.end
                  ? kinds[event.kind]
                  : duration(event.end - event.start)}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </details>
  );
});

export function BatchTimeline({
  events,
  minute,
  seek,
}: {
  events: BatchEvent[];
  minute: number;
  seek: (t: number) => void;
}) {
  const [picked, select] = useState<BatchEvent>();
  const ordered = useMemo(
    () => [...events].sort((a, b) => a.start - b.start),
    [events],
  );
  const jump = useCallback(
    (event: BatchEvent) => {
      select(event);
      seek(event.start);
    },
    [seek],
  );
  if (!ordered.length) return null;
  const total = ordered.reduce((t, e) => Math.max(t, e.end), 0);
  const position = Math.max(0, Math.min(minute, total));
  const active = ordered.filter(
    (e) =>
      e.start <= position &&
      (position < e.end || (e.start === e.end && e.start === position)),
  );
  const current =
    picked && position === picked.start && ordered.includes(picked)
      ? picked
      : (active.at(-1) ??
        ordered.find((e) => e.end === total && e.end === position));
  return (
    <section className="sbt" aria-label="Zeitverlauf">
      <header>
        <h3>
          <ChartGantt size={18} />
          Zeitverlauf
        </h3>
        <span>{clock(position)}</span>
      </header>
      <div className="sbt-plot">
        <Chart events={ordered} select={jump} total={total} />
        <div className="sbt-cursor" aria-hidden="true">
          <i style={{ left: (position / (total || 1)) * 100 + "%" }} />
        </div>
      </div>
      <div className="sbt-legend">
        {Object.entries(kinds).map(
          ([k, label]) =>
            ordered.some((e) => e.kind === k) && (
              <span key={k} data-kind={k}>
                {label}
              </span>
            ),
        )}
      </div>
      <div className="sbt-info">
        {current ? (
          <>
            <b>{current.name}</b> · {times(current)}
            <p>{current.detail}</p>
            {active.length > 1 && (
              <p>
                Parallel ·{" "}
                {active
                  .filter((e) => e !== current)
                  .map((e) => e.name)
                  .join(" · ")}
              </p>
            )}
          </>
        ) : (
          <p>
            Kein aktiver Vorgang. Wähle einen Balken oder einen Eintrag im
            Protokoll.
          </p>
        )}
      </div>
      <Journal events={ordered} select={jump} />
    </section>
  );
}
