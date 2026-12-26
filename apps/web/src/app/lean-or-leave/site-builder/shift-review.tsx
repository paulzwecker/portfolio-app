import { useState } from "react";
import { ArrowRight, Coffee } from "lucide-react";
import { duration, clock } from "./batch-engine";
import { breakLabels, shiftMinutes } from "./shift-policy";
import type { ShiftEvent, ShiftReport } from "./shift-calendar";
import type { Site } from "./model";
import type { WeekResult } from "./week-model";
import "./shift-review.css";

const format = new Intl.NumberFormat("en-GB").format;

export function ShiftSummary({
  run,
  open,
}: {
  run: WeekResult;
  open: (minute?: number) => void;
}) {
  const report = run.shifts;
  if (!report) return null;
  const {
    required,
    taken,
    reliefs,
    walkMinutes,
    handoverMinutes,
    conflicts,
    events,
  } = report;
  const first = events.find((e) => e.kind === "conflict");
  const waiting = run.events.reduce(
    (sum, e) => sum + (e.kind === "staff" ? e.end - e.start : 0),
    0,
  );
  return (
    <section className="ft-shift-summary" aria-label="Shift coverage">
      <div>
        <strong>
          <Coffee size={16} /> {breakLabels[report.mode]} · {format(taken)} /{" "}
          {format(required)} breaks taken
        </strong>
        <p>
          {format(reliefs)} handovers · {duration(handoverMinutes)} briefing ·{" "}
          {duration(walkMinutes)} walking · {duration(waiting)} waiting for
          staff
        </p>
        {(conflicts > 0 || taken !== required) && (
          <p role="alert">
            Coverage incomplete · {conflicts} conflicts · {required - taken}{" "}
            missing breaks. Check feasibility before comparing output.
            {first && " " + first.station + " · " + first.reason + "."}
          </p>
        )}
      </div>
      <button type="button" onClick={() => open(first?.start)}>
        Review crew <ArrowRight size={14} />
      </button>
    </section>
  );
}

const kinds = {
  regular: "Regular break",
  flexible: "Flexible break",
  walk: "Walk",
  handover: "Handover",
  conflict: "Coverage conflict",
};
export function CrewLog({
  report,
  site,
  index,
  person,
  select,
}: {
  report: ShiftReport;
  site: Site;
  index: number;
  person?: string;
  select: (id?: string) => void;
}) {
  const [kind, pick] = useState("");
  const [limit, more] = useState(15);
  const start = index * shiftMinutes;
  const events = report.events.filter(
    (e) => e.start >= start && e.start < start + shiftMinutes,
  );
  const ids = [
    ...new Set(events.flatMap((e) => (e.personId ? [e.personId] : []))),
  ].sort();
  const id = person && ids.includes(person) ? person : "";
  const people = new Map(site.people.map((p) => [p.id, p.name]));
  const places = new Map(site.assets.map((a) => [a.id, a.name]));
  const selected = events.filter(
    (e) => (!id || id === e.personId) && (!kind || kind === e.kind),
  );
  const place = (value?: string) => value && (places.get(value) ?? value);
  const name = (key: string) => people.get(key) ?? key;
  function description(e: ShiftEvent) {
    const from =
      e.kind === "walk"
        ? place(e.from)
        : e.kind === "handover" && e.from
          ? name(e.from)
          : undefined;
    return [
      e.reason,
      from ? from + " → " + (place(e.station) ?? "Task") : place(e.station),
      e.lotId,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return (
    <section className="ft-crew" aria-label="Crew activity">
      <div className="wr-fields">
        <label>
          Operator
          <select
            value={id}
            onChange={(e) => {
              select(e.target.value || undefined);
              more(15);
            }}
          >
            <option value="">All {ids.length} people on shift</option>
            {ids.map((key) => (
              <option key={key} value={key}>
                {name(key)}
                {name(key) !== key && " · " + key}
              </option>
            ))}
          </select>
        </label>
        <label>
          Activity
          <select
            value={kind}
            onChange={(e) => {
              pick(e.target.value);
              more(15);
            }}
          >
            <option value="">Breaks, walks and handovers</option>
            {Object.entries(kinds).map(([v, n]) => (
              <option key={v} value={v}>
                {n} ({events.filter((e) => e.kind === v).length})
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>
        {clock(start)} – {clock(start + shiftMinutes)} ·{" "}
        {breakLabels[report.mode]} · {selected.length} events
      </p>
      <div className="wr-log">
        {selected.slice(0, limit).map((e, i) => (
          <article key={i} data-delay={e.kind === "conflict"}>
            <div>
              <b>
                {clock(e.start).slice(-5)}
                {e.end > e.start && " – " + clock(e.end).slice(-5)}
              </b>
              <small>
                {e.end > e.start ? duration(e.end - e.start) : "At station"}
              </small>
            </div>
            <div>
              <strong>
                {kinds[e.kind]}
                {e.personId && " · " + name(e.personId)}
              </strong>
              <small>{description(e)}</small>
              <div className="wr-bar">
                <i
                  style={{
                    left: ((e.start - start) / shiftMinutes) * 100 + "%",
                    width:
                      Math.max(0.5, ((e.end - e.start) / shiftMinutes) * 100) +
                      "%",
                  }}
                />
              </div>
            </div>
          </article>
        ))}
      </div>
      {selected.length > limit && (
        <button className="wr-action" onClick={() => more(limit + 25)}>
          Show more activities
        </button>
      )}
      {!selected.length && <p>No matching activity in this shift.</p>}
      <p>
        Walking and briefing times count per person. Staff waits are added
        across stations and can overlap. Breaks cover the named roster and extra
        operators. Vehicle and lab capacity settings represent separate pools.
      </p>
    </section>
  );
}
