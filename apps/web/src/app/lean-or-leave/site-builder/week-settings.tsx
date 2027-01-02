import { DistributionEditor } from "./distribution-editor";
import { planVariable, type PlanField } from "./plan-distributions";
import { useLayoutEffect, useMemo, useRef } from "react";
import {
  ArrowRight,
  FlaskConical,
  SlidersHorizontal,
  Snowflake,
  Truck,
} from "lucide-react";
import { Field, Group } from "./fields";
import { BreakStrategy } from "./shift-settings";
import { ColdChainSettings } from "./cold-chain-settings";
import { isMachine, type Site } from "./model";
import { WEEK, type WeekOptions } from "./week-model";
import {
  acceptsOutage,
  defaultDefectMinutes,
  defaultMaxQueueHours,
  defaultDispatchLeadMinutes,
  defaultPickupEarlyHours,
  defaultPickupHour,
  maxPickupEarlyHours,
  maxReceiptDelayHours,
  slitterDelay,
} from "./flow-settings";
import { Moment } from "./week-moment";
import { HANDLING_MINUTES } from "./week-logistics";
import { weekRoutes } from "./week-routes";
import { supportSettings } from "./support";
import { StorageHelp } from "./storage-help";
import {
  fleetSettings,
  effectiveDrivers,
  stationSettings,
  concurrentVehicles,
} from "./resource-capacity";
import {
  fleetLabel,
  resolveResources,
  resourceSources,
} from "./resource-sources";
import "./week-settings.css";

type Props = {
  onCompare?: () => void;
  frozen?: boolean;
  options: WeekOptions;
  onChange: (options: WeekOptions) => void;
  site: Site;
};

export function WeekSettings({
  options: o,
  onChange,
  site,
  onCompare,
  initialSetting,
  frozen,
}: Props & { initialSetting?: string }) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!initialSetting) return;
    const field = panel.current?.querySelector<HTMLInputElement>(
      initialSetting === "slitterStops"
        ? 'input[aria-label="Stops per master roll"]'
        : 'input[aria-label="Inbound delay"]',
    );
    const section = field?.closest("details");
    if (section) section.open = true;
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center" });
  }, [initialSetting]);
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
    <aside ref={panel} className="wsetting" aria-label="Experiment settings">
      <h3>
        <SlidersHorizontal size={17} />
        Experiment settings
      </h3>
      {onCompare && (
        <div className="wh-edit-return">
          <span>Changes apply as you edit.</span>
          <button onClick={onCompare}>
            View comparison <ArrowRight size={15} />
          </button>
        </div>
      )}
      <div className="wsetting-weekend">
        {toggle("Production 24/7", "production24")}
        {toggle("Lab 24/7", "lab24")}
        {toggle("Logistics 24/7", "logistics24")}
        <p>
          When 24/7 operation is off, this area pauses from Saturday at 22:00 to
          Sunday at 22:00. Mixers remain scheduled.
        </p>
      </div>
      <div className="wsetting-breaks">
        <BreakStrategy site={site} options={o} onChange={onChange} />
      </div>
      <Group label="Buffers, stops and pickup" icon={Snowflake}>
        <BufferSettings options={o} onChange={onChange} />
        <StopSettings site={site} options={o} onChange={onChange} />
      </Group>
      <Group label="Cold chain and transport" icon={Snowflake}>
        <ColdChainSettings site={site} options={o} onChange={onChange} />
      </Group>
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
        {frozen ? (
          <p>Locked fleet · {fleetLabel(o.vehicles, o.vehicleSlots)}</p>
        ) : (
          <VehicleSettings site={site} options={o} onChange={onChange} />
        )}
        <label className="sbi-field">
          Filling
          <select
            aria-label="Filling"
            value={o.packaging}
            onChange={(e) =>
              set({ packaging: e.target.value as WeekOptions["packaging"] })
            }
          >
            <option value="recipe">Use plant settings</option>
            <option value="drums">Drums on pallets</option>
            <option value="moulds">Moulds in crates</option>
          </select>
        </label>
        <p>
          {o.packaging === "recipe"
            ? "Uses the output material’s pack and containers per slot. Existing recipe overrides take precedence."
            : o.packaging === "drums"
              ? "Untimed lots use a maximum of 80 kg per drum and two drums per pallet."
              : "Untimed lots use a maximum of 250 kg of resin per crate."}{" "}
          Timed filling always uses the output pack selected in the recipe.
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
          {o.sampleStaff
            ? "Sampling reserves qualified operators and takes priority over changeovers. Crews can hand off samples at shift change."
            : "Sampling takes time without reserving shift staff."}
        </p>
        {frozen ? (
          <p>Locked test stations · {o.labSlots} per lab</p>
        ) : (
          <StationSettings site={site} options={o} onChange={onChange} />
        )}
        <p>
          Production tests share these stations. Set incoming capacity in
          Processes → Plant workflows → Receiving.
        </p>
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

