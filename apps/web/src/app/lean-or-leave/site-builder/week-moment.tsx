import { clock } from "./batch-engine";
import { WEEK } from "./week-model";

export const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// A plant week runs Monday 06:00 to the next Monday 06:00. Day selections
// use the calendar date, including the final six hours of the night shift.
export function Moment({
  name,
  value,
  min,
  max,
  save,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  save: (minute: number) => void;
}) {
  const week = Math.min(51, Math.floor(value / WEEK));
  const offset = week * WEEK;
  const lower = Math.max(min, offset);
  const upper = Math.min(max, offset + WEEK - (week === 51 ? 0 : 1));
  const day = (t: number) => Math.floor((t - offset + 360) / 1440);
  const first = (d: number) => offset + d * 1440 - 360;
  const current = day(value);
  const times = [
    ...new Set([
      value,
      ...Array.from({ length: 48 }, (_, i) => first(current) + i * 30),
    ]),
  ]
    .filter((t) => t >= lower && t <= upper)
    .sort((a, b) => a - b);
  function move(t: number, from: number, to: number) {
    const start = Math.ceil(from / 30) * 30;
    const end = Math.floor(to / 30) * 30;
    save(
      t >= from && t <= to
        ? t
        : start <= end
          ? Math.max(start, Math.min(end, t))
          : from,
    );
  }
  return (
    <div className="wplan-time">
      {max > WEEK && (
        <label className="sbi-field">
          {name}
          <select
            aria-label={name + " · Week"}
            value={week + 1}
            onChange={(e) => {
              const next = (+e.target.value - 1) * WEEK;
              move(
                next + value - offset,
                Math.max(min, next),
                Math.min(max, next + WEEK - 1),
              );
            }}
          >
            {Array.from({ length: 52 }, (_, i) => (
              <option value={i + 1} key={i} disabled={(i + 1) * WEEK <= min}>
                Week {i + 1}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="sbi-field">
        {max > WEEK ? "Day" : name}
        <select
          aria-label={name + " · Day"}
          value={current}
          onChange={(e) => {
            const d = +e.target.value;
            move(
              value + (d - current) * 1440,
              Math.max(first(d), lower),
              Math.min(first(d) + 1439, upper),
            );
          }}
        >
          {[...days, "Next Mon"].map((d, i) => (
            <option
              key={d}
              value={i}
              disabled={i < day(lower) || i > day(upper)}
            >
              {d}
            </option>
          ))}
        </select>
      </label>
      <label className="sbi-field">
        Time
        <select
          aria-label={name + " · Time"}
          value={value}
          onChange={(e) => save(+e.target.value)}
        >
          {times.map((t) => (
            <option key={t} value={t}>
              {clock(t).slice(-5)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
