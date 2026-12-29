import { testsAt } from "./inspection-triggers";
import { resourceSources } from "./resource-sources";
import { effectiveDrivers } from "./resource-capacity";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Link2,
  PanelRightOpen,
  PanelRightClose,
  Plus,
} from "lucide-react";
import { Field } from "./fields";
import { InventoryLinks } from "./inventory-inspector";
import { V7Canvas } from "./v7-editor-canvas";
import { projectGraph } from "./v7-editor-layout";
import {
  editPlantWorkflows,
  plantWorkflows,
  workflowGraph,
  workflowIds,
  type PlantWorkflow,
} from "./support-workflows";
import type { Site } from "./model";
import type { WeekOptions } from "./week-model";
import { reworkPaths } from "./support-rework";
import {
  mixerInputIds,
  supportSettings,
  type SupportSettings,
} from "./support";
import "./support.css";

export type FleetView = {
  options?: WeekOptions;
  frozen?: boolean;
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

export function PlantWorkflowCanvas({
  site,
  fleet,
  tab,
  open,
  onChange,
  addFlow,
}: {
  site: Site;
  fleet: FleetView;
  tab: PlantWorkflow;
  open: (tab?: PlantWorkflow) => void;
  onChange: (site: Site) => void;
  addFlow?: () => void;
}) {
  const [picked, pick] = useState("");
  const [details, inspect] = useState(true);
  const title = plantWorkflows[tab].name;
  const s = supportSettings(site);
  const active = fleet.snapshot ? supportSettings(fleet.snapshot) : s;
  const sources = fleet.options?.dynamicLogistics
    ? resourceSources(fleet.snapshot ?? site, fleet.options, fleet.frozen)
    : undefined;
  const shared = sources?.options;
  const fleetProblem = sources?.fleetLinked ? sources.fleetProblem : undefined;
  const section = s[tab];
  const set = (next: SupportSettings) =>
    onChange(editPlantWorkflows(site, next));
  const { graph, labels } = workflowGraph(tab, s, shared, !!fleetProblem);
  const selected = graph.blocks.find((block) => block.id === picked);
  const show = (...ids: string[]) => !selected || ids.includes(selected.id);
  function select(id: string) {
    pick(id);
    inspect(true);
  }
  function closeDetails() {
    inspect(false);
    pick("");
  }
  function change<K extends PlantWorkflow>(
    kind: K,
    patch: Partial<SupportSettings[K]>,
  ) {
    set({ ...s, [kind]: { ...s[kind], ...patch } });
  }
  function number<K extends PlantWorkflow>(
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
      inputIds.has(m.id) && m.inspection && testsAt(m.inspection, "receipt"),
  );
  const hot = materials.filter((m) => inputIds.has(m.id) && m.warm > 0);
  const spools = materials.filter((m) => m.spoolLengthM);
  const rewind = [
    ...new Set(reworkPaths(site, s.rework.source).map((p) => p.machine)),
  ];
  return (
    <section
      className="ve-editor ve-board sbu-workflow"
      aria-label="Plant workflow"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (details) closeDetails();
          else open();
        }
      }}
    >
      <div className="ve-top">
        <button
          type="button"
          className="ve-button"
          aria-label="Back to process"
          onClick={() => open()}
        >
          <ArrowLeft /> Back to process
        </button>
        <div className="ve-crumbs">
          <Link2 aria-hidden />
          <span>Plant workflows</span>
          <select
            aria-label="Plant workflow"
            value={tab}
            onChange={(e) => open(e.target.value as PlantWorkflow)}
          >
            {workflowIds.map((key) => (
              <option key={key} value={key}>
                {plantWorkflows[key].name}
              </option>
            ))}
          </select>
        </div>
        <div className="ve-controls">
          <button
            type="button"
            className="ve-button sb-panel-toggle"
            onClick={() => (details ? closeDetails() : select(""))}
            aria-expanded={details}
          >
            {details ? <PanelRightClose /> : <PanelRightOpen />}
            {details ? "Diagram" : "Settings"}
          </button>
        </div>
      </div>
      <div className="ve-work">
        <div className="ve-model">
          <div className="ve-count">
            <select
              aria-label="Workflow step"
              value={selected?.id ?? ""}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">All steps</option>
              {graph.blocks.map((block) => (
                <option key={block.id} value={block.id}>
                  {block.name}
                </option>
              ))}
            </select>
            <span>Shared by all products</span>
          </div>
          <V7Canvas
            graph={graph}
            view={projectGraph(graph)}
            labels={labels}
            selected={selected?.id}
            fitKey={tab}
            select={({ item }) => select(item.id)}
          />
        </div>
        {details && (
          <aside
            key={selected?.id}
            className="ve-inspector sbu"
            aria-label="Workflow properties"
          >
            <div className="ve-heading">
              <strong>
                <Link2 />
                {selected?.name ?? title}
              </strong>
              <button
                type="button"
                onClick={closeDetails}
                className="sb-panel-toggle"
                aria-label="Close workflow properties"
              >
                <PanelRightClose />
              </button>
            </div>
            {selected && (
              <button
                type="button"
                className="ve-link"
                onClick={() => select("")}
              >
                <ArrowLeft /> All {title} settings
              </button>
            )}
            {!selected && (
              <>
                <p>
                  These settings apply to the production week for all products.
                  Select a step to edit its rules.
                </p>
                <Switch
                  label="Enable the five standard workflows"
                  value={s.enabled}
                  set={(enabled) => set({ ...s, enabled })}
                />
                {"enabled" in section && (
                  <Switch
                    label={
                      tab === "intake"
                        ? "Standard receiving active"
                        : title + " active"
                    }
                    value={section.enabled}
                    set={(enabled) => change(tab, { enabled })}
                  />
                )}
              </>
            )}
            {fleet.snapshot && (
              <p className="sbu-off">
                Plan uses a separate model. Changes here apply to the plant.
              </p>
            )}
            {(!s.enabled || ("enabled" in section && !section.enabled)) && (
              <p className="sbu-off">This workflow is off in the plant.</p>
            )}
            {tab === "intake" && show("receipt") && (
              <>
                <div className="sbu-source">
                  <strong>Check each purchase on arrival</strong>
                  <p>
                    Use Material flow in the library to link a material and
                    location. Linked materials follow their receipt process
                    instead of the standard mixer check.
                  </p>
                  {addFlow && (
                    <button
                      type="button"
                      className="ve-button"
                      onClick={addFlow}
                    >
                      <Plus /> Add material flow to product
                    </button>
                  )}
                </div>
                <InventoryLinks site={site} onChange={onChange} />
              </>
            )}
            {selected?.id === "supply" && (
              <button
                type="button"
                className="ve-button"
                onClick={() => open("supply")}
              >
                Edit Supply <ArrowRight />
              </button>
            )}
            {tab === "intake" && (
              <>
                <p>
                  Standard mixer inputs follow the test plan in Materials. Test
                  once per order or per delivery lot shared across batches.
                  Release requires both the sample and the notification.
                  Incoming inspection has its own testing stations and staff.
                </p>
                <div className="sbu-fields">
                  {show("receipt") &&
                    number(
                      "intake",
                      "batchesPerLot",
                      "Batches per delivery lot",
                      1,
                      100,
                      "",
                    )}
                  {show("sample") &&
                    number(
                      "intake",
                      "samplers",
                      "People collecting incoming samples",
                      1,
                      100,
                      "",
                    )}
                  {show("test") &&
                    number(
                      "intake",
                      "labSlots",
                      "Incoming inspection stations",
                      1,
                      100,
                      "",
                    )}
                  {show("transport") &&
                    number("intake", "transport", "Incoming sample transport")}
                  {show("notice") &&
                    number(
                      "intake",
                      "notice",
                      "Notify the incoming inspection lab",
                    )}
                  {show("schedule") &&
                    number("intake", "scheduling", "Schedule incoming sample")}
                  {show("feedback") &&
                    number("intake", "feedback", "Feedback to warehouse")}
                </div>
                {show("test", "sample") && (
                  <>
                    <h4>Raw material test plans</h4>
                    {incoming.length ? (
                      incoming.map((m) => (
                        <p key={m.id}>
                          {m.name} ·{" "}
                          {m.inspection!.frequency === "order"
                            ? "Per order"
                            : "Per delivery lot"}{" "}
                          · {m.inspection!.people} people ·{" "}
                          {m.inspection!.sampling} min collection ·{" "}
                          {m.inspection!.measurement} min testing
                        </p>
                      ))
                    ) : (
                      <p>
                        No raw material in the mixing recipe has a test plan.
                      </p>
                    )}
                  </>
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
                  {show("request") &&
                    number("oven", "lead", "Lead time before mixing order")}
                  {show("heat") &&
                    number("oven", "slots", "Oven slots", 1, 100, "")}
                  {show("heat") &&
                    number("oven", "operators", "Oven crew size", 1, 100, "")}
                  {show("load") && number("oven", "load", "Loading per slot")}
                  {show("unload") &&
                    number("oven", "unload", "Unloading per slot")}
                </div>
                {show("heat") && (
                  <>
                    <h4>Heating time from the material master</h4>
                    {hot.length ? (
                      hot.map((m) => (
                        <p key={m.id}>
                          {m.name} · {m.warm} h
                        </p>
                      ))
                    ) : (
                      <p>
                        No heating time is set for the raw materials in the
                        mixing recipe.
                      </p>
                    )}
                  </>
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
                  {show("request") &&
                    number("creel", "lead", "Lead time before tape order")}
                  {show("prepare") &&
                    number("creel", "slots", "Loading stations", 1, 100, "")}
                  {show("prepare") &&
                    number("creel", "operators", "Creel crew size", 1, 100, "")}
                  {show("load") &&
                    number("creel", "minutes", "Loading per creel", 1)}
                </div>
                {show("load", "request") && (
                  <>
                    <h4>Run lengths from the material master</h4>
                    {spools.map((m) => (
                      <p key={m.id}>
                        {m.name} · {m.spoolLengthM?.toLocaleString("en-GB")} m
                        per {m.container}
                      </p>
                    ))}
                  </>
                )}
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
                        {fleetProblem ??
                          (shared
                            ? `Vehicles ${shared.vehicles} · Drivers ${effectiveDrivers(shared)} · Empty approach ${shared.returnMinutes} min`
                            : `Staging vehicles ${active.supply.vehicles} · Return ${active.supply.returnMinutes} min`)}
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
                  {show("deliver") &&
                    number("supply", "travel", "Delivery to machine")}
                </div>
                {show("fleet", "return") && (
                  <fieldset className="sbu-fields" disabled={!!shared}>
                    <legend>
                      {shared
                        ? "Inactive in the shared fleet. Turn off Shared vehicles and drivers in Plan to use dedicated staging."
                        : "Dedicated vehicles stay busy until they return to the warehouse."}
                    </legend>
                    {show("fleet") &&
                      number(
                        "supply",
                        "vehicles",
                        "Staging vehicles",
                        1,
                        100,
                        "",
                      )}
                    {show("return") &&
                      number("supply", "returnMinutes", "Return to warehouse")}
                  </fieldset>
                )}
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
                  {show("order") &&
                    number(
                      "rework",
                      "daily",
                      "Rolls to rework per day",
                      0,
                      24,
                      "",
                    )}
                  {show("order") && (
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
                        <option value="both">
                          Master rolls and slit tapes
                        </option>
                        <option value="tape">Master rolls</option>
                        <option value="slitter">Slit Tapes</option>
                      </select>
                    </label>
                  )}
                  {show("order", "rewind") && (
                    <label className="sbi-field">
                      Preferred shift
                      <select
                        value={s.rework.firstShift}
                        onChange={(e) =>
                          change("rework", {
                            firstShift: Number(e.target.value),
                          })
                        }
                      >
                        {["Early", "Late", "Night"].map((label, i) => (
                          <option key={label} value={i}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {show("thaw") &&
                    number("rework", "frozen", "Frozen share", 0, 100, "%")}
                  {show("order") && number("rework", "order", "Create order")}
                  {show("inbound") &&
                    number("rework", "inbound", "Transport to rewinder")}
                  {show("rewind") &&
                    number(
                      "rework",
                      "processing",
                      "Rewind and remove defects",
                      1,
                      480,
                    )}
                  {show("outbound") &&
                    number("rework", "outbound", "Return to storage")}
                </div>
                {show("rewind", "lab", "order") && (
                  <>
                    <h4>Approvals from the product route</h4>
                    {rewind.length ? (
                      rewind.map((a) => (
                        <p key={a.id}>
                          {a.name} · {a.crew} People per booked shift
                        </p>
                      ))
                    ) : (
                      <p>
                        Under Operations, approve a rewinder for the tape line
                        or slitter.
                      </p>
                    )}
                  </>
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
          </aside>
        )}
      </div>
    </section>
  );
}
