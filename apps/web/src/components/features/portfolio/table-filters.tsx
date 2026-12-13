"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { nullableNumber } from "./portfolio-data";

type FilterColumn = {
  kind: "number" | "date" | "category" | "text";
  unit?: string;
  multiple?: boolean;
};

function filterNumber(value: string | null, unit?: string) {
  const number = nullableNumber(value);
  return number === null || (unit !== "%" && unit !== "pp")
    ? number
    : Number((number * 100).toPrecision(15));
}

type Missing = "show" | "hide" | "only";
export type ColumnFilter = {
  min: string;
  max: string;
  text: string;
  choices: string[];
  missing: Missing;
  currency?: string;
};

const empty: ColumnFilter = {
  min: "",
  max: "",
  text: "",
  choices: [],
  missing: "show",
};

export function matchesColumnFilter(
  value: string | null,
  column: FilterColumn,
  filter: ColumnFilter,
  currency?: string | null,
) {
  if (filter.currency && filter.currency !== currency) return false;
  if (value === null) return filter.missing !== "hide";
  if (filter.missing === "only") return false;
  if (column.kind === "text")
    return value.toLocaleLowerCase().includes(filter.text.toLocaleLowerCase());
  if (column.kind === "category")
    return (
      !filter.choices.length ||
      categoryValues(value, column).some((choice) =>
        filter.choices.includes(choice),
      )
    );
  const mark =
    column.kind === "number"
      ? filterNumber(value, currency === "%" ? "%" : column.unit)
      : value;
  const min = column.kind === "number" ? Number(filter.min) : filter.min;
  const max = column.kind === "number" ? Number(filter.max) : filter.max;
  return (
    mark !== null &&
    (!filter.min || mark >= min) &&
    (!filter.max || mark <= max)
  );
}

function categoryValues(value: string, column: FilterColumn) {
  return column.multiple ? value.split(" · ") : [value];
}

export function columnFilterLabel(column: FilterColumn, filter: ColumnFilter) {
  if (filter.missing === "only")
    return filter.currency
      ? "Only missing · " + filter.currency
      : "Only missing";
  const unit = filter.currency || column.unit;
  const suffix = unit ? (unit === "%" ? "%" : ` ${unit}`) : "";
  if (filter.min && filter.max) return `${filter.min}–${filter.max}${suffix}`;
  if (filter.min) return `≥ ${filter.min}${suffix}`;
  if (filter.max) return `≤ ${filter.max}${suffix}`;
  if (filter.choices.length) return filter.choices.join(", ");
  if (filter.text) return filter.text;
  if (filter.currency) return filter.currency;
  return "Values present";
}

