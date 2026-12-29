import { ArrowUpRight } from "lucide-react";
import { FieldPreview } from "./assistant-preview";
import { departmentTargetId } from "./assistant-model";
import { departmentStaff, departments } from "./department-staff";
import { shiftName, type Site, type Shift } from "./model";
import type { TeamKind } from "./resources";
import { StorageHelp } from "./storage-help";
import { BreakEditor, ShiftSettings } from "./shift-settings";
import { useState } from "react";
import { useProposalEditor } from "./assistant-edit";
import { policyValues } from "./assistant-breaks";
import { staffKey } from "./distribution-keys";
import { SourceDistribution } from "./source-distribution";
import type { BreakMode } from "./shift-policy";
const shifts = Object.keys(shiftName) as Shift[];
function DepartmentSettings({
  site,
  onChange,
  open,
}: {
  site: Site;
  open: (team: TeamKind, shift: Shift) => void;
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
  if (!form?.breaks) return null;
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
          Proposal · Breaks and relief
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
      <button
        type="button"
        disabled={form.disabled}
        onClick={() => setEditing(true)}
      >
        Edit proposed rules
      </button>
      {editing && !form.disabled && (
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
  open: (team: TeamKind, shift: Shift) => void;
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
            Breaks and absence apply to production. Warehouse and lab shifts use
            their own headcounts.
          </StorageHelp>
          <ShiftSettings {...{ site, onChange, planCopy, planMode, shift }} />
          {shifts.map((shift) => (
            <div key={shift} className="sbt-row sbt-absence">
              <strong>{shiftName[shift]} shift absence</strong>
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
          ))}
        </section>
      </div>
    </>
  );
}
