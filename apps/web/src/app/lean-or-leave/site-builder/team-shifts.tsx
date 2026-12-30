import { Moon, Sun, Sunrise, Users } from "lucide-react";
import { rosterCounts } from "./resources";
import { DistributionEditor } from "./distribution-editor";
import { rotationKey, setDistribution, staffKey } from "./distribution-keys";
import { shiftName, type Person, type Shift, type Site } from "./model";
import {
  assignTeam,
  clock,
  replaceModel,
  teamLetter,
  weekdays,
} from "./shift-model";
import { type Role, type rosterCoverage, shifts } from "./team-coverage";

const shiftIcons = { Früh: Sunrise, Spät: Sun, Nacht: Moon };
const teamName = (index: number) => "Team " + teamLetter(index);
const teamKey = (modelId: string, team: number) =>
  JSON.stringify([modelId, team]);
export function teamLabel(site: Site, person: Person) {
  const { rotation } = person;
  const model = site.shiftModels?.find((m) => m.id === rotation?.modelId);
  return model && rotation
    ? model.name + " · " + teamName(rotation.team)
    : shiftName[person.shift] + " shift";
}

export function ShiftPicker({
  site,
  person,
  roster,
  role,
  update,
  inline = false,
}: {
  site: Site;
  person: Person;
  roster: Person[];
  role: Role;
  update: (next: Person) => void;
  inline?: boolean;
}) {
  const options = [
    ...shifts.map((shift, index) => ({
      label: shiftName[shift] + " shift",
      key: shift as string,
      next: assignTeam(person, undefined, index),
      fixed: true,
    })),
    ...(site.shiftModels ?? []).flatMap((model) =>
      Array.from({ length: model.teams }, (_, team) => ({
        label: model.name + " · " + teamName(team),
        key: teamKey(model.id, team),
        next: assignTeam(person, model, team),
        fixed: false,
      })),
    ),
  ];
  const counts =
    role === "Production"
      ? undefined
      : rosterCounts(roster.filter((p) => p.id !== person.id));
  const selected = person.rotation
    ? teamKey(person.rotation.modelId, person.rotation.team)
    : person.shift;
  function option({ label, key, next }: (typeof options)[number]) {
    const full = counts && !next.rotation && counts[next.shift] >= 99;
    return (
      <option key={key} value={key} disabled={full}>
        {label}
        {full && " · full"}
      </option>
    );
  }
  return (
    <select
      className="sbt-shift-picker"
      title={teamLabel(site, person)}
      aria-label={
        inline
          ? person.name + " · Shift model and team"
          : "Shift model and team"
      }
      value={selected}
      onChange={(e) => {
        const chosen = options.find((o) => o.key === e.currentTarget.value);
        if (chosen) update(chosen.next);
      }}
    >
      <optgroup label="Fixed shifts">
        {options.filter((o) => o.fixed).map(option)}
      </optgroup>
      {!!site.shiftModels?.length && (
        <optgroup label="Shift models">
          {options.filter((o) => !o.fixed).map(option)}
        </optgroup>
      )}
    </select>
  );
}

type CardProps = {
  site: Site;
  onChange: (site: Site) => void;
  model: ReturnType<typeof rosterCoverage>;
};

function ShiftRate({
  site,
  role,
  shift,
  onChange,
}: {
  site: Site;
  role: Role;
  shift: Shift;
  onChange: (site: Site) => void;
}) {
  const field = staffKey(shift, role);
  const parent = site.uncertainty?.[staffKey(shift)];
  const current = site.uncertainty?.[field];
  return (
    <DistributionEditor
      label={role + " absence · " + shiftName[shift]}
      sourceField={field}
      domain="absence"
      nominal={0}
      unit="%"
      value={current}
      inherited={parent}
      sourceHint={
        current
          ? "Applies to this department on this shift unless a model or person has a separate rate."
          : "Inherited from the " +
            shiftName[shift].toLowerCase() +
            " shift. Saving sets a rate for " +
            role +
            "."
      }
      resetLabel="Use shift default"
      compact
      onChange={(d) =>
        onChange({
          ...site,
          uncertainty: setDistribution(site.uncertainty, field, d),
        })
      }
    />
  );
}

export function FixedCards({
  site,
  model: { role, assumed, coverage },
  shift,
  setShift,
  onChange,
}: CardProps & {
  shift: Shift;
  setShift: (s: Shift) => void;
}) {
  return (
    <div className="sbt-shifts" role="group" aria-label="Select shift">
      {coverage.map(({ shift: label, required, filled, people }) => {
        const Icon = shiftIcons[label];
        return (
          <div className="sbt-shift-card" key={label}>
            <button
              type="button"
              className="sbt-shift-select"
              aria-pressed={shift === label}
              onClick={() => setShift(label)}
            >
              <span>
                <Icon size={16} />{" "}
                <b>
                  {shiftName[label]}
                  <span> shift</span>
                </b>{" "}
                {required > 0 && !assumed && (
                  <small>
                    {people.length} {people.length === 1 ? "person" : "people"}
                  </small>
                )}
              </span>
              {assumed || !required ? (
                <>
                  <strong>{assumed?.[label] ?? people.length}</strong>{" "}
                  <span>
                    {assumed
                      ? "planned"
                      : people.length === 1
                        ? "person"
                        : "people"}
                  </span>
                </>
              ) : (
                <>
                  <strong>
                    {filled} / {required}
                  </strong>{" "}
                  <span>
                    {role === "Production"
                      ? "covered"
                      : role === "Lab"
                        ? "devices covered"
                        : "vehicles covered"}
                  </span>
                  <span className="sbt-meter">
                    <span style={{ width: (100 * filled) / required + "%" }} />
                  </span>
                </>
              )}
            </button>
            <ShiftRate {...{ site, role, onChange }} shift={label} />
          </div>
        );
      })}
    </div>
  );
}

