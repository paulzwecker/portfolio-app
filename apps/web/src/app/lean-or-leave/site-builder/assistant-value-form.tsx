import { RotateCcw } from "lucide-react";
import { workflowSettings } from "./workflow-fields";
import { useId } from "react";
import { useProposalEditor } from "./assistant-edit";
import "./assistant-value-form.css";

const cycleFields = [
  ["min", "Minimum"],
  ["mode", "Most likely"],
  ["max", "Maximum"],
] as const;
const valueField = [["value", "Value"]] as const;

// These controls only change a proposal. Keeping a string while the user
// types also preserves a blank field or a trailing decimal separator.
export function ValueForm({
  id,
  compact = false,
}: {
  id: string;
  compact?: boolean;
}) {
  const form = useProposalEditor(id);
  const uid = useId();
  if (!form || form.target.kind === "object") return null;
  const { target, review, values, disabled } = form;
  const error = form.error ?? review.conflict;
  const cycle = target.kind === "triangular";
  if (cycle && cycleFields.every(([key]) => values[key] === undefined))
    return null; // An explicit removal has no replacement range.
  const fields = cycle ? cycleFields : valueField;
  const choices = workflowSettings.get(id)?.choices;
  return (
    <div
      role="group"
      aria-label={"Edit proposal · " + review.label}
      className="twin-value"
      data-mark={review.assumption ? "assumption" : review.kind}
      data-compact={compact}
      data-cycle={cycle}
    >
      <div className="twin-value-inputs">
        {fields.map(([key, label]) => (
          <label key={key}>
            {cycle ? label : compact ? "Draft" : "Proposed value"}
            <span>
              {choices ? (
                <select
                  aria-label={"Proposed value · " + review.label}
                  disabled={disabled}
                  value={values[key] ?? ""}
                  onFocus={() => {
                    if (form.active?.id !== id) form.select();
                  }}
                  onChange={(e) => form.edit({ [key]: e.currentTarget.value })}
                >
                  {choices.map((choice, i) => (
                    <option key={choice} value={i}>
                      {choice}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  inputMode={
                    cycle || target.field === "capacity" ? "decimal" : "numeric"
                  }
                  size={compact ? 2 : 7}
                  maxLength={160}
                  autoComplete="off"
                  spellCheck={false}
                  aria-label={`Proposed ${label.toLowerCase()} · ${review.label}`}
                  aria-describedby={`${uid}-${key}` + (error ? " " + uid : "")}
                  aria-invalid={!!error}
                  disabled={disabled}
                  value={values[key] ?? ""}
                  onFocus={() => {
                    if (form.active?.id !== id) form.select();
                  }}
                  onChange={(e) => form.edit({ [key]: e.currentTarget.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                />
              )}
              <small id={uid + "-" + key}>{target.unit}</small>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <div id={uid} role="status" className="twin-value-error">
          {error}
        </div>
      )}
      {form.changed && (
        <button
          type="button"
          disabled={disabled}
          aria-label={"Reset to assistant · " + review.label}
          title="Reset to assistant"
          onClick={(event) => {
            event.stopPropagation();
            form.reset();
          }}
        >
          <RotateCcw size={14} aria-hidden />
          {!compact && "Reset to assistant"}
        </button>
      )}
    </div>
  );
}
