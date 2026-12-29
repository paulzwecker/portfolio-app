import { useState, type ReactNode } from "react";
import { Pencil, ChevronDown, type LucideIcon } from "lucide-react";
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

// Keep one undo entry per edit. A decimal comma is valid even on devices with an English keyboard.
export function Field(props: FieldProps) {
  const [draft, setDraft] = useState<string>();
  const current =
    typeof props.value === "string" ? props.value : display(props.value);
  const text = (draft ?? current).trim();
  const number = Number(text.replace(",", "."));
  const numeric = "min" in props;
  const error = !numeric
    ? !text
      ? "Enter a name."
      : props.taken?.includes(text)
        ? "This name is taken."
        : ""
    : props.mixed && draft === undefined
      ? ""
      : !/^-?\d+([.,]\d{1,2})?$/.test(text) ||
          (props.integer && !Number.isInteger(number)) ||
          number < props.min - 1e-8 ||
          number > props.max + 1e-8
        ? (props.integer ? "Whole number" : "Value") +
          " from " +
          display(props.min) +
          " to " +
          display(props.max)
        : "";
  return (
    <label className={props.title ? "sbi-title" : "sbi-field"}>
      {!props.title && props.label}
      <span className="sbi-control">
        <input
          aria-label={props.label}
          aria-invalid={!!error}
          value={draft ?? (numeric && props.mixed ? "" : current)}
          placeholder={numeric && props.mixed ? "Mixed" : undefined}
          maxLength={numeric ? 12 : 60}
          inputMode={numeric ? (props.integer ? "numeric" : "decimal") : "text"}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={() => {
            if (draft !== undefined && !error) {
              if (numeric) {
                if (props.mixed || number !== props.value) props.save(number);
              } else if (text !== props.value) props.saveText(text);
            }
            setDraft(undefined);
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
