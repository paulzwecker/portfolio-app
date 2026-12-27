import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  FlaskConical,
  GitBranch,
  Mail,
  Plus,
  Settings2,
  Truck,
  Unlink,
  X,
  Clock3,
  GitFork,
  GitMerge,
  Warehouse,
} from "lucide-react";
import { flowOwners, uid, type Point, type Site } from "./model";
import type { ProcessGraph, ProcessBlock, ProcessEdge } from "./process-v7";
import {
  canConnect,
  linkBlocks,
  labelFor,
  laboratory,
  outputs,
} from "./process-ports";
import { linkedRoot } from "./shared-process";
import { Choice } from "./v7-editor-fields";
import { compareBlock } from "./process-data-palette";

function usePicker() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return ref;
}

export function QuickInsert({
  model,
  site,
  source,
  port,
  position,
  save,
  close,
}: {
  model: ProcessGraph;
  site?: Site;
  source: string;
  port?: string;
  position: Point;
  save: (next: ProcessGraph, id: string) => void;
  close: () => void;
}) {
  const ref = usePicker();
  const b = model.blocks.find((x) => x.id === source)!;
  const selected = outputs(model, b).find((p) => p.id === port);
  const [error, warn] = useState("");
  const choices: [
    typeof Plus,
    Pick<ProcessBlock, "kind" | "name"> & Partial<ProcessBlock>,
  ][] = [
    [
      GitBranch,
      b.read ? compareBlock() : { kind: "decision", name: "Decision" },
    ],
    [Settings2, { kind: "activity", name: "Activity" }],
    [
      Truck,
      {
        kind: "transport",
        name: "Transport",
        inputRequired: true,
        owner: "Warehouse",
      },
    ],
    [
      FlaskConical,
      { kind: "activity", name: "Laboratory test", inputRequired: true },
    ],
    [Mail, { kind: "message", name: "Notification" }],
    [
      Warehouse,
      {
        kind: "transport",
        name: "Put into storage",
        inputRequired: true,
        owner: "Warehouse",
        people: 1,
        minutes: 10,
      },
    ],
    [Clock3, { kind: "wait", name: "Wait" }],
    [GitFork, { kind: "split", name: "Fork" }],
    [GitMerge, { kind: "join", name: "Join" }],
  ];
  const linked = linkedRoot(model, b.groupId);
  function insert(block: ProcessBlock) {
    const next = {
      ...block,
      id: uid(),
      position,
      groupId: linked ? linked.parentId : b.groupId,
    };
    const result = linkBlocks(
      { ...model, blocks: [...model.blocks, next] },
      b,
      next.id,
      port,
    );
    if (typeof result === "string") return warn(result);
    save(result, next.id);
    close();
  }
  return (
    <dialog
      className="ve-dialog"
      ref={ref}
      aria-label="Connect a new block"
      onCancel={close}
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <div className="ve-heading">
          <strong>Connect a new block</strong>
          <button type="button" aria-label="Cancel" onClick={close}>
            <X />
          </button>
        </div>
        <p>
          {b.name} {selected && " · " + selected.name} → Choose the next step
        </p>
        <div className="ve-kinds">
          {choices.map(([Icon, def]) => {
            const option = { ...def, id: "" };
            if (!canConnect(model, b, option, port)) return null;
            return (
              <button
                type="button"
                key={def.name}
                onClick={() =>
                  insert(
                    Icon === FlaskConical
                      ? {
                          ...laboratory(),
                          assetId: site?.assets.find((a) => a.kind === "lab")
                            ?.id,
                        }
                      : option,
                  )
                }
              >
                <Icon size={16} />
                {def.name}
              </button>
            );
          })}
        </div>
        {error && <p role="alert">{error}</p>}
      </form>
    </dialog>
  );
}

