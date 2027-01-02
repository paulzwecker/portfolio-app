import {
  matrixFields,
  recipeFields,
} from "@/app/api/lean-or-leave/operation-contract";
import { rotationValues, rotationDraft } from "./assistant-rotation";
import { RotationFields } from "./rotation-fields";
import { byAmount, frequencies } from "./sample-plan";
import type { Inspection } from "./model";
import { fillingPack } from "./resin-filling";
import { useLayoutEffect, useRef } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import { entryEditors, useProposalEditor } from "./assistant-edit";
import {
  testTriggers,
  materialTypes,
  purchased,
  type MaterialType,
} from "./material-policy";
import { machineKinds, names, shiftName, units } from "./model";
import {
  vehicleDescriptions,
  vehicleTypes,
  resourceStatuses,
} from "./resources";
import "./assistant-object-form.css";

type Editor = NonNullable<ReturnType<typeof useProposalEditor>>;

// Keep partially typed numbers as strings. The proposal editor validates the
// complete change and holds invalid text outside the saved plant.
function entry(
  form: Editor,
  key: string,
  label: string,
  mode: "decimal" | "numeric" | "text" = "decimal",
  unit?: string,
) {
  const nullable = [
    "speedKmh",
    "payloadKg",
    "hazards",
    "minTemperatureC",
    "maxTemperatureC",
    "spoolLengthM",
    "twoSigmaPct",
  ].includes(key);
  return (
    <label>
      {label}
      <span className="twin-entry">
        <input
          aria-label={"Proposed " + label.toLowerCase()}
          inputMode={mode}
          autoComplete="off"
          maxLength={160}
          value={
            form.values[key] === "none" && nullable
              ? ""
              : (form.values[key] ?? "")
          }
          onChange={(e) => {
            const value = e.currentTarget.value;
            if (key === "serviceMinutes") {
              form.edit({
                serviceMinutes: value,
                scheduleService: form.values.scheduleService,
              });
            } else if (key === "x" || key === "y") {
              form.edit({ x: form.values.x, y: form.values.y, [key]: value });
            } else {
              const optional = ["minRest", "storage", "outtime"].includes(key);
              form.edit({
                [key]:
                  optional && !value
                    ? undefined
                    : nullable && !value
                      ? "none"
                      : value,
              });
            }
          }}
        />
        {unit && <span>{unit}</span>}
      </span>
    </label>
  );
}

function Maintenance({ form }: { form: Editor }) {
  const { values, edit } = form;
  const kind = form.asset?.kind;
  return (
    <>
      {values.component && values.removeComponent !== "yes" && (
        <fieldset>
          <legend>Maintenance · {values.component}</legend>
          <div className="twin-controls">
            {entry(
              form,
              "intervalHours",
              "Maintenance interval",
              "decimal",
              "h",
            )}
            {values.serviceMinutes && values.serviceMinutes !== "none" && (
              <>
                {kind !== "rewinder" && (
                  <label>
                    <input
                      type="checkbox"
                      aria-label="Proposed scheduled maintenance"
                      checked={values.scheduleService === "yes"}
                      onChange={(e) =>
                        edit({
                          scheduleService: e.currentTarget.checked
                            ? "yes"
                            : "no",
                        })
                      }
                    />
                    Scheduled
                  </label>
                )}
                <label>
                  Last service
                  <input
                    type="date"
                    min="0001-01-01"
                    max="9999-12-31"
                    aria-label="Proposed last service"
                    value={
                      values.lastService === "none"
                        ? ""
                        : (values.lastService ?? "")
                    }
                    onChange={(e) =>
                      edit({ lastService: e.currentTarget.value || "none" })
                    }
                  />
                </label>
                {entry(form, "serviceStaff", "Maintenance staff", "numeric")}
                {entry(
                  form,
                  "serviceMinutes",
                  "Service duration",
                  "numeric",
                  "min",
                )}
                {entry(
                  form,
                  "elapsedHours",
                  "Hours since service",
                  "numeric",
                  "h",
                )}
                {(["stopRequired", "cleanFirst"] as const).map((key) => (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={values[key] === "yes"}
                      onChange={(e) =>
                        edit({ [key]: e.currentTarget.checked ? "yes" : "no" })
                      }
                    />
                    {key === "stopRequired" ? "Stop required" : "Clean first"}
                  </label>
                ))}
              </>
            )}
            {values.serviceMinutes === "none" && (
              <span>Service paused. Component history is retained.</span>
            )}
          </div>
        </fieldset>
      )}
    </>
  );
}

