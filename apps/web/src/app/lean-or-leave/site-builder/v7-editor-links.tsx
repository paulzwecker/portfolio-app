import {
  ArrowDown,
  ArrowUpRight,
  BetweenVerticalStart,
  Link2,
  Unlink,
} from "lucide-react";
export { linkBlocks } from "./process-ports";
import { outputs, labelFor } from "./process-ports";
import type { ProcessGraph, ProcessBlock, ProcessEdge } from "./process-v7";
import { Choice } from "./v7-editor-fields";
import { hierarchy, type Projection } from "./v7-editor-layout";

const flows = [
  { id: "control", name: "Workflow" },
  { id: "material", name: "Material flow" },
  { id: "information", name: "Information flow" },
];
function caption(model: ProcessGraph, edge: ProcessEdge) {
  const block = model.blocks.find((b) => b.id === edge.from);
  return [
    edge.when && block ? labelFor(model, block, edge.when) : undefined,
    flows.find((f) => f.id === (edge.kind ?? "control"))?.name,
    edge.name,
    edge.owner,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function GroupLinks({
  model,
  view,
  navigate,
}: {
  model: ProcessGraph;
  view: Projection;
  navigate: (id: string) => void;
}) {
  const blocks = new Map(model.blocks.map((b) => [b.id, b]));
  const links = model.edges.filter((e) => {
    const a = view.visible.get(e.from),
      b = view.visible.get(e.to);
    return a !== b && blocks.has(e.from) && blocks.has(e.to);
  });
  const tree = hierarchy(model);
  function node(id: string) {
    const block = blocks.get(id)!;
    return (
      <button type="button" className="ve-jump" onClick={() => navigate(id)}>
        <span>
          <small>{tree.label(block.groupId)}</small>
          {block.name}
        </span>
        <ArrowUpRight />
      </button>
    );
  }
  if (!links.length) return null;
  return (
    <details className="ve-box" open={links.length <= 5}>
      <summary>Transitions · {links.length}</summary>
      {links.map((edge, i) => (
        <section key={i}>
          {node(edge.from)}
          <span className="ve-target">
            <ArrowDown />
            {caption(model, edge)}
          </span>
          {node(edge.to)}
        </section>
      ))}
    </details>
  );
}

export function BlockLinks({
  model,
  block,
  save,
  navigate,
  link,
  begin,
  insert,
  editFlow,
}: {
  model: ProcessGraph;
  block: ProcessBlock;
  save: (m: ProcessGraph) => void;
  navigate: (id: string) => void;
  link: (id: string) => void;
  begin: () => void;
  insert: (edge: ProcessEdge) => void;
  editFlow: (edge: ProcessEdge) => void;
}) {
  const tree = hierarchy(model);
  const shared = tree.path(block.groupId).find((g) => g.shared)?.shared;
  const internal = (other: string) =>
    !!shared?.members.some((m) => m.id === other);
  const all = model.edges;
  const incoming = all.filter((e) => e.to === block.id);
  const outgoing = all.filter((e) => e.from === block.id);
  const outcomes = outputs(model, block);
  const full =
    (block.kind === "decision" && outgoing.length >= outcomes.length) ||
    model.edges.length >= 1024;
  const candidates = model.blocks
    .filter((b) => b !== block && !internal(b.id))
    .map((b) => ({ ...b, name: tree.label(b.groupId) + " › " + b.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
  function targets(edge?: ProcessEdge) {
    return candidates.filter(
      (b) => !outgoing.some((e) => e !== edge && e.to === b.id),
    );
  }
  function display(edge: ProcessEdge, output: boolean) {
    const neighbor = model.blocks.find(
      (b) => b.id === (output ? edge.to : edge.from),
    );
    const patch = (p: Partial<ProcessEdge>) =>
      save({
        ...model,
        edges: all.map((e) => (e === edge ? { ...edge, ...p } : e)),
      });
    return (
      <div key={all.indexOf(edge)} className="ve-path">
        <small>{caption(model, edge)}</small>
        {neighbor ? (
          <button
            type="button"
            className="ve-jump"
            onClick={() => navigate(neighbor.id)}
          >
            <span>
              <small>{tree.label(neighbor.groupId)}</small>
              {neighbor.name}
            </span>
            <ArrowUpRight />
          </button>
        ) : (
          <p>Missing source or destination.</p>
        )}
        {neighbor && internal(neighbor.id) ? (
          <small>Shared transition</small>
        ) : (
          <details className="ve-box">
            <summary>Edit transition</summary>
            <section>
              <button
                type="button"
                className="ve-button"
                onClick={() => editFlow(edge)}
              >
                Flow properties
              </button>
              {output && (
                <>
                  <Choice
                    label="Destination"
                    options={targets(edge)}
                    value={edge.to}
                    save={(to) => patch({ to })}
                  />
                  {block.kind === "decision" && (
                    <Choice
                      label="Output"
                      options={outcomes}
                      value={edge.when}
                      save={(when) =>
                        save({
                          ...model,
                          edges: all.map((e) =>
                            e.from !== block.id ||
                            (e !== edge && e.when !== when)
                              ? e
                              : {
                                  ...e,
                                  when:
                                    e === edge
                                      ? (when as ProcessEdge["when"])
                                      : edge.when,
                                },
                          ),
                        })
                      }
                    />
                  )}
                  <button
                    type="button"
                    className="ve-link"
                    disabled={
                      !!shared ||
                      !neighbor ||
                      !!neighbor.predicate ||
                      model.blocks.length >= 512 ||
                      all.length >= 1024
                    }
                    onClick={() => insert(edge)}
                  >
                    <BetweenVerticalStart />
                    Insert block between
                  </button>
                </>
              )}
              <button
                type="button"
                className="ve-danger"
                onClick={() =>
                  save({ ...model, edges: all.filter((e) => e !== edge) })
                }
              >
                <Unlink />
                Disconnect
              </button>
            </section>
          </details>
        )}
      </div>
    );
  }
  return (
    <>
      <strong>Outputs · {outgoing.length}</strong>
      <p>Select an arrow on the canvas to set its owner and handover time.</p>
      {!full && (
        <>
          <Choice
            label="Connect to destination"
            value=""
            options={targets()}
            empty="Choose block …"
            save={link}
          />
          <button type="button" className="ve-button" onClick={begin}>
            <Link2 />
            Select destination in diagram
          </button>
        </>
      )}
      {outgoing.map((e) => display(e, true))}
      {!outgoing.length && <p>This path ends here.</p>}
      <strong>Inputs · {incoming.length}</strong>
      {incoming.map((e) => display(e, false))}
      {!incoming.length && (
        <p>
          {block.predicate
            ? "Connect the reads required by this comparison."
            : "Without an input, the block starts immediately."}
        </p>
      )}
    </>
  );
}
