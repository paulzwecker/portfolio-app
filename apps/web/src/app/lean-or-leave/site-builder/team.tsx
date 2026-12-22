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
          <h3 id="sbt-profile">
            {exists ? "Person bearbeiten" : "Person hinzufügen"}
          </h3>
          <button type="button" aria-label="Schließen" onClick={cancel}>
            <X size={19} />
          </button>
        </div>
        {confirm ? (
          <>
            <p>
              {initial.name} mit allen Qualifikationen aus dem Team entfernen?
            </p>
            <div className="sbt-row">
              <button type="button" onClick={() => setConfirm(false)}>
                Zurück
              </button>
              <button type="button" className="sbt-remove" onClick={remove}>
                Entfernen
              </button>
            </div>
          </>
        ) : (
          <>
            <label>
              {coded ? "Teamkürzel" : "Name oder Kürzel"}
              <input
                readOnly={coded}
                value={person.name}
                maxLength={60}
                required
                placeholder="z. B. Person 24"
                onChange={(event) =>
                  setPerson({ ...person, name: event.target.value })
                }
              />
            </label>
            <label>
              Schicht
              <select
                value={person.shift}
                onChange={(event) =>
                  setPerson({ ...person, shift: event.target.value as Shift })
                }
              >
                {shifts.map((shift) => (
                  <option key={shift} value={shift}>
                    {shift}schicht
                  </option>
                ))}
              </select>
            </label>
            {machines.length > 0 && (
              <fieldset>
                <legend>Qualifikationen</legend>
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
                  <Trash2 size={15} /> Entfernen
                </button>
              )}
              <button
                className="sbt-primary"
                type="submit"
                disabled={!person.name.trim()}
              >
                Speichern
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
    <section className="sbt-team" aria-label="Schichten und Personal">
      <div className="sbt-row">
        <h2>Qualifikationsmatrix</h2>
        <button
          type="button"
          className="sbt-primary"
          aria-label="Person hinzufügen"
          onClick={() => {
            let n = 1;
            const ids = new Set(site.people.map((p) => p.id));
            while (ids.has("P" + String(n).padStart(3, "0"))) n++;
            const id = coded ? "P" + String(n).padStart(3, "0") : uid();
            setProfile({ id, name: coded ? id : "", shift, skills: [] });
          }}
        >
          <UserPlus size={17} /> <span>Person hinzufügen</span>
        </button>
      </div>
      <div className="sbt-shifts" role="group" aria-label="Schicht auswählen">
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
                  {label}
                  <span>schicht</span>
                </b>{" "}
                <small>{people.length} Pers.</small>
              </span>
              <strong>
                {filled} / {required}
              </strong>{" "}
              <span>besetzbar</span>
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
              ? "Kein Personalbedarf hinterlegt"
              : gaps.length
                ? `Offene Plätze · ${gaps.join(", ")}`
                : "Alle Plätze sind besetzbar"}
          </strong>
          {available.length > 0 && (
            <span>
              {" "}
              ·{" "}
              {available.length <= 2
                ? available.map(({ name }) => name).join(" und ")
                : `${available.length} Personen`}{" "}
              ohne Einsatz
            </span>
          )}
          <p>
            Besetzungsvorschlag bei gleichzeitigem Betrieb aller Anlagen. Jede
            Person zählt höchstens einmal.
          </p>
        </div>
      </div>
      <div className="sbt-row sbt-controls">
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label="Person in dieser Schicht suchen"
            placeholder="Person suchen"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div className="sbt-legend">
          <span>
            <i className="sbt-mark sbt-assigned">
              <Check />
            </i>{" "}
            Eingeteilt
          </span>
          <span>
            <i className="sbt-mark sbt-skilled">
              <Check />
            </i>{" "}
            Qualifiziert
          </span>
          <span>
            <i className="sbt-mark" /> Ohne Freigabe
          </span>
        </div>
      </div>
      {visible.length ? (
        <div className="sbt-sheet">
          <table aria-label={`Qualifikationen der ${shift}schicht`}>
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
                      aria-label={`${person.name} und Schicht bearbeiten`}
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
                          title={`${person.name} · ${name} · ${skilled ? "Qualifikation entfernen" : "Qualifikation hinzufügen"}`}
                          aria-label={`${person.name} für ${name} qualifiziert${active ? ", eingeteilt" : ""}`}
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
            ? "Keine Treffer in dieser Schicht."
            : "Der Schicht ist noch niemand zugeordnet."}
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