// Planning and simulation edit the same study fields. Keep the extra controls
// collapsed while editing the Gantt or comparing storage at a point in time.
export function FlowSettings(
  props: Props & {
    expanded?: boolean;
    toggle?: (open: boolean) => void;
    fleetLink?: number;
  },
) {
  return (
    <div className="wsetting wsetting-plan">
      <Group
        label="Flow settings"
        icon={SlidersHorizontal}
        expanded={props.expanded}
        toggle={props.toggle}
      >
        <div className="wsetting-section">
          <strong>Buffers, slitter and pickup</strong>
          <BufferSettings {...props} />
        </div>
        <div className="wsetting-section">
          <strong>Warehouse transport</strong>
          <VehicleSettings {...props} />
        </div>
        <div className="wsetting-section">
          <strong>Machine availability</strong>
          <StopSettings {...props} />
          <strong>Cold chain and transport</strong>
          <ColdChainSettings {...props} />
        </div>
        <div className="wsetting-section">
          <strong>People on shift</strong>
          <BreakStrategy {...props} />
          {props.site.labDevices && <StationSettings {...props} />}
        </div>
      </Group>
    </div>
  );
}

function StationSettings({ site, options, onChange }: Props) {
  const { stations: capacity, stationProblem } = resourceSources(site, options);
  const slots = capacity?.slots;
  return (
    <>
      {(!options.plantStations || slots) && (
        <Field
          label="Test stations per lab"
          integer
          min={1}
          max={200}
          value={options.labSlots}
          save={(labSlots) => onChange(stationSettings(options, labSlots))}
        />
      )}
      {capacity && (
        <div className="wsetting-resource" data-blocked={!slots}>
          <StorageHelp
            label={`${capacity.available} of ${capacity.total} lab ${capacity.total === 1 ? "device" : "devices"} available`}
          >
            Each available device assigned to a lab counts as one test station.
            The lab’s capacity on the map still applies. One limit covers all
            labs.
          </StorageHelp>
          {capacity.unassigned > 0 && (
            <p>{capacity.unassigned} unassigned · excluded</p>
          )}
          {!slots ? (
            <p className="wsetting-caution">
              {stationProblem}{" "}
              {options.plantStations ? "Run blocked." : "Using the plan value."}
              {options.plantStations && (
                <button
                  className="wsetting-clear"
                  onClick={() =>
                    onChange(stationSettings(options, options.labSlots))
                  }
                >
                  Use plan limit · {options.labSlots}
                </button>
              )}
            </p>
          ) : !options.plantStations ? (
            <button
              type="button"
              className="wsetting-clear"
              onClick={() =>
                onChange(
                  resolveResources(site, { ...options, plantStations: true }),
                )
              }
            >
              Use {slots} {slots === 1 ? "station" : "stations"} per lab
            </button>
          ) : (
            <p>Linked to People · Edit the limit to use a plan value.</p>
          )}
        </div>
      )}
    </>
  );
}

