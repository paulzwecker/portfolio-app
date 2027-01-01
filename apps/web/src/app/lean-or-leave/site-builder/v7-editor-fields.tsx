import { RepeatFields } from "./repeat-fields";
import { CargoStockFields } from "./cargo-stock-fields";
import { Choice } from "./process-choice";
import { CargoEditor } from "./cargo-editor";
import { acceptsCargo } from "./process-cargo";
import {
  ActivityResults,
  DecisionFields,
  CompareFields,
} from "./process-result-fields";
import { ReservationFields, reservationOptions } from "./reservation-fields";
import { usesResource } from "./process-library";
import { dataKeys, dataNames, readMaterial } from "./process-data";
import { readDescriptions, readName } from "./process-data-palette";
import { DistributionEditor } from "./distribution-editor";
import { processKey, outcomeKey } from "./distribution-keys";
import { outcomeDistribution } from "./distribution";
import { canDistributeDuration } from "./process-duration";
import {
  isHoldSignal,
  labelFor,
  resolveMaterial,
  signalChange,
} from "./process-ports";
import { ArrowRight, MapPin, Plus, Trash2, X } from "lucide-react";
import { flowOwners, isMachine, uid, type Site } from "./model";
import { defaultOwner, trialDepartment, trialTime } from "./department-staff";
import { effectiveBlock } from "./process-v7-validation";
import type {
  ProcessGraph,
  ProcessBlock,
  ProcessCondition,
  ProcessState,
  ProcessResource,
} from "./process-v7";

export const conditions: Record<ProcessCondition, string> = {
  product: "Product is",
  warm: "Preheating required",
  crew: "Team available",
  signal: "Signal received",
  suspect: "Quality concern",
  inventory: "Inventory rule",
  cargo: "All cargo units matched",
};

export function Field({
  label,
  value,
  save,
  limit = 160,
  required = false,
  list,
  placeholder,
}: {
  label: string;
  value?: string;
  save: (v: string) => void;
  limit?: number;
  required?: boolean;
  list?: string;
  placeholder?: string;
}) {
  return (
    <label>
      {label}
      <input
        key={value}
        defaultValue={value ?? ""}
        maxLength={limit}
        placeholder={placeholder}
        list={list}
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.value = value ?? "";
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const v = e.currentTarget.value.trim();
          e.currentTarget.value = required && !v ? (value ?? "") : v;
          if (v !== (value ?? "") && (!required || v)) save(v);
        }}
      />
    </label>
  );
}
function NumberField({
  label,
  value,
  min = 0,
  max = 1_000_000,
  save,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  save: (v: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        key={value}
        defaultValue={value}
        min={min}
        max={max}
        step={1}
        required
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.value = String(value);
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const v = e.currentTarget.valueAsNumber;
          if (!e.currentTarget.validity.valid)
            e.currentTarget.value = String(value);
          else if (v !== value) save(v);
        }}
      />
    </label>
  );
}

export { Choice };

type Rule = Pick<ProcessState, "condition" | "value" | "otherwise">;
function Condition({
  site,
  rule,
  change,
  optional = false,
}: {
  site: Site;
  rule: Rule;
  change: (r: Rule) => void;
  optional?: boolean;
}) {
  return (
    <>
      <Choice
        label="Condition"
        value={rule.condition}
        empty={optional ? "Always" : undefined}
        options={Object.entries(conditions)
          .filter(([id]) => id !== "inventory" && (!optional || id !== "cargo"))
          .map(([id, name]) => ({ id, name }))}
        save={(type) => {
          const condition = (type as ProcessCondition) || undefined;
          change({
            condition,
            value:
              condition === "product"
                ? site.products[0]?.id
                : condition === "crew"
                  ? "1"
                  : undefined,
            otherwise: condition ? rule.otherwise : undefined,
          });
        }}
      />
      {rule.condition === "cargo" && (
        <p>
          Connect one cargo manifest as an information input. Yes requires every
          unit to arrive undamaged with the expected quantity.
        </p>
      )}
      {rule.condition === "product" && (
        <Choice
          label="Product"
          options={site.products}
          value={rule.value}
          save={(value) => change({ value })}
          empty="Select product"
        />
      )}
      {rule.condition === "crew" && (
        <NumberField
          label="Min. available"
          min={1}
          max={30}
          value={Number(rule.value ?? 1)}
          save={(n) => change({ value: String(n) })}
        />
      )}
      {rule.condition === "signal" && (
        <Field
          label="Expected signal"
          value={rule.value}
          list="v7-signals"
          save={(value) => change({ value: value || undefined })}
        />
      )}
    </>
  );
}

