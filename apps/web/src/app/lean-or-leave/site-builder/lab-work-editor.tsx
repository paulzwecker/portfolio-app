import type { LabWork } from "./model";
import { incomingMinutes, validLabWork } from "./lab-protocol";
import "./lab-work-editor.css";

export function LabWorkEditor({
  value,
  onChange,
  incoming = false,
}: {
  value: LabWork;
  onChange: (work: LabWork) => void;
  incoming?: boolean;
}) {
  const manual = value.preparation + value.review;
  const { min: shortest, mode, max: longest } = incomingMinutes;
  function number(field: "people" | "preparation" | "review", label: string) {
    const current = value[field];
    const min =
      field === "people" || (!value.attended && manual === current) ? 1 : 0;
    const max =
      field === "people"
        ? 30
        : incoming
          ? shortest - 1 - (manual - current)
          : 1_000_000;
    return (
      <label>
        {label}
        <input
          key={current}
          aria-label={"Lab " + label.toLowerCase()}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          required
          defaultValue={current}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.value = String(current);
            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const input = e.currentTarget;
            const next = { ...value, [field]: input.valueAsNumber };
            if (!input.validity.valid || !validLabWork(next))
              input.value = String(current);
            else if (current !== next[field]) onChange(next);
          }}
        />
      </label>
    );
  }
  return (
    <div
      className="lab-work-editor"
      role="group"
      aria-label={incoming ? "Incoming inspection" : "Production inspection"}
    >
      <div>
        {number("people", "People per sample")}
        {number("preparation", "Preparation (min)")}
        {number("review", "Review (min)")}
        <label>
          Measurement
          <select
            aria-label="Lab measurement staffing"
            value={value.attended ? "attended" : "automatic"}
            onChange={(e) =>
              onChange({ ...value, attended: e.target.value === "attended" })
            }
          >
            <option value="attended">Bench + staff</option>
            <option value="automatic" disabled={!manual}>
              Automatic · bench only
            </option>
          </select>
        </label>
      </div>
      <p>
        Preparation and review use Lab staff without occupying a bench.{" "}
        {incoming
          ? `Measurement takes ${shortest - manual}–${longest - manual} min, most likely ${mode - manual}. The total test still takes ${shortest}–${longest} min before queues.`
          : `These steps add ${manual} min to the test before queues.`}
        {!manual &&
          " Enter a preparation or review time to switch to automatic measurement."}
      </p>
    </div>
  );
}