function VehicleSettings({
  site,
  options: o,
  onChange,
  fleetLink,
}: Props & { fleetLink?: number }) {
  const set = (change: Partial<WeekOptions>) => onChange({ ...o, ...change });
  const services = supportSettings(site);
  const { fleet, fleetProblem } = resourceSources(site, o);
  const slots = fleet?.slots;
  const shared = useRef<HTMLInputElement>(null);
  const focused = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (fleetLink === undefined || focused.current === fleetLink) return;
    focused.current = fleetLink;
    shared.current?.focus({ preventScroll: true });
    shared.current?.scrollIntoView({ block: "center" });
  }, [fleetLink]);
  return (
    <>
      <Field
        label="Inbound delay"
        integer
        unit="h"
        min={0}
        max={maxReceiptDelayHours}
        value={o.receiptDelayHours ?? 0}
        save={(receiptDelayHours) => set({ receiptDelayHours })}
      />
      <PlanDistribution
        field="receiptDelayHours"
        options={o}
        onChange={onChange}
      />
      <p>
        Delays purchased materials after their planned receipt. Only shortages
        need a delivery. Opening stock is available immediately.
      </p>
      <label className="wsetting-toggle" data-process-fields="dynamicMaterials">
        Reallocate released materials
        <input
          type="checkbox"
          checked={!!o.dynamicMaterials}
          onChange={(e) => set({ dynamicMaterials: e.target.checked })}
        />
      </label>
      <p>
        Across the plan, later batches can use inputs freed by film reuse. Only
        open purchases can shrink. Confirmed orders stay fixed.
      </p>
      <label className="wsetting-toggle">
        Shared vehicles and drivers
        <input
          ref={shared}
          type="checkbox"
          checked={!!o.dynamicLogistics}
          onChange={(e) =>
            set({
              dynamicLogistics: e.target.checked,
              drivers: effectiveDrivers(o),
            })
          }
        />
      </label>
      {services.enabled && (
        <p>
          {o.dynamicLogistics
            ? "Mixer and creel deliveries use this fleet. Dedicated staging vehicles and warehouse returns are inactive."
            : `Mixer and creel deliveries use separate vehicles from Processes → Plant workflows → Supply (${services.supply.vehicles}).`}
        </p>
      )}
      {(!o.plantFleet || slots) && (
        <div className="sbi-pair">
          <Field
            label="Vehicles"
            integer
            min={1}
            max={200}
            value={o.vehicles}
            save={(vehicles) => onChange(fleetSettings(o, vehicles))}
          />
          <Field
            label="Slots per vehicle"
            integer
            min={1}
            max={200}
            value={o.vehicleSlots}
            save={(vehicleSlots) =>
              onChange(fleetSettings(o, o.vehicles, vehicleSlots))
            }
          />
        </div>
      )}
      {fleet && (
        <div className="wsetting-resource" data-blocked={!slots}>
          <StorageHelp
            label={`${fleet.available} of ${fleet.total} ${fleet.total === 1 ? "vehicle" : "vehicles"} available`}
          >
            Follow the vehicle count and slots in People. Drivers, trip times
            and cold chain settings stay unchanged.
          </StorageHelp>
          {slots ? (
            <>
              <p>
                {slots} {slots === 1 ? "slot" : "slots"} per vehicle
                {fleet.mixed && " · smallest available capacity"}
              </p>
              {o.plantFleet ? (
                <p>Linked to People · Edit either value to use plan values.</p>
              ) : (
                <button
                  type="button"
                  className="wsetting-clear"
                  onClick={() =>
                    onChange(resolveResources(site, { ...o, plantFleet: true }))
                  }
                >
                  Use available fleet
                </button>
              )}
            </>
          ) : (
            <p className="wsetting-caution">
              {fleetProblem}{" "}
              {o.plantFleet ? "Run blocked." : "Using plan values."}
              {o.plantFleet && (
                <button
                  className="wsetting-clear"
                  onClick={() => onChange(fleetSettings(o, o.vehicles))}
                >
                  Use plan fleet · {fleetLabel(o.vehicles, o.vehicleSlots)}
                </button>
              )}
            </p>
          )}
        </div>
      )}
      <Field
        label={o.dynamicLogistics ? "Empty approach" : "Return trip"}
        integer
        unit="min"
        min={0}
        max={1_000_000}
        value={o.returnMinutes}
        save={(returnMinutes) => set({ returnMinutes })}
      />

      {o.dynamicLogistics && (
        <>
          <Field
            label="Drivers"
            integer
            min={1}
            max={200}
            value={effectiveDrivers(o)}
            save={(drivers) => set({ drivers })}
          />
          {(!o.plantFleet || slots) && (
            <p>
              Each trip needs one vehicle and one driver. Up to{" "}
              {concurrentVehicles(o)} can run at once. Empty travel applies
              between different locations. Loading and unloading take{" "}
              {HANDLING_MINUTES} minutes each.
            </p>
          )}
          <label className="wsetting-toggle">
            Combine compatible rolls
            <input
              type="checkbox"
              checked={!!o.combineRolls}
              onChange={(e) => set({ combineRolls: e.target.checked })}
            />
          </label>
          <p>
            Share a trip when rolls from one lot are ready for the same route.
            Vehicles leave without waiting for more rolls.
          </p>
          <label className="wsetting-toggle">
            Earliest outtime first
            <input
              type="checkbox"
              checked={!!o.prioritizeOuttime}
              onChange={(e) => set({ prioritizeOuttime: e.target.checked })}
            />
          </label>
          {o.prioritizeOuttime && (
            <>
              <Field
                label="Priority window"
                integer
                unit="h"
                min={1}
                max={168}
                value={o.maxQueueHours ?? defaultMaxQueueHours}
                save={(maxQueueHours) => set({ maxQueueHours })}
              />
              <p>
                Sort by expiry or the end of the window from each request,
                whichever comes first. This gives older requests priority too.
                Actual waits can be longer.
              </p>
            </>
          )}
          <label className="wsetting-toggle">
            Keep loads cold during shutdown
            <input
              type="checkbox"
              disabled={o.logistics24}
              checked={!!o.protectColdPickup}
              onChange={(e) => set({ protectColdPickup: e.target.checked })}
            />
          </label>
          <p>
            {o.logistics24
              ? "Inactive while Logistics 24/7 is on. The saved setting applies again when shutdowns resume."
              : "Leave frozen loads in storage if the trip cannot finish before logistics closes. This can delay the next step."}
          </p>
        </>
      )}
    </>
  );
}

