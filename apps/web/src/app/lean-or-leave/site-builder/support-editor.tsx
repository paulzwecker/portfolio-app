import { useState } from "react";
import {
  ArrowRight,
  Flame,
  FlaskConical,
  RefreshCw,
  Spool,
  Truck,
} from "lucide-react";
import { Field } from "./fields";
import type { Site } from "./model";
import type { WeekOptions } from "./week-model";
import { reworkPaths } from "./support-rework";
import {
  mixerInputIds,
  supportSettings,
  type SupportSettings,
} from "./support";
import "./support.css";

const processes = [
  ["intake", "Receiving", FlaskConical],
  ["oven", "Preheating", Flame],
  ["creel", "Creeling", Spool],
  ["supply", "Supply", Truck],
  ["rework", "Rework", RefreshCw],
] as const;
type Process = (typeof processes)[number][0];
export type FleetView = {
  options?: WeekOptions;
  snapshot?: Site;
  open?: () => void;
};

function Switch({
  label,
  value,
  set,
}: {
  label: string;
  value: boolean;
  set: (v: boolean) => void;
}) {
  return (
    <label className="sbu-switch">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => set(e.target.checked)}
      />
      {label}
    </label>
  );
}

export function SupportEditor({
  site,
  fleet,
  onChange,
}: {
  site: Site;
  fleet: FleetView;
  onChange: (site: Site) => void;
}) {
  const [tab, select] = useState<Process>("oven");
  const s = supportSettings(site);
  const active = fleet.snapshot ? supportSettings(fleet.snapshot) : s;
  const shared = fleet.options?.dynamicLogistics ? fleet.options : undefined;
  const section = s[tab];
  const set = (next: SupportSettings) => onChange({ ...site, support: next });
  function change<K extends Process>(
    kind: K,
    patch: Partial<SupportSettings[K]>,
  ) {
    set({ ...s, [kind]: { ...s[kind], ...patch } });
  }
  function number<K extends Process>(
    kind: K,
    key: keyof SupportSettings[K] & string,
    label: string,
    min = 0,
    max = 10080,
    unit = "min",
  ) {
    return (
      <Field
        key={kind + key}
        label={label}
        value={Number(s[kind][key])}
        integer
        min={min}
        max={max}
        unit={unit}
        save={(v) => change(kind, { [key]: v } as Partial<SupportSettings[K]>)}
      />
    );
  }
  const inputIds = mixerInputIds(site);
  const materials = site.materials ?? [];
  const incoming = materials.filter(
    (m) =>
      inputIds.has(m.id) &&
      m.inspection &&
      m.inspection.trigger !== "production",
  );
  const hot = materials.filter((m) => inputIds.has(m.id) && m.warm > 0);
  const spools = materials.filter((m) => m.spoolLengthM);
  const rewind = [
    ...new Set(reworkPaths(site, s.rework.source).map((p) => p.machine)),
  ];
  const chain: Record<Process, string[]> = {
    intake: [
      "Delivery lot",
      "Sample",
      "Transport and notification",
      "Measurement",
      "Release",
    ],
    oven: ["Released material", "Load", "Preheating", "Unload", "Mixer"],
    creel: ["Fibre store", "Load creel", "Stage material", "Tape Line"],
    supply: shared
      ? ["Request", "Approach if needed", "Load", "Deliver", "Unload"]
      : ["Request", "Load", "Deliver", "Return"],
    rework: [
      "Order",
      "Stage material",
      "Thaw if needed",
      "Rewind",
      "Lab",
      "Put away",
    ],
  };
  return (
    <section className="sbu" aria-label="Plant services">
      <div className="sbu-inner">
        <header>
          <div>
            <h2>Plant services</h2>
            <p>
              Set up shared teams and resources once for all products. The
              production week uses these rules whenever an order needs a
              service.
            </p>
          </div>
          <Switch
            label="Include in production week"
            value={s.enabled}
            set={(enabled) => set({ ...s, enabled })}
          />
        </header>
        <div className="sbu-grid">
          <nav aria-label="Choose workflow">
            {processes.map(([key, label, Icon]) => (
              <button
                key={key}
                aria-pressed={tab === key}
                onClick={() => select(key)}
              >
                <Icon size={17} />
                {label}
              </button>
            ))}
          </nav>
          <article key={tab}>
            <div className="sbu-title">
              <h3>{processes.find(([k]) => k === tab)![1]}</h3>
              {tab !== "supply" && "enabled" in section && (
                <Switch
                  label="Workflow active"
                  value={section.enabled}
                  set={(enabled) => change(tab, { enabled })}
                />
              )}
            </div>
            {fleet.snapshot && (
              <p className="sbu-off">
                Plan uses a separate model. Changes here apply to the plant.
              </p>
            )}
            {(!s.enabled || ("enabled" in section && !section.enabled)) && (
              <p className="sbu-off">This workflow is off in the plant.</p>
            )}
            <ol className="sbu-chain">
              {chain[tab].map((item, i) => (
                <li key={item}>
                  {i > 0 && <ArrowRight size={14} aria-hidden />}
                  <span>{item}</span>
                </li>
              ))}
            </ol>
            {tab === "intake" && (
              <>
                <p>
                  Each mixer raw material follows its test plan under Materials.
                  Test once per order or per delivery lot shared across batches.
                  Release requires both the sample and the notification.
                  Incoming inspection has its own testing stations and staff.
                </p>
                <div className="sbu-fields">
                  {number(
                    "intake",
                    "batchesPerLot",
                    "Batches per delivery lot",
                    1,
                    100,
                    "",
                  )}
                  {number(
                    "intake",
                    "samplers",
                    "People collecting incoming samples",
                    1,
                    100,
                    "",
                  )}
                  {number(
                    "intake",
                    "labSlots",
                    "Incoming inspection stations",
                    1,
                    100,
                    "",
                  )}
                  {number("intake", "transport", "Incoming sample transport")}
                  {number(
                    "intake",
                    "notice",
                    "Notify the incoming inspection lab",
                  )}
                  {number("intake", "scheduling", "Schedule incoming sample")}
                  {number("intake", "feedback", "Feedback to warehouse")}
                </div>
                <h4>Raw material test plans</h4>
                {incoming.length ? (
                  incoming.map((m) => (
                    <p key={m.id}>
                      {m.name} ·{" "}
                      {m.inspection!.frequency === "order"
                        ? "Per order"
                        : "Per delivery lot"}{" "}
                      · {m.inspection!.people} people · {m.inspection!.sampling}{" "}
                      min collection · {m.inspection!.measurement} min testing
                    </p>
                  ))
                ) : (
                  <p>No raw material in the mixing recipe has a test plan.</p>
                )}
              </>
            )}
            {tab === "oven" && (
              <>
                <p>
                  The warehouse starts before the scheduled release of the
                  mixing order. Each ingredient that needs preheating takes up
                  one oven slot per batch. The oven crew only loads and unloads.
                </p>
                <div className="sbu-fields">
                  {number("oven", "lead", "Lead time before mixing order")}
                  {number("oven", "slots", "Oven slots", 1, 100, "")}
                  {number("oven", "operators", "Oven crew size", 1, 100, "")}
                  {number("oven", "load", "Loading per slot")}
                  {number("oven", "unload", "Unloading per slot")}
                </div>
                <h4>Heating time from the material master</h4>
                {hot.length ? (
                  hot.map((m) => (
                    <p key={m.id}>
                      {m.name} · {m.warm} h
                    </p>
                  ))
                ) : (
                  <p>
                    No heating time is set for the raw materials in the mixing
                    recipe.
                  </p>
                )}
                <p>
                  Lead time includes incoming inspection and staging. If the
                  planning period starts on Monday morning, preparation can
                  begin the day before.
                </p>
              </>
            )}
            {tab === "creel" && (
              <>
                <p>
                  A dedicated crew loads creels while production runs. For each
                  fibre and tape line, one load covers the run length in the
                  material master. Changing fibre requires a freshly loaded
                  creel.
                </p>
                <div className="sbu-fields">
                  {number("creel", "lead", "Lead time before tape order")}
                  {number("creel", "slots", "Loading stations", 1, 100, "")}
                  {number("creel", "operators", "Creel crew size", 1, 100, "")}
                  {number("creel", "minutes", "Loading per creel", 1)}
                </div>
                <h4>Run lengths from the material master</h4>
                {spools.map((m) => (
                  <p key={m.id}>
                    {m.name} · {m.spoolLengthM?.toLocaleString("en-GB")} m per{" "}
                    {m.container}
                  </p>
                ))}
                <p>
                  If the run length is missing, each reference run uses one
                  load. Each station requires one person.
                </p>
              </>
            )}
            {tab === "supply" && (
              <>
                <div className="sbu-fleet">
                  <div>
                    <strong>
                      Plan ·{" "}
                      {active.enabled
                        ? shared
                          ? "Shared fleet"
                          : "Dedicated staging"
                        : "Supply off"}
                    </strong>
                    {active.enabled && (
                      <p>
                        {shared
                          ? `Vehicles ${shared.vehicles} · Drivers ${shared.drivers ?? shared.vehicles} · Empty approach ${shared.returnMinutes} min`
                          : `Staging vehicles ${active.supply.vehicles} · Return ${active.supply.returnMinutes} min`}
                        {" · Delivery "}
                        {active.supply.travel} min
                      </p>
                    )}
                  </div>
                  {fleet.open && active.enabled && (
                    <button type="button" onClick={fleet.open}>
                      Open fleet settings <ArrowRight size={15} aria-hidden />
                    </button>
                  )}
                </div>
                <p>One delivery per mixing order or prepared creel.</p>
                <div className="sbu-fields">
                  {number("supply", "travel", "Delivery to machine")}
                </div>
                <fieldset className="sbu-fields" disabled={!!shared}>
                  <legend>
                    {shared
                      ? "Inactive in the shared fleet. Turn off Shared vehicles and drivers in Plan to use dedicated staging."
                      : "Dedicated vehicles stay busy until they return to the warehouse."}
                  </legend>
                  {number("supply", "vehicles", "Staging vehicles", 1, 100, "")}
                  {number("supply", "returnMinutes", "Return to warehouse")}
                </fieldset>
              </>
            )}
            {tab === "rework" && (
              <>
                <p>
                  Extra orders from roll stock compete for staff, lab capacity
                  and vehicles. They do not add to released production.
                </p>
                {s.enabled && s.rework.enabled && !s.rework.daily && (
                  <p className="sbu-off">
                    No stock rolls scheduled. Set a daily quantity to include
                    rework. Production defects do not create these orders.
                  </p>
                )}
                <div className="sbu-fields">
                  {number(
                    "rework",
                    "daily",
                    "Rolls to rework per day",
                    0,
                    24,
                    "",
                  )}
                  <label className="sbi-field">
                    Roll type
                    <select
                      value={s.rework.source}
                      onChange={(e) =>
                        change("rework", {
                          source: e.target
                            .value as SupportSettings["rework"]["source"],
                        })
                      }
                    >
                      <option value="both">Master rolls and slit tapes</option>
                      <option value="tape">Master rolls</option>
                      <option value="slitter">Slit Tapes</option>
                    </select>
                  </label>
                  <label className="sbi-field">
                    Preferred shift
                    <select
                      value={s.rework.firstShift}
                      onChange={(e) =>
                        change("rework", { firstShift: Number(e.target.value) })
                      }
                    >
                      {["Early", "Late", "Night"].map((label, i) => (
                        <option key={label} value={i}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {number("rework", "frozen", "Frozen share", 0, 100, "%")}
                  {number("rework", "order", "Create order")}
                  {number("rework", "inbound", "Transport to rewinder")}
                  {number(
                    "rework",
                    "processing",
                    "Rewind and remove defects",
                    1,
                    480,
                  )}
                  {number("rework", "outbound", "Return to storage")}
                </div>
                <h4>Approvals from the product route</h4>
                {rewind.length ? (
                  rewind.map((a) => (
                    <p key={a.id}>
                      {a.name} · {a.crew} People per booked shift
                    </p>
                  ))
                ) : (
                  <p>
                    Under Operations, approve a rewinder for the tape line or
                    slitter.
                  </p>
                )}
                <p>
                  The plan includes fixed daily demand. Each roll and its sample
                  collection must fit within the booked shift. The roll material
                  determines thawing and inspection times. The main process
                  determines sample notification and transport.
                </p>
                <p>
                  Multi-skilled staff can support other machines only outside
                  booked rewinding shifts. Orders stay open if a shift or
                  approval is missing.
                </p>
              </>
            )}
          </article>
        </div>
      </div>
    </section>
  );
}
