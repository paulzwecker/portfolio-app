import { useState, type ReactNode } from "react";
import { Pencil, ChevronDown, type LucideIcon } from "lucide-react";
import { registerField, type FieldBinding } from "./assistant-field-binding";

type FieldProps = { label: string; title?: boolean } & (
  | { value: string; taken?: string[]; saveText: (v: string) => void }
  | {
      value: number;
      save: (v: number) => void;
      unit?: string;
      min: number;
      max: number;
      integer?: boolean;
      mixed?: boolean;
    }
);

export const display = (n: number) => String(Math.round(n * 100) / 100);

// A decimal comma is valid even on devices with an English keyboard.
const parseNumber = (text: string) => Number(text.trim().replace(",", "."));

export function fieldEditor(props: FieldProps): FieldBinding {
  const numeric = "min" in props;
  function validate(value: string) {
    const text = value.trim();
    const limit = numeric ? 12 : 60;
    if (value.length > limit) return "Enter up to " + limit + " characters.";
    if (!numeric) {
      if (!text) return "Enter a name.";
      if (props.taken?.includes(text)) return "This name is taken.";
      return;
    }
    const number = parseNumber(text);
    if (
      !/^-?\d+([.,]\d{1,2})?$/.test(text) ||
      (props.integer && !Number.isInteger(number)) ||
      number < props.min - 1e-8 ||
      number > props.max + 1e-8
    )
      return (
        (props.integer ? "Whole number" : "Value") +
        " from " +
        display(props.min) +
        " to " +
        display(props.max)
      );
  }
  return {
    kind: numeric ? "Number" : "Text",
    validate,
    commit(value) {
      const error = validate(value);
      if (error) throw Error(error);
      if (numeric) {
        const number = parseNumber(value);
        if (props.mixed || number !== props.value) props.save(number);
      } else if (value.trim() !== props.value) props.saveText(value.trim());
    },
  };
}

// Keep one undo entry per edit, whether the user typed or reviewed the value.
export function Field(props: FieldProps) {
  const [draft, setDraft] = useState<string>();
  const current =
    typeof props.value === "string" ? props.value : display(props.value);
  const numeric = "min" in props;
  const editor = fieldEditor(props);
  const mixed = numeric && props.mixed && draft === undefined;
  const error = mixed ? undefined : editor.validate(draft ?? current);
  function commit(value: string) {
    editor.commit(value);
    setDraft(undefined);
  }
  return (
    <label className={props.title ? "sbi-title" : "sbi-field"}>
      {!props.title && props.label}
      <span className="sbi-control">
        <input
          ref={(input) => registerField(input, { ...editor, commit })}
          aria-label={props.label}
          aria-invalid={!!error}
          value={mixed ? "" : (draft ?? current)}
          placeholder={numeric && props.mixed ? "Mixed" : undefined}
          maxLength={numeric ? 12 : 60}
          inputMode={numeric ? (props.integer ? "numeric" : "decimal") : "text"}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={() => {
            if (draft !== undefined && !error) commit(draft);
            else setDraft(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setDraft(undefined);
            }
            if (event.key === "Enter" && !error) event.currentTarget.blur();
          }}
        />
        {props.title && <Pencil size={14} />}
        {numeric && props.unit && <span>{props.unit}</span>}
      </span>
      {error && <span role="alert">{error}</span>}
    </label>
  );
}

export function Group({
  icon: Icon,
  label,
  count,
  expanded = false,
  toggle,
  children,
}: {
  icon: LucideIcon;
  label: string;
  count?: number;
  expanded?: boolean;
  toggle?: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <details
      className="sbi-group"
      open={expanded}
      onToggle={toggle && ((e) => toggle(e.currentTarget.open))}
    >
      <summary>
        <Icon size={16} />
        {label}
        {count !== undefined && <span>{count}</span>}
        <ChevronDown size={16} />
      </summary>
      <div>{children}</div>
    </details>
  );
}
