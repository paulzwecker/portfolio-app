import { ArrowDownUp, Plus, X } from "lucide-react";
import { comparisonSymbols } from "./process-data";
import { uid, type Site } from "./model";
import { hierarchy } from "./v7-editor-layout";
import {
  canConnect,
  linkBlocks,
  labOutcomes,
  outputs,
  resultSource,
} from "./process-ports";
import type {
  ProcessGraph,
  ProcessBlock,
  ResultOption,
  Comparison,
} from "./process-v7";
import "./process-results.css";

type Fields = {
  model: ProcessGraph;
  block: ProcessBlock;
  change: (patch: Partial<ProcessBlock>) => void;
};
function Decimal({
  value,
  label,
  save,
  percentage = false,
}: {
  value: number;
  label: string;
  save: (n: number) => void;
  percentage?: boolean;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        key={value}
        defaultValue={value}
        min={percentage ? 0 : -1000000000}
        max={percentage ? 100 : 1000000000}
        step="any"
        required
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const el = e.currentTarget;
          if (el.validity.valid && Number.isFinite(el.valueAsNumber))
            save(el.valueAsNumber);
          else el.value = String(value);
        }}
      />
    </label>
  );
}

function Options({ model, block: b, change }: Fields) {
  const rows = b.outcomes!;
  const decisions =
    b.kind === "decision"
      ? [b.id]
      : model.edges.filter((e) => e.from === b.id).map((e) => e.to);
  const total = Number(rows.reduce((n, o) => n + o.probability, 0).toFixed(6));
  const set = (outcomes: ResultOption[]) =>
    change({ outcomes, outcomeSource: undefined });
  return (
    <div className="vp-results">
      <div className="vp-total">
        <strong>Outcomes</strong>
        <span data-valid={total === 100} aria-live="polite">
          {total}% of 100%
        </span>
      </div>
      <div className="vp-sizes" aria-hidden>
        {rows.map((o) => (
          <i key={o.id} style={{ width: o.probability + "%" }} />
        ))}
      </div>
      {rows.map((o, i) => {
        const linked = model.edges.some(
          (e) => decisions.includes(e.from) && e.when === o.id,
        );
        const patch = (change: Partial<ResultOption>) =>
          set(rows.map((row) => (row === o ? { ...row, ...change } : row)));
        return (
          <div key={o.id} className="vp-row">
            <label>
              Result {i + 1}
              <input
                key={o.name}
                defaultValue={o.name}
                maxLength={80}
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (name && name !== o.name) patch({ name });
                  else e.target.value = o.name;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
            </label>
            <Decimal
              value={o.probability}
              label={"Chance " + (i + 1) + " (%)"}
              percentage
              save={(probability) => {
                if (probability !== o.probability) patch({ probability });
              }}
            />
            <button
              type="button"
              aria-label={"Remove " + o.name}
              title={linked ? "Disconnect this branch first" : "Remove result"}
              disabled={rows.length <= 2 || linked}
              onClick={() => set(rows.filter((row) => row !== o))}
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
      {rows.length < 6 && (
        <button
          type="button"
          className="ve-link"
          onClick={() =>
            set([
              ...rows,
              {
                id: uid(),
                name: "Result " + (rows.length + 1),
                probability: 0,
              },
            ])
          }
        >
          <Plus size={15} />
          Add result
        </button>
      )}
      <p>
        {total === 100
          ? "One draw per attempt. Test specific outcomes under Simulation."
          : "Set probabilities to a total of 100% to simulate."}
      </p>
    </div>
  );
}

export function ActivityResults(props: Fields) {
  const { block: b, change, model } = props;
  const m = b.measurement;
  const hasBranches = model.edges.some(
    (e) =>
      e.from === b.id &&
      model.blocks.some(
        (d) =>
          d.id === e.to &&
          d.kind === "decision" &&
          !d.condition &&
          !d.outcomes &&
          model.edges.some((out) => out.from === d.id),
      ),
  );
  return (
    <>
      <label>
        Output
        <select
          value={b.outcomes ? "outcomes" : m ? "measurement" : "task"}
          disabled={hasBranches}
          onChange={(e) =>
            change({
              outcomeSource: undefined,
              outcomes:
                e.target.value === "outcomes" ? labOutcomes() : undefined,
              measurement:
                e.target.value === "measurement"
                  ? { name: "Measurement", value: 0, unit: "" }
                  : undefined,
            })
          }
        >
          <option value="task">Task completion or material</option>
          <option value="outcomes">Named results with probabilities</option>
          <option value="measurement">Numeric measurement</option>
        </select>
      </label>
      {hasBranches && (
        <p>Disconnect the decision paths before changing the output type.</p>
      )}
      {b.outcomes && <Options {...props} />}
      {m && (
        <div className="vp-results">
          <label>
            Measurement name
            <input
              key={m.name}
              maxLength={80}
              defaultValue={m.name}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name) change({ measurement: { ...m, name } });
                else e.target.value = m.name;
              }}
            />
          </label>
          <div className="ve-pair">
            <Decimal
              label="Measured value"
              value={m.value}
              save={(value) => {
                if (m.value !== value) change({ measurement: { ...m, value } });
              }}
            />
            <label>
              Unit
              <input
                maxLength={24}
                key={m.unit}
                defaultValue={m.unit}
                onBlur={(e) =>
                  change({ measurement: { ...m, unit: e.target.value.trim() } })
                }
              />
            </label>
          </div>
          <p>
            Connect this measurement to a decision to compare it with a limit.
          </p>
        </div>
      )}
    </>
  );
}

export function DecisionFields({
  rule,
  ...props
}: Fields & { rule: React.ReactNode }) {
  const { block: b, change, model } = props;
  const source = resultSource(model, b);
  const m = source?.measurement;
  const connected = model.blocks.find((other) =>
    model.edges.some((e) => e.from === other.id && e.to === b.id),
  );
  const mode = b.condition ? "rule" : b.outcomes ? "custom" : "input";

  const compare = b.compare ?? { operator: "gte", value: m?.value ?? 0 };
  const wired = model.edges.some((e) => e.from === b.id);
  return (
    <>
      <label>
        Decide using
        <select
          value={mode}
          disabled={wired}
          onChange={(e) => {
            const v = e.target.value;
            change({
              condition: v === "rule" ? "signal" : undefined,
              outcomeSource: undefined,
              value: undefined,
              outcomes:
                v === "custom"
                  ? [
                      { id: uid(), name: "Accept", probability: 50 },
                      { id: uid(), name: "Review", probability: 50 },
                    ]
                  : undefined,
              compare: v === "input" && m ? compare : undefined,
            });
          }}
        >
          <option value="input">Connected result</option>
          <option value="rule">Plant or signal rule</option>
          <option value="custom">Custom outcomes</option>
        </select>
      </label>
      {mode === "rule" ? (
        rule
      ) : mode === "custom" ? (
        <Options {...props} />
      ) : !source ? (
        <p>
          {connected?.kind === "activity" ? (
            <>
              Open “{connected.name}” and choose Named results or Numeric
              measurement under Output.{" "}
            </>
          ) : (
            <>Drag a result from a test or activity to this block. </>
          )}
          You can also define custom outcomes here.
        </p>
      ) : (
        <div className="vp-results">
          <strong>{source.name}</strong>
          {m ? (
            <>
              <p>
                {m.name} · {m.value} {m.unit}
              </p>
              <label>
                Comparison
                <select
                  value={b.compare?.operator ?? ""}
                  onChange={(e) =>
                    change({
                      compare: {
                        ...compare,
                        operator: e.target.value as Comparison["operator"],
                      },
                    })
                  }
                >
                  {!b.compare && <option value="">Choose comparison</option>}
                  <option value="lt">Less than</option>
                  <option value="lte">At most</option>
                  <option value="eq">Equal to</option>
                  <option value="gte">At least</option>
                  <option value="gt">Greater than</option>
                </select>
              </label>
              <Decimal
                label={"Limit " + m.unit}
                value={compare.value}
                save={(value) => change({ compare: { ...compare, value } })}
              />
            </>
          ) : (
            <p>
              The test owns the results and probabilities. Edit them on the
              source block.
            </p>
          )}
        </div>
      )}
      <DecisionPaths model={model} block={b} locked={wired} />
    </>
  );
}

function DecisionPaths({
  model,
  block: b,
  locked,
}: {
  model: ProcessGraph;
  block: ProcessBlock;
  locked?: boolean;
}) {
  const paths = outputs(model, b);
  if (!paths.length) return null;
  return (
    <div className="vp-results">
      <strong>Connect each output</strong>
      {paths.map((o) => {
        const edge = model.edges.find(
          (e) => e.from === b.id && e.when === o.id,
        );
        return (
          <div key={o.id} className="vp-total">
            <span>{o.name}</span>
            <span data-valid={!!edge}>
              {edge ? model.blocks.find((t) => t.id === edge.to)?.name : "Open"}
            </span>
          </div>
        );
      })}
      {locked && (
        <p>To change the decision type, disconnect its paths first.</p>
      )}
    </div>
  );
}

export function CompareFields({
  site,
  model,
  block,
  change,
  saveGraph,
}: Fields & { site: Site; saveGraph?: (m: ProcessGraph) => void }) {
  const tree = hierarchy(model);
  const predicate = block.predicate!;
  const incoming = model.edges.filter((edge) => edge.to === block.id);
  const fixed = predicate.value !== undefined;
  const operands = incoming.map((edge) =>
    model.blocks.find((b) => b.id === edge.from),
  );
  const missing = incoming.length < (fixed ? 1 : 2);
  const choices =
    missing && saveGraph
      ? model.blocks.filter((b) => b.read && canConnect(model, b, block))
      : [];
  return (
    <>
      <label>
        Compare with
        <select
          value={fixed ? "limit" : "read"}
          disabled={incoming.length > 1}
          onChange={(e) =>
            change({
              predicate:
                e.target.value === "limit"
                  ? { ...predicate, value: 1 }
                  : { operator: predicate.operator },
            })
          }
        >
          <option value="read">Another read</option>
          <option value="limit">Fixed value</option>
        </select>
      </label>
      <label>
        Comparison
        <select
          value={predicate.operator}
          onChange={(e) =>
            change({
              predicate: {
                ...predicate,
                operator: e.target.value as Comparison["operator"],
              },
            })
          }
        >
          <option value="lt">&lt; Less than</option>
          <option value="lte">≤ At most</option>
          <option value="eq">= Equal to</option>
          <option value="gte">≥ At least</option>
          <option value="gt">&gt; Greater than</option>
        </select>
      </label>
      {fixed && (
        <Decimal
          label="Comparison value"
          value={predicate.value!}
          save={(value) => change({ predicate: { ...predicate, value } })}
        />
      )}
      <div className="vp-results">
        <strong aria-live="polite">
          {operands[0]?.name ?? "Input 1"}{" "}
          {comparisonSymbols[predicate.operator]}{" "}
          {fixed ? predicate.value : (operands[1]?.name ?? "Input 2")}
        </strong>
        {missing &&
          (choices.length ? (
            <label>
              Connect input {incoming.length + 1}
              <select
                value=""
                onChange={(e) => {
                  const source = choices.find((b) => b.id === e.target.value);
                  if (!source) return;
                  const linked = linkBlocks(model, source, block.id);
                  if (typeof linked !== "string") saveGraph?.(linked);
                }}
              >
                <option value="">Choose a read</option>
                {choices.map((b) => (
                  <option key={b.id} value={b.id}>
                    {[
                      b.name,
                      b.materialId &&
                        site.materials?.find((m) => m.id === b.materialId)
                          ?.name,
                      b.read === "crew" && (b.owner ?? "Production"),
                      b.groupId && tree.label(b.groupId),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p>
              Add a read from Data &amp; logic and connect it to input{" "}
              {incoming.length + 1}.
            </p>
          ))}
        {!fixed && incoming.length === 2 && saveGraph && (
          <>
            <button
              type="button"
              className="ve-link"
              onClick={() =>
                saveGraph({
                  ...model,
                  edges: model.edges.map((edge) =>
                    edge === incoming[0]
                      ? incoming[1]
                      : edge === incoming[1]
                        ? incoming[0]
                        : edge,
                  ),
                })
              }
            >
              <ArrowDownUp /> Swap inputs
            </button>
            <p>
              Disconnect one input in Transitions to compare against a fixed
              value.
            </p>
          </>
        )}
      </div>
      <DecisionPaths block={block} model={model} />
    </>
  );
}
