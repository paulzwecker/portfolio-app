import { ArrowUpRight } from "lucide-react";
import { FieldPreview } from "./assistant-preview";
import { departmentTargetId } from "./assistant-model";
import { departmentStaff, departments } from "./department-staff";
import { shiftName, type Person, type Site, type Shift } from "./model";
import { StorageHelp } from "./storage-help";
import { BreakEditor, ShiftSettings } from "./shift-settings";
import { useState } from "react";
import { useProposalEditor } from "./assistant-edit";
import { policyValues } from "./assistant-breaks";
import { personalKey, setDistribution, staffKey } from "./distribution-keys";
import { DistributionEditor } from "./distribution-editor";
import { codedRoster, rosterPrefix } from "./coded-roster";
import { type Distribution } from "./distribution";
import type { Role } from "./team-coverage";
import type { BreakMode } from "./shift-policy";
const shifts = Object.keys(shiftName) as Shift[];
function DepartmentSettings({
  site,
  onChange,
  open,
}: {
  site: Site;
  open: (team: Role, shift: Shift) => void;
  onChange: (site: Site) => void;
}) {
  const staff = departmentStaff(site);
  return (
    <section className="sbt-departments">
      <StorageHelp label="Department staffing">
        These positions cover process blocks and handovers. A zero pauses work
        for that shift. For teams with individual profiles, edit the roster to
        change staffing.
      </StorageHelp>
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
                    {(owner === "Lab" || owner === "Warehouse") &&
                    site.teams?.[owner] ? (
                      <button
                        className="sbt-from-roster"
                        type="button"
                        aria-label={
                          owner +
                          " · " +
                          shiftName[shift] +
                          " shift · " +
                          count +
                          " from roster"
                        }
                        onClick={() => open(owner, shift)}
                      >
                        {count}
                        <ArrowUpRight size={14} />
                      </button>
                    ) : (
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
                    )}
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
    </section>
  );
}