function Equipment({ form }: { form: Editor }) {
  const { values, edit, options, target } = form;
  const kind = machineKinds.find((k) => k === values.kind) ?? form.asset?.kind;
  if (values.recipe || matrixFields.some((key) => values[key] !== undefined)) {
    const name = (values.recipeName ?? values.recipe)
      ?.trim()
      .normalize("NFC")
      .toLowerCase();
    const recipe = form.asset?.recipes?.find(
      (r, i) =>
        (values.recipeName ? r.name : (target.recipeLabels?.[i] ?? r.name))
          .trim()
          .normalize("NFC")
          .toLowerCase() === name,
    );
    const output =
      target.recipeOutputs?.[
        target.recipes?.findIndex(
          (r) =>
            r.productId === recipe?.productId && r.stepId === recipe.stepId,
        ) ?? -1
      ];
    const packs = output ? [output, ...(output.packVariants ?? [])] : [];
    const checkedId = options.find(
      (o) => o.id === values.phaseCheck,
    )?.materialId;
    const unit =
      checkedId && recipe?.inputs.find((i) => i.materialId === checkedId)?.unit;
    const labels: Record<string, string> = {
      recipeName: "Recipe name",
      amount: "Total ingredient quantity",
      phaseName: "Phase name",
      phaseMinutes: "Phase duration (min)",
      phasePeople: "Phase crew",
      phasePosition: "Phase position",
      shortfall: "Charge shortfall" + (unit ? " (" + unit + ")" : ""),
      topUpMinutes: "Top-up duration (min)",
      minutesPerContainer: "Minutes per container",
      minutesPerSlot: "Minutes per slot",
      webSpeed: "Web speed (m/min)",
      startupScrapM: "Startup scrap (m)",
      changeoverScrapM: "Changeover scrap (m)",
      startupScrapKg: "Startup scrap (kg)",
      changeoverScrapKg: "Changeover scrap (kg)",
      rollWidth: "Width (m)",
      runLength: "Run length (m)",
      rolls: "Rolls",
      minLength: "Minimum length (m)",
      maxLength: "Maximum length (m)",
      changeMinutes: "Change duration (min)",
      changePeople: "Changeover crew",
      afterIdleMinutes: "Idle threshold (min)",
    };
    const choices: Record<string, [string, string[]]> = {
      phaseMode: ["Phase staffing", ["manual", "continuous", "automatic"]],
      basis: ["Consumption basis", ["roll", "m", "m2"]],
      timing: ["Event timing", ["included", "extra", "parallel"]],
    };
    return (
      <fieldset>
        <legend>
          {values.recipe ? "Equipment recipe" : "Changeover matrix"}
        </legend>
        <p>Proposed · {form.review.after}</p>
        <div className="twin-controls">
          {output && values.minutesPerContainer !== undefined && (
            <label>
              Filling pack
              <select
                aria-label="Proposed filling pack"
                value={values.fillPack ?? ""}
                onChange={(e) =>
                  edit({ fillPack: e.currentTarget.value || undefined })
                }
              >
                <option value="">Material default · {output.container}</option>
                {packs.map((pack) => {
                  const name = pack.container.trim();
                  if (!fillingPack(output, name)) return null;
                  return (
                    <option key={name} value={name}>
                      {name} · {pack.quantity} kg
                    </option>
                  );
                })}
              </select>
            </label>
          )}
          {(["phaseCharge", "phaseCheck"] as const).map((field) => {
            if (!values[field] || values[field] === "none") return null;
            return (
              <label key={field}>
                {field === "phaseCharge"
                  ? "Charge ingredient"
                  : "Check ingredient"}
                <select
                  value={values[field]}
                  onChange={(e) => edit({ [field]: e.currentTarget.value })}
                >
                  {options
                    .filter(
                      (o) =>
                        o.field === "material" &&
                        (o.id === values[field] ||
                          (o.materialId &&
                            recipe?.inputs.some(
                              (input) => input.materialId === o.materialId,
                            ))),
                    )
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                </select>
              </label>
            );
          })}
          {Object.entries(choices).map(
            ([key, [label, items]]) =>
              values[key] && (
                <label key={key}>
                  {label}
                  <select
                    aria-label={"Proposed " + label.toLowerCase()}
                    value={values[key]}
                    onChange={(e) => edit({ [key]: e.currentTarget.value })}
                  >
                    {items.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              ),
          )}
          {[...recipeFields, ...matrixFields].map((k) =>
            labels[k] && values[k] !== undefined && values[k] !== "none" ? (
              k === "amount" && values.ingredient?.includes(",") ? (
                <div key={k}>
                  {values.ingredient.split(",").map((ref, i) => {
                    const items = values.amount!.split(";");
                    const label =
                      options.find((o) => o.id === ref.trim())?.label ??
                      "Ingredient " + (i + 1);
                    return (
                      <label key={ref}>
                        {label}
                        <input
                          aria-label={"Proposed quantity for " + label}
                          inputMode="decimal"
                          autoComplete="off"
                          maxLength={160}
                          value={items[i] ?? ""}
                          onChange={(e) => {
                            items[i] = e.currentTarget.value;
                            edit({ amount: items.join(";") });
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              ) : (
                <div key={k}>
                  {entry(
                    form,
                    k,
                    labels[k],
                    k.endsWith("Name") ? "text" : "decimal",
                  )}
                </div>
              )
            ) : null,
          )}
        </div>
      </fieldset>
    );
  }
  const halls = options.filter((o) => o.asset?.kind === "hall");
  return (
    <>
      <div className="twin-controls">
        {entry(form, "name", "Equipment name", "text")}
        <label>
          Equipment type
          <select
            aria-label="Proposed equipment type"
            value={kind ?? ""}
            disabled={!target.create}
            onChange={(e) => edit({ kind: e.currentTarget.value })}
          >
            {machineKinds.map((k) => (
              <option key={k} value={k}>
                {names[k]}
              </option>
            ))}
          </select>
        </label>
        {entry(
          form,
          "capacity",
          kind === "mixer" ? "Maximum batch size" : "Rated speed",
          "decimal",
          kind && units[kind],
        )}
        {entry(form, "crew", "Crew size", "numeric")}
        {entry(form, "width", "Width", "decimal", "m")}
        {entry(form, "height", "Height", "decimal", "m")}
      </div>
      {entryEditors(form).map((row, i) => (
        <Maintenance key={i} form={row} />
      ))}
      <details>
        <summary>
          Position on plant map · {values.x} m, {values.y} m
        </summary>
        <div className="twin-controls">
          <label>
            Building
            <select
              aria-label="Proposed building"
              value={values.hall ?? ""}
              onChange={(e) =>
                edit({
                  hall: e.currentTarget.value || undefined,
                  x: undefined,
                  y: undefined,
                })
              }
            >
              <option value="">No preference</option>
              {halls.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {entry(form, "x", "X position", "decimal", "m")}
          {entry(form, "y", "Y position", "decimal", "m")}
          <button
            type="button"
            onClick={() => edit({ x: undefined, y: undefined })}
          >
            {target.create ? "Place automatically" : "Reset position"}
          </button>
        </div>
      </details>
    </>
  );
}

function Material({ form }: { form: Editor }) {
  const { values, edit } = form;
  const type = values.materialType as MaterialType;
  if (values.packRemove || values.testRemove || values.packDefault)
    return <p>{form.review.after}</p>;
  return (
    <>
      <div className="twin-controls">
        {values.pack ? (
          <strong>
            {values.pack === "new" ? "New pack" : values.pack} · {values.name}
          </strong>
        ) : (
          <>
            {entry(form, "name", "Material name", "text")}
            <label>
              Material type
              <select
                aria-label="Proposed material type"
                value={type}
                onChange={(e) => {
                  const materialType = e.currentTarget.value as MaterialType;
                  edit(
                    purchased(materialType)
                      ? { materialType }
                      : {
                          materialType,
                          deliveryLeadDays: undefined,
                          supplierLeadHours: undefined,
                          purchaseReviewHours: undefined,
                        },
                  );
                }}
              >
                {Object.entries(materialTypes).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {purchased(type) && (
              <>
                {entry(
                  form,
                  "deliveryLeadDays",
                  "Lead time",
                  "decimal",
                  "days",
                )}
                {entry(
                  form,
                  "supplierLeadHours",
                  "Supplier lead time",
                  "decimal",
                  "h",
                )}
                {entry(
                  form,
                  "purchaseReviewHours",
                  "Purchase review window",
                  "decimal",
                  "h",
                )}
              </>
            )}
          </>
        )}
        {entry(form, "container", "Container", "text")}
        {entry(
          form,
          "quantity",
          "Quantity per container",
          "decimal",
          values.pack ? values.unit : undefined,
        )}
        {!values.pack && entry(form, "unit", "Unit", "text")}
        {entry(form, "containersPerSlot", "Containers per slot", "numeric")}
        {values.unit?.toLowerCase() !== "kg" &&
          entry(form, "massKg", "Net mass per container", "decimal", "kg")}
        {entry(form, "twoSigmaPct", "Normal spread (2σ)", "decimal", "%")}
      </div>
      {!values.pack && form.material?.inspection && (
        <details>
          <summary>Test plan · {values.testMethod}</summary>
          <div className="twin-controls">
            {entry(form, "testMethod", "Test method", "text")}
            {entry(form, "samplePeople", "People for sampling", "numeric")}
            {entry(form, "samplingMinutes", "Sampling", "numeric", "min")}
            {entry(form, "labMinutes", "Lab test", "numeric", "min")}
            {entry(form, "sampleQuantity", "Sample quantity")}
            {entry(form, "sampleUnit", "Sample unit", "text")}
            <label>
              Test frequency
              <select
                aria-label="Proposed test frequency"
                value={values.testFrequency}
                onChange={(e) => {
                  const testFrequency = e.currentTarget
                    .value as Inspection["frequency"];
                  edit({
                    testFrequency,
                    ...(!byAmount(testFrequency) && {
                      testInterval: undefined,
                      testIntervalUnit: undefined,
                    }),
                  });
                }}
              >
                {Object.entries(frequencies).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {byAmount(values.testFrequency as Inspection["frequency"]) && (
              <>
                {entry(form, "testInterval", "Test interval")}
                {entry(form, "testIntervalUnit", "Interval unit", "text")}
              </>
            )}
            {Object.entries(testTriggers).map(([id, label]) => {
              const events = new Set(
                (values.testTriggers ?? "")
                  .split(",")
                  .map((key) => key.trim())
                  .filter(Boolean),
              );
              return (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={events.has(id)}
                    onChange={(e) => {
                      if (e.target.checked) events.add(id);
                      else events.delete(id);
                      edit({
                        testTriggers: [...events].join(","),
                        ...(!events.has("age") && {
                          agePercent: undefined,
                          shelfLifeDays: undefined,
                        }),
                      });
                    }}
                  />
                  {label}
                </label>
              );
            })}
            {values.testTriggers?.includes("age") && (
              <>
                {entry(
                  form,
                  "shelfLifeDays",
                  "Maximum shelf life",
                  "decimal",
                  "days",
                )}
                {entry(form, "agePercent", "Test at", "decimal", "%")}
              </>
            )}
          </div>
        </details>
      )}
      <details>
        <summary>Load carrier</summary>
        <div className="twin-controls">
          <label>
            Carrier
            <select
              aria-label="Proposed carrier"
              value={values.carrierType}
              onChange={(e) => {
                const carrierType = e.currentTarget.value;
                edit(
                  carrierType === "none"
                    ? {
                        carrierType,
                        widthMm: undefined,
                        depthMm: undefined,
                        heightMm: undefined,
                        grossKg: undefined,
                        tareKg: undefined,
                      }
                    : { carrierType },
                );
              }}
            >
              <option value="none">No carrier</option>
              <option value="ibc">IBC</option>
              <option value="euro-pallet">Euro pallet</option>
              <option value="custom">Custom</option>
            </select>
          </label>
          {values.carrierType !== "none" && (
            <>
              {entry(form, "widthMm", "Width", "decimal", "mm")}
              {entry(form, "depthMm", "Depth", "decimal", "mm")}
              {entry(form, "heightMm", "Height", "decimal", "mm")}
              {values.grossKg && values.tareKg === undefined
                ? entry(form, "grossKg", "Gross weight", "decimal", "kg")
                : entry(form, "tareKg", "Empty carrier", "decimal", "kg")}
            </>
          )}
          {entry(form, "spoolLengthM", "Spool length", "decimal", "m")}
        </div>
      </details>
      {!values.pack && (
        <details>
          <summary>Storage and preparation</summary>
          <div className="twin-controls">
            {entry(form, "storage", "Storage", "text")}
            {values.resinSystem &&
              entry(form, "resinSystem", "Resin system", "text")}
            {entry(
              form,
              "minTemperatureC",
              "Minimum temperature",
              "decimal",
              "°C",
            )}
            {entry(
              form,
              "maxTemperatureC",
              "Maximum temperature",
              "decimal",
              "°C",
            )}
            {entry(form, "hazards", "Hazards (comma separated)", "text")}
            {entry(
              form,
              "minRest",
              "Minimum remainder",
              "decimal",
              values.minRestUnit ??
                (values.spoolLengthM && values.spoolLengthM !== "none"
                  ? "m"
                  : values.unit),
            )}
            {entry(form, "thaw", "Thawing time", "decimal", "h")}
            {entry(form, "warm", "Preheating time", "decimal", "h")}
            {entry(form, "outtime", "Outtime", "decimal", "h")}
          </div>
        </details>
      )}
    </>
  );
}

function Resource({ form }: { form: Editor }) {
  const { values, edit, options } = form;
  const fleet = form.target.field === "vehicle";
  return (
    <div className="twin-controls">
      {entry(form, "name", fleet ? "Vehicle name" : "Device name", "text")}
      <label>
        Status
        <select
          aria-label="Proposed status"
          value={values.status}
          onChange={(e) => edit({ status: e.currentTarget.value })}
        >
          {Object.entries(resourceStatuses).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {fleet ? (
        <>
          <label>
            Vehicle type
            <select
              aria-label="Proposed vehicle type"
              value={values.vehicleType}
              onChange={(e) => edit({ vehicleType: e.currentTarget.value })}
            >
              {Object.entries(vehicleTypes)
                .filter(
                  ([id]) =>
                    Object.hasOwn(vehicleDescriptions, id) ||
                    id === values.vehicleType,
                )
                .map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          {entry(form, "slots", "Slots", "numeric")}
          {entry(form, "payloadKg", "Payload", "decimal", "kg")}
          {entry(form, "speedKmh", "Speed", "decimal", "km/h")}
          <label>
            Refrigerated
            <select
              aria-label="Proposed refrigerated"
              value={values.refrigerated}
              onChange={(e) => edit({ refrigerated: e.currentTarget.value })}
            >
              <option value="no">No</option>
              <option value="yes">Yes</option>
            </select>
          </label>
        </>
      ) : (
        <label>
          Lab
          <select
            aria-label="Proposed lab"
            value={values.lab}
            onChange={(e) => edit({ lab: e.currentTarget.value })}
          >
            <option value="none">No lab</option>
            {options
              .filter((o) => o.field === "location" && o.asset?.kind === "lab")
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
          </select>
        </label>
      )}
    </div>
  );
}

function Operator({ form }: { form: Editor }) {
  const { values, edit, options } = form;
  const kind =
    form.target.field === "warehouse"
      ? "vehicle"
      : form.target.field === "labstaff"
        ? "device"
        : "equipment";
  const machines = options.filter(({ field }) => field === kind);
  const skills = new Set(
    (values.skills || "none").split(",").map((id) => id.trim()),
  );
  skills.delete("none");
  const training = new Set(
    (values.training || "none").split(",").map((key) => key.trim()),
  );
  training.delete("none");
  const assigned = values.assignment || "none";
  function qualify(id: string, checked: boolean) {
    if (checked) {
      skills.add(id);
      training.delete(id);
    } else skills.delete(id);
    // Match the People editor when clearing an assigned skill.
    edit({
      skills: [...skills].join(",") || "none",
      ...(values.training &&
        values.training !== "none" && {
          training: [...training].join(",") || "none",
        }),
      ...(!checked && assigned === id && { assignment: "none" }),
    });
  }
  return (
    <>
      <div className="twin-controls">
        <label>
          Shift
          <select
            aria-label="Proposed shift"
            value={values.shift}
            onChange={(e) => edit({ shift: e.currentTarget.value })}
          >
            {options
              .filter((o) => o.field === "rotation")
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            {Object.values(shiftName).map((name) => (
              <option key={name} value={name.toLowerCase()}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assignment
          <select
            aria-label="Proposed assignment"
            value={assigned}
            onChange={(e) => edit({ assignment: e.currentTarget.value })}
          >
            <option value="none">Unassigned</option>
            {machines
              .filter(({ id }) => skills.has(id) || training.has(id))
              .map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="twin-skills" role="group" aria-label="Qualifications">
        <span>Qualifications</span>
        {machines.map(({ id, label }) => (
          <label
            key={id}
            title={
              assigned === id
                ? "Removing this qualification also clears the assignment"
                : undefined
            }
          >
            <input
              type="checkbox"
              aria-label={"Qualified for " + label}
              checked={skills.has(id)}
              onChange={(e) => qualify(id, e.currentTarget.checked)}
            />
            {label}
            {id.startsWith("create:") && (
              <Sparkles size={12} aria-label="Proposed equipment" />
            )}
          </label>
        ))}
      </div>
      <details open={training.size > 0 || undefined}>
        <summary>In training</summary>
        <div className="twin-skills" role="group" aria-label="In training">
          {machines.map(({ id, label }) => (
            <label key={id}>
              <input
                type="checkbox"
                aria-label={"Training for " + label}
                checked={training.has(id)}
                onChange={(e) => {
                  if (e.target.checked) {
                    training.add(id);
                    skills.delete(id);
                  } else training.delete(id);
                  edit({
                    training: [...training].join(",") || "none",
                    skills: [...skills].join(",") || "none",
                    ...(!e.target.checked &&
                      assigned === id && { assignment: "none" }),
                  });
                }}
              />
              {label}
            </label>
          ))}
        </div>
        <p>Assigned trainees need a qualified colleague.</p>
      </details>
      <details>
        <summary>Absence override</summary>
        <div className="twin-controls">
          <label>
            Absence probability (%)
            <input
              aria-label="Proposed absence probability"
              title="One percentage or several observed percentages separated by semicolons, e.g. 0;5;8.5"
              inputMode="text"
              value={
                values.absencePct === "inherit" ? "" : (values.absencePct ?? "")
              }
              onChange={(e) =>
                edit({ absencePct: e.currentTarget.value || "inherit" })
              }
            />
          </label>
          <button type="button" onClick={() => edit({ absencePct: "inherit" })}>
            Use team default
          </button>
        </div>
      </details>
    </>
  );
}

export function ObjectForm({ id }: { id: string }) {
  const form = useProposalEditor(id);
  const ref = useRef<HTMLDivElement>(null);
  const active = form?.active;
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || active?.id !== id) return;
    const frame = requestAnimationFrame(() => {
      if (!node.isConnected || node.contains(document.activeElement)) return;
      const team = node.closest(".sbt-workspace");
      if (
        team &&
        team.scrollHeight > team.clientHeight &&
        getComputedStyle(team).overflowY === "auto"
      ) {
        team.scrollBy({
          top:
            node.getBoundingClientRect().top -
            team.getBoundingClientRect().top -
            6,
          behavior: "instant",
        });
      } else node.scrollIntoView({ block: "start", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, id]);
  if (!form || form.target.field === "location") return null;
  const { review, target, changed, error, disabled } = form;
  const issue = error ?? review.conflict;
  return (
    <div
      ref={ref}
      className="twin-form"
      role="group"
      aria-label={review.label}
      data-field={target.field}
      data-current={active?.id === id}
      data-mark={
        issue ? "remove" : review.assumption ? "assumption" : review.kind
      }
    >
      <div className="twin-form-head">
        <button
          type="button"
          onClick={form.reveal}
          aria-label={
            "Review change · " +
            review.label +
            " · " +
            review.before +
            " → " +
            review.after
          }
          title={review.reason}
        >
          <Sparkles size={15} aria-hidden />
          {review.kind === "remove"
            ? "Remove"
            : target.create
              ? "New"
              : "Change"}{" "}
          · {review.label}
        </button>
        {changed && (
          <button
            type="button"
            aria-label={"Reset changes to " + review.label}
            onClick={form.reset}
            disabled={disabled}
          >
            <RotateCcw size={14} aria-hidden /> Reset
          </button>
        )}
      </div>
      {!target.create && (
        <p className="twin-current-value">Current · {review.before}</p>
      )}
      {issue && <p role="alert">{issue}</p>}
      <fieldset disabled={disabled} onFocus={form.select}>
        {review.kind === "remove" || form.values.profiles === "yes" ? (
          <p>
            {review.after} · {review.impact}
          </p>
        ) : target.field === "rotation" && form.rotation ? (
          <>
            <RotationFields
              model={rotationDraft(form.rotation, form.values)}
              change={(m) => form.edit(rotationValues(m))}
            />
            {form.values.absenceTeam && (
              <label>
                {form.values.absenceTeam} absence (%)
                <input
                  value={form.values.absencePct}
                  onChange={(e) =>
                    form.edit({ absencePct: e.currentTarget.value })
                  }
                />
              </label>
            )}
          </>
        ) : target.field === "vehicle" || target.field === "device" ? (
          <Resource form={form} />
        ) : ["operator", "warehouse", "labstaff"].includes(target.field) ? (
          <Operator form={form} />
        ) : target.field === "material" ? (
          entryEditors(form).map((row, i) => <Material key={i} form={row} />)
        ) : (
          <Equipment form={form} />
        )}
      </fieldset>
    </div>
  );
}
