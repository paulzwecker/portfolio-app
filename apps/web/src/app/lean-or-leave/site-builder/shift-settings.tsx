import { useEffect, useRef, useState } from "react";
import { Coffee, X } from "lucide-react";
import { shiftName, type Shift, type Site } from "./model";
import type { WeekOptions } from "./week-model";
import {
  breakHints,
  breakLabels,
  breakModes,
  defaultShiftPolicy,
  effectiveShiftPolicy,
  maxBreakSeed,
  shiftMinutes,
  validShiftPolicy,
  type BreakMode,
  type BreakWindow,
  type ShiftPolicy,
} from "./shift-policy";
import { StorageHelp } from "./storage-help";
import "./shift-settings.css";

const modes = breakModes.map((mode) => (
  <option key={mode} value={mode}>
    {breakLabels[mode]}
  </option>
));
function durations(policy: ShiftPolicy) {
  return policy.regular.duration + " + " + policy.flexible.duration + " min";
}

// Both planners edit the same override. Clearing it restores the active
// snapshot's policy, which may differ from the live model.
export function BreakStrategy({
  site,
  options,
  onChange,
}: {
  site: Site;
  options: WeekOptions;
  onChange: (o: WeekOptions) => void;
}) {
  const policy = effectiveShiftPolicy(site, options);
  return (
    <>
      <label className="sbi-field">
        Break strategy
        <select
          value={options.breakMode ?? ""}
          aria-label="Break strategy"
          onChange={(event) => {
            const breakMode = event.target.value as BreakMode | "";
            onChange({ ...options, breakMode: breakMode || undefined });
          }}
        >
          <option value="">
            From model ·{" "}
            {site.shiftPolicy?.enabled
              ? breakLabels[site.shiftPolicy.mode]
              : "Off"}
          </option>
          {modes}
        </select>
      </label>
      <p>
        {policy ? (
          <>
            {durations(policy)} per person · {policy.walkMinutes} min between
            stations. {breakHints[policy.mode]}{" "}
          </>
        ) : (
          "Choose a strategy to include shift breaks and walking time. "
        )}
        {options.breakMode && "Plan override. "}
        Set windows and relief in Model → People → Shift settings.
      </p>
    </>
  );
}