function ProposedBreaks({ shift }: { shift: Shift }) {
  const form = useProposalEditor("breaks:policy");
  const [editing, setEditing] = useState(false);
  if (!form) return null;
  const absence = form.values.absenceShift;
  if (!form.breaks && !absence) return null;
  const { review } = form;
  return (
    <section
      className="twin-form"
      data-mark={
        review.conflict ? "remove" : review.assumption ? "assumption" : "edit"
      }
      aria-label="Proposed breaks and relief"
    >
      <div className="twin-form-head">
        <button type="button" onClick={form.reveal}>
          Proposal · {absence ? "Shift settings" : "Breaks and relief"}
        </button>
        {form.changed && (
          <button type="button" onClick={form.reset} disabled={form.disabled}>
            Reset
          </button>
        )}
      </div>
      <p>
        {review.before} → <strong>{review.after}</strong>
      </p>
      {(review.conflict || review.inputError) && (
        <p role="alert">{review.conflict ?? review.inputError}</p>
      )}
      {absence && (
        <div className="twin-controls">
          <label>
            Shift
            <select
              aria-label="Proposed absence shift"
              value={absence}
              onChange={(e) =>
                form.edit({ absenceShift: e.currentTarget.value })
              }
              disabled={form.disabled}
            >
              {shifts.map((s) => (
                <option key={s} value={shiftName[s].toLowerCase()}>
                  {shiftName[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Team
            <select
              aria-label="Proposed absence team"
              value={form.values.absenceTeam}
              onChange={(e) =>
                form.edit({ absenceTeam: e.currentTarget.value })
              }
              disabled={form.disabled}
            >
              <option value="all">Shift default</option>
              {["Production", "Warehouse", "Lab"].map((role) => (
                <option key={role}>{role}</option>
              ))}
            </select>
          </label>
          <label>
            Absence (%)
            <input
              aria-label="Proposed absence rate"
              title="One percentage or several observed percentages separated by semicolons, e.g. 0;5;8.5"
              inputMode="text"
              disabled={form.disabled}
              value={
                form.values.absencePct === "inherit"
                  ? ""
                  : form.values.absencePct
              }
              placeholder={
                form.values.absenceTeam === "all" ? "Off" : "From shift"
              }
              onChange={(e) =>
                form.edit({ absencePct: e.currentTarget.value || "inherit" })
              }
            />
          </label>
        </div>
      )}
      {form.breaks && (
        <button
          type="button"
          disabled={form.disabled}
          onClick={() => setEditing(true)}
        >
          Edit proposed rules
        </button>
      )}
      {editing && !form.disabled && form.breaks && (
        <BreakEditor
          proposal
          initial={form.breaks}
          shift={shift}
          close={() => setEditing(false)}
          save={(policy) => {
            form.edit(policyValues(policy));
            setEditing(false);
          }}
        />
      )}
    </section>
  );
}

function rate(d?: Distribution) {
  return d?.kind === "empirical"
    ? "Empirical · " +
        d.params.length +
        (d.params.length === 1 ? " rate" : " rates")
    : (d?.params[0] ?? 0) + "%";
}

export function PersonAbsence({
  site,
  role,
  person,
  save,
  code,
}: {
  site: Site;
  role: Role;
  person: Person;
  save: (absence?: Distribution) => void;
  code?: string;
}) {
  const roleRate = site.uncertainty?.[staffKey(person.shift, role)];
  const inherited = roleRate ?? site.uncertainty?.[staffKey(person.shift)];
  const source = roleRate ? role : shiftName[person.shift] + " shift";
  return (
    <div className="sbt-row sbt-absence">
      <div>
        <strong>{code ? person.name : "Personal absence"}</strong>
        <p>
          {person.absence ? "Personal" : "From " + source} ·{" "}
          {rate(person.absence ?? inherited)}
        </p>
      </div>
      <DistributionEditor
        label={code ? code + " absence" : "Personal absence"}
        sourceField={code && personalKey(role, code)}
        domain="absence"
        nominal={0}
        unit="%"
        value={person.absence}
        inherited={inherited}
        resetLabel={"Use " + source}
        onChange={save}
        compact={!!code}
      />
    </div>
  );
}

function ShiftAbsence({
  site,
  shift,
  onChange,
  open,
}: {
  site: Site;
  shift: Shift;
  onChange: (site: Site) => void;
  open: (role: Role, shift: Shift) => void;
}) {
  const label = shiftName[shift] + " shift";
  const defaultRate = site.uncertainty?.[staffKey(shift)];
  const roles = (["Production", "Warehouse", "Lab"] as const).map((role) => {
    const team =
      role === "Production" ? site.people : (site.teams?.[role] ?? []);
    const codes = codedRoster(team, rosterPrefix[role]);
    const people = team.flatMap((p, index) =>
      p.shift === shift && p.absence ? [{ p, code: codes[index].id }] : [],
    );
    return { role, team, people };
  });
  const overrides = roles.reduce(
    (count, { role, people }) =>
      count +
      people.length +
      Number(!!site.uncertainty?.[staffKey(shift, role)]),
    0,
  );
  function editor(role?: Role) {
    const field = staffKey(shift, role);
    const value = site.uncertainty?.[field];
    return (
      <div className="sbt-row sbt-absence">
        <div>
          <strong>{role ?? label + " absence"}</strong>
          <p>
            {role && !value ? "From shift · " : ""}
            {rate(value ?? defaultRate)}
          </p>
        </div>
        <DistributionEditor
          label={
            role ? role + " absence · " + shiftName[shift] : label + " absence"
          }
          sourceField={field}
          domain="absence"
          nominal={0}
          unit="%"
          value={value}
          inherited={role ? defaultRate : undefined}
          resetLabel={role ? "Use shift default" : undefined}
          compact={!!role}
          onChange={(d) =>
            onChange({
              ...site,
              uncertainty: setDistribution(site.uncertainty, field, d),
            })
          }
        />
      </div>
    );
  }
  return (
    <div className="sbt-shift-absence">
      {editor()}
      <details>
        <summary aria-label={label + " teams and people"}>
          Teams and people
          {overrides > 0 &&
            " · " + overrides + (overrides === 1 ? " override" : " overrides")}
        </summary>
        {roles.map(({ role, team, people }) => (
          <section key={role}>
            {editor(role)}
            {people.map(({ p, code }) => (
              <PersonAbsence
                key={code}
                {...{ site, role, code }}
                person={p}
                save={(absence) => {
                  const next = team.map((row) =>
                    row === p ? { ...p, absence } : row,
                  );
                  onChange(
                    role === "Production"
                      ? { ...site, people: next }
                      : { ...site, teams: { ...site.teams, [role]: next } },
                  );
                }}
              />
            ))}
            <button
              type="button"
              className="sbt-open-team"
              aria-label={"Open " + role + " · " + label}
              onClick={() => open(role, shift)}
            >
              Edit profiles <ArrowUpRight size={14} />
            </button>
          </section>
        ))}
      </details>
    </div>
  );
}

export function TeamSettings({
  site,
  onChange,
  open,
  planCopy,
  planMode,
  shift,
}: {
  site: Site;
  onChange: (site: Site) => void;
  open: (team: Role, shift: Shift) => void;
  planCopy: boolean;
  planMode?: BreakMode;
  shift: Shift;
}) {
  return (
    <>
      <h2>Shift settings</h2>
      <ProposedBreaks shift={shift} />
      <div className="sbt-settings">
        <DepartmentSettings {...{ site, onChange, open }} />
        <section>
          <StorageHelp label="Production operators">
            Break and relief rules apply to production operators across all
            shifts.
          </StorageHelp>
          <ShiftSettings {...{ site, onChange, planCopy, planMode, shift }} />
          <StorageHelp label="Absence by shift">
            In Monte Carlo trials, each team inherits the shift default. A
            personal distribution in a profile takes priority over both and
            follows that person across shifts. Remove an override to inherit
            again.
          </StorageHelp>
          {shifts.map((shift) => (
            <ShiftAbsence key={shift} {...{ site, shift, onChange, open }} />
          ))}
        </section>
      </div>
    </>
  );
}
