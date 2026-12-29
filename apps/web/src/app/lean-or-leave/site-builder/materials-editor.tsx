import { MaterialPreviews, ObjectPreviews } from "./assistant-preview";
import { usePortfolioTable } from "@/components/features/portfolio/portfolio-table";
import { MaterialTable, defaultMaterialColumns } from "./material-table";
import {
  materialCarrierIssue,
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
import { useEffect, useMemo, useRef, useState } from "react";
import { materialUnitIssue } from "./places";
import { SourceDistribution } from "./source-distribution";
import {
  ArrowUpRight,
  Link2,
  Truck,
  Plus,
  Trash2,
  FlaskConical,
  X,
} from "lucide-react";
import {
  blankMaterial,
  materialLinks,
  releasePaperIssue,
  removeMaterial,
  saveMaterial,
} from "./materials";
import type { Inspection, MachineKind, Material, Site } from "./model";
import {
  byAmount,
  exampleInspection,
  frequencies,
  sampleLimits,
  validInspection,
} from "./sample-plan";
import { mixerInputIds } from "./support";
import "./materials.css";

import { recipeUseKey } from "./recipe-groups";
import { StorageHelp } from "./storage-help";
import {
  MaterialGroup,
  MaterialStorage,
  storageDraft,
  storageValues,
} from "./material-storage";
type MaterialNavigation = {
  onLocate: (id: string) => void;
  onOpenRecipe: (assetId: string, key: string) => void;
  onOpenBase: (kind: MachineKind, key: string) => void;
};
const decimal = (n: number) => String(n);
const normalize = (s: string) => s.trim().toLowerCase();

export function MaterialDialog({
  site,
  initial,
  save,
  saveLabel = "Save",
  cancel,
  remove,
  editing = !!remove,
  navigation,
  onPeer,
  showFit,
}: {
  site: Site;
  initial: Material;
  save: (value: Material) => void;
  saveLabel?: string;
  cancel: () => void;
  remove?: () => void;
  editing?: boolean;
  navigation?: MaterialNavigation;
  onPeer?: (m: Material) => void;
  showFit?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const uses = useMemo(
    () =>
      editing
        ? materialLinks(site, initial.id).sort(
            (a, b) =>
              Number(!!(b.base || b.recipe)) - Number(!!(a.base || a.recipe)),
          )
        : [],
    [editing, site, initial.id],
  );
  const [confirm, ask] = useState(false);
  const [error, fail] = useState("");
  const [dirty, setDirty] = useState(false);
  const [draft, update] = useState(() => storageDraft(initial));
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
  const paperIssue = releasePaperIssue(site, initial.id, unit);
  const unitIssue = paperIssue ?? materialUnitIssue(site, { ...initial, unit });
  const [size, setSize] = useState(decimal(initial.quantity));
  const storage = storageValues(draft);
  const preview = {
    ...initial,
    ...storage,
    unit,
    quantity: Number(size.replace(",", ".")),
  };
  const [active, setActive] = useState(!!initial.inspection);
  const [frequency, setFrequency] = useState(preset.frequency);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    if (showFit)
      dialog?.querySelector<HTMLElement>("details[open] > summary")?.focus();
  }, [showFit]);

  function submit(form: HTMLFormElement) {
    if (paperIssue) {
      form.querySelector<HTMLInputElement>('[name="unit"]')?.focus();
      return;
    }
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
    const slots = storage.containersPerSlot;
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
    if (new Set(storage.hazards.map(normalize)).size !== storage.hazards.length)
      return fail("Specify each hazard only once.");
    const carrierIssue = materialCarrierIssue({ ...preview, quantity });
    if (carrierIssue) return fail(carrierIssue);
    save({
      ...initial,
      name,
      materialType: type,
      ...storage,
      deliveryLeadDays: lead,
      container: text("container"),
      quantity,
      unit: text("unit"),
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
        onChange={() => {
          setDirty(true);
          fail("");
        }}
        onInvalidCapture={(e) => {
          const section = (e.target as HTMLElement).closest("details");
          if (section) section.open = true;
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!confirm) submit(e.currentTarget);
        }}
      >
        <header>
          <h3 id="sbm-label">{editing ? "Edit material" : "Add material"}</h3>
          <button type="button" aria-label="Close" onClick={cancel}>
            <X size={18} />
          </button>
        </header>
        <div className="sbm-fields">
          <div className="sbm-slot">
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
          </div>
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
              <StorageHelp label="Changeover key">
                Renaming keeps the same key. Add equipment changeover times for
                new systems.
              </StorageHelp>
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
                aria-describedby={unitIssue ? "sbm-unit-issue" : undefined}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                maxLength={20}
                required
                placeholder="m"
              />
            </label>
          </div>
          {unitIssue && (
            <p id="sbm-unit-issue" role="alert">
              {unitIssue}
            </p>
          )}
          <label>
            Storage conditions (notes)
            <input
              data-intake-field="storage"
              value={draft.storage}
              onChange={(e) => update({ ...draft, storage: e.target.value })}
              placeholder="Optional instructions for the warehouse"
              maxLength={250}
            />
          </label>
          <div className="sbm-sections">
            <MaterialStorage
              initial={initial}
              draft={draft}
              update={update}
              site={site}
              material={preview}
              expanded={showFit}
              dirty={dirty}
              onLocate={navigation?.onLocate}
              onPeer={onPeer}
            />
            <MaterialGroup
              icon={Truck}
              label="Handling & delivery"
              detail={purchased(type) ? "Purchased" : "In-house"}
            >
              <div className="sbm-slot">
                {v6 && (
                  <label>
                    Minimum remainder ({initial.spoolLengthM ? "m" : unit})
                    <input
                      name="minRest"
                      inputMode="decimal"
                      defaultValue={
                        initial.minRest === undefined
                          ? ""
                          : decimal(initial.minRest)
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
              </div>{" "}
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
                <StorageHelp label="Outtime limit">
                  Outtime limits time spent at room temperature. Leave blank if
                  no limit is specified.
                </StorageHelp>
              </div>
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
                      defaultValue={
                        initial.deliveryLeadDays ?? standardLeadDays
                      }
                      required
                    />
                  </label>
                  <StorageHelp label="Delivery timing">
                    Plan delivery this many days before use, only for demand
                    that stock cannot cover.
                  </StorageHelp>
                </div>
              )}
            </MaterialGroup>
            {v6 && (
              <MaterialGroup
                icon={FlaskConical}
                label="Test plan"
                detail={active ? testTriggers[trigger] : "Not set"}
              >
                <label className="sbm-enable">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                  />
                  Use test plan
                </label>
                <StorageHelp label="Sample workflow">
                  Set the test requirement here. Processes defines sample
                  transport, notifications and release.
                </StorageHelp>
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
                            onChange={(event) =>
                              setSampling(event.target.value)
                            }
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
                        The production week applies test frequency per machine
                        and material. Sample quantity is for reference only.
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
              </MaterialGroup>
            )}
            {uses.length > 0 && (
              <MaterialGroup
                icon={Link2}
                label="Used by"
                detail={String(uses.length)}
              >
                <div className="sbm-links">
                  {uses.map(({ label, recipe, base, location }, i) => {
                    const go =
                      navigation &&
                      (recipe
                        ? () =>
                            navigation.onOpenRecipe(
                              recipe.assetId,
                              recipeUseKey(recipe),
                            )
                        : base
                          ? () =>
                              navigation.onOpenBase(
                                base.kind,
                                recipeUseKey(base),
                              )
                          : location
                            ? () => navigation.onLocate(location)
                            : undefined);
                    const text = recipe
                      ? "Machine recipe"
                      : base
                        ? "Base recipe"
                        : location
                          ? "Map"
                          : "";
                    return go ? (
                      <button
                        type="button"
                        key={i}
                        disabled={dirty}
                        onClick={go}
                      >
                        {base?.name ?? recipe?.name ?? label}
                        <span>{text}</span>
                        <ArrowUpRight size={14} />
                      </button>
                    ) : (
                      <div key={i}>{base?.name ?? recipe?.name ?? label}</div>
                    );
                  })}
                </div>
                {dirty && navigation && (
                  <p>Save your changes before opening another item.</p>
                )}
                {remove && <p>Remove these links before deleting.</p>}
              </MaterialGroup>
            )}
          </div>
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
              <button
                type="submit"
                className="sbm-primary"
                disabled={!!paperIssue}
              >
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
  onLocate,
  onOpenRecipe,
  onOpenBase,
}: MaterialNavigation & {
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
  const [showFit, expandFit] = useState(false);
  function open(material?: Material, fit = false) {
    expandFit(fit);
    select(material);
  }
  const [lastTarget, rememberTarget] = useState<typeof target>();
  if (target?.materialId && target !== lastTarget) {
    rememberTarget(target);
    open(site.materials?.find((m) => m.id === target.materialId));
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
          onClick={() => open(blankMaterial())}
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
      <MaterialTable site={site} controls={controls} edit={open} />
      <StorageHelp label="Storage fit">
        Slot counts reflect the plant layout. They exclude current stock and
        planned demand. Use the safety data sheet to check requirements for each
        material.
      </StorageHelp>
      {selected && (
        <MaterialDialog
          key={selected.id}
          showFit={showFit}
          initial={selected}
          navigation={{
            onLocate: (id) => {
              select(undefined);
              onLocate(id);
            },
            onOpenRecipe: (id, key) => {
              select(undefined);
              onOpenRecipe(id, key);
            },
            onOpenBase: (kind, key) => {
              select(undefined);
              onOpenBase(kind, key);
            },
          }}
          onPeer={(peer) => open(peer, true)}
          site={site}
          cancel={() => select(undefined)}
          save={(m) => {
            onChange(saveMaterial(site, m));
            remember(purchased(materialType(site, m)) ? m.id : undefined);
            select(undefined);
            if (!existing) {
              controls.setFilters({});
              // Keep small catalogues visible when new materials follow inline
              // from a recipe. PortfolioTable paginates at 12 rows.
              controls.setSearch(materials.length >= 12 ? m.name : "");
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
