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
  const result = useMemo(
    () =>
      simulateProcess(site, trial.graph, {
        productId,
        seed,
        signals: signals
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    [trial, site, productId, seed, signals],
  );
  const done = new Set(
    result.steps.filter((s) => s.state === "done").map((s) => s.blockId),
  );
  const boundary = new Set(
    [...trial.inputs, ...trial.outputs].map((b) => b.id),
  );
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
        <div className="vp-total">
          <strong>
            {result.complete ? "Complete" : "Incomplete"} · {result.duration}{" "}
            min · {result.personMinutes} person-min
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
