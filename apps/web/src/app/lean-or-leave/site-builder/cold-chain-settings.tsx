import { useMemo, useState } from "react";
import { Field, display } from "./fields";
import type { Site } from "./model";
import { WEEK, type WeekOptions } from "./week-model";
import { travelKey, travelLegs, type TravelLeg } from "./week-travel";

type Props = {
  site: Site;
  options: WeekOptions;
  onChange: (options: WeekOptions) => void;
};

// An empty input inherits the route's nominal time. Some legs serve several
// products with different defaults, so zero must remain an explicit value.
function TravelTime({
  leg,
  minutes,
  save,
}: {
  leg: TravelLeg;
  minutes?: number;
  save: (value?: number) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const input = draft ?? String(minutes ?? "");
  const invalid = !!input && (!/^\d+$/.test(input) || Number(input) > WEEK);
  const nominal = leg.variable
    ? "Varies by route"
    : display(leg.minutes) + " min";
  return (
    <>
      <label className="sbi-field">
        Travel time
        <span className="sbi-control">
          <input
            aria-label="Travel time"
            placeholder={leg.variable ? "By route" : display(leg.minutes)}
            inputMode="numeric"
            maxLength={12}
            value={input}
            aria-invalid={invalid}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setDraft(undefined);
              }
              if (e.key === "Enter" && !invalid) e.currentTarget.blur();
            }}
            onBlur={() => {
              const value = input ? Number(input) : undefined;
              if (!invalid && value !== minutes) save(value);
              setDraft(undefined);
            }}
          />
          <span>min</span>
        </span>
        {invalid && <span role="alert">Whole number from 0 to {WEEK}</span>}
      </label>
      <p>
        Default · {nominal}. A custom time applies to all products travelling in
        this direction.
      </p>
      {leg.gates && (
        <p>
          Suggested access · {leg.gates.map((g) => g.name).join(" → ")}. Travel
          time stays as configured.
        </p>
      )}
      {minutes !== undefined && (
        <button className="wsetting-clear" type="button" onClick={() => save()}>
          Use route time
        </button>
      )}
    </>
  );
}

function TransportSettings({ site, options, onChange }: Props) {
  const [choice, select] = useState("");
  const names = useMemo(
    () => new Map(site.assets.map((a) => [a.id, a.name])),
    [site],
  );
  const legs = useMemo(
    () => new Map(travelLegs(site).map((leg) => [travelKey(leg), leg])),
    [site],
  );
  const custom = new Map(options.travelTimes?.map((t) => [travelKey(t), t]));
  const label = ({ from, to }: TravelLeg) =>
    (names.get(from) ?? from) + " → " + (names.get(to) ?? to);
  const selected = legs.get(choice);
  function update(leg: TravelLeg, minutes?: number) {
    const next = new Map(custom);
    if (minutes === undefined) next.delete(travelKey(leg));
    else next.set(travelKey(leg), { from: leg.from, to: leg.to, minutes });
    onChange({
      ...options,
      travelTimes: next.size ? [...next.values()] : undefined,
    });
  }
  return (
    <>
      {[...custom]
        .filter(([key]) => !legs.has(key))
        .map(([key, leg]) => (
          <button
            type="button"
            key={key}
            className="wsetting-clear"
            onClick={() => update(leg)}
          >
            Remove missing leg · {label(leg)}
          </button>
        ))}
      {legs.size > 0 && (
        <label className="sbi-field">
          Transport leg
          <select
            aria-label="Transport leg"
            value={selected ? choice : ""}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">
              {custom.size
                ? `${custom.size} custom · Choose a leg`
                : "Use route times · Choose a leg"}
            </option>
            {[...legs].map(([key, leg]) => (
              <option key={key} value={key}>
                {label(leg)}
                {custom.has(key) ? ` · ${custom.get(key)!.minutes} min` : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {selected && (
        <TravelTime
          key={choice}
          leg={selected}
          minutes={custom.get(choice)?.minutes}
          save={(value) => update(selected, value)}
        />
      )}
    </>
  );
}

export function ColdChainSettings(props: Props) {
  const { options, onChange } = props;
  const set = (change: Partial<WeekOptions>) =>
    onChange({ ...options, ...change });
  return (
    <>
      <label className="wsetting-toggle">
        Follow machine availability
        <input
          type="checkbox"
          checked={!!options.followMachine}
          onChange={(e) => set({ followMachine: e.target.checked })}
        />
      </label>
      <p>
        {options.followMachine && !options.rollBuffers
          ? "Resin only. Turn on Freeze waiting rolls to include films and master rolls."
          : "Keep material frozen longer if the next machine falls behind. Booked starts stay fixed."}
      </p>
      {options.followMachine && (
        <>
          <Field
            label="Staging buffer"
            unit="min"
            integer
            min={0}
            max={WEEK}
            value={options.stagingBufferMinutes ?? 0}
            save={(stagingBufferMinutes) => set({ stagingBufferMinutes })}
          />
          <p>Allow this much time at the line before the expected start.</p>
        </>
      )}
      <label className="wsetting-toggle">
        Isolate expired rolls
        <input
          type="checkbox"
          checked={!!options.isolateExpiredRolls}
          onChange={(e) => set({ isolateExpiredRolls: e.target.checked })}
        />
      </label>
      <p>
        {options.isolateExpiredRolls
          ? "Isolate the affected film pair, master roll or bundle. Unaffected bundles can ship as a partial delivery. Partial deliveries do not count as OTIF. Expired resin or failed lab checks still stop the lot."
          : "The first expiry stops the whole lot."}
      </p>
      <TransportSettings {...props} />
    </>
  );
}