function BufferSettings({ options: o, onChange }: Omit<Props, "site">) {
  const set = (change: Partial<WeekOptions>) => onChange({ ...o, ...change });
  return (
    <>
      <label className="wsetting-toggle">
        Freeze waiting rolls
        <input
          type="checkbox"
          checked={!!o.rollBuffers}
          onChange={(e) => set({ rollBuffers: e.target.checked })}
        />
      </label>
      <p>
        Reserve one freezer slot per film or master roll when the next line has
        a later start.
      </p>
      <Field
        label="Stops per master roll"
        integer
        min={0}
        max={30}
        value={o.slitterStops ?? 0}
        save={(slitterStops) => set({ slitterStops })}
      />
      <PlanDistribution field="slitterStops" options={o} onChange={onChange} />
      {o.slitterStops || o.uncertainty?.slitterStops ? (
        <>
          <Field
            label="Defect cut duration"
            unit="min"
            integer
            min={1}
            max={1440}
            value={o.defectMinutes ?? defaultDefectMinutes}
            save={(defectMinutes) => set({ defectMinutes })}
          />
          <p>
            Cuts add {slitterDelay(o)} min per master roll, spread evenly across
            production.
          </p>
        </>
      ) : (
        <p>Set a stop count to include defect cuts during slitting.</p>
      )}
      <Field
        label="Pickup interval"
        unit="h"
        integer
        min={0}
        max={168}
        value={o.pickupHours ?? 0}
        save={(pickupHours) => set({ pickupHours })}
      />
      {o.pickupHours ? (
        <>
          <label className="sbi-field">
            Monday pickup time
            <select
              aria-label="Monday pickup time"
              value={o.pickupHour ?? defaultPickupHour}
              onChange={(e) => set({ pickupHour: Number(e.target.value) })}
            >
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>
                  {String(hour).padStart(2, "0")}:00
                </option>
              ))}
            </select>
          </label>
          <Field
            label="Maximum early pickup"
            unit="h"
            integer
            min={0}
            max={maxPickupEarlyHours}
            value={o.pickupEarlyHours ?? defaultPickupEarlyHours}
            save={(pickupEarlyHours) => set({ pickupEarlyHours })}
          />
          <p>
            Trucks follow the interval from Monday and skip closed slots.
            {o.pickupEarlyHours === 0
              ? " Pickup is allowed from the due time."
              : " The early window is measured back from the customer deadline."}
          </p>
          {o.dynamicLogistics && (
            <>
              <label className="wsetting-toggle">
                Rebook missed pickups
                <input
                  type="checkbox"
                  checked={!!o.reschedulePickup}
                  onChange={(e) => set({ reschedulePickup: e.target.checked })}
                />
              </label>
              {o.reschedulePickup && (
                <>
                  <Field
                    label="Dispatch buffer"
                    integer
                    unit="min"
                    min={0}
                    max={10080}
                    value={o.dispatchLeadMinutes ?? defaultDispatchLeadMinutes}
                    save={(dispatchLeadMinutes) => set({ dispatchLeadMinutes })}
                  />
                  <p>
                    Request a vehicle this much earlier. If no vehicle can start
                    in time, keep a fully frozen lot cold for the next pickup. A
                    transfer already underway continues.
                  </p>
                </>
              )}
            </>
          )}
        </>
      ) : (
        <p>
          {o.dynamicLogistics
            ? "No scheduled pickup. The trip to shipping still takes time."
            : "Zero means immediate handover. Set an interval to plan pickups."}
        </p>
      )}
    </>
  );
}

