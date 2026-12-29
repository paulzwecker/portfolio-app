import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "@/components/features/portfolio/portfolio-table";
import { useContext, useEffect, useRef, useState } from "react";
import type { Variable } from "./distribution-catalog";
import {
  Check,
  CircleAlert,
  CircleCheck,
  Moon,
  Pencil,
  Pin,
  PinOff,
  Sun,
  Sunrise,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  isMachine,
  names,
  shiftName,
  uid,
  type Asset,
  type Person,
  type Shift,
  type Site,
} from "./model";
import { cycleQualification, qualification, staffing } from "./staffing";
import {
  FieldPreview,
  ObjectPreviews,
  PreviewContext,
  useRowMarks,
} from "./assistant-preview";
import { codedSite } from "./project-model";
import { departmentTargetId } from "./assistant-model";
import { departmentStaff, departments } from "./department-staff";
import "./plant-table.css";
import { ShiftSettings } from "./shift-settings";
import { staffKey } from "./distribution-keys";
import { SourceDistribution } from "./source-distribution";
import type { BreakMode } from "./shift-policy";
import "./team.css";

const shifts: Shift[] = ["Früh", "Spät", "Nacht"];
const shiftIcons = { Früh: Sunrise, Spät: Sun, Nacht: Moon };

function SkillMark({ state }: { state: ReturnType<typeof qualification> }) {
  return (
    <i
      aria-hidden="true"
      className={`sbt-mark ${state === "Assigned" ? "sbt-assigned" : state === "Qualified" ? "sbt-skilled" : ""}`}
    >
      {state === "Assigned" ? (
        <Pin />
      ) : state === "Qualified" ? (
        <Check />
      ) : null}
    </i>
  );
}

