import { useLayoutEffect, useRef } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import { useProposalEditor } from "./assistant-edit";
import { materialTypes, purchased, type MaterialType } from "./material-policy";
import { machineKinds, names, shiftName, units } from "./model";
import "./assistant-object-form.css";

type Editor = NonNullable<ReturnType<typeof useProposalEditor>>;

// Keep partially typed numbers as strings. The proposal editor validates the
// complete change and holds invalid text outside the saved plant.
function entry(
  form: Editor,
  key: string,
  label: string,
  mode: "decimal" | "numeric" | "text" = "decimal",
  unit?: string,
) {
  return (
    <label>
      {label}
      <span className="twin-entry">
        <input
          aria-label={"Proposed " + label.toLowerCase()}
          inputMode={mode}
          autoComplete="off"
          maxLength={160}
          value={form.values[key] ?? ""}
          onChange={(e) => {
            const value = e.currentTarget.value;
            if (key === "x" || key === "y") {
              form.edit({ x: form.values.x, y: form.values.y, [key]: value });
            } else {
              const optional = ["minRest", "storage", "outtime"].includes(key);
              form.edit({ [key]: optional && !value ? undefined : value });
            }
          }}
        />
        {unit && <span>{unit}</span>}
      </span>
    </label>
  );
}

function Equipment({ form }: { form: Editor }) {
  const { values, edit, options, target } = form;
  const kind = machineKinds.find((k) => k === values.kind) ?? form.asset?.kind;
  const halls = options.filter((o) => o.asset?.kind === "hall");
  return (
    <>
      <div className="twin-controls">
        {entry(form, "name", "Equipment name", "text")}
        <label>
          Equipment type
          <select
            aria-label="Proposed equipment type"
            value={kind ?? ""}
            disabled={!target.create}
            onChange={(e) => edit({ kind: e.currentTarget.value })}
          >
            {machineKinds.map((k) => (
              <option key={k} value={k}>
                {names[k]}
              </option>
            ))}
          </select>
        </label>
        {entry(
          form,
          "capacity",
          kind === "mixer" ? "Maximum batch size" : "Rated speed",
          "decimal",
          kind && units[kind],
        )}
        {entry(form, "crew", "Crew size", "numeric")}
        {entry(form, "width", "Width", "decimal", "m")}
        {entry(form, "height", "Height", "decimal", "m")}
      </div>
      <details>
        <summary>
          Position on plant map · {values.x} m, {values.y} m
        </summary>
        <div className="twin-controls">
          <label>
            Building
            <select
              aria-label="Proposed building"
              value={values.hall ?? ""}
              onChange={(e) =>
                edit({
                  hall: e.currentTarget.value || undefined,
                  x: undefined,
                  y: undefined,
                })
              }
            >
              <option value="">No preference</option>
              {halls.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {entry(form, "x", "X position", "decimal", "m")}
          {entry(form, "y", "Y position", "decimal", "m")}
          <button
            type="button"
            onClick={() => edit({ x: undefined, y: undefined })}
          >
            {target.create ? "Place automatically" : "Reset position"}
          </button>
        </div>
      </details>
    </>
  );
}

function Material({ form }: { form: Editor }) {
  const { values, edit } = form;
  const type = values.materialType as MaterialType;
  return (
    <>
      <div className="twin-controls">
        {entry(form, "name", "Material name", "text")}
        <label>
          Material type
          <select
            aria-label="Proposed material type"
            value={type}
            onChange={(e) => {
              const materialType = e.currentTarget.value as MaterialType;
              edit(
                purchased(materialType)
                  ? { materialType }
                  : { materialType, deliveryLeadDays: undefined },
              );
            }}
          >
            {Object.entries(materialTypes).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {purchased(type) &&
          entry(form, "deliveryLeadDays", "Lead time", "decimal", "days")}
        {entry(form, "container", "Container", "text")}
        {entry(form, "quantity", "Quantity per container")}
        {entry(form, "unit", "Unit", "text")}
        {entry(form, "containersPerSlot", "Containers per slot", "numeric")}
      </div>
      <details>
        <summary>Storage and preparation</summary>
        <div className="twin-controls">
          {entry(form, "storage", "Storage", "text")}
          {entry(
            form,
            "minRest",
            "Minimum remainder",
            "decimal",
            form.material?.spoolLengthM ? "m" : values.unit,
          )}
          {entry(form, "thaw", "Thawing time", "decimal", "h")}
          {entry(form, "warm", "Preheating time", "decimal", "h")}
          {entry(form, "outtime", "Outtime", "decimal", "h")}
        </div>
      </details>
    </>
  );
}

function Operator({ form }: { form: Editor }) {
  const { values, edit, options } = form;
  const machines = options.filter(({ field }) => field === "equipment");
  const skills = new Set(
    (values.skills || "none").split(",").map((id) => id.trim()),
  );
  skills.delete("none");
  const assigned = values.assignment || "none";
  function qualify(id: string, checked: boolean) {
    if (checked) skills.add(id);
    else skills.delete(id);
    // Match the People editor when clearing an assigned skill.
    edit({
      skills: [...skills].join(",") || "none",
      ...(!checked && assigned === id && { assignment: "none" }),
    });
  }
  return (
    <>
      <div className="twin-controls">
        <label>
          Shift
          <select
            aria-label="Proposed shift"
            value={values.shift}
            onChange={(e) => edit({ shift: e.currentTarget.value })}
          >
            {Object.values(shiftName).map((name) => (
              <option key={name} value={name.toLowerCase()}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assignment
          <select
            aria-label="Proposed assignment"
            value={assigned}
            onChange={(e) => edit({ assignment: e.currentTarget.value })}
          >
            <option value="none">Unassigned</option>
            {machines
              .filter(({ id }) => skills.has(id))
              .map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="twin-skills" role="group" aria-label="Qualifications">
        <span>Qualifications</span>
        {machines.map(({ id, label }) => (
          <label
            key={id}
            title={
              assigned === id
                ? "Removing this qualification also clears the assignment"
                : undefined
            }
          >
            <input
              type="checkbox"
              aria-label={"Qualified for " + label}
              checked={skills.has(id)}
              onChange={(e) => qualify(id, e.currentTarget.checked)}
            />
            {label}
            {id.startsWith("create:") && (
              <Sparkles size={12} aria-label="Proposed equipment" />
            )}
          </label>
        ))}
      </div>
      <p>Only qualified operators can be assigned to a machine.</p>
    </>
  );
}

export function ObjectForm({ id }: { id: string }) {
  const form = useProposalEditor(id);
  const ref = useRef<HTMLDivElement>(null);
  const active = form?.active;
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || active?.id !== id) return;
    const frame = requestAnimationFrame(() => {
      if (node.isConnected && !node.contains(document.activeElement))
        node.scrollIntoView({ block: "start", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, id]);
  if (!form || form.target.field === "location") return null;
  const { review, target, changed, error, disabled } = form;
  const issue = error ?? review.conflict;
  return (
    <div
      ref={ref}
      className="twin-form"
      role="group"
      aria-label={review.label}
      data-field={target.field}
      data-current={active?.id === id}
      data-mark={
        issue ? "remove" : review.assumption ? "assumption" : review.kind
      }
    >
      <div className="twin-form-head">
        <button
          type="button"
          onClick={form.reveal}
          aria-label={
            "Review change · " +
            review.label +
            " · " +
            review.before +
            " → " +
            review.after
          }
          title={review.reason}
        >
          <Sparkles size={15} aria-hidden />
          {target.create ? "New" : "Change"} · {review.label}
        </button>
        {changed && (
          <button
            type="button"
            aria-label={"Reset changes to " + review.label}
            onClick={form.reset}
            disabled={disabled}
          >
            <RotateCcw size={14} aria-hidden /> Reset
          </button>
        )}
      </div>
      {!target.create && <p>Current · {review.before}</p>}
      {issue && <p role="alert">{issue}</p>}
      <fieldset disabled={disabled} onFocus={form.select}>
        {target.field === "operator" ? (
          <Operator form={form} />
        ) : target.field === "material" ? (
          <Material form={form} />
        ) : (
          <Equipment form={form} />
        )}
      </fieldset>
    </div>
  );
}
