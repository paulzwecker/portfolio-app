import { fieldLabel } from "./module-interface";
import { canBatch, canRepeat, maxCycles } from "./process-repeat";
import type { ProcessBlock } from "./process-v7";

type CountField = "repeatCount" | "carriersPerTrip";
type FieldProps = {
  block: ProcessBlock;
  field: CountField;
  value?: number;
  save: (value?: number) => void;
  label?: string;
};

// In a linked use, a blank override follows future edits of the definition.
// A deliberate single run must stay single even if the definition changes.
function CountInput({
  field,
  block,
  value,
  save,
  label,
  linked,
}: FieldProps & { linked: boolean }) {
  const trips = field === "carriersPerTrip";
  const supply = block.cargoAction === "supply";
  const single = trips ? 0 : 1;
  const fallback = trips ? "Whole manifest" : "Once";
  const current = linked ? (value ?? block[field]) : value;
  const repeated = current !== undefined && current > single;
  return (
    <>
      <label>
        {label ?? fieldLabel(field, block)}
        <input
          key={JSON.stringify([block.id, field, value])}
          type="number"
          min={linked && !supply ? single : single + 1}
          required={supply && !linked}
          max={maxCycles}
          step={1}
          defaultValue={value ?? ""}
          placeholder={
            linked ? "Default · " + (block[field] ?? fallback) : fallback
          }
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.value = String(value ?? "");
            }
            if (e.key === "Escape" || e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const input = e.currentTarget;
            if (!input.validity.valid) {
              input.reportValidity();
              input.value = String(value ?? "");
              return;
            }
            const next = input.value === "" ? undefined : input.valueAsNumber;
            if (value !== next) save(next);
          }}
        />
      </label>
      <p>
        {trips
          ? "Up to 64 carriers per trip. Units on the same carrier stay together."
          : "Enter 2 to 64 cycles in total."}{" "}
        {supply
          ? linked
            ? "Leave blank to inherit."
            : "Enter at least one carrier."
          : linked
            ? "Leave blank to inherit. " +
              (trips ? "Use 0 for one trip." : "Use 1 to run once.")
            : trips
              ? "Leave blank for one trip."
              : "Leave blank to run once."}
        {repeated &&
          (trips
            ? " Duration applies per trip. Crew and equipment are free between trips."
            : " Duration applies per cycle. Crew and equipment are free between cycles.")}
      </p>
    </>
  );
}

export function ModuleRepeatField(props: FieldProps) {
  return <CountInput {...props} linked />;
}

export function RepeatFields({
  block,
  change,
}: {
  block: ProcessBlock;
  change: (patch: Partial<ProcessBlock>) => void;
}) {
  const field =
    block.carriersPerTrip !== undefined || canBatch(block)
      ? "carriersPerTrip"
      : block.repeatCount !== undefined || canRepeat(block)
        ? "repeatCount"
        : undefined;
  if (!field) return null;
  return (
    <CountInput
      linked={false}
      field={field}
      block={block}
      value={block[field]}
      save={(count) => change({ [field]: count })}
    />
  );
}
