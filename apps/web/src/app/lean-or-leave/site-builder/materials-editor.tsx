import {
  initialResinSystem,
  matrixSystems,
  mixerOutputs,
} from "./materials-resin";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  Package,
  Plus,
  Search,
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
  inspectionFrequency,
  sampleLimits,
  validInspection,
} from "./sample-plan";
import { mixerInputIds } from "./support";
import "./materials.css";

const presets = [
  "Highly flammable",
  "Toxic",
  "Corrosive",
  "Environmental hazard",
];
const decimal = (n: number) => String(n);
const normalize = (s: string) => s.trim().toLowerCase();

function MaterialDialog({
  site,
  initial,
  save,
  cancel,
  remove,
}: {
  site: Site;
  initial: Material;
  save: (value: Material) => void;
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
  const [unit, setUnit] = useState(initial.unit);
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
              {linked.length > 0 && (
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
                    <label>
                      Sampling (min)
                      <input
                        name="sampling"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={sampleLimits.sampling[1]}
                        required
                        defaultValue={preset.sampling}
                      />
                    </label>
                    <label>
                      Lab test (min)
                      <input
                        name="measurement"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={sampleLimits.measurement[1]}
                        required
                        defaultValue={preset.measurement}
                      />
                    </label>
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
                        {Object.entries(frequencies).map(([id, name]) => (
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
                  {linked.length > 0 && (
                    <p>
                      The production week applies test frequency per machine and
                      material. Sample quantity is for reference only.
                      {byAmount(frequency) &&
                        " Quantity intervals restart with each lot. Each roll requires at most one test."}
                    </p>
                  )}
                  {incoming && (
                    <p>
                      Receiving uses these staffing and timing settings and
                      tests once per delivery lot. Change the delivery lot size
                      under “Support processes”.
                    </p>
                  )}
                  {!linked.length && !incoming && (
                    <p>
                      This material has no sample flow in the simulation yet.
                    </p>
                  )}
                </div>
              )}
            </details>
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
                defaultValue={decimal(initial.quantity)}
                required
              />
            </label>
            <label>
              Unit
              <input
                name="unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                maxLength={20}
                required
                placeholder="m"
              />
            </label>
          </div>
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
                Save
              </button>
            </>
          )}
        </footer>
      </form>
    </dialog>
  );
}

export function MaterialsEditor({
  site,
  onChange,
}: {
  site: Site;
  onChange: (site: Site) => void;
}) {
  const [search, filter] = useState("");
  const [selected, select] = useState<Material>();
  const materials = site.materials ?? [];
  const items = materials.filter((m) =>
    normalize(
      [m.name, m.container, m.storage, ...m.hazards].join(" "),
    ).includes(normalize(search)),
  );
  return (
    <section className="sbm" aria-label="Material editor">
      <header>
        <h2>
          Material master <span>{materials.length}</span>
        </h2>
        <button className="sbm-primary" onClick={() => select(blankMaterial())}>
          <Plus size={17} /> Add material
        </button>
      </header>
      <div className="sbm-intro">
        <label>
          <Search size={16} />
          <input
            aria-label="Search materials"
            type="search"
            value={search}
            onChange={(e) => filter(e.target.value)}
            placeholder="Material, container or storage"
          />
        </label>
        <p>
          The example data is for simulation. Refer to the safety data sheets
          for real materials.
        </p>
      </div>
      <div className="sbm-list">
        <div className="sbm-line sbm-heading" aria-hidden="true">
          <span>Material</span>
          <span>Container</span>
          <span>Storage and hazards</span>
          <span>Thaw</span>
          <span>Preheat</span>
          <span>Outtime</span>
        </div>
        {items.map((m) => (
          <button
            key={m.id}
            className="sbm-line"
            aria-label={m.name + " · Edit"}
            onClick={() => select(m)}
          >
            <strong>
              <Package size={18} />
              <span>
                {m.name}
                {site.recipeVersion === 6 && m.inspection && (
                  <small className="sbm-test">
                    {inspectionFrequency(m.inspection)} ·{" "}
                    {m.inspection.measurement} min in lab
                  </small>
                )}
              </span>
            </strong>
            <span>
              {m.container} · {decimal(m.quantity)} {m.unit}
              {m.spoolLengthM && " · " + decimal(m.spoolLengthM) + " m"}
            </span>
            <span className="sbm-storage">
              {m.storage || "Storage unspecified"}
              {m.hazards.length > 0 && <small>{m.hazards.join(" · ")}</small>}
            </span>
            <span>
              <small>Thaw</small>
              {decimal(m.thaw)} h
            </span>
            <span>
              <small>Preheat</small>
              {decimal(m.warm)} h
            </span>
            <span>
              <small>Outtime</small>
              {m.outtime === undefined ? "Open" : decimal(m.outtime) + " h"}
            </span>
            <ChevronRight size={17} />
          </button>
        ))}
        {!items.length && (
          <p>
            {materials.length
              ? "No matches. Adjust your search."
              : "Add your first material, container and storage conditions."}
          </p>
        )}
      </div>
      {selected && (
        <MaterialDialog
          initial={selected}
          site={site}
          cancel={() => select(undefined)}
          save={(m) => {
            onChange(saveMaterial(site, m));
            select(undefined);
            filter("");
          }}
          remove={
            materials.some((m) => m.id === selected.id)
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
