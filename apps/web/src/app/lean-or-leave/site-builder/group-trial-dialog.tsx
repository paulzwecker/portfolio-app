import { DemandLog } from "./demand-log";
import { CycleLog } from "./cycle-log";
import { CargoLog } from "./cargo-log";
import { ReservationLog } from "./reservation-log";
import { reachedHold } from "./process-ports";
import {
  trialFields,
  trialFacts,
  TrialReads,
  type ReadOverrides,
} from "./trial-reads";
import { materialTrial, type ReceiptChoices } from "./material-trial";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  CircleCheck,
  FlaskConical,
  X,
} from "lucide-react";
import { groupTrial } from "./group-trial";
import type { Site } from "./model";
import {
  simulateProcess,
  type ProcessGraph,
  type ProcessGroup,
} from "./process-v7";

export function GroupTrialDialog({
  model,
  site,
  group,
  productId,
  close,
}: {
  model: ProcessGraph;
  site: Site;
  group: ProcessGroup;
  productId?: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const [seed, setSeed] = useState(1);
  const [signals, send] = useState("");
  const trial = useMemo(() => groupTrial(model, group), [model, group]);
  const [values, change] = useState<ReadOverrides>();
  const fields = useMemo(() => trialFields(trial.graph, model), [trial, model]);
  const [selected, select] = useState(new Map<string, string>());
  const { inherited, choices, scopes } = useMemo(() => {
    const choices = new Map<string, ReceiptChoices>();
    const inherited = fields.length
      ? materialTrial(
          site,
          model,
          site.products.find((p) => p.id === productId) ?? site.products[0],
          trial.graph.blocks.some((b) => b.flowRole === "inventory")
            ? undefined
            : choices,
        )
      : undefined;
    const scopes = new Set(fields.flatMap((f) => choices.get(f.id) ?? []));
    return { inherited, choices, scopes };
  }, [fields, model, productId, site, trial]);
  const result = useMemo(
    () =>
      simulateProcess(site, trial.graph, {
        productId,
        seed,
        facts: trialFacts(fields, values, inherited, choices, selected),
        signals: signals
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    [
      trial,
      site,
      productId,
      seed,
      signals,
      fields,
      values,
      inherited,
      choices,
      selected,
    ],
  );
  const done = new Set(
    result.steps.filter((s) => s.state === "done").map((s) => s.blockId),
  );
  const boundary = new Set(
    [...trial.inputs, ...trial.outputs].map((b) => b.id),
  );
  const hold = reachedHold(trial.graph, result);
  const names = new Map(trial.graph.blocks.map((b) => [b.id, b.name]));
  const events = result.events.filter(
    (e) => !boundary.has(e.blockId) && e.state === "done",
  );
  return (
    <dialog
      className="ve-dialog"
      ref={ref}
      aria-label="Test group"
      onCancel={close}
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <div className="ve-heading">
          <strong>
            <FlaskConical />
            {group.name}
          </strong>
          <button type="button" aria-label="Close group test" onClick={close}>
            <X />
          </button>
        </div>
        <p>
          Isolated run · Early shift. Incoming flows arrive at minute zero. Only
          steps inside this group use time and staff. Storage limits still
          apply.
        </p>
        <div className="vp-results">
          <strong>Inputs · {trial.inputs.length}</strong>
          {trial.inputs.map((b) => (
            <div key={b.id}>
              <ArrowDownRight size={14} /> {b.name}
            </div>
          ))}
          {[...scopes].map((scope) =>
            scope.lots.length === 1 ? (
              <p key={scope.inventoryId}>
                {scope.material} · {scope.lots[0].name}
              </p>
            ) : (
              <label key={scope.inventoryId}>
                Delivery · {scope.material}
                <select
                  value={selected.get(scope.inventoryId) ?? ""}
                  onChange={(e) => {
                    select(
                      new Map(selected).set(scope.inventoryId, e.target.value),
                    );
                    change(undefined);
                  }}
                >
                  <option value="">Select a delivery…</option>
                  {scope.lots.map((lot) => (
                    <option key={lot.id} value={lot.id}>
                      {lot.name}
                    </option>
                  ))}
                </select>
              </label>
            ),
          )}
          <label>
            Initial signals
            <input
              placeholder="Separate with commas"
              maxLength={240}
              value={signals}
              onChange={(e) => send(e.target.value)}
            />
          </label>
        </div>
        {!!fields.length && (
          <details className="ve-box">
            <summary>Scenario inputs{values && " · Modified"}</summary>
            <section>
              <TrialReads
                fields={fields}
                site={site}
                values={values}
                change={change}
                group
              />
              {values && (
                <button
                  type="button"
                  className="ve-link"
                  onClick={() => change(undefined)}
                >
                  Reset scenario inputs
                </button>
              )}
            </section>
          </details>
        )}
        <div className="vp-total">
          <strong>
            {hold
              ? "Lot on hold · " + hold.name
              : result.complete
                ? "Complete"
                : "Incomplete"}{" "}
            · {result.duration} min · {result.personMinutes} person-min
          </strong>
          {trial.graph.blocks.some(
            (b) => b.outcomes || b.maxMinutes !== undefined,
          ) && (
            <button
              type="button"
              className="ve-button"
              onClick={() => setSeed(seed + 1)}
            >
              Next draw
            </button>
          )}
        </div>
        {result.issues.length > 0 && (
          <p role="alert">{result.issues.join(" · ")}</p>
        )}
        {result.steps
          .filter((s) => s.state === "blocked")
          .map((s) => (
            <p key={s.blockId}>
              {names.get(s.blockId)} · {s.reason}
            </p>
          ))}
        <div className="vp-results">
          <strong>Outputs · {trial.outputs.length}</strong>
          {trial.outputs.map((b) => (
            <div className="vp-total" key={b.id}>
              <span>
                <ArrowUpRight size={14} /> {b.name}
              </span>
              <span data-valid={done.has(b.id)}>
                {done.has(b.id) ? "Sent" : "Not sent"}
              </span>
            </div>
          ))}
          {!trial.outputs.length && (
            <p>No outgoing connections leave this group.</p>
          )}
        </div>
        <ReservationLog
          site={site}
          graph={model}
          result={result}
          minute={result.duration}
        />
        <CargoLog
          site={site}
          graph={model}
          result={result}
          minute={result.duration}
        />
        <DemandLog
          trial
          site={site}
          graph={model}
          result={result}
          minute={result.duration}
        />
        <CycleLog
          site={site}
          graph={model}
          result={result}
          minute={result.duration}
        />
        <details className="ve-box" open={events.length <= 5}>
          <summary>Completed steps · {events.length}</summary>
          <section>
            {events.map((e, i) => (
              <div className="vp-total" key={i}>
                <span>
                  <CircleCheck size={14} /> {names.get(e.blockId)}{" "}
                  {e.reason !== "Complete" && " · " + e.reason}
                </span>
                <strong>{e.at} min</strong>
              </div>
            ))}
          </section>
        </details>
      </form>
    </dialog>
  );
}
