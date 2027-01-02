import { MaterialPreviews, ObjectPreviews } from "./assistant-preview";
import { usePortfolioTable } from "@/components/features/portfolio/portfolio-table";
import { MaterialTable, defaultMaterialColumns } from "./material-table";
import {
  materialPackIssue,
  packIssue,
  remainderUnit,
  remainderUnits,
  materialType,
  materialTypes,
  purchased,
  standardLeadDays,
  maxPurchaseHours,
  validPurchaseHours,
  testTriggers,
  type MaterialType,
} from "./material-policy";
import {
  initialResinSystem,
  matrixSystems,
  mixerOutputs,
} from "./materials-resin";
import { useEffect, useMemo, useRef, useState } from "react";
import { fillingMaterialIssue } from "./resin-filling";
import { cargoMaterialIssue } from "./process-cargo";
import { materialUnitIssue } from "./places";
import {
  materialPacks,
  packInUnit,
  packValues,
  sharedTareUpdate,
  type PackDraft,
} from "./material-pack-draft";
import { PackChooser, PackVariation } from "./material-pack-fields";
import { SourceDistribution } from "./source-distribution";
import {
  ArrowUpRight,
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

import { inspectionAgeDays, inspectionEvents } from "./inspection-triggers";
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
  initialContainer,
  save,
  saveLabel = "Save",
  fixedUnit = false,
  cancel,
  remove,
  editing = !!remove,
  navigation,
  onPeer,
  showFit,
}: {
  site: Site;
  initial: Material;
  initialContainer?: string;
  save: (value: Material, sharedSite?: Site) => void;
  saveLabel?: string;
  fixedUnit?: boolean;
  cancel: () => void;
  remove?: () => void;
  editing?: boolean;
  navigation?: MaterialNavigation;
  onPeer?: (m: Material) => void;
  showFit?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const uses = useMemo(
    () => (editing ? materialLinks(site, initial.id) : []),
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
  const [events, setEvents] = useState(() => inspectionEvents(site, initial));
  const [days, setDays] = useState(String(preset.shelfLifeDays ?? ""));
  const [threshold, setThreshold] = useState(String(preset.agePercent ?? ""));
  const when = inspectionAgeDays({
    shelfLifeDays: Number(days),
    agePercent: Number(threshold),
  });
  const production = events.includes("production");
  const receipt = events.includes("receipt");
  const [unit, setUnit] = useState(initial.unit);
  const paperIssue = releasePaperIssue(site, initial.id, unit);
  const unitIssue = paperIssue ?? materialUnitIssue(site, { ...initial, unit });
  const [draftPacks, setPacks] = useState(() => materialPacks(initial));
  const packs = draftPacks.map((p) => packInUnit(p, unit));
  const [selectedPack, selectPack] = useState(() =>
    Math.max(
      0,
      draftPacks.findIndex((p) => p.container.trim() === initialContainer),
    ),
  );
  const pack = packs[selectedPack];
  const patchPack = (next: Partial<PackDraft>) =>
    setPacks(
      packs.map((p, index) => (index === selectedPack ? { ...p, ...next } : p)),
    );
  const values = packs.map((p) => packValues(p, unit));
  const storage = storageValues(draft);
  const material = {
    ...initial,
    ...storage,
    ...values[0],
    unit: unit.trim(),
    packVariants: values.length > 1 ? values.slice(1) : undefined,
  };
  const preview = { ...material, ...values[selectedPack] };
  const shared = navigation && sharedTareUpdate(site, initial, material);
  const [restUnit, setRestUnit] = useState(() =>
    initial.minRest === undefined ? undefined : remainderUnit(initial),
  );
  const units = remainderUnits(material);
  const requestedUnit = restUnit ?? remainderUnit(material);
  const chosenUnit = units.find(
    (u) => normalize(u) === normalize(requestedUnit),
  );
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
    const lead = purchased(type) ? number("deliveryLeadDays") : undefined;
    if (
      lead !== undefined &&
      (!Number.isInteger(lead) || lead < 0 || lead > 365)
    )
      return fail("Enter a delivery lead time from 0 to 365 days.");
    const hours = (key: string) =>
      purchased(type) && text(key) ? number(key) : undefined;
    const supplierLeadHours = hours("supplierLeadHours");
    const purchaseReviewHours = hours("purchaseReviewHours");
    if (
      !validPurchaseHours(supplierLeadHours) ||
      !validPurchaseHours(purchaseReviewHours)
    )
      return fail("Use whole hours from 0 to 8,760 for purchasing times.");
    const thaw = number("thaw");
    const warm = number("warm");
    const outtime = text("outtime") ? number("outtime") : undefined;
    if (![thaw, warm].every((v) => v >= 0 && v <= 1_000_000))
      return fail(
        "Thawing and preheating times must be between 0 and 1,000,000 hours.",
      );
    if (outtime !== undefined && !(outtime > 0 && outtime <= 1_000_000))
      return fail(
        "Leave outtime blank or enter a positive duration up to 1,000,000 hours.",
      );
    let inspection: Inspection | undefined;
    if (v6 && active) {
      if (!events.length) return fail("Select at least one test trigger.");
      const first = events[0];
      inspection = {
        ...(events.length === 1 &&
        (first === "production" || first === "receipt")
          ? { trigger: first }
          : { triggers: events }),
        ...(events.includes("age") && {
          shelfLifeDays: Number(days),
          agePercent: Number(threshold),
        }),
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
    const minRestUnit = minRest === undefined ? undefined : requestedUnit;
    const change = data.has("shareTare") ? shared : undefined;
    const finalPack = change
      ? { ...material, packVariants: change.packVariants }
      : material;
    const issue =
      materialPackIssue({ ...finalPack, minRestUnit }) ??
      cargoMaterialIssue(site, finalPack) ??
      fillingMaterialIssue(site, finalPack);
    if (issue) {
      const badPack = values.findIndex((p) => packIssue(p, unit));
      if (badPack >= 0) selectPack(badPack);
      return fail(issue);
    }
    save(
      {
        ...finalPack,
        name,
        materialType: type,
        deliveryLeadDays: lead,
        supplierLeadHours,
        purchaseReviewHours,
        thaw,
        warm,
        outtime,
        ...(v6 ? { inspection, minRest, minRestUnit } : {}),
        ...(resin ? { resinSystem: text("resinSystem") } : {}),
      },
      change?.site,
    );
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
                    setEvents([purchased(next) ? "receipt" : "production"]);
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
          <PackChooser
            packs={packs}
            active={selectedPack}
            unit={unit}
            select={selectPack}
            update={(next) => {
              setPacks(next);
              setDirty(true);
              fail("");
            }}
          />
          <div className="sbm-sizes">
            <label>
              Container
              <input
                name="container"
                value={pack.container}
                onChange={(e) => patchPack({ container: e.target.value })}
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
                value={pack.quantity}
                onChange={(e) => patchPack({ quantity: e.target.value })}
                required
              />
            </label>
            <label>
              Unit
              <input
                name="unit"
                readOnly={fixedUnit}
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
              shared={shared}
              pack={pack}
              patchPack={patchPack}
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
              <PackVariation
                pack={pack}
                patchPack={patchPack}
                material={preview}
              />
              {v6 && (
                <>
                  <div className="sbm-slot">
                    <label>
                      Minimum remainder
                      <input
                        name="minRest"
                        data-field-unit={chosenUnit}
                        inputMode="decimal"
                        onChange={(e) => {
                          if (e.target.value.trim() && !restUnit)
                            setRestUnit(chosenUnit);
                        }}
                        defaultValue={
                          initial.minRest === undefined
                            ? ""
                            : decimal(initial.minRest)
                        }
                        placeholder="No minimum"
                      />
                    </label>
                    <label>
                      Remainder unit
                      <select
                        value={chosenUnit ?? requestedUnit}
                        onChange={(e) => setRestUnit(e.target.value)}
                      >
                        {!chosenUnit && (
                          <option disabled value={requestedUnit}>
                            {requestedUnit} · incomplete
                          </option>
                        )}
                        {units.map((u) => (
                          <option key={u}>{u}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <StorageHelp label="Usable remainders">
                    The threshold applies to every pack. To choose between kg
                    and m, enter both mass and length for each pack. The
                    simulation converts the threshold using the default pack’s
                    mass and length.
                  </StorageHelp>
                </>
              )}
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
                    Plan arrival this many days before use for demand that stock
                    cannot cover.
                  </StorageHelp>
                  <div className="sbm-slot">
                    <label>
                      Supplier lead time (h)
                      <input
                        name="supplierLeadHours"
                        data-field-unit="h"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={maxPurchaseHours}
                        step={1}
                        defaultValue={initial.supplierLeadHours ?? ""}
                        placeholder="0"
                      />
                    </label>
                    <label>
                      Purchase review window (h)
                      <input
                        name="purchaseReviewHours"
                        data-field-unit="h"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={maxPurchaseHours}
                        step={1}
                        defaultValue={initial.purchaseReviewHours ?? ""}
                        placeholder="0"
                      />
                    </label>
                  </div>
                  <StorageHelp label="Purchasing times">
                    Supplier lead time sets how early the quantity becomes
                    binding before delivery. The request starts one review
                    window earlier. Late approval can delay delivery. Blank
                    means zero hours.
                  </StorageHelp>
                </div>
              )}
            </MaterialGroup>
            {v6 && (
              <MaterialGroup
                icon={FlaskConical}
                label="Test plan"
                detail={
                  active
                    ? events.length === 1
                      ? testTriggers[events[0]]
                      : events.length + " triggers"
                    : "Not set"
                }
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
                  The same method applies at every selected event. Receiving
                  covers mixer inputs. After production requires a sample flow
                  in Processes. Dispatch and shelf-life checks are saved for
                  planning.
                  {production &&
                    linked.length > 0 &&
                    " Linked operations keep their overrides. Production counts tests per machine and material."}
                  {production &&
                    byAmount(frequency) &&
                    " Quantity intervals restart with each lot. Each roll requires at most one test."}
                  {receipt &&
                    incoming &&
                    " Enable Receiving under Processes → Plant workflows to schedule incoming tests."}
                </StorageHelp>
                {active && (
                  <div className="sbm-inspection">
                    <fieldset>
                      <legend>Test triggers</legend>
                      <div className="sbm-chips sbm-triggers">
                        {(
                          Object.keys(
                            testTriggers,
                          ) as (keyof typeof testTriggers)[]
                        ).map((id) => (
                          <label key={id}>
                            <input
                              type="checkbox"
                              checked={events.includes(id)}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...events, id]
                                  : events.filter((x) => x !== id);
                                if (
                                  (next.includes("receipt") ||
                                    !next.includes("production")) &&
                                  frequency !== "order"
                                )
                                  setFrequency("lot");
                                setEvents(next);
                              }}
                            />
                            {testTriggers[id]}
                          </label>
                        ))}
                      </div>
                      {!events.length && (
                        <p role="alert">
                          Select at least one event or turn off the test plan.
                        </p>
                      )}
                      {events.includes("age") && (
                        <div className="sbm-slot">
                          <label>
                            Maximum shelf life (days)
                            <input
                              type="number"
                              step="any"
                              min="0.000001"
                              max="1000000"
                              required
                              value={days}
                              onChange={(e) => setDays(e.target.value)}
                            />
                          </label>
                          <label>
                            Test at (% of shelf life)
                            <input
                              type="number"
                              step="any"
                              min="0.000001"
                              max="100"
                              required
                              value={threshold}
                              onChange={(e) => setThreshold(e.target.value)}
                            />
                          </label>
                          {when !== undefined &&
                            when > 0 &&
                            Number(threshold) <= 100 && (
                              <output>
                                Test after {Number(when.toPrecision(8))} days
                              </output>
                            )}
                        </div>
                      )}
                    </fieldset>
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
                                (production && !receipt) ||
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
                  </div>
                )}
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
                  title={
                    uses.length
                      ? "Remove all links in the Used by column first"
                      : undefined
                  }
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

function MaterialUses({
  site,
  material,
  navigation,
  close,
}: {
  site: Site;
  material: Material;
  navigation: MaterialNavigation;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const uses = materialLinks(site, material.id).sort(
    (a, b) => Number(!!(b.base || b.recipe)) - Number(!!(a.base || a.recipe)),
  );
  return (
    <dialog
      className="sbm-dialog sbm-uses"
      aria-labelledby="sbm-uses-title"
      ref={ref}
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <h3 id="sbm-uses-title">
          {material.name} · Used by {uses.length}
        </h3>
        <button type="button" aria-label="Close" onClick={close}>
          <X size={18} />
        </button>
      </header>
      <div className="sbm-links">
        {uses.map(({ label, recipe, base, location }, i) => {
          const go = recipe
            ? () =>
                navigation.onOpenRecipe(recipe.assetId, recipeUseKey(recipe))
            : base
              ? () => navigation.onOpenBase(base.kind, recipeUseKey(base))
              : location
                ? () => navigation.onLocate(location)
                : undefined;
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

              onClick={() => {
                close();
                go();
              }}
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
    </dialog>
  );
}

export function MaterialsEditor({
  target,
  site,
  onChange,
  onLocate,
  onOpenRecipe,
  onOpenBase,
}: MaterialNavigation & {
  site: Site;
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
  const [references, showReferences] = useState<Material>();
  const materials = site.materials ?? [];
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
      <MaterialPreviews />
      <ObjectPreviews field="material" />
      <MaterialTable
        site={site}
        controls={controls}
        edit={open}
        showUses={showReferences}
      />
      {references && (
        <MaterialUses
          material={references}
          site={site}
          close={() => showReferences(undefined)}
          navigation={{ onLocate, onOpenRecipe, onOpenBase }}
        />
      )}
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
          save={(m, sharedSite) => {
            onChange(saveMaterial(sharedSite ?? site, m));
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
