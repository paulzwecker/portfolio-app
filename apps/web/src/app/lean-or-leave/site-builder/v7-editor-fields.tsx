import { useState } from "react";
import { ArrowRight, MapPin, Plus, Trash2, X } from "lucide-react";
import { isMachine, uid, type Site } from "./model";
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
  crew: "Qualified operators available",
  signal: "Signal received",
  suspect: "Quality concern",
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

export function Choice({
  label,
  value,
  save,
  options,
  empty,
}: {
  label: string;
  value?: string;
  save: (v: string) => void;
  options: { id: string; name: string }[];
  empty?: string;
}) {
  return (
    <label>
      {label}
      <select value={value ?? ""} onChange={(e) => save(e.target.value)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {value && !options.some((o) => o.id === value) && (
          <option value={value}>Missing · {value}</option>
        )}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}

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
        options={Object.entries(conditions).map(([id, name]) => ({ id, name }))}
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
  block: ProcessBlock;
  change: (patch: Partial<ProcessBlock>) => void;
  onLocate?: (id: string) => void;
};
export function BlockFields({
  site,
  model,
  block: b,
  change,
  onLocate,
}: Properties) {
  const { kind } = b;
  const assets = site.assets.filter(
    (a) => a.kind !== "wall" && a.kind !== "road",
  );
  const machines = assets.filter(isMachine);
  const resources = [...(model.resources ?? []), ...assets];
  const control = ["decision", "split", "join"].includes(kind);
  const times = b.times ?? [],
    states = b.states ?? [];
  const machine = machines.find((a) => a.id === b.assetId);
  return (
    <>
      {kind === "decision" && (
        <>
          <Condition site={site} rule={b} change={change} />
          <p>Set one transition for Yes and one for No to define both paths.</p>
        </>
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
            empty="Choose location"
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
            empty="Any load"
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
      {(kind === "message" || kind === "event" || kind === "wait") && (
        <>
          <Field
            label={kind === "wait" ? "Wait for signal" : "Send signal"}
            value={b.signal}
            list="v7-signals"
            save={(signal) => change({ signal: signal || undefined })}
            placeholder="e.g. Inspection request"
          />
          <p>
            {kind === "wait"
              ? "The waiting period begins when the signal arrives. Without a signal, only the duration applies."
              : "A signal with the same name can release a waiting step."}
          </p>
        </>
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
                  label="Duration (min)"
                  value={b.minutes ?? 0}
                  save={(minutes) => change({ minutes })}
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
          <Choice
            label="Reserve resource"
            options={resources}
            empty="No reservation"
            value={b.assetId}
            save={(assetId) => change({ assetId: assetId || undefined })}
          />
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
        <Choice
          label="Qualification"
          options={machines}
          empty={
            machine
              ? "Same as machine · " + machine.name
              : "Any qualified operator"
          }
          value={b.skillId}
          save={(skillId) => change({ skillId: skillId || undefined })}
        />
      )}
      <NumberField
        label="Priority (0–100, highest first)"
        max={100}
        value={b.priority ?? 0}
        save={(priority) => change({ priority })}
      />
      {kind === "activity" && !states.length && (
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

export function ResourceFields({
  model,
  onChange,
}: {
  model: ProcessGraph;
  onChange: (model: ProcessGraph) => void;
}) {
  const [picked, setPicked] = useState<string>();
  const items = model.resources ?? [];
  return (
    <>
      <p>
        Shared spaces, devices and vehicles supplement the machines on the plant
        map. Each step occupies one slot of its chosen resource.
      </p>
      {items.map((item) => {
        const save = (patch: Partial<ProcessResource>) =>
          onChange({
            ...model,
            resources: items.map((r) =>
              r === item ? { ...item, ...patch } : r,
            ),
          });
        const uses = model.blocks.filter(
          (b) =>
            b.assetId === item.id || b.from === item.id || b.to === item.id,
        );
        return (
          <details key={item.id} className="ve-box" open={picked === item.id}>
            <summary>
              {item.name} · {item.capacity}×
            </summary>
            <section>
              <Field
                label="Resource name"
                required
                limit={240}
                value={item.name}
                save={(name) => save({ name })}
              />
              <NumberField
                label="Capacity"
                min={1}
                max={1000}
                value={item.capacity}
                save={(capacity) => save({ capacity })}
              />
              {uses.length > 0 ? (
                <p>
                  Before removing, unassign from{" "}
                  {uses.map((b) => b.name).join(", ")}.
                </p>
              ) : (
                <button
                  type="button"
                  className="ve-danger"
                  onClick={() => {
                    if (
                      window.confirm(
                        "“" + item.name + "” will be removed. Continue?",
                      )
                    )
                      onChange({
                        ...model,
                        resources: items.filter((i) => i.id !== item.id),
                      });
                  }}
                >
                  <Trash2 />
                  Remove resource
                </button>
              )}
            </section>
          </details>
        );
      })}
      <button
        type="button"
        className="ve-button"
        disabled={items.length >= 128}
        onClick={() => {
          const id = uid();
          setPicked(id);
          onChange({
            ...model,
            resources: [
              ...items,
              { id, name: "Resource " + (items.length + 1), capacity: 1 },
            ],
          });
        }}
      >
        <Plus />
        Add resource
      </button>
    </>
  );
}
