import { RotationFields, rhythms } from "./rotation-fields";
import { CalendarDays, Pencil, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { uid, type Site } from "./model";
import { StorageHelp } from "./storage-help";
import {
  dutyHours,
  modelMembers,
  replaceModel,
  rotationIssue,
  shiftTemplate,
  shiftTemplates,
  type ShiftModel,
  type Template,
} from "./shift-model";
import { ObjectPreviews } from "./assistant-preview";
import "./shift-model.css";

const templates = Object.keys(shiftTemplates) as Template[];
function EditModel({
  site,
  initial,
  close,
  save,
}: {
  site: Site;
  initial: ShiftModel;
  close: () => void;
  save: (m?: ShiftModel) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [m, change] = useState(initial);
  const [confirm, ask] = useState(false);
  const [template, pick] = useState<Template>("24/5.5");
  const exists = site.shiftModels?.some((x) => x.id === m.id);
  const issue = rotationIssue(site, m);
  const members = modelMembers(site, m.id).length;
  useEffect(() => {
    modal.current?.showModal();
  }, []);
  return (
    <dialog
      aria-label="Shift model editor"
      className="rotation-modal"
      ref={modal}
      onCancel={close}
    >
      <div className="rotation-head">
        <h3>{exists ? "Edit shift model" : "New shift model"}</h3>
        <button type="button" aria-label="Close shift model" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {confirm ? (
        <p>Remove {initial.name} from this plant?</p>
      ) : (
        <>
          {!exists && (
            <div className="rotation-templates">
              {templates.map((t) => (
                <button
                  type="button"
                  key={t}
                  aria-pressed={t === template}
                  onClick={() => {
                    pick(t);
                    change(shiftTemplate(t, m.id));
                  }}
                >
                  {shiftTemplates[t]}
                </button>
              ))}
            </div>
          )}
          <RotationFields model={m} change={change} />
          {issue && <p role="alert">{issue}</p>}
        </>
      )}
      <div className="rotation-footer">
        {exists &&
          !confirm &&
          (members ? (
            <small>
              Assigned to {members} {members === 1 ? "person" : "people"}.
              Reassign before removal.
            </small>
          ) : (
            <button
              type="button"
              className="rotation-delete"
              onClick={() => ask(true)}
            >
              <Trash2 size={16} />
              Remove
            </button>
          ))}
        <button type="button" onClick={() => (confirm ? ask(false) : close())}>
          Cancel
        </button>
        <button
          type="button"
          className="sbt-primary"
          disabled={confirm ? !!members : !!issue}
          onClick={() => save(confirm ? undefined : m)}
        >
          {confirm ? "Confirm removal" : "Save model"}
        </button>
      </div>
    </dialog>
  );
}

export function ShiftModelSettings({
  site,
  onChange,
}: {
  site: Site;
  onChange: (site: Site) => void;
}) {
  const [draft, edit] = useState<ShiftModel>();
  const models = site.shiftModels ?? [];
  return (
    <section className="rotation-settings">
      <div className="rotation-head">
        <StorageHelp label="Shift models">
          Add a repeating pattern and assign people to its teams in Production,
          Warehouse or Lab. Fixed shifts stay in place until you change each
          assignment. Enable an optional shift to include it every week.
        </StorageHelp>
        <button
          type="button"
          className="sbt-primary"
          onClick={() => edit(shiftTemplate("24/5.5", uid()))}
        >
          <Plus size={16} />
          Add shift model
        </button>
      </div>
      <ObjectPreviews field="rotation" />
      {models.length ? (
        models.map((m) => (
          <button
            key={m.id}
            type="button"
            className="rotation-entry"
            aria-label={"Edit shift model · " + m.name}
            onClick={() => edit(m)}
          >
            <CalendarDays size={18} />
            <strong>{m.name}</strong>
            <span>
              {m.teams} {m.teams === 1 ? "team" : "teams"} ·{" "}
              {rhythms[m.cadence]}
            </span>
            <span>{m.duties.map(dutyHours).join(" · ")}</span>
            <small>{modelMembers(site, m.id).length} assigned</small>
            <Pencil size={14} />
          </button>
        ))
      ) : (
        <small>
          Fixed shifts are available to everyone. Add a model to rotate teams.
        </small>
      )}
      {draft && (
        <EditModel
          site={site}
          initial={draft}
          close={() => edit(undefined)}
          save={(m) => {
            if (m) onChange(replaceModel(site, m));
            else
              onChange({
                ...site,
                shiftModels: models.filter((x) => x.id !== draft.id),
              });
            edit(undefined);
          }}
        />
      )}
    </section>
  );
}