type Properties = {
  site: Site;
  model: ProcessGraph;
  modelId?: string;
  block: ProcessBlock;
  change: (patch: Partial<ProcessBlock>) => void;
  onLocate?: (id: string) => void;
  saveGraph?: (m: ProcessGraph) => void;
};

export function RequiredInputs({
  model,
  block,
}: Pick<Properties, "model" | "block">) {
  const inputs = model.edges.filter((edge) => edge.to === block.id);
  const sources = new Map(model.blocks.map((b) => [b.id, b]));
  const materials = inputs.filter((e) => e.kind === "material").length;
  return (
    <section className="ve-coverage" aria-label="Required inputs">
      <strong>Required inputs</strong>
      {materials !== 1 && <p>Connect exactly one material input.</p>}
      {inputs.map((edge, i) => {
        const source = sources.get(edge.from);
        const type =
          edge.kind === "material"
            ? "Material"
            : edge.kind === "information"
              ? "Information"
              : "Workflow";
        const branch =
          edge.when && source && labelFor(model, source, edge.when);
        return (
          <p key={i}>
            {[type, source?.name ?? "Missing step", branch, edge.name]
              .filter(Boolean)
              .join(" · ")}
          </p>
        );
      })}
      <p>If any input is skipped, this event is skipped too.</p>
    </section>
  );
}

