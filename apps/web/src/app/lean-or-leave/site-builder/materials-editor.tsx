import { MaterialPreviews, ObjectPreviews } from "./assistant-preview";
import { usePortfolioTable } from "@/components/features/portfolio/portfolio-table";
import { MaterialTable, defaultMaterialColumns } from "./material-table";
import {
  containersPerSlot,
  inspectionTrigger,
  materialType,
  materialTypes,
  purchased,
  standardLeadDays,
  testTriggers,
  type MaterialType,
} from "./material-policy";
import {
  initialResinSystem,
  matrixSystems,
  mixerOutputs,
} from "./materials-resin";
import { useEffect, useRef, useState } from "react";
import { materialUnitIssue } from "./places";
import { SourceDistribution } from "./source-distribution";
import {
  Check,
  ChevronRight,
  Plus,
  Trash2,
  FlaskConical,
  X,
} from "lucide-react";
import {
  blankMaterial,
  materialUses,
  removeMaterial,
  saveMaterial,
} from "./materials";
import type { Inspection, Material, Site } from "./model";
import {
  byAmount,
  exampleInspection,
  frequencies,
  sampleLimits,
  validInspection,
} from "./sample-plan";
import { mixerInputIds } from "./support";
import "./materials.css";

import { hazardOptions as presets } from "./storage-layout";
const decimal = (n: number) => String(n);
const normalize = (s: string) => s.trim().toLowerCase();

