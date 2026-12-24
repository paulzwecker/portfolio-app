import { useMemo } from "react";
import {
  FlaskConical,
  SlidersHorizontal,
  Snowflake,
  Truck,
} from "lucide-react";
import { Field, Group } from "./fields";
import { isMachine, type Site } from "./model";
import type { WeekOptions } from "./week-model";
import { weekRoutes } from "./week-routes";
import "./week-settings.css";

type Props = {
  options: WeekOptions;
  onChange: (options: WeekOptions) => void;
  site: Site;
};

export function WeekSettings({ options: o, onChange, site }: Props) {
  const { routes, sales } = useMemo(() => weekRoutes(site), [site]);
  const first = routes[0]?.upper;
  const freezer = first?.freezer ?? sales[0]?.upper.freezer;
  const storageOverride =
    o.freezerSlots !== undefined ||
    o.thawSlots !== undefined ||
    o.freezerOpening !== undefined;
  const set = (change: Partial<WeekOptions>) => onChange({ ...o, ...change });
  function toggle(
    label: string,
    key: "production24" | "lab24" | "logistics24" | "bypass" | "sampleStaff",
  ) {
    return (
      <label className="wsetting-toggle">
        {label}
        <input
          type="checkbox"
          checked={!!o[key]}
          onChange={(e) => set({ [key]: e.target.checked })}
        />
      </label>
    );
  }
  return (
    <aside className="wsetting" aria-label="Experiment settings">
      <h3>
        <SlidersHorizontal size={17} />
        Experiment settings
      </h3>
      <div className="wsetting-weekend">
        {toggle("Production 24/7", "production24")}
        {toggle("Lab 24/7", "lab24")}
        {toggle("Logistics 24/7", "logistics24")}
        <p>
          When 24/7 operation is off, this area pauses from Saturday at 22:00 to
          Sunday at 22:00. Mixers remain scheduled.
        </p>
      </div>
      <Group label="Equipment times" icon={SlidersHorizontal}>
        <label className="sbi-field">
          Reduce recipe time by 10%
          <select
            aria-label="Reduce recipe time by 10%"
            value={o.fasterAsset ?? ""}
            onChange={(e) => set({ fasterAsset: e.target.value || undefined })}
          >
            <option value="">No change</option>
            {site.assets.filter(isMachine).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <p>
          Only the selected machine changes. The changeover matrix and other
          equipment stay the same.
        </p>
      </Group>
      <Group label="Logistics and packaging" icon={Truck}>
        <div className="sbi-pair">
          <Field
            label="Vehicles"
            integer
            min={1}
            max={200}
            value={o.vehicles}
            save={(vehicles) => set({ vehicles })}
          />
          <Field
            label="Slots per vehicle"
            integer
            min={1}
            max={200}
            value={o.vehicleSlots}
            save={(vehicleSlots) => set({ vehicleSlots })}
          />
        </div>
        <Field
          label="Return trip"
          integer
          unit="min"
          min={0}
          max={1_000_000}
          value={o.returnMinutes}
          save={(returnMinutes) => set({ returnMinutes })}
        />
        <label className="sbi-field">
          Filling
          <select
            aria-label="Filling"
            value={o.packaging}
            onChange={(e) =>
              set({ packaging: e.target.value as WeekOptions["packaging"] })
            }
          >
            <option value="recipe">Use mixing recipe</option>
            <option value="drums">Drums on pallets</option>
            <option value="moulds">Moulds in crates</option>
          </select>
        </label>
        <p>
          {o.packaging === "recipe"
            ? "If the recipe does not specify packaging, the material’s container size applies."
            : o.packaging === "drums"
              ? "All lots use a maximum of 80 kg per drum and two drums per pallet."
              : "All lots use a maximum of 250 kg of resin per crate."}
        </p>
      </Group>
      <Group label="Storage areas" icon={Snowflake}>
        {freezer && (
          <>
            <div className="sbi-pair">
              <Field
                label="Freezer slots"
                integer
                min={1}
                max={1_000_000}
                value={o.freezerSlots ?? freezer.capacity}
                save={(freezerSlots) => set({ freezerSlots })}
              />
              {first && (
                <Field
                  label="Thawing slots"
                  integer
                  min={1}
                  max={1_000_000}
                  value={o.thawSlots ?? first.thaw.capacity}
                  save={(thawSlots) => set({ thawSlots })}
                />
              )}
            </div>
            <p>
              Plant values for the first route · {freezer.name}{" "}
              {freezer.capacity}
              {first && ` and ${first.thaw.name} ${first.thaw.capacity}`} slots.
              {sales.length > 0
                ? " Direct sales use shipping slots on the plant map and require no thawing slots."
                : " Capacity changes apply to all routes."}
            </p>
            <Field
              label="Occupied freezer slots at start"
              integer
              min={0}
              max={1_000_000}
              value={o.freezerOpening ?? 0}
              save={(freezerOpening) => set({ freezerOpening })}
            />
            <p>
              Opening stock reserves these additional slots in each freezer for
              the whole run. Restoring plant values clears this stock.
            </p>
            {storageOverride && (
              <button
                type="button"
                className="wsetting-clear"
                onClick={() =>
                  set({
                    freezerSlots: undefined,
                    thawSlots: undefined,
                    freezerOpening: undefined,
                  })
                }
              >
                Use slots from plant map
              </button>
            )}
          </>
        )}
        <Field
          label="Time in freezer"
          integer
          unit="min"
          min={0}
          max={1_000_000}
          value={o.coldMinutes}
          save={(coldMinutes) => set({ coldMinutes })}
        />
        {toggle("Prioritise lots that fit", "bypass")}
        <p>
          If the first lot needs more space than is available, this option lets
          smaller lots move ahead of it.
        </p>
      </Group>
      <Group label="Lab and people" icon={FlaskConical}>
        {toggle("Use shift staff for sampling", "sampleStaff")}
        <p>
          Sampling reserves qualified operators. If the line is also due for a
          changeover, the sample takes priority. The crew can hand the sample
          over at shift change.
        </p>
        <Field
          label="Test stations per lab"
          integer
          min={1}
          max={200}
          value={o.labSlots}
          save={(labSlots) => set({ labSlots })}
        />
        <p>Lab capacity limits how many tests can run at once.</p>
        <Field
          label="Test duration without a test plan"
          integer
          unit="min"
          min={0}
          max={1_000_000}
          value={o.labMinutes}
          save={(labMinutes) => set({ labMinutes })}
        />
        <Field
          label="extra staff per shift"
          integer
          min={0}
          max={30}
          value={o.crewBonus}
          save={(crewBonus) => set({ crewBonus })}
        />
        <p>
          Extra relief operators can work on any production machine in this
          experiment.
        </p>
      </Group>
    </aside>
  );
}