function clock(shift: Shift, minutes: number) {
  const start = { Früh: 6, Spät: 14, Nacht: 22 }[shift];
  const time = start * 60 + minutes;
  return [Math.floor(time / 60) % 24, time % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

function Minutes({
  label,
  value,
  onChange,
  min = 0,
  max = shiftMinutes,
  name = label,
  disabled = false,
}: {
  label: string;
  name?: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
}) {
  const invalid = !Number.isInteger(value) || value < min || value > max;
  return (
    <label>
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step="1"
        aria-label={name}
        disabled={disabled}
        aria-invalid={invalid}
        value={Number.isFinite(value) ? value : ""}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
    </label>
  );
}

function WindowInputs({
  label,
  value: w,
  shift,
  change,
}: {
  label: string;
  value: BreakWindow;
  shift: Shift;
  change: (w: BreakWindow) => void;
}) {
  const valid =
    [w.earliest, w.latest, w.duration].every(Number.isInteger) &&
    w.earliest >= 0 &&
    w.latest >= w.earliest &&
    w.duration > 0 &&
    w.latest + w.duration <= shiftMinutes;
  return (
    <fieldset>
      <legend>
        {label} break
        {valid && (
          <span>
            {" "}
            · {shiftName[shift]} start {clock(shift, w.earliest)}–
            {clock(shift, w.latest)}
          </span>
        )}
      </legend>
      <div className="sbt-break-fields">
        <Minutes
          label="Earliest"
          name={label + " earliest start"}
          value={w.earliest}
          onChange={(earliest) => change({ ...w, earliest })}
        />
        <Minutes
          label="Latest"
          name={label + " latest start"}
          value={w.latest}
          onChange={(latest) => change({ ...w, latest })}
        />
        <Minutes
          label="Duration"
          name={label + " duration"}
          min={1}
          value={w.duration}
          onChange={(duration) => change({ ...w, duration })}
        />
      </div>
    </fieldset>
  );
}

export function BreakEditor({
  proposal = false,
  initial,
  shift,
  save,
  close,
}: {
  proposal?: boolean;
  initial: ShiftPolicy;
  shift: Shift;
  save: (policy: ShiftPolicy) => void;
  close: () => void;
}) {
  const [policy, update] = useState(initial);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const set = (change: Partial<ShiftPolicy>) =>
    update({ ...policy, ...change });
  const toggle = (
    label: string,
    key: "enabled" | "autonomousMixing" | "interruptSetup" | "relief",
  ) => (
    <label className="sbt-break-toggle">
      <input
        type="checkbox"
        checked={policy[key]}
        onChange={(event) => set({ [key]: event.target.checked })}
      />
      {label}
    </label>
  );
  const valid: boolean = validShiftPolicy(policy);
  return (
    <dialog
      ref={dialog}
      className="sbt-break-editor"
      aria-labelledby="break-editor-title"
      onCancel={close}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) save(policy);
        }}
      >
        <div className="sbt-row">
          <h3 id="break-editor-title">
            {proposal && "Proposal · "}Breaks and relief
          </h3>
          <button type="button" aria-label="Close" onClick={close}>
            <X size={18} />
          </button>
        </div>
        {toggle("Apply to all shifts in this model", "enabled")}
        <StorageHelp label="Strategy">
          {breakHints[policy.mode]} Only random timing uses the seed. When model
          breaks are off, choose a strategy in the plan to try these saved
          rules.
        </StorageHelp>
        <div className="sbt-break-fields">
          <label>
            Default strategy
            <select
              value={policy.mode}
              onChange={(event) =>
                set({ mode: event.target.value as BreakMode })
              }
            >
              {modes}
            </select>
          </label>
          <Minutes
            label="Random seed"
            value={policy.seed}
            min={1}
            max={maxBreakSeed}
            onChange={(seed) => set({ seed })}
          />
        </div>
        <StorageHelp label="Breaks · minutes from shift start">
          Enter whole minutes for both breaks. Earliest and latest are start
          times. Each break must finish by minute {shiftMinutes}. Clock times
          reflect the selected shift.
        </StorageHelp>
        <WindowInputs
          label="Regular"
          value={policy.regular}
          shift={shift}
          change={(regular) => set({ regular })}
        />
        <WindowInputs
          label="Flexible"
          value={policy.flexible}
          shift={shift}
          change={(flexible) => set({ flexible })}
        />
        <StorageHelp label="Coverage and handovers">
          Handover reserves the incoming operator for a briefing, including at
          shift changes. Unattended mixing applies to the mixer’s Production
          phase unless a recipe phase overrides it.
        </StorageHelp>
        <div className="sbt-break-fields">
          <Minutes
            label="Walk between stations (min)"
            value={policy.walkMinutes}
            onChange={(walkMinutes) => set({ walkMinutes })}
          />
          <Minutes
            label="Handover (min)"
            value={policy.handoverMinutes}
            onChange={(handoverMinutes) => set({ handoverMinutes })}
          />
        </div>
        {toggle("Allow qualified relief during a shift", "relief")}
        {toggle("Allow setup and cleaning to pause", "interruptSetup")}
        {toggle("Allow unattended mixing by default", "autonomousMixing")}
        <div className="sbt-break-actions">
          {!valid && (
            <p role="alert">
              {policy.regular.latest + policy.regular.duration >
              policy.flexible.earliest
                ? "The regular break must finish before the flexible window starts."
                : !Number.isInteger(policy.seed) ||
                    policy.seed < 1 ||
                    policy.seed > maxBreakSeed
                  ? "Use a whole seed from 1 to 2,147,483,647."
                  : "Use whole minutes from 0 to 480. Check start order, positive durations and shift end."}
            </p>
          )}
          <div className="sbt-row">
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button type="submit" className="sbt-primary" disabled={!valid}>
              {proposal ? "Update proposal" : "Save rules"}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

export function ShiftSettings({
  site,
  onChange,
  planCopy,
  planMode,
  shift,
}: {
  site: Site;
  onChange: (site: Site) => void;
  planCopy: boolean;
  planMode?: BreakMode;
  shift: Shift;
}) {
  const [editing, edit] = useState(false);
  const policy = site.shiftPolicy ?? defaultShiftPolicy();
  return (
    <div className="sbt-breaks">
      <button type="button" onClick={() => edit(true)}>
        <Coffee size={16} /> Breaks and relief
      </button>
      <span>
        {policy.enabled ? breakLabels[policy.mode] : "Off"} ·{" "}
        {durations(policy)} per shift
        {planCopy
          ? " · Plan uses a separate model"
          : planMode && " · Plan override · " + breakLabels[planMode]}
      </span>
      {editing && (
        <BreakEditor
          initial={policy}
          shift={shift}
          close={() => edit(false)}
          save={(shiftPolicy) => {
            onChange({ ...site, shiftPolicy });
            edit(false);
          }}
        />
      )}
    </div>
  );
}