export type TeamFilter = { model?: string; team?: number };

export function matchesTeam(p: Person, filter: TeamFilter | undefined) {
  return (
    !filter ||
    (p.rotation?.modelId === filter.model &&
      (filter.team === undefined ||
        filter.team === (p.rotation?.team ?? shifts.indexOf(p.shift))))
  );
}

export function ModelCards({
  site,
  model: { role, roster, assumed },
  onChange,
  filter,
  select,
}: CardProps & {
  filter?: TeamFilter;
  select: (f?: TeamFilter) => void;
}) {
  const cards = [undefined, ...(site.shiftModels ?? [])];
  return (
    <div
      className="sbt-model-cards"
      role="group"
      aria-label="Select shift model or team"
    >
      {cards.map((model) => {
        const id = model?.id;
        const title =
          model?.name ?? (assumed ? "Planned positions" : "Fixed shifts");
        const chosen = filter && filter.model === id;
        const members = roster.filter((p) => p.rotation?.modelId === id);
        const total =
          !model && assumed
            ? Object.values(assumed).reduce((a, b) => a + b, 0)
            : members.length;
        const current = model?.absence?.[role];
        return (
          <section key={id ?? ""} data-active={!!chosen}>
            <div className="sbt-model-heading">
              <button
                type="button"
                aria-label={
                  title + " · " + total + (total === 1 ? " person" : " people")
                }
                aria-pressed={!!chosen && filter?.team === undefined}
                onClick={() =>
                  select(
                    chosen && filter?.team === undefined
                      ? undefined
                      : { model: id },
                  )
                }
              >
                <span>{title}</span>
                <Users size={14} />
                {total}
              </button>
              {model && (
                <DistributionEditor
                  label={role + " absence · " + model.name}
                  domain="absence"
                  nominal={0}
                  unit="%"
                  sourceField={rotationKey(model.id, role)}
                  sourceHint={
                    current
                      ? "Applies to every " +
                        role +
                        " team in this model except people with a personal rate."
                      : "Follows the " +
                        role +
                        " rate on each scheduled shift. Saving sets a rate across all teams in this model."
                  }
                  value={current}
                  resetLabel="Use scheduled shift"
                  compact
                  onChange={(d) => {
                    const absence = { ...model.absence };
                    if (d) absence[role] = d;
                    else delete absence[role];
                    onChange(
                      replaceModel(site, {
                        ...model,
                        absence: Object.keys(absence).length
                          ? absence
                          : undefined,
                      }),
                    );
                  }}
                />
              )}
            </div>
            <div className="sbt-model-teams">
              {Array.from(
                { length: model?.teams ?? shifts.length },
                (_, team) => {
                  const label = model
                    ? teamName(team)
                    : shiftName[shifts[team]];
                  const count =
                    !model && assumed
                      ? assumed[shifts[team]]
                      : members.filter((p) =>
                          matchesTeam(p, { model: id, team }),
                        ).length;
                  const selected = !!chosen && filter?.team === team;
                  return (
                    <div key={team}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        aria-label={
                          title +
                          " · " +
                          label +
                          " · " +
                          count +
                          (count === 1 ? " person" : " people")
                        }
                        onClick={() =>
                          select(selected ? undefined : { model: id, team })
                        }
                      >
                        <span>{label}</span>
                        <b>{count}</b>
                      </button>
                      {!model && (
                        <ShiftRate
                          {...{ site, role, onChange }}
                          shift={shifts[team]}
                        />
                      )}
                    </div>
                  );
                },
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function CoverageTime({
  at,
  setAt,
}: {
  at: number;
  setAt: (at: number) => void;
}) {
  const minute = at + 360;
  const week = Math.floor(minute / 10080);
  const day = Math.floor(minute / 1440) % 7;
  const time = minute % 1440;
  const change = (next: number) => setAt(next - 360);
  return (
    <div className="sbt-coverage-time">
      <strong>Coverage at</strong>
      <select
        aria-label="Coverage week"
        value={week}
        onChange={(e) =>
          change(minute + (Number(e.target.value) - week) * 10080)
        }
      >
        {Array.from({ length: 52 }, (_, i) => (
          <option key={i} value={i}>
            Week {i + 1}
          </option>
        ))}
      </select>
      <select
        aria-label="Coverage day"
        value={day}
        onChange={(e) => change(minute + (Number(e.target.value) - day) * 1440)}
      >
        {weekdays.map((label, i) => (
          <option key={label} value={i}>
            {label}
          </option>
        ))}
      </select>
      <input
        type="time"
        aria-label="Coverage time"
        value={clock(time)}
        onChange={(e) => {
          if (e.target.value) {
            const [h, m] = e.target.value.split(":").map(Number);
            change(minute - time + h * 60 + m);
          }
        }}
      />
    </div>
  );
}