export function BlockFields({
  site,
  model,
  modelId,
  block: b,
  change,
  onLocate,
  saveGraph,
}: Properties) {
  if (b.read) {
    const read = b.read;
    const material = site.materials?.find((m) => m.id === b.materialId);
    return (
      <>
        <Choice
          label="Read from"
          value={read}
          options={dataKeys.map((id) => ({ id, name: dataNames[id] }))}
          save={(value) => {
            const next = dataKeys.find((key) => key === value);
            if (!next) return;
            change({
              read: next,
              name: b.name === readName(read) ? readName(next) : b.name,
              materialId: readMaterial(next) ? b.materialId : undefined,
              owner: next === "crew" ? b.owner : undefined,
            });
          }}
        />
        {readMaterial(read) && (
          <Choice
            label="Material"
            value={b.materialId}
            empty="From the running process"
            options={site.materials ?? []}
            save={(materialId) =>
              change({ materialId: materialId || undefined })
            }
          />
        )}
        {read === "crew" && (
          <Choice
            label="Department"
            options={flowOwners.map((id) => ({ id, name: id }))}
            value={b.owner ?? "Production"}
            save={(v) => change({ owner: flowOwners.find((id) => id === v) })}
          />
        )}
        <div className="vp-results">
          <strong>
            {readDescriptions[read]}
            {material && " · " + material.unit}
          </strong>
          <p>
            {read === "inventory" || read === "demand"
              ? !material
                ? "The linked process supplies the material. Select one for a standalone test."
                : read === "inventory"
                  ? "Standalone tests use the opening stock. A live run uses the stock available at this step."
                  : "Standalone tests add up the material inputs in the recipe. A live run uses the current demand."
              : read === "crew" || read === "elapsed"
                ? "Reads the current simulation state without consuming time or reserving people."
                : "This value must be available from the active order, delivery or trial."}
          </p>
          {!model.edges.some((e) => e.from === b.id) && (
            <p>Connect this output to Compare.</p>
          )}
        </div>
      </>
    );
  }
  if (b.predicate)
    return (
      <CompareFields
        site={site}
        model={model}
        block={b}
        change={change}
        saveGraph={saveGraph}
      />
    );
  const { kind } = b;
  const assets = site.assets.filter(
    (a) => a.kind !== "wall" && a.kind !== "road",
  );
  const machines = assets.filter(isMachine);
  const resources = [...(model.resources ?? []), ...assets];
  const eligible = reservationOptions(site, model);
  const reservable =
    kind === "activity" && eligible.some((r) => r.id === b.assetId);
  const repeating = !!(b.repeatCount || b.carriersPerTrip);
  const reserved = !!(b.holdUntil || b.alternatives?.length);
  const control = ["decision", "split", "join"].includes(kind);
  const times = b.times ?? [],
    states = b.states ?? [];
  const canVaryCrew =
    kind === "activity" &&
    !states.length &&
    !b.cargo &&
    !b.cargoAction &&
    !repeating;
  const upstream: { materialId?: string; from?: string } = b.inputRequired
    ? resolveMaterial(model, { ...b, materialId: undefined, from: undefined })
    : {};
  const machine = machines.find((a) => a.id === b.assetId);
  const automatic =
    effectiveBlock(model, { ...b, owner: undefined }).owner ??
    defaultOwner(
      b,
      assets.find((a) => a.id === b.assetId),
    );
  const variesByResource = b.alternatives?.some(
    (id) =>
      defaultOwner(
        b,
        assets.find((a) => a.id === id),
      ) !== automatic,
  );
  const alternativeMachine = machines.some((m) =>
    b.alternatives?.includes(m.id),
  );
  const owner = b.owner ?? automatic;
  const staff = owner !== "Production" && trialDepartment(site, owner);
  return (
    <>
      {b.outcomes && (
        <DistributionEditor
          label={b.name + " · Outcomes"}
          domain="outcome"
          rate="Per attempt"
          nominal={0}
          unit="%"
          categories={b.outcomes.map((o) => o.name)}
          value={outcomeDistribution(b)}
          sourceField={
            modelId ? outcomeKey(modelId, b.id, b.outcomes) : undefined
          }
          onChange={(d) => {
            if (!d) return;
            change({
              outcomes: b.outcomes!.map((o, i) => ({
                ...o,
                probability: d.params[i],
              })),
              outcomeSource: { origin: d.origin, note: d.note },
            });
          }}
        />
      )}
      {b.flowRole === "reorder" && (
        <NumberField
          label="Reorder point (material units)"
          value={Number(b.value ?? 0)}
          max={1_000_000_000}
          save={(n) => change({ value: String(n) })}
        />
      )}
      {b.condition === "inventory" && (
        <p>
          {b.flowRole === "reorder"
            ? "Yes when opening stock is at or below the reorder point for this material."
            : b.flowRole === "open"
              ? "Yes when confirmed deliveries cover the quantity missing from released stock."
              : "Yes when released stock covers the material requirement. Configure demand on Inventory."}
        </p>
      )}
      {kind === "decision" && b.condition !== "inventory" && (
        <DecisionFields
          model={model}
          block={b}
          change={change}
          rule={<Condition site={site} rule={b} change={change} />}
        />
      )}
      {kind === "activity" &&
        b.flowRole !== "inventory" &&
        !b.cargo &&
        !b.cargoAction && (
          <>
            {!b.repeatCount && (
              <ActivityResults model={model} block={b} change={change} />
            )}
            {!b.measurement && !b.outcomes && (
              <Choice
                label="Output material"
                value={b.materialId}
                options={site.materials ?? []}
                empty="No specific material"
                save={(v) => change({ materialId: v || undefined })}
              />
            )}
          </>
        )}
      {!b.repeatCount && (
        <CargoStockFields site={site} model={model} block={b} change={change} />
      )}
      {!b.repeatCount && !b.cargoAction && (b.cargo || acceptsCargo(b)) && (
        <CargoEditor
          key={b.id}
          site={site}
          value={b.cargo}
          required={model.blocks.some((s) => s.cargoSource === b.id)}
          onChange={(cargo) => change({ cargo })}
        />
      )}
      {kind === "activity" &&
        b.materialId &&
        !b.repeatCount &&
        !b.cargoAction &&
        !b.flowRole &&
        !states.length &&
        !times.length &&
        !b.measurement &&
        !b.outcomes && (
          <p>
            Clear Output material to enter a cargo manifest for individual
            containers.
          </p>
        )}
      {kind === "split" && (
        <p>
          All outputs open at the same time. Each subsequent step reserves its
          own resources.
        </p>
      )}
      {kind === "join" && (
        <p>Waits for every active input. Skipped branches do not count.</p>
      )}
      {kind === "transport" && (
        <>
          <Choice
            label="Pickup"
            value={b.from}
            empty={
              upstream.from
                ? "From input · " +
                  (resources.find((r) => r.id === upstream.from)?.name ??
                    upstream.from)
                : "Choose location"
            }
            options={resources}
            save={(from) => change({ from: from || undefined })}
          />
          <Choice
            label="Destination"
            value={b.to}
            empty="Choose location"
            options={resources}
            save={(to) => change({ to: to || undefined })}
          />
          <Choice
            label="Material"
            value={b.materialId}
            empty={
              upstream.materialId
                ? "From input · " +
                  (site.materials?.find((m) => m.id === upstream.materialId)
                    ?.name ?? upstream.materialId)
                : "Any load"
            }
            options={site.materials ?? []}
            save={(materialId) =>
              change({ materialId: materialId || undefined })
            }
          />
        </>
      )}
      {kind === "message" && (
        <div className="ve-pair">
          <Field
            label="Sender"
            value={b.from}
            list="v7-places"
            save={(from) => change({ from: from || undefined })}
          />
          <Field
            label="Recipient"
            value={b.to}
            list="v7-places"
            save={(to) => change({ to: to || undefined })}
          />
        </div>
      )}
      {kind === "event" && (
        <label className="ve-actions">
          <input
            type="checkbox"
            checked={!!b.inputRequired}
            onChange={(e) =>
              change({ inputRequired: e.target.checked || undefined })
            }
          />
          Require material and all incoming signals
        </label>
      )}
      {kind === "event" && b.inputRequired && (
        <RequiredInputs model={model} block={b} />
      )}
      {kind === "join" && (
        <p>
          Join waits for all active paths. Use a Material gate if a skipped
          input must prevent the next step.
        </p>
      )}
      {(kind === "message" || kind === "event" || kind === "wait") && (
        <>
          <Field
            label={kind === "wait" ? "Wait for signal" : "Send signal"}
            value={b.signal}
            list="v7-signals"
            save={(signal) => change(signalChange(b, signal))}
            placeholder="e.g. Inspection request"
          />
          <p>
            {kind === "wait"
              ? "The waiting period begins when the signal arrives. Without a signal, only the duration applies."
              : "A signal with the same name can release a waiting step."}
          </p>
        </>
      )}
      {isHoldSignal(b) ? (
        <p>
          This signal puts a lot on hold in weekly checks. It cannot release a
          lot.
        </p>
      ) : (
        (b.hold || !model.edges.some((edge) => edge.from === b.id)) && (
          <Choice
            label="Weekly check"
            value={b.hold ? "hold" : ""}
            empty="Choose release on the order"
            options={[{ id: "hold", name: "Always hold the lot" }]}
            save={(value) =>
              change({ hold: value === "hold" ? true : undefined })
            }
          />
        )
      )}
      {states.length > 0 && (
        <p>The sequence under States determines the duration.</p>
      )}
      {!control && (
        <>
          {!times.length && (
            <div className="ve-pair">
              {!states.length && (
                <NumberField
                  label={
                    b.maxMinutes !== undefined
                      ? "Minimum duration (min)"
                      : "Duration (min)"
                  }
                  min={b.cargo || b.cargoAction || repeating ? 1 : 0}
                  value={b.minutes ?? 0}
                  save={(minutes) =>
                    change({
                      minutes,
                      ...(b.maxMinutes !== undefined && b.maxMinutes < minutes
                        ? { maxMinutes: minutes }
                        : {}),
                    })
                  }
                />
              )}
              <NumberField
                label="people"
                max={30}
                value={b.people ?? 0}
                save={(people) => change({ people })}
              />
            </div>
          )}
          <RepeatFields block={b} change={change} />
          {kind === "activity" && !states.length && !times.length && (
            <>
              <label>
                Duration model
                <select
                  value={b.maxMinutes === undefined ? "fixed" : "range"}
                  disabled={!!b.durationDistribution}
                  onChange={(e) =>
                    change({
                      maxMinutes:
                        e.target.value === "range"
                          ? (b.minutes ?? 0) + 15
                          : undefined,
                    })
                  }
                >
                  <option value="fixed">
                    {b.durationDistribution
                      ? "Nominal outside Monte Carlo"
                      : "Fixed"}
                  </option>
                  <option value="range">Uniform range</option>
                </select>
              </label>
              {b.maxMinutes !== undefined && (
                <>
                  <NumberField
                    label="Maximum duration (min)"
                    value={b.maxMinutes}
                    min={b.minutes ?? 0}
                    save={(maxMinutes) => change({ maxMinutes })}
                  />
                  <p>
                    Choose Fixed and a positive duration to set a Monte Carlo
                    distribution.
                  </p>
                </>
              )}
              {canDistributeDuration(b) && (
                <>
                  <DistributionEditor
                    label={b.name + " · Duration"}
                    rate={
                      b.repeatCount
                        ? "Per cycle"
                        : b.carriersPerTrip
                          ? "Per trip"
                          : "Per block visit"
                    }
                    domain="time"
                    nominal={b.minutes}
                    unit="min"
                    value={b.durationDistribution}
                    sourceField={
                      modelId ? processKey(modelId, b.id) : undefined
                    }
                    onChange={(durationDistribution) =>
                      change({ durationDistribution })
                    }
                  />
                  {b.durationDistribution && (
                    <p>
                      Monte Carlo draws a new duration on every visit when this
                      workflow is linked to an order. Remove the distribution to
                      use a uniform range.
                    </p>
                  )}
                </>
              )}
            </>
          )}
          <Choice
            label="Reserve resource"
            options={(reserved ? eligible : resources).filter(
              (r) =>
                !b.alternatives?.includes(r.id) &&
                ((b.cargoAction !== "store" && b.cargoAction !== "supply") ||
                  b.to !== r.id),
            )}
            empty="No reservation"
            value={b.assetId}
            save={(assetId) =>
              change(
                assetId
                  ? { assetId }
                  : {
                      assetId: undefined,
                      holdUntil: undefined,
                      alternatives: undefined,
                    },
              )
            }
          />
          {(reservable || reserved) && (
            <ReservationFields
              site={site}
              model={model}
              block={b}
              change={change}
            />
          )}
          {saveGraph && (
            <LocalResources
              model={model}
              block={b}
              reservable={reservable}
              onChange={saveGraph}
            />
          )}
          {onLocate && assets.some((a) => a.id === b.assetId) && (
            <button
              type="button"
              className="ve-link"
              onClick={() => onLocate(b.assetId!)}
            >
              <MapPin /> Show on plant map
            </button>
          )}
        </>
      )}
      {(!control || b.condition === "crew") && (
        <>
          <Choice
            label="Owner"
            options={flowOwners.map((id) => ({ id, name: id }))}
            empty={
              "Automatic · " + (variesByResource ? "By resource" : automatic)
            }
            value={b.owner}
            save={(v) => change({ owner: flowOwners.find((id) => id === v) })}
          />
          {!b.owner && variesByResource ? (
            <p>The team depends on the selected resource.</p>
          ) : (
            staff && (
              <p>
                {owner} staffing ·{" "}
                {staff.rotating
                  ? "First Monday · " +
                    (["Früh", "Spät", "Nacht"] as const)
                      .map((s) => staff.counts[s] + " at " + trialTime(s))
                      .join(" · ")
                  : `Early ${staff.counts.Früh} · Late ${staff.counts.Spät} · Night ${staff.counts.Nacht}`}
                . Edit in People →{" "}
                {(owner === "Warehouse" || owner === "Lab") &&
                site.teams?.[owner]
                  ? owner
                  : "Shift settings"}
                .
              </p>
            )
          )}
          {((!staff && (b.owner || !variesByResource)) || b.skillId) && (
            <Choice
              label="Qualification"
              options={machines}
              empty={
                staff
                  ? "No machine qualification"
                  : alternativeMachine || (machine && b.alternatives?.length)
                    ? "Match the selected machine"
                    : machine
                      ? "Same as machine · " + machine.name
                      : "Any production operator"
              }
              value={b.skillId}
              save={(skillId) => change({ skillId: skillId || undefined })}
            />
          )}
        </>
      )}
      <NumberField
        label="Priority (0–100, highest first)"
        max={100}
        value={b.priority ?? 0}
        save={(priority) => change({ priority })}
      />
      {canVaryCrew && (
        <details className="ve-box" open={times.length > 0}>
          <summary>
            Times by crew size {times.length ? "· " + times.length : ""}
          </summary>
          <section>
            <p>
              Custom rows replace the fixed staffing and duration. Only these
              crew sizes are allowed.
            </p>
            {times.map((row, i) => {
              const save = (patch: Partial<typeof row>) =>
                change({
                  times: times.map((t, j) =>
                    i === j ? { ...row, ...patch } : t,
                  ),
                });
              return (
                <div key={i} className="ve-pair ve-three">
                  <NumberField
                    label="people"
                    min={1}
                    max={30}
                    value={row.people}
                    save={(people) => save({ people })}
                  />
                  <NumberField
                    label="Minutes"
                    value={row.minutes}
                    save={(minutes) => save({ minutes })}
                  />
                  <button
                    type="button"
                    aria-label={"Time " + (i + 1) + " · Remove"}
                    onClick={() =>
                      change({
                        times:
                          times.length === 1
                            ? undefined
                            : times.filter((_, j) => j !== i),
                      })
                    }
                  >
                    <X />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="ve-link"
              disabled={times.length >= 30}
              onClick={() => {
                let people = times.length ? 1 : b.people || 1;
                while (times.some((t) => t.people === people)) people++;
                change({
                  maxMinutes: undefined,
                  times: [...times, { people, minutes: b.minutes ?? 0 }],
                });
              }}
            >
              <Plus />
              Add crew size
            </button>
          </section>
        </details>
      )}
    </>
  );
}

export function StateMachine({ site, block, change }: Properties) {
  const states = block.states ?? [];
  if (block.repeatCount)
    return <p>Clear Cycles per activity under Block before adding states.</p>;
  if (block.cargoAction)
    return (
      <p>
        This activity tracks cargo stock. Clear Stock action under Block before
        adding states.
      </p>
    );
  if (block.cargo)
    return (
      <p>
        This activity checks the cargo manifest in order. Remove the manifest
        under Block before adding states.
      </p>
    );
  if (block.times?.length)
    return (
      <p>
        This activity has times by crew size. Remove the rows under Block to use
        a state machine instead.
      </p>
    );
  function append() {
    const next = {
      id: uid(),
      name: "State " + (states.length + 1),
      minutes: states.length ? 0 : (block.minutes ?? 0),
    };
    change({
      states: [
        ...states.map((s, i) =>
          i === states.length - 1 && !s.next && !s.condition
            ? { ...s, next: next.id }
            : s,
        ),
        next,
      ],
    });
  }
  return (
    <>
      <p>
        The first state starts the activity. State times replace the fixed
        duration. The crew and resource stay reserved until the activity ends.
      </p>
      {states.map((s, index) => {
        const save = (patch: Partial<ProcessState>) =>
          change({
            states: states.map((row) =>
              row === s ? { ...row, ...patch } : row,
            ),
          });
        const nextName = states.find((t) => t.id === s.next)?.name ?? "End";
        const otherName =
          states.find((t) => t.id === s.otherwise)?.name ?? "End";
        return (
          <details
            key={s.id}
            className="ve-box"
            open={index === states.length - 1}
          >
            <summary>
              {index + 1} · {s.name} · {s.minutes} min
              <span className="ve-target">
                <ArrowRight />
                {s.condition
                  ? "Yes → " + nextName + " · No → " + otherName
                  : nextName}
              </span>
            </summary>
            <section>
              <Field
                label="State name"
                required
                limit={240}
                value={s.name}
                save={(name) => save({ name })}
              />
              <NumberField
                label="Minutes in state"
                value={s.minutes}
                save={(minutes) => save({ minutes })}
              />
              <Field
                label="Enter on signal (optional)"
                list="v7-signals"
                value={s.signal}
                save={(signal) => save({ signal: signal || undefined })}
              />
              <Condition site={site} rule={s} change={save} optional />
              <Choice
                label={s.condition ? "If yes" : "Afterwards"}
                value={s.next}
                options={states}
                empty="End"
                save={(next) => save({ next: next || undefined })}
              />
              {s.condition && (
                <Choice
                  label="If no"
                  value={s.otherwise}
                  options={states}
                  empty="End"
                  save={(otherwise) =>
                    save({ otherwise: otherwise || undefined })
                  }
                />
              )}
              <div className="ve-actions">
                {index > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      change({ states: [s, ...states.filter((t) => t !== s)] })
                    }
                  >
                    Set as start
                  </button>
                )}
                <button
                  type="button"
                  className="ve-danger"
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Remove state “" +
                          s.name +
                          "”? Transitions to it will point to End.",
                      )
                    )
                      return;
                    change({
                      states:
                        states.length === 1
                          ? undefined
                          : states
                              .filter((t) => t.id !== s.id)
                              .map((t) => ({
                                ...t,
                                next: t.next === s.id ? undefined : t.next,
                                otherwise:
                                  t.otherwise === s.id
                                    ? undefined
                                    : t.otherwise,
                              })),
                    });
                  }}
                >
                  <Trash2 />
                  Remove
                </button>
              </div>
            </section>
          </details>
        );
      })}
      <button
        type="button"
        className="ve-button"
        disabled={states.length >= 32}
        onClick={append}
      >
        <Plus />
        Add state
      </button>
    </>
  );
}

