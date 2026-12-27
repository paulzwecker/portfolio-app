import type { ReceiptChoices } from "./material-trial";
import { materialChains } from "./material-flow";
import type { Site } from "./model";
import {
  dataNames,
  readMaterial,
  type DataKey,
  type ProcessFacts,
} from "./process-data";
import type { ProcessGraph, ProcessBlock } from "./process-v7";

// Assumptions only live in the current trial. A new read, material binding
// or model must never inherit a number chosen for a different question.
type Input = { materialId?: string; value?: number };
export type ReadOverrides = Record<string, Input>;
type Field = {
  id: string;
  key: DataKey;
  name: string;
  materialId?: string;
  token: string;
};

export function trialFields(model: ProcessGraph, source = model) {
  const reads = model.blocks.filter(
    (b) => b.read && b.read !== "elapsed" && b.read !== "crew",
  );
  if (!reads.length) return [];
  const chains = materialChains(source);
  return reads.map((b): Field => {
    const key = b.read!;
    const materialId = readMaterial(key)
      ? (b.materialId ?? chains.get(b.id)?.inventory?.materialId)
      : undefined;
    return {
      id: b.id,
      key,
      name: b.name,
      materialId,
      token: JSON.stringify([b.id, key, materialId]),
    };
  });
}

// Read at the point of use. These values never change the inventory ledger,
// receiving policy, material catalogue or the order passed into the week.
export function trialFacts(
  fields: Field[],
  overrides?: ReadOverrides,
  inherited?: Map<string, { facts?: ProcessFacts }>,
  choices?: Map<string, ReceiptChoices>,
  selections?: Map<string, string>,
) {
  if (!overrides && !inherited && !choices) return;
  const byId = new Map(fields.map((f) => [f.id, f]));
  return (block: ProcessBlock): ProcessFacts => {
    const scope = choices?.get(block.id);
    const base = scope
      ? scope.lots.length === 1
        ? scope.lots[0].facts
        : (scope.lots.find(
            (lot) => lot.id === selections?.get(scope.inventoryId),
          )?.facts ?? { needsDelivery: true })
      : (inherited?.get(block.id)?.facts ?? {});
    const field = byId.get(block.id);
    const input = field && overrides?.[field.token];
    if (!input || !field) return base;
    return {
      ...base,
      ...(input.materialId && { materialId: input.materialId }),
      ...(input.value !== undefined && { [field.key]: input.value }),
    };
  };
}

export function TrialReads({
  fields,
  site,
  values,
  change,
  group,
}: {
  fields: Field[];
  site: Site;
  values?: ReadOverrides;
  change: (values?: ReadOverrides) => void;
  group?: boolean;
}) {
  if (!fields.length) return null;
  function edit(field: Field, input: Input) {
    const next = { ...values };
    if (input.materialId || input.value !== undefined)
      next[field.token] = input;
    else delete next[field.token];
    change(Object.keys(next).length ? next : undefined);
  }
  return (
    <>
      <p>
        Leave a value blank to use the model. Overrides affect only the selected
        reads in this trial. Stock, reservations and the weekly plan stay
        unchanged.
      </p>
      <div className={group ? "vp-results" : "ps-tools"}>
        {fields.map((field) => {
          const { key, token } = field;
          const input = values?.[token];
          const quantity = readMaterial(key);
          const material =
            quantity &&
            site.materials?.find(
              (m) => m.id === (field.materialId ?? input?.materialId),
            );
          const label = "Trial · " + field.name;
          const flag = key === "supplierQualified" || key === "inspectionDue";
          const time = key === "orderRelease" || key === "orderDue";
          const number = key === "deliveryNumber";
          return (
            <div className="trial-read" key={token}>
              {quantity && !field.materialId && (
                <label>
                  Trial material
                  <select
                    aria-label={"Trial material · " + field.name}
                    value={input?.materialId ?? ""}
                    onChange={(e) =>
                      edit(field, { materialId: e.target.value || undefined })
                    }
                  >
                    <option value="">From the model</option>
                    {site.materials?.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {m.unit}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                {field.name}
                {time
                  ? " · min from plan start"
                  : material
                    ? " · " + material.name + " (" + material.unit + ")"
                    : ""}
                {flag ? (
                  <select
                    value={input?.value ?? ""}
                    aria-label={label}
                    onChange={(e) =>
                      edit(field, {
                        value:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                  >
                    <option value="">From the model</option>
                    <option value="1">
                      {key === "supplierQualified" ? "Qualified" : "Inspect"}
                    </option>
                    <option value="0">
                      {key === "supplierQualified"
                        ? "Unqualified"
                        : "Skip inspection"}
                    </option>
                  </select>
                ) : (
                  <input
                    key={JSON.stringify(input)}
                    type="number"
                    aria-label={label}
                    placeholder={
                      quantity && !material
                        ? "Choose material"
                        : "From the model"
                    }
                    min={number ? 1 : 0}
                    step={quantity ? "any" : 1}
                    disabled={quantity && !material}
                    defaultValue={input?.value ?? ""}
                    onBlur={(e) => {
                      const el = e.currentTarget;
                      if (!el.validity.valid) {
                        el.value = String(input?.value ?? "");
                        return;
                      }
                      const value =
                        el.value === "" ? undefined : el.valueAsNumber;
                      if (value !== input?.value)
                        edit(field, { ...input, value });
                    }}
                  />
                )}
              </label>
              {"Read " + dataNames[key].toLowerCase() !== field.name && (
                <small>{dataNames[key]}</small>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