export function FlowDialog({
  model,
  edge,
  save,
  close,
}: {
  model: ProcessGraph;
  edge: ProcessEdge;
  save: (next: ProcessGraph) => void;
  close: () => void;
}) {
  const ref = usePicker();
  const [draft, set] = useState(edge);
  const source = model.blocks.find((b) => b.id === edge.from)!;
  const target = model.blocks.find((b) => b.id === edge.to)!;
  const locked = linkedRoot(model, source.groupId)?.shared?.members.some(
    (m) => m.id === edge.to,
  );
  const update = (patch: Partial<ProcessEdge>) => set({ ...draft, ...patch });
  const apply = (remove = false) => {
    save({
      ...model,
      edges: remove
        ? model.edges.filter((e) => e !== edge)
        : model.edges.map((e) => (e === edge ? draft : e)),
    });
    close();
  };
  const number = (
    label: string,
    key: "people" | "minutes" | "retryLimit",
    max: number,
  ) => (
    <label>
      {label}
      <input
        type="number"
        step={1}
        min={0}
        max={max}
        defaultValue={draft[key] ?? 0}
        onChange={(e) => update({ [key]: e.target.valueAsNumber || undefined })}
      />
    </label>
  );
  const type = draft.kind ?? "control";
  const materialOnly = target.inputRequired && edge.kind === "material";
  return (
    <dialog
      className="ve-dialog"
      ref={ref}
      aria-label="Flow properties"
      onCancel={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!locked) apply();
        }}
      >
        <div className="ve-heading">
          <strong>Flow properties</strong>
          <button type="button" aria-label="Close flow" onClick={close}>
            <X />
          </button>
        </div>
        <strong>
          {source.name}
          {edge.when && " · " + labelFor(model, source, edge.when)}{" "}
          <ArrowRight size={14} /> {target.name}
        </strong>
        {edge.mapSource && (
          <p>
            <strong>VSM source</strong> {edge.mapSource}
          </p>
        )}
        {locked && <p>Open Edit shared process to change this connection.</p>}
        <fieldset className="vp-flow" disabled={locked}>
          <label>
            Label
            <input
              value={draft.name ?? ""}
              maxLength={240}
              placeholder="e.g. Release request"
              onChange={(e) => update({ name: e.target.value || undefined })}
            />
          </label>
          <div className="ve-pair">
            <Choice
              label="Connection"
              value={type}
              options={[
                { id: "control", name: "Workflow" },
                { id: "material", name: "Material flow" },
                { id: "information", name: "Information flow" },
              ].filter(
                (o) =>
                  o.id === type ||
                  (!materialOnly &&
                    (o.id !== "material" ||
                      (source.kind !== "decision" &&
                        outputs(model, source)[0]?.kind !== "information"))),
              )}
              save={(v) => update({ kind: v as ProcessEdge["kind"] })}
            />
            <Choice
              label="Owner"
              value={draft.owner}
              empty={
                type === "material"
                  ? "Automatic · Warehouse"
                  : "Automatic · Production"
              }
              options={flowOwners.map((id) => ({ id, name: id }))}
              save={(v) => update({ owner: flowOwners.find((x) => x === v) })}
            />
          </div>
          <p>
            Owner sets which team supplies people. Only enter extra handover
            work here. Leave both at zero for automatic delivery or work already
            in a block.
          </p>
          <div className="ve-pair">
            {number("Handover (min)", "minutes", 1000000)}
            {number("People", "people", 30)}
          </div>
          {source.kind === "decision" && (
            <>
              <label>
                Repeat this path
                <select
                  value={draft.retryLimit ? "yes" : "no"}
                  onChange={(e) =>
                    update({
                      retryLimit: e.target.value === "yes" ? 1 : undefined,
                    })
                  }
                >
                  <option value="no">Continue normally</option>
                  <option value="yes">Return to the test</option>
                </select>
              </label>
              {draft.retryLimit !== undefined && (
                <>
                  <label>
                    Maximum retests
                    <input
                      type="number"
                      min="1"
                      max="10"
                      required
                      step="1"
                      defaultValue={draft.retryLimit}
                      onChange={(e) => {
                        if (e.target.validity.valid)
                          update({ retryLimit: e.target.valueAsNumber });
                      }}
                    />
                  </label>
                  <p>
                    If the limit is reached, the lot stays blocked for review.
                  </p>
                </>
              )}
            </>
          )}
        </fieldset>
        {!locked && (
          <div className="ve-actions">
            <button
              type="button"
              className="ve-danger"
              onClick={() => apply(true)}
            >
              <Unlink />
              Disconnect
            </button>
            <button type="submit" className="ve-button ve-primary">
              Apply flow
            </button>
          </div>
        )}
      </form>
    </dialog>
  );
}