function StopSettings({ site, options: o, onChange }: Props) {
  const set = (change: Partial<WeekOptions>) => onChange({ ...o, ...change });
  const machines = site.assets.filter(acceptsOutage);
  return (
    <div
      style={{ display: "contents" }}
      data-process-fields={JSON.stringify([
        "outage",
        o.outageAsset,
        o.outageStart,
        o.outageMinutes,
      ])}
    >
      <label className="sbi-field">
        Technical stop
        <select
          aria-label="Technical stop"
          value={o.outageAsset ?? ""}
          onChange={(e) => {
            const outageAsset = e.target.value || undefined;
            set({
              outageAsset,
              outageStart: outageAsset ? (o.outageStart ?? 0) : undefined,
              outageMinutes: outageAsset ? (o.outageMinutes ?? 480) : undefined,
            });
          }}
        >
          <option value="">No outage</option>
          {o.outageAsset && !machines.some((a) => a.id === o.outageAsset) && (
            <option value={o.outageAsset} disabled>
              Missing machine
            </option>
          )}
          {machines.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      {o.outageAsset ? (
        <>
          <Moment
            name="Stop start"
            value={o.outageStart!}
            min={0}
            max={52 * WEEK - 1}
            save={(outageStart) => set({ outageStart })}
          />
          <Field
            label="Stop duration"
            unit="min"
            integer
            min={1}
            max={52 * WEEK}
            value={o.outageMinutes!}
            save={(outageMinutes) => set({ outageMinutes })}
          />
          <p>
            One interruption pauses setup and production on this machine. Extend
            the planning horizon to see later weeks.
          </p>
        </>
      ) : (
        <p>
          Choose a machine to test how long the next line can keep running on
          the available stock.
        </p>
      )}
    </div>
  );
}

function PlanDistribution({
  field,
  options,
  onChange,
}: Omit<Props, "site"> & { field: PlanField }) {
  const { label, value, domain, nominal, unit, rate } = planVariable(
    field,
    options,
  );
  return (
    <DistributionEditor
      {...{ label, value, domain, nominal, unit, rate }}
      compact
      onChange={(d) => {
        const uncertainty = { ...options.uncertainty };
        if (d) uncertainty[field] = d;
        else delete uncertainty[field];
        const next = { ...options };
        if (Object.keys(uncertainty).length) next.uncertainty = uncertainty;
        else delete next.uncertainty;
        onChange(next);
      }}
    />
  );
}