export function MaterialDialog({
  site,
  initial,
  save,
  saveLabel = "Save",
  cancel,
  remove,
}: {
  site: Site;
  initial: Material;
  save: (value: Material) => void;
  saveLabel?: string;
  cancel: () => void;
  remove?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const uses = remove ? materialUses(site, initial.id) : [];
  const [confirm, ask] = useState(false);
  const [error, fail] = useState("");
  const [hazards, setHazards] = useState(initial.hazards);
  const options = [...new Set([...presets, ...initial.hazards])];
  const v6 = site.recipeVersion === 6;
  const resin =
    v6 && (!!initial.resinSystem || mixerOutputs(site).has(initial.id));
  const systems = resin ? matrixSystems(site) : new Set<string>();
  const linked = site.products
    .flatMap((p) => p.steps)
    .filter((s) => s.outputMaterialId === initial.id && s.sample);
  const incoming = v6 && mixerInputIds(site).has(initial.id);
  const preset = initial.inspection ?? exampleInspection(linked[0]);
  const [uncertainty, setUncertainty] = useState(preset.uncertainty);
  const [sampling, setSampling] = useState(String(preset.sampling));
  const [measurement, setMeasurement] = useState(String(preset.measurement));
  const [type, setType] = useState(() => materialType(site, initial));
  const [trigger, setTrigger] = useState(() =>
    inspectionTrigger(site, initial),
  );
  const [unit, setUnit] = useState(initial.unit);
  const unitIssue = materialUnitIssue(site, { ...initial, unit });
  const [size, setSize] = useState(decimal(initial.quantity));
  const [slotCount, setSlotCount] = useState(
    String(containersPerSlot(initial)),
  );
  const total = Number(size.replace(",", ".")) * Number(slotCount);
  const [active, setActive] = useState(!!initial.inspection);
  const [frequency, setFrequency] = useState(preset.frequency);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const number = (key: string) => {
      const raw = text(key).replace(",", ".");
      return /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(raw) ? Number(raw) : NaN;
    };
    const name = text("name");
    if (!name || !text("container") || !text("unit"))
      return fail("Enter a name, container and unit.");
    if (
      site.materials?.some(
        (m) => m.id !== initial.id && normalize(m.name) === normalize(name),
      )
    )
      return fail("This material name is already in use.");
    if (resin && !text("resinSystem"))
      return fail("Enter the resin system for the changeover matrix.");
    const minRest = text("minRest") ? number("minRest") : undefined;
    if (minRest !== undefined && !(minRest >= 0 && minRest <= 1_000_000))
      return fail("The minimum remainder must be between 0 and 1,000,000.");
    const quantity = number("quantity");
    const slots = number("containersPerSlot");
    const lead = purchased(type) ? number("deliveryLeadDays") : undefined;
    if (!Number.isInteger(slots) || slots < 1 || slots > 1_000_000)
      return fail("Enter a whole number of containers from 1 to 1,000,000.");
    if (
      lead !== undefined &&
      (!Number.isInteger(lead) || lead < 0 || lead > 365)
    )
      return fail("Enter a delivery lead time from 0 to 365 days.");
    const thaw = number("thaw");
    const warm = number("warm");
    const outtime = text("outtime") ? number("outtime") : undefined;
    if (!(quantity > 0 && quantity <= 1_000_000))
      return fail("Enter a quantity greater than 0 and up to 1,000,000.");
    if (![thaw, warm].every((v) => v >= 0 && v <= 1_000_000))
      return fail(
        "Thawing and preheating times must be between 0 and 1,000,000 hours.",
      );
    if (outtime !== undefined && !(outtime > 0 && outtime <= 1_000_000))
      return fail(
        "Leave outtime blank or enter a positive duration up to 1,000,000 hours.",
      );
    const spoolLengthM = text("spoolLengthM")
      ? number("spoolLengthM")
      : undefined;
    if (
      spoolLengthM !== undefined &&
      !(spoolLengthM > 0 && spoolLengthM <= 1_000_000)
    )
      return fail(
        "Enter a positive length up to 1,000,000 m or leave it blank.",
      );
    let inspection: Inspection | undefined;
    if (v6 && active) {
      inspection = {
        trigger,
        method: text("method"),
        quantity: number("sampleQuantity"),
        unit: text("sampleUnit"),
        frequency,
        ...(byAmount(frequency)
          ? { interval: number("interval"), intervalUnit: text("intervalUnit") }
          : {}),
        people: number("people"),
        sampling: number("sampling"),
        measurement: number("measurement"),
        ...(uncertainty && { uncertainty }),
      };
      if (!validInspection(inspection))
        return fail(
          "Check the test method and units in the test plan. Quantities must be positive and times must be whole numbers.",
        );
    }
    const extra = text("extra")
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    const all = [...hazards, ...extra];
    if (new Set(all.map(normalize)).size !== all.length)
      return fail("Specify each hazard only once.");
    save({
      ...initial,
      name,
      materialType: type,
      containersPerSlot: slots,
      deliveryLeadDays: lead,
      container: text("container"),
      quantity,
      unit: text("unit"),
      storage: text("storage"),
      hazards: all,
      thaw,
      warm,
      outtime,
      ...(v6 ? { spoolLengthM, inspection, minRest } : {}),
      ...(resin ? { resinSystem: text("resinSystem") } : {}),
    });
  }

  return (
    <dialog
      className="sbm-dialog"
      ref={ref}
      onCancel={cancel}
      aria-labelledby="sbm-label"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!confirm) submit(e.currentTarget);
        }}
      >
        <header>
          <h3 id="sbm-label">{remove ? "Edit material" : "Add material"}</h3>
          <button type="button" aria-label="Close" onClick={cancel}>
            <X size={18} />
          </button>
        </header>
        <div className="sbm-fields">
          <label>
            Material name
            <input
              name="name"
              defaultValue={initial.name}
              maxLength={70}
              required
              placeholder="e.g. release paper"
            />
          </label>
          <label>
            Material type
            <select
              value={type}
              onChange={(e) => {
                const next = e.target.value as MaterialType;
                setType(next);
                if (!active && !initial.inspection)
                  setTrigger(purchased(next) ? "receipt" : "production");
              }}
            >
              {Object.entries(materialTypes).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {resin && (
            <div>
              <label>
                Resin system for the changeover matrix
                <input
                  name="resinSystem"
                  list="sbm-systems"
                  required
                  maxLength={70}
                  defaultValue={initialResinSystem(initial, systems)}
                />
              </label>
              <datalist id="sbm-systems">
                {[...systems].map((id) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
              <p>
                Renaming keeps the same key. Add equipment changeover times for
                new systems.
              </p>
            </div>
          )}
          <div className="sbm-sizes">
            <label>
              Container
              <input
                name="container"
                defaultValue={initial.container}
                maxLength={70}
                required
                placeholder="e.g. roll"
              />
            </label>
            <label>
              Quantity per container
              <input
                name="quantity"
                inputMode="decimal"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                required
              />
            </label>
            <label>
              Unit
              <input
                name="unit"
                data-intake-field="unit"
                aria-invalid={!!unitIssue}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                maxLength={20}
                required
                placeholder="m"
              />
            </label>
          </div>
          {unitIssue && <p role="alert">{unitIssue}</p>}
          <div className="sbm-slot">
            <label>
              Containers per slot
              <input
                name="containersPerSlot"
                type="number"
                min={1}
                max={1_000_000}
                step={1}
                inputMode="numeric"
                value={slotCount}
                onChange={(e) => setSlotCount(e.target.value)}
                required
              />
            </label>
            <output aria-live="polite">
              {Number.isFinite(total) &&
              total > 0 &&
              Number.isInteger(Number(slotCount))
                ? Number(total.toPrecision(12)).toLocaleString("en-GB", {
                    maximumSignificantDigits: 12,
                  }) +
                  " " +
                  unit +
                  " per slot"
                : "Check slot quantities"}
            </output>
          </div>
          {resin && (
            <p>
              These are the storage defaults. A mixer recipe can specify its own
              packing for the batch.
            </p>
          )}
          {purchased(type) && (
            <div>
              <label>
                Delivery lead time (days)
                <input
                  name="deliveryLeadDays"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={365}
                  step={1}
                  defaultValue={initial.deliveryLeadDays ?? standardLeadDays}
                  required
                />
              </label>
              <p>
                Plan delivery this many days before use, only for demand that
                stock cannot cover.
              </p>
            </div>
          )}
          {v6 && (
            <details className="sbm-plan">
              <summary>
                <FlaskConical size={16} /> Test plan
                <span>{active ? "Active" : "Add"}</span>
                <ChevronRight size={16} />
              </summary>
              <label className="sbm-enable">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
                Use test plan
              </label>
              <p>
                Set the test requirement here. Processes defines sample
                transport, notifications and release.
              </p>
              {trigger === "production" && linked.length > 0 && (
                <p>
                  {linked.length === 1
                    ? "One linked operation."
                    : linked.length + " linked operations."}{" "}
                  {active
                    ? "The process keeps any overrides."
                    : "Without a test plan, each sample flow retains its own settings."}
                </p>
              )}
              {active && (
                <div className="sbm-inspection">
                  <label>
                    Test trigger
                    <select
                      value={trigger}
                      onChange={(e) => {
                        const next = e.target
                          .value as keyof typeof testTriggers;
                        if (next === "receipt" && frequency !== "order")
                          setFrequency("lot");
                        setTrigger(next);
                      }}
                    >
                      {Object.entries(testTriggers).map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="sbm-times">
                    <label>
                      People needed for sampling
                      <input
                        name="people"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={sampleLimits.people[1]}
                        required
                        defaultValue={preset.people}
                      />
                    </label>
                    <div className="sbm-time">
                      <label>
                        Sampling (min)
                        <input
                          name="sampling"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={sampleLimits.sampling[1]}
                          required
                          value={sampling}
                          onChange={(event) => setSampling(event.target.value)}
                        />
                      </label>
                      <SourceDistribution
                        rate="Per test"
                        label="Sample collection"
                        nominal={Number(sampling) || preset.sampling}
                        field="sampling"
                        sourceField="inspection-sampling"
                        settings={uncertainty}
                        save={setUncertainty}
                      />
                    </div>
                    <div className="sbm-time">
                      <label>
                        Lab test (min)
                        <input
                          name="measurement"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={sampleLimits.measurement[1]}
                          required
                          value={measurement}
                          onChange={(event) =>
                            setMeasurement(event.target.value)
                          }
                        />
                      </label>
                      <SourceDistribution
                        rate="Per test"
                        label="Lab measurement"
                        nominal={Number(measurement) || preset.measurement}
                        field="measurement"
                        sourceField="inspection-measurement"
                        settings={uncertainty}
                        save={setUncertainty}
                      />
                    </div>
                  </div>
                  <div className="sbm-sizes">
                    <label>
                      Test method
                      <input
                        name="method"
                        maxLength={70}
                        defaultValue={preset.method}
                        required
                      />
                    </label>
                    <label>
                      Sample quantity
                      <input
                        name="sampleQuantity"
                        inputMode="decimal"
                        defaultValue={decimal(preset.quantity)}
                        required
                      />
                    </label>
                    <label>
                      Sample unit
                      <input
                        name="sampleUnit"
                        maxLength={20}
                        defaultValue={preset.unit}
                        required
                      />
                    </label>
                  </div>
                  <div
                    className={byAmount(frequency) ? "sbm-sizes" : undefined}
                  >
                    <label>
                      Test frequency
                      <select
                        value={frequency}
                        onChange={(e) =>
                          setFrequency(
                            e.target.value as Inspection["frequency"],
                          )
                        }
                      >
                        {Object.entries(frequencies)
                          .filter(
                            ([id]) =>
                              trigger === "production" ||
                              id === "lot" ||
                              id === "order",
                          )
                          .map(([id, name]) => (
                            <option key={id} value={id}>
                              {name}
                            </option>
                          ))}
                      </select>
                    </label>
                    {byAmount(frequency) && (
                      <>
                        <label>
                          Interval
                          <input
                            name="interval"
                            inputMode="decimal"
                            defaultValue={
                              preset.interval ? decimal(preset.interval) : ""
                            }
                            required
                          />
                        </label>
                        <label>
                          Interval unit
                          <input
                            name="intervalUnit"
                            defaultValue={preset.intervalUnit ?? initial.unit}
                            maxLength={20}
                            required
                          />
                        </label>
                      </>
                    )}
                  </div>
                  {trigger === "production" && linked.length > 0 && (
                    <p>
                      The production week applies test frequency per machine and
                      material. Sample quantity is for reference only.
                      {byAmount(frequency) &&
                        " Quantity intervals restart with each lot. Each roll requires at most one test."}
                    </p>
                  )}
                  {trigger === "receipt" && (
                    <p>
                      {incoming
                        ? "Enable Receiving under Processes → Plant workflows to schedule standard incoming tests for mixer inputs."
                        : "Receiving currently simulates mixer inputs only. This requirement is saved for planning."}
                    </p>
                  )}
                  {trigger === "production" && !linked.length && (
                    <p>
                      Connect a sample flow for this output in Processes to
                      include the test in the production week.
                    </p>
                  )}
                </div>
              )}
            </details>
          )}
          {v6 && (
            <label>
              Minimum remainder ({initial.spoolLengthM ? "m" : unit})
              <input
                name="minRest"
                inputMode="decimal"
                defaultValue={
                  initial.minRest === undefined ? "" : decimal(initial.minRest)
                }
                placeholder="Discard smaller remainders"
              />
            </label>
          )}
          {v6 && normalize(unit) !== "m" && (
            <label>
              Length per container (m)
              <input
                name="spoolLengthM"
                inputMode="decimal"
                placeholder="Optional for rolls or spools"
                defaultValue={
                  initial.spoolLengthM === undefined
                    ? ""
                    : decimal(initial.spoolLengthM)
                }
              />
            </label>
          )}
          <label>
            Storage conditions
            <input
              name="storage"
              data-intake-field="storage"
              defaultValue={initial.storage}
              placeholder="Temperature, storage area, other requirements"
              maxLength={250}
            />
          </label>
          <fieldset>
            <legend>Hazards</legend>
            <div className="sbm-chips">
              {options.map((h) => (
                <button
                  type="button"
                  key={h}
                  aria-pressed={hazards.includes(h)}
                  onClick={() =>
                    setHazards(
                      hazards.includes(h)
                        ? hazards.filter((v) => v !== h)
                        : [...hazards, h],
                    )
                  }
                >
                  {hazards.includes(h) && <Check size={14} />}
                  {h}
                </button>
              ))}
            </div>
            <label>
              Additional hazards
              <input
                name="extra"
                maxLength={250}
                placeholder="Separate entries with semicolons"
              />
            </label>
          </fieldset>
          <div>
            <div className="sbm-times">
              <label>
                Thawing time (h)
                <input
                  name="thaw"
                  inputMode="decimal"
                  defaultValue={decimal(initial.thaw)}
                  required
                />
              </label>
              <label>
                {v6 ? "Preheating time / oven (h)" : "Preheating time (h)"}
                <input
                  name="warm"
                  inputMode="decimal"
                  defaultValue={decimal(initial.warm)}
                  required
                />
              </label>
              <label>
                Outtime (h)
                <input
                  name="outtime"
                  inputMode="decimal"
                  defaultValue={
                    initial.outtime === undefined
                      ? ""
                      : decimal(initial.outtime)
                  }
                  placeholder="Open"
                />
              </label>
            </div>
            <p>
              Outtime limits time spent at room temperature. Leave blank if no
              limit is specified.
            </p>
          </div>
          {uses.length > 0 && (
            <details>
              <summary>Used by ({uses.length})</summary>
              <p>Remove these links before deleting.</p>
              <ul>
                {uses.map((use, i) => (
                  <li key={i}>{use}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <footer>
          {confirm && remove ? (
            <>
              <p>“{initial.name}” from the material master?</p>
              <button type="button" onClick={() => ask(false)}>
                Back
              </button>
              <button type="button" className="sbm-delete" onClick={remove}>
                Remove permanently
              </button>
            </>
          ) : (
            <>
              {error && <p role="alert">{error}</p>}
              {remove && (
                <button
                  type="button"
                  className="sbm-delete"
                  disabled={!!uses.length}
                  onClick={() => ask(true)}
                >
                  <Trash2 size={15} /> Remove
                </button>
              )}
              <button type="submit" className="sbm-primary">
                {saveLabel}
              </button>
            </>
          )}
        </footer>
      </form>
    </dialog>
  );
}

export function MaterialsEditor({
  target,
  site,
  openOrders,
  onChange,
}: {
  site: Site;
  openOrders: (materialId?: string) => void;
  target?: { materialId?: string };
  onChange: (site: Site) => void;
}) {
  const controls = usePortfolioTable(
    "lean-lab:materials",
    defaultMaterialColumns,
    "",
  );
  const [selected, select] = useState<Material>();
  const [lastTarget, rememberTarget] = useState<typeof target>();
  if (target?.materialId && target !== lastTarget) {
    rememberTarget(target);
    select(site.materials?.find((m) => m.id === target.materialId));
  }
  const [savedId, remember] = useState<string>();
  const deliveryLink = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useEffect(() => {
    // The Materials activity resumes here after a trip to the order book.
    if (returning.current) deliveryLink.current?.focus();
    returning.current = false;
  }, []);
  const materials = site.materials ?? [];
  const saved = materials.find((m) => m.id === savedId);
  const existing = materials.some((m) => m.id === selected?.id);
  return (
    <section className="sbm" aria-label="Material editor">
      <header>
        <h2>
          Material master <span>{materials.length}</span>
        </h2>
        <button
          className="sbm-primary"
          data-intake-field="newMaterial"
          onClick={() => select(blankMaterial())}
        >
          <Plus size={17} /> Add material
        </button>
      </header>
      <button
        ref={deliveryLink}
        className="sb-delivery-link"
        aria-label="View delivery plan in Orders →"
        onClick={() => {
          returning.current = true;
          openOrders(saved?.id);
        }}
      >
        View delivery plan in Orders{saved && " · " + saved.name} →
      </button>
      <MaterialPreviews />
      <ObjectPreviews field="material" />
      <MaterialTable site={site} controls={controls} edit={select} />
      <p className="sbm-help">
        Select a material to edit its packaging, storage or test plan. For real
        materials, refer to the safety data sheets.
      </p>
      {selected && (
        <MaterialDialog
          initial={selected}
          site={site}
          cancel={() => select(undefined)}
          save={(m) => {
            onChange(saveMaterial(site, m));
            remember(purchased(materialType(site, m)) ? m.id : undefined);
            select(undefined);
            if (!existing) {
              controls.setFilters({});
              controls.setSearch(m.name);
            }
          }}
          remove={
            existing
              ? () => {
                  onChange(removeMaterial(site, selected.id));
                  select(undefined);
                }
              : undefined
          }
        />
      )}
    </section>
  );
}
