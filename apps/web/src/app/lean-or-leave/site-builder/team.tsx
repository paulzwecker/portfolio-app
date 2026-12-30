import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "@/components/features/portfolio/portfolio-table";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Variable } from "./distribution-catalog";
import type { Finding } from "./intake-summary";
import {
  Check,
  CircleAlert,
  CircleCheck,
  CalendarDays,
  Pencil,
  Pin,
  GraduationCap,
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
import {
  coverageAt,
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
import { assignTeam } from "./shift-model";
import { codedRoster, rosterPrefix } from "./coded-roster";
import {
  CoverageTime,
  FixedCards,
  matchesTeam,
  ModelCards,
  ShiftPicker,
  teamLabel,
  type TeamFilter,
} from "./team-shifts";
import "./team.css";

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
    <div className="sbt-skill-key">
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
    ((!exists && roster.length >= 297) ||
      (!person.rotation &&
        roster.filter(
          (p) => !p.rotation && p.shift === person.shift && p.id !== person.id,
        ).length >= 99));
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
              Shift model and team
              <ShiftPicker
                {...{ site, person, roster, role }}
                update={setPerson}
              />
            </label>
            {starting && (
              <p className="sbt-note">
                This starts a new {role} roster. Only people you add will count
                across all shifts.
              </p>
            )}
            {full && (
              <p role="alert">
                This shift or roster is full. Check the assignment before
                saving.
              </p>
            )}
            {machines.length > 0 && (
              <fieldset>
                <legend className="sr-only">
                  Qualifications and assignment
                </legend>
                <StorageHelp label="Qualifications and assignment">
                  Click to cycle through Empty, In training, Qualified and
                  Assigned. Assign trainees in the dropdown below. They can
                  assist a qualified person but cannot cover a position alone.
                </StorageHelp>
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
  target?: Pick<Variable, "shift" | "rotationId" | "team"> &
    Pick<Finding, "group" | "people">;
  planMode?: BreakMode;
  coded?: boolean;
  machineId?: string;
  site: Site;
  onChange: (site: Site) => void;
}) {
  const [shift, chooseShift] = useState<Shift>("Früh");
  const [minute, setMinute] = useState(0);
  function setShift(s: Shift) {
    chooseShift(s);
    setMinute(shifts.indexOf(s) * 480);
  }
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
    rotation: "settings",
  };
  const focus = marks.find(
    (m) => m.review.id === active?.id && pages[m.target.field],
  );
  if (active && focus && active !== lastFocus) {
    rememberFocus(active);
    select(pages[focus.target.field]!);
    // The stored legacy shift of a rotating worker is not the selected time.
    if (focus.target.shift && !site.shiftModels?.length)
      setShift(focus.target.shift);
  }
  const [lastTarget, rememberTarget] = useState<typeof target>();
  const [destination, jump] = useState<Finding["people"]>();
  if (target?.people && target !== lastTarget) {
    rememberTarget(target);
    jump(target.people);
    select(target.people.page);
    if (target.shift && !site.shiftModels?.length) setShift(target.shift);
  } else if (destination && destination.page !== page) jump(undefined);
  else if (target?.shift && target !== lastTarget) {
    rememberTarget(target);
    select(
      target.team ??
        (target.group === "Warehouse" || target.group === "Lab"
          ? target.group
          : target.group === "People"
            ? "settings"
            : "Production"),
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
  const sample = useMemo(
    () =>
      selected && model && !model.assumed && site.shiftModels?.length
        ? {
            at: minute,
            row: coverageAt(site, model.machines, model.roster, minute),
          }
        : undefined,
    [selected, model, site, minute],
  );
  useAssistantLocation(
    [
      teamPages[page].label,
      !sample && selected && shiftName[selected] + " shift",
      model &&
        (sample || role !== "Production") &&
        coverageContext(model, selected, sample),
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
            destination={destination}
            site={site}
            onChange={onChange}
            kind={page === "vehicles" ? "Warehouse" : "Lab"}
          />
        ) : (
          <Roster
            {...{
              site,
              onChange,
              shift,
              setShift,
              coded,
              select,
              machineId,
              minute,
              setMinute,
            }}
            destination={destination}
            sample={sample?.row}
            model={model!}
          />
        )}
      </div>
    </section>
  );
}

function Roster({
  destination,
  site,
  model,
  onChange,
  shift,
  setShift,
  select,
  coded,
  machineId,
  sample,
  minute,
  setMinute,
}: {
  destination?: Finding["people"];
  sample?: ReturnType<typeof coverageAt>;
  minute: number;
  setMinute: (time: number) => void;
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
  const [picked, pick] = useState<TeamFilter>();
  const rotating = !!site.shiftModels?.length;
  const filter =
    picked?.model && !site.shiftModels?.some((m) => m.id === picked.model)
      ? undefined
      : picked;
  const operatorMarks = useRowMarks(field);
  const codes = useMemo(
    () =>
      new Map(
        codedRoster(roster, rosterPrefix[role]).map((p, i) => [
          roster[i].id,
          p.id,
        ]),
      ),
    [roster, role],
  );
  const [profile, setProfile] = useState<Person | null>(null);
  const [opened, markOpened] = useState<typeof destination>();
  if (destination?.personId && destination !== opened) {
    markOpened(destination);
    // Resolve public roster codes locally, including rows hidden by filters.
    setProfile(
      roster.find((p) => codes.get(p.id) === destination.personId) ?? null,
    );
  }
  const [first, prioritize] = useState(
    production && machineId ? "station." + machineId : "",
  );
  const table = useRef<HTMLDivElement>(null);
  const resourcePage = role === "Lab" ? "devices" : "vehicles";
  const {
    people: onDuty,
    assigned,
    required,
    filled,
    reserve,
    available,
    gaps: missing,
  } = sample ?? coverage[shifts.indexOf(shift)];
  // Duty snapshots can contain temporary shift overrides. Only edit the original roster.
  const people = rotating
    ? roster.filter((p) => matchesTeam(p, filter))
    : onDuty;
  const trainees = reserve.filter(
    (p) => p.assignment && p.training?.includes(p.assignment),
  ).length;
  const gaps = missing.map(
    ({ station, missing }) => `${station.name} (−${missing})`,
  );
  const placement = new Map<string, string>();
  if (rotating) {
    for (const p of roster) placement.set(p.id, "Off shift");
    for (const p of onDuty) placement.set(p.id, "Unassigned");
  }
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
  for (const p of onDuty) {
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
    {
      id: "team",
      label: "Shift model & team",
      kind: "category",
      read: (p) => teamLabel(site, p),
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
    "factory-twin:people:" +
      (production ? "" : role + ":") +
      (rotating ? "models" : shift),
    columns.map((c) => c.id),
    "person",
    "ascending",
  );
  // Keep skills next to the pinned name when a station is promoted.
  const visibleStations = columns.filter(
    ({ id }) => station.has(id) && controls.selected.includes(id),
  );
  const preferred = visibleStations.find(({ id }) => id === first);
  const ordered = preferred
    ? [
        ...columns.slice(0, 2),
        preferred,
        ...columns.slice(2).filter((c) => c !== preferred),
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
    if (rotating && !matchesTeam(person, filter)) pick(undefined);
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
        <div className="sbt-row sbt-title-actions">
          <button
            type="button"
            className="sbt-model-link"
            onClick={() => select("settings")}
          >
            <CalendarDays size={16} />
            Shift models
          </button>
          <button
            type="button"
            className="sbt-primary"
            aria-label="Add person"
            onClick={() => {
              let n = 1;
              const ids = new Set(roster.map((p) => p.id));
              while (ids.has(codeFor(role, n))) n++;
              const id = coded ? codeFor(role, n) : uid();
              const person = { id, name: coded ? id : "", shift, skills: [] };
              const selectedModel = site.shiftModels?.find(
                (m) => m.id === filter?.model,
              );
              setProfile(
                rotating && filter
                  ? assignTeam(person, selectedModel, filter.team ?? 0)
                  : person,
              );
            }}
          >
            <UserPlus size={17} /> <span>Add person</span>
          </button>
        </div>
      </div>
      <ObjectPreviews field={field} />
      {rotating ? (
        <>
          <ModelCards {...{ site, model, filter, onChange }} select={pick} />
          {!starting && (
            <div className="sbt-row sbt-snapshot">
              <CoverageTime at={minute} setAt={setMinute} />
              <button
                type="button"
                aria-pressed={!filter}
                onClick={() => pick(undefined)}
              >
                All people · {roster.length}
              </button>
            </div>
          )}
        </>
      ) : (
        <FixedCards {...{ site, model, shift, setShift, onChange }} />
      )}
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
                  {rotating && required > 0 && (
                    <span>
                      {filled} / {required} covered ·{" "}
                    </span>
                  )}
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
                  {rotating &&
                    "Coverage uses all scheduled people at the selected time, even when filtering the table. "}{" "}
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
                teamLabel(site, p),
                placement.get(p.id) ?? "Unassigned",
                ...[...p.skills, ...(p.training ?? [])].map(
                  (id) => station.get("station." + id)?.name,
                ),
              ]}
              tableLabel={
                rotating
                  ? "Qualifications by shift model"
                  : `Qualifications for the ${shiftName[shift]} shift`
              }
              paginationLabel="people"
              empty={
                rotating
                  ? "No one is assigned to this team yet."
                  : "No one is assigned to this shift yet."
              }
              noMatches="No people match your filters."
              renderRow={(person, displayed) => (
                <tr key={person.id}>
                  {displayed.map(({ id }) => {
                    if (id === "person") {
                      const code = codes.get(person.id)!;
                      const mark = operatorMarks.get(code);
                      return (
                        <th scope="row" key={id}>
                          <div className="sbt-person">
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
                            <PersonAbsence
                              {...{ site, role, person }}
                              code={code}
                              inline
                              save={(absence) => update({ ...person, absence })}
                            />
                          </div>
                        </th>
                      );
                    }
                    return (
                      <td key={id}>
                        {id === "skills" ? (
                          person.skills.length
                        ) : id === "team" ? (
                          <ShiftPicker
                            {...{ site, role, person, roster }}
                            inline
                            update={(p) => {
                              update(p);
                              if (!rotating) setShift(p.shift);
                            }}
                          />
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
            if (!rotating) setShift(person.shift);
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
