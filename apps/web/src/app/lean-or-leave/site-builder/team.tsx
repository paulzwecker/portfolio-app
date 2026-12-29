import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "@/components/features/portfolio/portfolio-table";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Variable } from "./distribution-catalog";
import {
  Check,
  CircleAlert,
  CircleCheck,
  Moon,
  Pencil,
  Pin,
  GraduationCap,
  Sun,
  Sunrise,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { shiftName, uid, type Person, type Shift, type Site } from "./model";
import { cycleQualification, qualification } from "./staffing";
import {
  useAssistantLocation,
  ObjectPreviews,
  PreviewContext,
  useRowMarks,
} from "./assistant-preview";
import { codedSite } from "./project-model";
import {
  coverageContext,
  rosterCoverage,
  shifts,
  type Role,
  type Station,
} from "./team-coverage";
import "./plant-table.css";
import { PersonAbsence, TeamSettings } from "./team-settings";
import { teamPages, TeamNavigation, type TeamPage } from "./team-navigation";
import { ResourceInventory } from "./resource-inventory";
import { StorageHelp } from "./storage-help";
import { profilesFromPositions, codeFor, resourceStatuses } from "./resources";
import type { BreakMode } from "./shift-policy";
import "./team.css";

const shiftIcons = { Früh: Sunrise, Spät: Sun, Nacht: Moon };

function SkillMark({ state }: { state: ReturnType<typeof qualification> }) {
  return (
    <i
      aria-hidden="true"
      className={`sbt-mark ${state === "Assigned" ? "sbt-assigned" : state === "Qualified" ? "sbt-skilled" : state === "In training" ? "sbt-training" : ""}`}
    >
      {state === "Assigned" ? (
        <Pin />
      ) : state === "Qualified" ? (
        <Check />
      ) : state === "In training" ? (
        <GraduationCap />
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
  asset: Station;
  update: (next: Person) => void;
  showName?: boolean;
}) {
  const state = qualification(person, asset.id);
  const offline =
    asset.status && asset.status !== "available"
      ? resourceStatuses[asset.status]
      : "";
  const trainee = state === "Assigned" && person.training?.includes(asset.id);
  const action = {
    Empty: "Start training",
    "In training": "Mark as qualified",
    Qualified: "Assign to this station",
    Assigned: trainee
      ? "Remove assignment and training"
      : "Remove assignment and qualification",
  }[state];
  return (
    <button
      type="button"
      aria-label={`${person.name} · ${asset.name} · ${state}${trainee ? " · In training" : ""}`}
      aria-pressed={state !== "Empty"}
      title={
        offline
          ? offline + " · " + action + " (excluded from coverage)"
          : action
      }
      onClick={() => update(cycleQualification(person, asset.id))}
    >
      <SkillMark state={state} />
      {showName && asset.name + (offline ? " · " + offline : "")}
    </button>
  );
}

function Legend() {
  return (
    <div className="sbt-legend">
      <b>Click to cycle</b>
      {(["Empty", "In training", "Qualified", "Assigned"] as const).map(
        (state) => (
          <span key={state}>
            <SkillMark state={state} />
            {state}
          </span>
        ),
      )}
    </div>
  );
}

function Profile({
  site,
  coded,
  role,
  roster,
  starting,
  initial,
  machines,
  exists,
  save,
  remove,
  cancel,
}: {
  site: Site;
  coded: boolean;
  initial: Person;
  machines: Station[];
  role: Role;
  roster: Person[];
  starting: boolean;
  exists: boolean;
  save: (person: Person) => void;
  remove: () => void;
  cancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [person, setPerson] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const full =
    role !== "Production" &&
    roster.filter((p) => p.shift === person.shift && p.id !== person.id)
      .length >= 99;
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
          if (person.name.trim() && !confirm && !full)
            save({ ...person, name: person.name.trim() });
        }}
      >
        <div className="sbt-row">
          <h3 id="sbt-profile">
            {exists ? "Edit person" : "Add person"} · {role}
          </h3>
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
            {starting && (
              <p className="sbt-note">
                This starts a new {role} roster. Only people you add will count
                across all three shifts.
              </p>
            )}
            {full && (
              <p role="alert">
                This shift already has 99 people. Choose another shift.
              </p>
            )}
            <PersonAbsence
              site={site}
              role={role}
              person={person}
              save={(absence) => setPerson({ ...person, absence })}
            />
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
                <label className="sbt-assignment">
                  Assignment
                  <select
                    value={person.assignment ?? ""}
                    onChange={(e) =>
                      setPerson({
                        ...person,
                        assignment: e.currentTarget.value || undefined,
                      })
                    }
                  >
                    <option value="">Unassigned</option>
                    {machines
                      .filter(
                        ({ id }) =>
                          person.skills.includes(id) ||
                          person.training?.includes(id),
                      )
                      .map(({ id, name }) => (
                        <option key={id} value={id}>
                          {name} ·{" "}
                          {person.training?.includes(id)
                            ? "In training"
                            : "Qualified"}
                        </option>
                      ))}
                  </select>
                </label>
                {!!person.training?.length && (
                  <p className="sbt-note">
                    Trainees can assist a qualified operator. They cannot cover
                    a position alone.
                  </p>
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
                disabled={!person.name.trim() || full}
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
  target,
  planCopy = false,
  planMode,
  coded = false,
  machineId,
  site,
  onChange,
}: {
  planCopy?: boolean;
  target?: Pick<Variable, "shift"> & { group?: string };
  planMode?: BreakMode;
  coded?: boolean;
  machineId?: string;
  site: Site;
  onChange: (site: Site) => void;
}) {
  const [shift, setShift] = useState<Shift>("Früh");
  const [page, select] = useState<TeamPage>("Production");
  const [collapsed, collapse] = useState(false);
  const { active, marks } = useContext(PreviewContext);
  const [lastFocus, rememberFocus] = useState<typeof active>();

  const pages: Partial<
    Record<(typeof marks)[number]["target"]["field"], TeamPage>
  > = {
    vehicle: "vehicles",
    device: "devices",
    warehouse: "Warehouse",
    labstaff: "Lab",
    operator: "Production",
    department: "settings",
    breaks: "settings",
  };
  const focus = marks.find(
    (m) => m.review.id === active?.id && pages[m.target.field],
  );
  if (active && focus && active !== lastFocus) {
    rememberFocus(active);
    select(pages[focus.target.field]!);
    if (focus.target.shift) setShift(focus.target.shift);
  }
  const [lastTarget, rememberTarget] = useState<typeof target>();
  if (target?.shift && target !== lastTarget) {
    rememberTarget(target);
    select(
      target.group === "Warehouse" || target.group === "Lab"
        ? target.group
        : target.group === "People"
          ? "settings"
          : "Production",
    );
    setShift(target.shift);
  }
  const role =
    page === "vehicles" ? "Warehouse" : page === "devices" ? "Lab" : page;
  const model = useMemo(
    () => (role === "settings" ? undefined : rosterCoverage(site, role)),
    [site, role],
  );
  const selected =
    page === "Warehouse" || page === "Lab" || page === "Production"
      ? shift
      : undefined;
  useAssistantLocation(
    [
      teamPages[page].label,
      selected && shiftName[selected] + " shift",
      model && role !== "Production" && coverageContext(model, selected),
    ]
      .filter(Boolean)
      .join(" · "),
  );
  return (
    <section
      className="sbt-workspace"
      aria-label="Shifts and people"
      data-collapsed={collapsed}
    >
      <TeamNavigation
        {...{ site, page, select, collapsed }}
        toggle={() => collapse(!collapsed)}
      />
      <div key={page} className="sbt-team">
        {page === "settings" ? (
          <TeamSettings
            {...{ site, onChange, planCopy, planMode, shift }}
            open={(team, s) => {
              select(team);
              setShift(s);
            }}
          />
        ) : page === "vehicles" || page === "devices" ? (
          <ResourceInventory
            key={page}
            site={site}
            onChange={onChange}
            kind={page === "vehicles" ? "Warehouse" : "Lab"}
          />
        ) : (
          <Roster
            {...{ site, onChange, shift, setShift, coded, select, machineId }}
            model={model!}
          />
        )}
      </div>
    </section>
  );
}

function Roster({
  site,
  model,
  onChange,
  shift,
  setShift,
  select,
  coded,
  machineId,
}: {
  site: Site;
  onChange: (s: Site) => void;
  model: ReturnType<typeof rosterCoverage>;
  shift: Shift;
  setShift: (s: Shift) => void;
  select: (page: TeamPage) => void;
  coded: boolean;
  machineId?: string;
}) {
  const { role, roster, assumed, machines, coverage } = model;
  const production = role === "Production";
  const starting = !!assumed;
  const field = production
    ? "operator"
    : role === "Lab"
      ? "labstaff"
      : "warehouse";
  const operatorMarks = useRowMarks(field);
  const operatorCodes =
    operatorMarks.size && !coded
      ? production
        ? codedSite(site).people
        : codedSite(site).teams?.[role]
      : undefined;
  const [profile, setProfile] = useState<Person | null>(null);
  const [first, prioritize] = useState(
    production && machineId ? "station." + machineId : "",
  );
  const table = useRef<HTMLDivElement>(null);
  const resourcePage = role === "Lab" ? "devices" : "vehicles";
  const {
    people,
    assigned,
    required,
    filled,
    reserve,
    available,
    gaps: missing,
  } = coverage[shifts.indexOf(shift)];
  const trainees = reserve.filter(
    (p) => p.assignment && p.training?.includes(p.assignment),
  ).length;
  const gaps = missing.map(
    ({ station, missing }) => `${station.name} (−${missing})`,
  );
  const placement = new Map<string, string>();
  for (const { id, name } of machines) {
    for (const p of assigned.get(id)!) {
      placement.set(p.id, (p.assignment ? "Assigned" : "Auto") + " · " + name);
    }
  }
  for (const p of reserve) {
    placement.set(
      p.id,
      (p.assignment && p.training?.includes(p.assignment)
        ? "Assigned trainee · "
        : "Reserve · ") + machines.find((a) => a.id === p.assignment)?.name,
    );
  }
  for (const p of people) {
    const assignedTo = machines.find((m) => m.id === p.assignment);
    if (assignedTo?.status && assignedTo.status !== "available")
      placement.set(
        p.id,
        resourceStatuses[assignedTo.status] + " · " + assignedTo.name,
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
      label:
        m.status && m.status !== "available"
          ? m.name + " · " + resourceStatuses[m.status]
          : m.name,
      kind: "category",
      group: m.group,
      title: `${m.group} · ${assigned.get(m.id)!.length} of ${m.crew} roles covered`,
      read: (p) => qualification(p, m.id),
      sortValue: (p) =>
        p.assignment === m.id
          ? "1"
          : p.skills.includes(m.id)
            ? "2"
            : p.training?.includes(m.id)
              ? "3"
              : "4",
    })),
  ];
  const controls = usePortfolioTable(
    "factory-twin:people:" + (production ? "" : role + ":") + shift,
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
  function saveRoster(next: Person[]) {
    onChange(
      production
        ? { ...site, people: next }
        : { ...site, teams: { ...site.teams, [role]: next } },
    );
  }
  function update(person: Person) {
    saveRoster(
      roster.some(({ id }) => id === person.id)
        ? roster.map((item) => (item.id === person.id ? person : item))
        : [person, ...roster],
    );
  }
  const total = assumed ? Object.values(assumed).reduce((a, b) => a + b, 0) : 0;
  function convert() {
    if (!assumed) return;
    saveRoster(profilesFromPositions(role, assumed));
  }
  return (
    <>
      <div className="sbt-row sbt-title">
        <h2>{production ? "Production operators" : role + " team"}</h2>
        <button
          type="button"
          className="sbt-primary"
          aria-label="Add person"
          onClick={() => {
            let n = 1;
            const ids = new Set(roster.map((p) => p.id));
            while (ids.has(codeFor(role, n))) n++;
            const id = coded ? codeFor(role, n) : uid();
            setProfile({ id, name: coded ? id : "", shift, skills: [] });
          }}
        >
          <UserPlus size={17} /> <span>Add person</span>
        </button>
      </div>
      <ObjectPreviews field={field} />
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
                {required > 0 && !starting && (
                  <small>
                    {people.length} {people.length === 1 ? "person" : "people"}
                  </small>
                )}
              </span>
              {starting || !required ? (
                <>
                  <strong>{assumed?.[label] ?? people.length}</strong>{" "}
                  <span>
                    {starting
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
                    {production
                      ? "covered"
                      : role === "Lab"
                        ? "devices covered"
                        : "vehicles covered"}
                  </span>
                  <span className="sbt-meter">
                    <span
                      style={{
                        width: `${required ? (100 * filled) / required : 0}%`,
                      }}
                    />
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
      {starting ? (
        <div className="sbt-start">
          <strong>Start a {role.toLowerCase()} roster</strong>
          <p>
            These shift totals come from{" "}
            <button
              type="button"
              aria-label="Edit shift totals"
              onClick={() => select("settings")}
            >
              Shift settings
            </button>
            .{" "}
            {total > 0
              ? "Keep the totals by creating one profile per position, or use Add person to start from scratch."
              : "Choose Add person to enter your first team member."}
          </p>
          {total > 0 && (
            <button className="sbt-convert" type="button" onClick={convert}>
              Create {total} {total === 1 ? "profile" : "profiles"}
            </button>
          )}
        </div>
      ) : (
        <>
          {!production && !machines.length ? (
            <button
              className="sbt-convert"
              type="button"
              onClick={() => select(resourcePage)}
            >
              Add {role === "Lab" ? "lab equipment" : "transport vehicles"} to
              track qualifications
            </button>
          ) : (
            <div className="sbt-check" role="status">
              {filled < required ? (
                <CircleAlert size={17} />
              ) : (
                <CircleCheck size={17} />
              )}
              <div>
                <strong>
                  {!required
                    ? production
                      ? "No staffing requirements set"
                      : "No available " +
                        (role === "Lab" ? "devices" : "vehicles")
                    : gaps.length
                      ? (production ? "Open positions" : "Coverage gaps") +
                        " · " +
                        gaps.slice(0, 3).join(", ") +
                        (gaps.length > 3 ? " +" + (gaps.length - 3) : "")
                      : production
                        ? "All positions can be staffed"
                        : "All available " +
                          (role === "Lab" ? "devices" : "vehicles") +
                          " can be staffed"}
                </strong>
                {available.length > 0 && (
                  <span> · {available.length} unassigned</span>
                )}
                {reserve.length > trainees && (
                  <span> · {reserve.length - trainees} in reserve</span>
                )}
                {trainees > 0 && (
                  <span>
                    {" "}
                    · {trainees} assigned{" "}
                    {trainees === 1 ? "trainee" : "trainees"}
                  </span>
                )}
              </div>
            </div>
          )}
          {machines.length > 0 && (
            <div className="sbt-key">
              <StorageHelp label="Skills matrix">
                <span>
                  Click a cell to cycle through the four states. In the profile,
                  assign a trainee to assist a qualified operator. Trainees
                  cannot cover a position alone. Each person can be assigned to
                  one station.{" "}
                  {production
                    ? "Coverage includes qualified people before breaks."
                    : "Coverage assumes one qualified person per available resource. Process blocks use total headcount by shift. Assignments to unavailable resources are saved and excluded from coverage."}
                </span>
              </StorageHelp>
              <Legend />
              {visibleStations.length > 0 && (
                <label>
                  Show first
                  <select
                    aria-label={
                      production ? "Show machine first" : "Show resource first"
                    }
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
          )}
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
                  new Set(machines.map((m) => m.group)),
                  (group) => [group, group] as const,
                ),
              ]}
              searchLabel="Filter people"
              searchValues={(p) => [
                p.name,
                placement.get(p.id) ?? "Unassigned",
                ...[...p.skills, ...(p.training ?? [])].map(
                  (id) => station.get("station." + id)?.name,
                ),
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
                        operatorCodes?.[roster.indexOf(person)]?.id ??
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
        </>
      )}
      {profile && (
        <Profile
          {...{ site, coded, role, roster, starting }}
          initial={profile}
          machines={machines}
          exists={roster.some(({ id }) => id === profile.id)}
          save={(person) => {
            update(person);
            setShift(person.shift);
            setProfile(null);
          }}
          cancel={() => setProfile(null)}
          remove={() => {
            saveRoster(roster.filter(({ id }) => id !== profile.id));
            setProfile(null);
          }}
        />
      )}
    </>
  );
}