function LocalResources({
  model,
  block,
  reservable,
  onChange,
}: {
  model: ProcessGraph;
  block: ProcessBlock;
  reservable: boolean;
  onChange: (m: ProcessGraph) => void;
}) {
  const resources = model.resources ?? [];
  const used = (item: ProcessResource) =>
    model.blocks.filter((b) => usesResource(b, item.id));
  const related = resources.filter((item) => used(item).includes(block));
  const unused = resources.filter((item) => !used(item).length);
  const add = (field: "assetId" | "from" | "to" | "alternatives") => {
    const id = uid();
    onChange({
      ...model,
      resources: [
        ...resources,
        { id, name: "Resource " + (resources.length + 1), capacity: 1 },
      ],
      blocks: model.blocks.map((b) =>
        b === block
          ? {
              ...b,
              [field]:
                field === "alternatives" ? [...(b.alternatives ?? []), id] : id,
            }
          : b,
      ),
    });
  };
  return (
    <>
      {related.map((item) => {
        const patch = (changes: Partial<ProcessResource>) =>
          onChange({
            ...model,
            resources: resources.map((r) =>
              r === item ? { ...r, ...changes } : r,
            ),
          });
        return (
          <div key={item.id} className="vp-results">
            <strong>
              {item.name} · {used(item).length} uses
            </strong>
            <Field
              label="Resource name"
              limit={240}
              value={item.name}
              required
              save={(name) => patch({ name })}
            />
            <NumberField
              label="Capacity"
              min={1}
              max={1000}
              value={item.capacity}
              save={(capacity) => patch({ capacity })}
            />
            <p>Changes apply to every use of this resource in the process.</p>
          </div>
        );
      })}
      <details className="ve-box">
        <summary>Local resources</summary>
        <section>
          <p>
            For equipment or spaces outside the plant map, create a resource
            here and assign it to this step.
          </p>
          <button
            type="button"
            className="ve-button"
            disabled={resources.length >= 128}
            onClick={() => add("assetId")}
          >
            <Plus />
            Add resource
          </button>
          {reservable && (
            <button
              type="button"
              className="ve-link"
              disabled={
                resources.length >= 128 ||
                (block.alternatives?.length ?? 0) >= 128
              }
              onClick={() => add("alternatives")}
            >
              <Plus /> New alternative resource
            </button>
          )}
          {(block.cargoAction === "store" ||
            block.cargoAction === "supply") && (
            <button
              type="button"
              className="ve-link"
              disabled={resources.length >= 128}
              onClick={() => add("to")}
            >
              <Plus />{" "}
              {block.cargoAction === "supply"
                ? "New delivery point"
                : "New storage destination"}
            </button>
          )}
          {block.kind === "transport" &&
            (["from", "to"] as const).map((f) => (
              <button
                type="button"
                key={f}
                disabled={resources.length >= 128}
                className="ve-link"
                onClick={() => add(f)}
              >
                New {f === "from" ? "pickup" : "destination"}
              </button>
            ))}
          {unused.map((item) => (
            <button
              type="button"
              className="ve-danger"
              key={item.id}
              onClick={() =>
                onChange({
                  ...model,
                  resources: resources.filter((r) => r !== item),
                })
              }
            >
              <Trash2 />
              Remove unused {item.name}
            </button>
          ))}
        </section>
      </details>
    </>
  );
}
