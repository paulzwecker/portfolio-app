import { Plus, Trash2 } from "lucide-react";
export const rhythms = {
  weekly: "Weekly",
  blocks: "Mon / Wed / Fri",
  fixed: "Fixed",
};
import { useState } from "react";
import { StorageHelp } from "./storage-help";
import {
  clock,
  dayCodes,
  dutyHours,
  dutyTeam,
  teamLetter,
  weekdays,
  type Duty,
  type ShiftModel,
} from "./shift-model";
import "./shift-model.css";
const rows = ["First", "Second", "Third"];
const minute = (value: string) => {
  const [hour, min] = value.split(":").map(Number);
  return hour * 60 + min;
};
function setDay(d: Duty, day: number, status: string) {
  return { ...d, days: d.days.slice(0, day) + status + d.days.slice(day + 1) };
}

export function RotationFields({
  model: m,
  change,
}: {
  model: ShiftModel;
  change: (next: ShiftModel) => void;
}) {
  const [week, choose] = useState(0);
  const preview = week % m.teams;
  const modify = (patch: Partial<ShiftModel>) => change({ ...m, ...patch });
  const update = (i: number, d: Duty) =>
    modify({ duties: m.duties.map((x, j) => (i === j ? d : x)) });
  const teams = Array.from({ length: m.teams }, (_, n) => n);
  const optional = m.duties.flatMap((d, i) =>
    weekdays.flatMap((day, j) =>
      "OX".includes(d.days[j]) ? [{ d, i, j, day }] : [],
    ),
  );
  return (
    <div className="rotation-fields">
      <div className="rotation-line">
        <label>
          Model name
          <input
            maxLength={60}
            value={m.name}
            onChange={(e) => modify({ name: e.target.value })}
          />
        </label>
        <label>
          Teams
          <select
            value={m.teams}
            onChange={(e) => {
              const teams = Number(e.target.value);
              modify({ teams, offset: m.offset % teams });
            }}
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n} disabled={n < m.duties.length}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label>
          Rotation
          <select
            value={m.cadence}
            onChange={(e) =>
              modify({ cadence: e.target.value as ShiftModel["cadence"] })
            }
          >
            {Object.entries(rhythms).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="rotation-line">
        <label>
          First team · Week 1
          <select
            value={m.offset}
            onChange={(e) => modify({ offset: Number(e.target.value) })}
          >
            {teams.map((n) => (
              <option key={n} value={n}>
                Team {teamLetter(n)}
              </option>
            ))}
          </select>
        </label>
        {m.cadence !== "fixed" && m.teams > 2 && (
          <label>
            Team sequence
            <select
              value={m.reverse ? "reverse" : "forward"}
              onChange={(e) =>
                modify({ reverse: e.target.value === "reverse" })
              }
            >
              {[false, true].map((reverse) => (
                <option
                  key={String(reverse)}
                  value={reverse ? "reverse" : "forward"}
                >
                  {teams
                    .map((_, n) => {
                      const row = reverse ? (m.teams - n) % m.teams : n;
                      return row < m.duties.length ? String(row + 1) : "Off";
                    })
                    .join(" → ")}
                </option>
              ))}
            </select>
          </label>
        )}
        {m.cadence === "weekly" && m.duties.some((d) => d.start > d.end) && (
          <label className="rotation-check">
            <input
              type="checkbox"
              checked={m.sundayNight}
              onChange={(e) => modify({ sundayNight: e.target.checked })}
            />
            Sunday night starts next week
          </label>
        )}
      </div>
      <div className="rotation-head">
        <StorageHelp label="Weekly pattern">
          Choose a day to set its status for every week. Letters show the team
          on duty. Overnight shifts belong to their start day. Week 1 starts
          Monday at 06:00 in the simulation. Block rotations change on Monday,
          Wednesday and Friday.
        </StorageHelp>
        {m.cadence !== "fixed" && (
          <label>
            <select
              aria-label="Preview week"
              value={preview}
              onChange={(e) => choose(Number(e.target.value))}
            >
              {teams.map((n) => (
                <option key={n} value={n}>
                  Week {n + 1}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="rotation-grid">
        <div className="rotation-times">
          <span>Start</span>
          <span>End</span>
        </div>
        {weekdays.map((day) => (
          <b key={day}>{day}</b>
        ))}
        <span />
        {m.duties.map((d, i) => (
          <div className="rotation-row" key={i}>
            <div className="rotation-times">
              {(["start", "end"] as const).map((key) => (
                <input
                  key={key}
                  type="time"
                  aria-label={rows[i] + " shift " + key}
                  value={clock(d[key])}
                  onChange={(e) => {
                    if (e.target.value)
                      update(i, { ...d, [key]: minute(e.target.value) });
                  }}
                />
              ))}
            </div>
            {weekdays.map((day, j) => {
              const code = d.days[j] as keyof typeof dayCodes;
              const team = teamLetter(dutyTeam(m, i, preview * 7 + j));
              return (
                <label
                  key={day}
                  className="rotation-cell"
                  data-duty={code}
                  title={
                    day +
                    " · " +
                    dayCodes[code] +
                    (code === "-" ? "" : " · Team " + team)
                  }
                >
                  {code === "-" ? "–" : team}
                  {code === "X" || code === "O" ? "+" : ""}
                  <select
                    aria-label={rows[i] + " shift · " + day}
                    value={code}
                    onChange={(e) => update(i, setDay(d, j, e.target.value))}
                  >
                    {Object.entries(dayCodes).map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
            <button
              type="button"
              className="rotation-delete"
              aria-label={"Remove " + rows[i].toLowerCase() + " shift"}
              disabled={m.duties.length === 1}
              onClick={() =>
                modify({ duties: m.duties.filter((_, j) => i !== j) })
              }
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
      <div className="rotation-legend">
        <span>Required</span>
        <span>Optional</span>
        <span>Extra on</span>
        <span>– Off</span>
        {m.duties.length < 3 && (
          <button
            type="button"
            onClick={() => {
              const start = m.duties.at(-1)!.end;
              modify({
                teams: Math.max(m.teams, m.duties.length + 1),
                duties: [
                  ...m.duties,
                  { start, end: (start + 480) % 1440, days: "RRRRR--" },
                ],
              });
            }}
          >
            <Plus size={14} />
            Add shift
          </button>
        )}
      </div>
      {!!optional.length && (
        <div className="rotation-extras">
          <strong>Optional shifts</strong>
          {optional.map(({ d, i, j, day }) => (
            <label key={i + "-" + j} className="rotation-check">
              <input
                type="checkbox"
                checked={d.days[j] === "X"}
                onChange={(e) =>
                  update(i, setDay(d, j, e.target.checked ? "X" : "O"))
                }
              />
              {day} · {dutyHours(d)}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
