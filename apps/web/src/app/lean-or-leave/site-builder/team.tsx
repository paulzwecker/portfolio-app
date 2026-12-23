import { shiftName } from "./model";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  CircleAlert,
  CircleCheck,
  Moon,
  Pencil,
  Search,
  Sun,
  Sunrise,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  isMachine,
  uid,
  type Asset,
  type Person,
  type Shift,
  type Site,
} from "./model";
import { staffing } from "./staffing";
import "./team.css";

const shifts: Shift[] = ["Früh", "Spät", "Nacht"];
const shiftIcons = { Früh: Sunrise, Spät: Sun, Nacht: Moon };

function toggle(person: Person, id: string): Person {
  const skills = person.skills.includes(id)
    ? person.skills.filter((skill) => skill !== id)
    : [...person.skills, id];
  return { ...person, skills };
}

function Profile({
  coded,
  initial,
  machines,
  exists,
  save,
  remove,
  cancel,
}: {
  coded: boolean;
  initial: Person;
  machines: Asset[];
  exists: boolean;
  save: (person: Person) => void;
  remove: () => void;
  cancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [person, setPerson] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="sbt-profile"
      onCancel={cancel}
      className="sbt-profile"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (person.name.trim() && !confirm)
            save({ ...person, name: person.name.trim() });
        }}
      >
        <div className="sbt-row">
          <h3 id="sbt-profile">{exists ? "Edit person" : "Add person"}</h3>
          <button type="button" aria-label="Close" onClick={cancel}>
            <X size={19} />
          </button>
        </div>
        {confirm ? (
          <>
            <p>
              {initial.name} will leave the team and lose all qualifications.
              Continue?
            </p>
            <div className="sbt-row">
              <button type="button" onClick={() => setConfirm(false)}>
                Back
              </button>
              <button type="button" className="sbt-remove" onClick={remove}>
                Remove
              </button>
            </div>
          </>
        ) : (
          <>
            <label>
              {coded ? "Team code" : "Name or initials"}
              <input
                readOnly={coded}
                value={person.name}
                maxLength={60}
                required
                placeholder="e.g. Person 24"
                onChange={(event) =>
                  setPerson({ ...person, name: event.target.value })
                }
              />
            </label>
            <label>
              Shift
              <select
                value={person.shift}
                onChange={(event) =>
                  setPerson({ ...person, shift: event.target.value as Shift })
                }
              >
                {shifts.map((shift) => (
                  <option key={shift} value={shift}>
                    {shiftName[shift]} shift
                  </option>
                ))}
              </select>
            </label>
            {machines.length > 0 && (
              <fieldset>
                <legend>Qualifications</legend>
                <div className="sbt-skills">
                  {machines.map((asset) => (
                    <button
                      type="button"
                      key={asset.id}
                      aria-pressed={person.skills.includes(asset.id)}
                      onClick={() => setPerson(toggle(person, asset.id))}
                    >
                      {person.skills.includes(asset.id) && <Check size={14} />}
                      {asset.name}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            <div className="sbt-row">
              {exists && (
                <button
                  type="button"
                  className="sbt-remove"
                  onClick={() => setConfirm(true)}
                >
                  <Trash2 size={15} /> Remove
                </button>
              )}
              <button
                className="sbt-primary"
                type="submit"
                disabled={!person.name.trim()}
              >
                Save
              </button>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}

export function Team({
  coded = false,
  site,
  onChange,
}: {
  coded?: boolean;
  site: Site;
  onChange: (site: Site) => void;
}) {
  const [shift, setShift] = useState<Shift>("Früh");
  const [search, setSearch] = useState("");
  const [profile, setProfile] = useState<Person | null>(null);
  const machines = site.assets.filter(isMachine);
  const coverage = shifts.map((current) =>
    staffing(machines, site.people, current),
  );
  const { people, assigned, required, filled, available } =
    coverage[shifts.indexOf(shift)];
  const gaps = machines.flatMap(({ id, name, crew }) => {
    const missing = crew - assigned.get(id)!.length;
    return missing > 0 ? [`${name} (−${missing})`] : [];
  });
  const visible = people.filter((person) =>
    person.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  function update(person: Person) {
    const next = site.people.some(({ id }) => id === person.id)
      ? site.people.map((item) => (item.id === person.id ? person : item))
      : [person, ...site.people];
    onChange({ ...site, people: next });
  }
  function selectShift(next: Shift) {
    setShift(next);
    setSearch("");
  }

  return (
    <section className="sbt-team" aria-label="Shifts and people">
      <div className="sbt-row">
        <h2>Skills matrix</h2>
        <button
          type="button"
          className="sbt-primary"
          aria-label="Add person"
          onClick={() => {
            let n = 1;
            const ids = new Set(site.people.map((p) => p.id));
            while (ids.has("P" + String(n).padStart(3, "0"))) n++;
            const id = coded ? "P" + String(n).padStart(3, "0") : uid();
            setProfile({ id, name: coded ? id : "", shift, skills: [] });
          }}
        >
          <UserPlus size={17} /> <span>Add person</span>
        </button>
      </div>
      <div className="sbt-shifts" role="group" aria-label="Select shift">
        {coverage.map(({ shift: label, required, filled, people }) => {
          const Icon = shiftIcons[label];
          return (
            <button
              type="button"
              key={label}
              aria-pressed={shift === label}
              onClick={() => selectShift(label)}
            >
              <span>
                <Icon size={16} />{" "}
                <b>
                  {shiftName[label]}
                  <span> shift</span>
                </b>{" "}
                <small>{people.length} people</small>
              </span>
              <strong>
                {filled} / {required}
              </strong>{" "}
              <span>covered</span>
              <span className="sbt-meter">
                <span
                  style={{
                    width: `${required ? (100 * filled) / required : 0}%`,
                  }}
                />
              </span>
            </button>
          );
        })}
      </div>
      <div className="sbt-check" role="status">
        {filled < required ? (
          <CircleAlert size={18} />
        ) : (
          <CircleCheck size={18} />
        )}
        <div>
          <strong>
            {!required
              ? "No staffing requirements set"
              : gaps.length
                ? `Open positions · ${gaps.join(", ")}`
                : "All positions can be staffed"}
          </strong>
          {available.length > 0 && (
            <span>
              {" "}
              ·{" "}
              {available.length <= 2
                ? available.map(({ name }) => name).join(" and ")
                : `${available.length} people`}{" "}
              unassigned
            </span>
          )}
          <p>
            Suggested staffing if all machines run at once. Each person counts
            only once.
          </p>
        </div>
      </div>
      <div className="sbt-row sbt-controls">
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label="Find a person on this shift"
            placeholder="Find a person"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div className="sbt-legend">
          <span>
            <i className="sbt-mark sbt-assigned">
              <Check />
            </i>{" "}
            Assigned
          </span>
          <span>
            <i className="sbt-mark sbt-skilled">
              <Check />
            </i>{" "}
            Qualified
          </span>
          <span>
            <i className="sbt-mark" /> No approval
          </span>
        </div>
      </div>
      {visible.length ? (
        <div className="sbt-sheet">
          <table
            aria-label={`Qualifications for the ${shiftName[shift]} shift`}
          >
            <thead>
              <tr>
                <th scope="col">
                  Person <small>· {visible.length}</small>
                </th>
                {machines.map(({ id, name, crew }) => (
                  <th scope="col" key={id} title={name}>
                    {name}
                    <small data-gap={assigned.get(id)!.length < crew}>
                      {assigned.get(id)!.length} / {crew}
                    </small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((person) => (
                <tr key={person.id}>
                  <th scope="row">
                    <button
                      type="button"
                      aria-label={`${person.name} · Edit profile and shift`}
                      onClick={() => setProfile(person)}
                    >
                      {person.name}
                      <Pencil size={14} />
                    </button>
                  </th>
                  {machines.map(({ id, name }) => {
                    const active = assigned.get(id)!.includes(person);
                    const skilled = person.skills.includes(id);
                    return (
                      <td key={id}>
                        <button
                          type="button"
                          title={`${person.name} · ${name} · ${skilled ? "Remove qualification" : "Add qualification"}`}
                          aria-label={`${person.name} qualified for ${name}${active ? ", assigned" : ""}`}
                          aria-pressed={skilled}
                          onClick={() => update(toggle(person, id))}
                        >
                          <i
                            className={`sbt-mark ${active ? "sbt-assigned" : skilled ? "sbt-skilled" : ""}`}
                          >
                            {skilled && <Check />}
                          </i>
                          <span>{name}</span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="sbt-empty">
          {people.length
            ? "No matches on this shift."
            : "No one is assigned to this shift yet."}
        </p>
      )}
      {profile && (
        <Profile
          coded={coded}
          initial={profile}
          machines={machines}
          exists={site.people.some(({ id }) => id === profile.id)}
          save={(person) => {
            update(person);
            selectShift(person.shift);
            setProfile(null);
          }}
          cancel={() => setProfile(null)}
          remove={() => {
            onChange({
              ...site,
              people: site.people.filter(({ id }) => id !== profile.id),
            });
            setProfile(null);
          }}
        />
      )}
    </section>
  );
}