function SkillControl({
  person,
  asset,
  update,
  showName = false,
}: {
  person: Person;
  asset: Asset;
  update: (next: Person) => void;
  showName?: boolean;
}) {
  const state = qualification(person, asset.id);
  const action =
    state === "Assigned"
      ? "Remove assignment and qualification"
      : state === "Qualified"
        ? "Assign to this machine"
        : "Add qualification";
  const primary = useRef<HTMLButtonElement>(null);
  const cycle = (
    <button
      ref={primary}
      type="button"
      aria-label={`${person.name} · ${asset.name} · ${state}`}
      aria-pressed={state !== "Not qualified"}
      title={action}
      onClick={() => update(cycleQualification(person, asset.id))}
    >
      <SkillMark state={state} />
      {showName && asset.name}
    </button>
  );
  if (showName) return cycle;
  return (
    <div className="sbt-cell">
      {cycle}
      {state === "Assigned" && (
        <button
          type="button"
          title="Unassign, keep skill"
          aria-label={`Unassign, keep skill · ${person.name} · ${asset.name}`}
          onClick={() => {
            primary.current?.focus();
            update({ ...person, assignment: undefined });
          }}
        >
          <PinOff size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}

function Legend({ showRelease = false }: { showRelease?: boolean }) {
  return (
    <div className="sbt-legend">
      <b>Click to cycle</b>
      <span>
        <SkillMark state="Qualified" />
        Qualified
      </span>
      <span>
        <SkillMark state="Assigned" />
        Assigned
      </span>
      <span>
        <SkillMark state="Not qualified" />
        Clear assignment and skill
      </span>
      {showRelease && (
        <span>
          <PinOff size={15} aria-hidden />
          Unassign, keep skill
        </span>
      )}
    </div>
  );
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
                <legend>Qualifications and assignment</legend>
                <Legend />
                <div className="sbt-skills">
                  {machines.map((asset) => (
                    <SkillControl
                      key={asset.id}
                      asset={asset}
                      person={person}
                      update={setPerson}
                      showName
                    />
                  ))}
                </div>
                {person.assignment && (
                  <button
                    type="button"
                    className="sbt-release"
                    onClick={() =>
                      setPerson({ ...person, assignment: undefined })
                    }
                  >
                    Unassign and keep skills
                  </button>
                )}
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

function DepartmentSettings({
  site,
  onChange,
}: {
  site: Site;
  onChange: (site: Site) => void;
}) {
  const staff = departmentStaff(site);
  return (
    <details className="sbt-departments">
      <summary>
        Department staffing{" "}
        <span>
          · {site.departmentStaff ? "Plant settings" : "Default staffing"} ·{" "}
          {departments.length} teams
        </span>
      </summary>
      <p>
        Set the people available at once for process blocks and handovers. Zero
        pauses work for that shift. Production operators, relief and absence
        settings apply only to the skills matrix.
      </p>
      <table aria-label="Department staffing by shift">
        <thead>
          <tr>
            <th scope="col">Owner</th>
            {shifts.map((shift) => (
              <th key={shift} scope="col">
                {shiftName[shift]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {departments.map((owner) => (
            <tr key={owner}>
              <th scope="row">{owner}</th>
              {shifts.map((shift) => {
                const count = staff[owner][shift];
                return (
                  <td key={shift}>
                    <input
                      type="number"
                      inputMode="numeric"
                      key={count}
                      min={0}
                      max={99}
                      step={1}
                      defaultValue={count}
                      aria-label={owner + " · " + shiftName[shift] + " shift"}
                      onKeyDown={(e) => {
                        if (e.key === "Escape")
                          e.currentTarget.value = String(count);
                        if (e.key === "Enter" || e.key === "Escape")
                          e.currentTarget.blur();
                      }}
                      onBlur={(e) => {
                        const next = e.currentTarget.valueAsNumber;
                        if (
                          !Number.isInteger(next) ||
                          !e.currentTarget.validity.valid ||
                          next === count
                        ) {
                          e.currentTarget.value = String(count);
                          return;
                        }
                        onChange({
                          ...site,
                          departmentStaff: {
                            ...staff,
                            [owner]: { ...staff[owner], [shift]: next },
                          },
                        });
                      }}
                    />
                    <FieldPreview
                      compact
                      id={departmentTargetId(owner, shift)}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Each team covers its own breaks. Lab benches, vehicles and standard
        services have separate limits. Set a block’s owner and people in
        Processes to use these teams.
      </p>
    </details>
  );
}

export function Team({
  target,
  planCopy = false,
  planMode,
  coded = false,
  machineId,
  site,
  onChange,
}: {
  planCopy?: boolean;
  target?: Pick<Variable, "shift">;
  planMode?: BreakMode;
  coded?: boolean;
  machineId?: string;
  site: Site;
  onChange: (site: Site) => void;
}) {
  const [shift, setShift] = useState<Shift>("Früh");
  const { active, marks } = useContext(PreviewContext);
  const [lastFocus, rememberFocus] = useState<typeof active>();
  const operatorMarks = useRowMarks("operator");
  const operatorCodes =
    operatorMarks.size && !coded ? codedSite(site).people : undefined;
  const focus = marks.find(
    (m) => m.review.id === active?.id && m.target.field === "operator",
  );
  if (active && focus && active !== lastFocus) {
    rememberFocus(active);
    if (focus.target.shift) setShift(focus.target.shift);
  }
  const [lastTarget, rememberTarget] = useState<typeof target>();
  if (target?.shift && target !== lastTarget) {
    rememberTarget(target);
    setShift(target.shift);
  }
  const [profile, setProfile] = useState<Person | null>(null);
  const [first, prioritize] = useState(machineId ? "station." + machineId : "");
  const table = useRef<HTMLDivElement>(null);
  const machines = site.assets.filter(isMachine);
  const coverage = shifts.map((current) =>
    staffing(machines, site.people, current),
  );
  const { people, assigned, required, filled, reserve, available } =
    coverage[shifts.indexOf(shift)];
  const gaps = machines.flatMap(({ id, name, crew }) => {
    const missing = crew - assigned.get(id)!.length;
    return missing > 0 ? [`${name} (−${missing})`] : [];
  });
  const placement = new Map<string, string>();
  for (const { id, name } of machines) {
    for (const p of assigned.get(id)!) {
      placement.set(p.id, (p.assignment ? "Assigned" : "Auto") + " · " + name);
    }
  }
  for (const p of reserve) {
    placement.set(
      p.id,
      "Reserve · " + machines.find((a) => a.id === p.assignment)?.name,
    );
  }
  const station = new Map(machines.map((m) => ["station." + m.id, m]));
  const columns: TableColumn<Person>[] = [
    { id: "person", label: "Person", kind: "text", read: (p) => p.name },
    {
      id: "skills",
      label: "Skills",
      kind: "number",
      read: (p) => String(p.skills.length),
    },
    ...Array.from(station, ([id, m]): TableColumn<Person> => ({
      id,
      label: m.name,
      kind: "category",
      group: m.kind,
      title: `${names[m.kind]} · ${assigned.get(m.id)!.length} of ${m.crew} roles covered`,
      read: (p) => qualification(p, m.id),
      sortValue: (p) =>
        p.assignment === m.id ? "1" : p.skills.includes(m.id) ? "2" : "3",
    })),
  ];
  const controls = usePortfolioTable(
    "factory-twin:people:" + shift,
    columns.map((c) => c.id),
    "person",
    "ascending",
  );
  // Place the chosen machine next to the pinned name without changing saved
  // columns, the shift's staffing order, or the user's active filters.
  const visibleStations = columns.filter(
    ({ id }) => station.has(id) && controls.selected.includes(id),
  );
  const preferred = visibleStations.find(({ id }) => id === first);
  const ordered = preferred
    ? [
        columns[0],
        preferred,
        ...columns.slice(1).filter((c) => c !== preferred),
      ]
    : columns;
  function update(person: Person) {
    const next = site.people.some(({ id }) => id === person.id)
      ? site.people.map((item) => (item.id === person.id ? person : item))
      : [person, ...site.people];
    onChange({ ...site, people: next });
  }

  return (
    <section className="sbt-team" aria-label="Shifts and people">
      <div className="sbt-row">
        <h2>Skills matrix · Production</h2>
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
      <ObjectPreviews field="operator" />
      <ShiftSettings {...{ site, onChange, planCopy, planMode, shift }} />
      <DepartmentSettings site={site} onChange={onChange} />
      <div className="sbt-shifts" role="group" aria-label="Select shift">
        {coverage.map(({ shift: label, required, filled, people }) => {
          const Icon = shiftIcons[label];
          return (
            <button
              type="button"
              key={label}
              aria-pressed={shift === label}
              onClick={() => setShift(label)}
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
      <div className="sbt-row sbt-absence">
        <div>
          <strong>{shiftName[shift]} shift absence</strong>
          <p>Use individual absence chances or historical rates per shift.</p>
        </div>
        <SourceDistribution
          rate="Per person and shift"
          label={shiftName[shift] + " shift absence"}
          field={staffKey(shift)}
          nominal={0}
          unit="%"
          domain="absence"
          compact={false}
          settings={site.uncertainty}
          save={(uncertainty) => onChange({ ...site, uncertainty })}
        />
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
            <span> · {available.length} unassigned</span>
          )}
          {reserve.length > 0 && <span> · {reserve.length} in reserve</span>}
          <p>
            Coverage is before breaks. Assign one machine per person. Qualified
            people fill open roles automatically. Extra assignments stay in
            reserve for that machine.
          </p>
        </div>
      </div>
      <div className="sbt-key">
        <Legend showRelease />
        {visibleStations.length > 0 && (
          <label>
            Show first
            <select
              aria-label="Show machine first"
              value={preferred?.id ?? ""}
              onChange={(e) => {
                prioritize(e.currentTarget.value);
                table.current
                  ?.querySelector('[role="region"]')
                  ?.scrollTo({ left: 0 });
              }}
            >
              <option value="">Default order</option>
              {visibleStations.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="sbt-table sbt-sheet" ref={table}>
        <PortfolioTable
          controls={controls}
          columns={ordered}
          rows={people}
          pinned="person"
          dense
          groups={[
            ["Overview", undefined],
            ...Array.from(
              new Set(machines.map((m) => m.kind)),
              (kind) => [names[kind], kind] as const,
            ),
          ]}
          searchLabel="Filter people"
          searchValues={(p) => [
            p.name,
            placement.get(p.id) ?? "Unassigned",
            ...p.skills.map((id) => station.get("station." + id)?.name),
          ]}
          tableLabel={`Qualifications for the ${shiftName[shift]} shift`}
          paginationLabel="people"
          empty="No one is assigned to this shift yet."
          noMatches="No people match your filters."
          renderRow={(person, displayed) => (
            <tr key={person.id}>
              {displayed.map(({ id }) => {
                if (id === "person") {
                  const code =
                    operatorCodes?.[site.people.indexOf(person)]?.id ??
                    person.id;
                  const mark = operatorMarks.get(code);
                  return (
                    <th scope="row" key={id}>
                      <button
                        type="button"
                        aria-label={`${person.name} · Edit profile and shift`}
                        data-mark={mark?.tone}
                        title={mark?.label}
                        onClick={() => setProfile(person)}
                      >
                        <span>
                          {person.name}
                          {mark && person.name !== code && " · " + code}
                          <small>
                            {placement.get(person.id) ?? "Unassigned"}
                          </small>
                        </span>
                        <Pencil size={13} />
                      </button>
                    </th>
                  );
                }
                return (
                  <td key={id}>
                    {id === "skills" ? (
                      person.skills.length
                    ) : (
                      <SkillControl
                        asset={station.get(id)!}
                        person={person}
                        update={update}
                      />
                    )}
                  </td>
                );
              })}
            </tr>
          )}
        />
      </div>
      {profile && (
        <Profile
          coded={coded}
          initial={profile}
          machines={machines}
          exists={site.people.some(({ id }) => id === profile.id)}
          save={(person) => {
            update(person);
            setShift(person.shift);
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