export function TablePopover({
  title,
  buttonLabel,
  trigger,
  triggerClassName,
  children,
}: {
  title: string;
  buttonLabel: string;
  trigger: ReactNode;
  triggerClassName?: string;
  children: (close: () => void) => ReactNode;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  function close() {
    document.getElementById(id)?.hidePopover();
    document.getElementById(id + "-trigger")?.focus();
  }
  return (
    <>
      <button
        id={id + "-trigger"}
        ref={button}
        type="button"
        aria-label={buttonLabel}
        title={buttonLabel}
        popoverTarget={id}
        aria-haspopup="dialog"
        className={triggerClassName}
      >
        {trigger}
      </button>
      <div
        id={id}
        ref={panel}
        role="dialog"
        aria-labelledby={id + "-title"}
        tabIndex={-1}
        popover="auto"
        onBeforeToggle={(event) => {
          const shown = event.newState === "open";
          setOpen(shown);
          const anchor = button.current?.getBoundingClientRect();
          if (!shown) {
            if (panel.current?.contains(document.activeElement))
              queueMicrotask(() => button.current?.focus());
            return;
          }
          if (!anchor || !panel.current) return;
          const width = Math.min(336, window.innerWidth - 24);
          const below = window.innerHeight - anchor.bottom;
          const above = anchor.top;
          const placeAbove = below < 350 && above > below;
          Object.assign(panel.current.style, {
            width: `${width}px`,
            left: `${Math.min(window.innerWidth - width - 12, Math.max(12, anchor.left))}px`,
            top: placeAbove ? "auto" : `${anchor.bottom + 5}px`,
            bottom: placeAbove
              ? `${window.innerHeight - anchor.top + 5}px`
              : "auto",
            maxHeight: `${Math.max(above, below) - 16}px`,
          });
          requestAnimationFrame(() => {
            if (panel.current?.matches(":popover-open"))
              panel.current.focus({ preventScroll: true });
          });
        }}
        className="fixed inset-auto m-0 overflow-y-auto rounded-xl border border-border bg-popover p-4 text-left text-sm font-normal text-popover-foreground shadow-xl"
      >
        <h3 id={id + "-title"} className="mb-3 text-sm font-semibold">
          {title}
        </h3>
        {open && children(close)}
      </div>
    </>
  );
}

const fieldClass =
  "mt-1 block h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm text-foreground tabular-nums";
const rangeClass =
  "pointer-events-none absolute inset-0 w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-primary [&::-webkit-slider-thumb]:bg-popover [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-primary [&::-moz-range-thumb]:bg-popover focus-visible:outline-ring";

function Histogram({
  values,
  domain,
  range,
}: {
  values: number[];
  domain: [number, number];
  range: [number, number];
}) {
  const [min, max] = domain;
  const count =
    min === max
      ? 1
      : Math.min(9, Math.max(4, Math.ceil(Math.sqrt(values.length))));
  const width = (max - min) / count;
  const bins: { total: number; selected: boolean }[] = Array.from(
    { length: count },
    (_, i) => ({
      total: 0,
      selected:
        range[0] <= (i + 1) * width + min && range[1] >= i * width + min,
    }),
  );
  for (const value of values) {
    bins[
      width === 0 ? 0 : Math.min(count - 1, Math.floor((value - min) / width))
    ].total++;
  }
  const ceiling = Math.max(1, ...bins.map(({ total }) => total));
  return (
    <div aria-hidden="true" className="flex h-20 items-end gap-1 border-b">
      {bins.map(({ total, selected }, i) => (
        <div
          key={i}
          className={cn(
            "flex-1 rounded-t-sm",
            selected ? "bg-primary/80" : "bg-muted-foreground/30",
          )}
          style={{ height: total ? `${(total / ceiling) * 100}%` : "0" }}
        />
      ))}
    </div>
  );
}

export function ColumnFilterForm({
  column,
  values,
  currencies,
  filter,
  onApply,
  close,
}: {
  column: FilterColumn;
  values: (string | null)[];
  currencies?: (string | null)[];
  filter?: ColumnFilter;
  onApply: (filter?: ColumnFilter) => void;
  close: () => void;
}) {
  const currencyOptions = [
    ...new Set([filter?.currency, ...(currencies ?? [])]),
  ]
    .filter((currency): currency is string => Boolean(currency))
    .sort();
  const defaultCurrency =
    currencyOptions.length === 1 &&
    currencies?.every((currency) => currency === currencyOptions[0])
      ? currencyOptions[0]
      : "";
  const [draft, setDraft] = useState(
    filter ?? { ...empty, currency: defaultCurrency },
  );
  const group = useId();
  const needsCurrency = !!currencies && !draft.currency;
  const scopedValues = draft.currency
    ? values.filter((_, index) => currencies?.[index] === draft.currency)
    : values;
  const available = scopedValues.filter((value) => value !== null);
  const numberValues =
    column.kind === "number" && !needsCurrency
      ? available
          .map((value) =>
            filterNumber(value, draft.currency === "%" ? "%" : column.unit),
          )
          .filter((value) => value !== null)
      : [];
  const domain: [number, number] = [
    Math.min(...numberValues),
    Math.max(...numberValues),
  ];
  const clamp = (value: number) =>
    Math.min(domain[1], Math.max(domain[0], value));
  const range: [number, number] = [
    draft.min === "" ? domain[0] : clamp(Number(draft.min)),
    draft.max === "" ? domain[1] : clamp(Number(draft.max)),
  ];
  const reversed = Boolean(
    draft.min &&
    draft.max &&
    (column.kind === "number"
      ? Number(draft.min) > Number(draft.max)
      : draft.min > draft.max),
  );
  const options = [
    ...new Set(available.flatMap((value) => categoryValues(value, column))),
  ].sort((a, b) => a.localeCompare(b));
  const hasCriteria = Boolean(
    draft.min ||
    draft.max ||
    draft.text.trim() ||
    draft.choices.length ||
    (draft.currency && draft.currency !== defaultCurrency),
  );
  const isRange = column.kind === "number" || column.kind === "date";
  function changeRange(field: "min" | "max", value: string) {
    setDraft((current) => ({
      ...current,
      [field]: value,
      missing: filter || current.missing === "only" ? current.missing : "hide",
    }));
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (reversed || (needsCurrency && (draft.min || draft.max))) return;
        onApply(
          hasCriteria || draft.missing !== "show"
            ? {
                ...draft,
                currency: draft.currency || undefined,
                text: draft.text.trim(),
              }
            : undefined,
        );
        close();
      }}
    >
      {currencies && (
        <label className="block text-xs font-medium">
          {currencyOptions.includes("%") ? "Unit" : "Booking currency"}
          <select
            className={fieldClass}
            value={draft.currency ?? ""}
            onChange={(event) => {
              const currency = event.target.value;
              setDraft((current) => ({
                ...current,
                currency,
                min: "",
                max: "",
              }));
            }}
          >
            <option value="">All currencies</option>
            {currencyOptions.map((currency) => (
              <option key={currency}>{currency}</option>
            ))}
          </select>
        </label>
      )}
      {column.kind === "number" && numberValues.length > 0 && (
        <Histogram
          values={numberValues}
          domain={domain}
          range={draft.missing === "only" ? [Infinity, -Infinity] : range}
        />
      )}
      <p className="text-xs text-muted-foreground">
        {needsCurrency
          ? currencyOptions.includes("%")
            ? "Choose a unit to filter by value."
            : "Choose a booking currency to filter by amount."
          : `${available.length} values · ${scopedValues.length - available.length} missing`}
      </p>
      <fieldset
        disabled={draft.missing === "only" || needsCurrency}
        className="space-y-2 disabled:opacity-50"
      >
        {column.kind === "number" &&
          domain[0] < domain[1] &&
          numberValues.length > 0 && (
            <div className="relative my-2 h-7">
              <div className="absolute inset-x-2 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted-foreground/30" />
              <div
                className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-primary"
                style={{
                  left: `${(100 * (range[0] - domain[0])) / (domain[1] - domain[0])}%`,
                  right: `${(100 * (domain[1] - range[1])) / (domain[1] - domain[0])}%`,
                }}
              />
              {(["min", "max"] as const).map((field, i) => (
                <input
                  key={field}
                  type="range"
                  className={rangeClass}
                  aria-label={i === 0 ? "Minimum slider" : "Maximum slider"}
                  min={domain[0]}
                  max={domain[1]}
                  step="any"
                  value={range[i]}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    changeRange(
                      field,
                      String(
                        Number(
                          (i === 0
                            ? Math.min(value, range[1])
                            : Math.max(value, range[0])
                          ).toPrecision(10),
                        ),
                      ),
                    );
                  }}
                />
              ))}
            </div>
          )}
        {isRange && (
          <div className="grid grid-cols-2 gap-2">
            {(["min", "max"] as const).map((field, index) => (
              <label key={field} className="min-w-0 text-xs font-medium">
                {column.kind === "date"
                  ? index
                    ? "Through"
                    : "From"
                  : index
                    ? "Maximum"
                    : "Minimum"}
                {column.unit && (
                  <span className="ml-1 text-muted-foreground">
                    ({column.unit})
                  </span>
                )}
                <input
                  className={fieldClass}
                  type={column.kind === "date" ? "date" : "number"}
                  step={column.kind === "number" ? "any" : undefined}
                  value={draft[field]}
                  onChange={(event) => changeRange(field, event.target.value)}
                />
              </label>
            ))}
          </div>
        )}
        {column.kind === "text" && (
          <label className="block text-xs font-medium">
            Contains
            <input
              className={fieldClass}
              value={draft.text}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  text: event.target.value,
                  missing: filter ? current.missing : "hide",
                }))
              }
            />
          </label>
        )}
        {column.kind === "category" && (
          <div className="max-h-40 space-y-0.5 overflow-y-auto">
            {options.map((option) => (
              <label
                key={option}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted"
              >
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={draft.choices.includes(option)}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setDraft((current) => ({
                      ...current,
                      choices: checked
                        ? [...current.choices, option]
                        : current.choices.filter((choice) => choice !== option),
                      missing: filter ? current.missing : "hide",
                    }));
                  }}
                />
                {option}
              </label>
            ))}
            {!options.length && (
              <p className="text-xs text-muted-foreground">
                No values available
              </p>
            )}
          </div>
        )}
      </fieldset>
      {reversed && (
        <p role="alert" className="text-xs text-warning">
          The start must come before or match the end.
        </p>
      )}
      <fieldset>
        <legend className="mb-1.5 text-xs font-medium">Missing values</legend>
        <div className="flex flex-wrap gap-1.5">
          {(["show", "hide", "only"] as const).map((missing) => (
            <label
              key={missing}
              className="flex items-center gap-1 rounded-full border px-2 py-1 text-xs has-checked:border-primary/60"
            >
              <input
                type="radio"
                name={group}
                className="accent-primary"
                checked={draft.missing === missing}
                onChange={() =>
                  setDraft((current) => ({ ...current, missing }))
                }
              />
              {{ show: "Show", hide: "Hide", only: "Only missing" }[missing]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center justify-between gap-2 border-t pt-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            onApply();
            close();
          }}
        >
          Reset filter
        </Button>
        <Button type="submit" size="sm" disabled={reversed}>
          Done
        </Button>
      </div>
    </form>
  );
}
