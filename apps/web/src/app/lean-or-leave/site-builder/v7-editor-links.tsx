import {
  ArrowDown,
  ArrowUpRight,
  BetweenVerticalStart,
  Link2,
  Unlink,
} from "lucide-react";
import type { ProcessGraph, ProcessBlock, ProcessEdge } from "./process-v7";
import { Choice, Field } from "./v7-editor-fields";
import { hierarchy, type Projection } from "./v7-editor-layout";

const flows = [
  { id: "control", name: "Ablauf" },
  { id: "material", name: "Materialfluss" },
  { id: "information", name: "Informationsfluss" },
];
const outcomes = [
  { id: "yes", name: "Ja" },
  { id: "no", name: "Nein" },
];
function caption(edge: ProcessEdge) {
  return [
    outcomes.find((o) => o.id === edge.when)?.name,
    flows.find((f) => f.id === (edge.kind ?? "control"))?.name,
    edge.name,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function linkBlocks(
  graph: ProcessGraph,
  block: ProcessBlock,
  to: string,
): ProcessGraph | string {
  if (graph.edges.length >= 1024) return "Maximal 1.024 Übergänge pro Modell.";
  const outgoing = graph.edges.filter((e) => e.from === block.id);
  if (block.id === to) return "Wähle einen anderen Baustein.";
  if (outgoing.some((e) => e.to === to)) return "Die Verbindung besteht schon.";
  if (block.kind === "decision" && outgoing.length >= 2)
    return "Beide Ausgänge sind belegt. Bearbeite den bestehenden Übergang.";
  const edge: ProcessEdge = {
    from: block.id,
    to,
    kind:
      block.kind === "transport"
        ? "material"
        : block.kind === "message"
          ? "information"
          : "control",
  };
  if (block.kind === "decision")
    edge.when = outgoing.some((e) => e.when === "yes") ? "no" : "yes";
  return { ...graph, edges: [...graph.edges, edge] };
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
      <summary>Übergänge · {links.length}</summary>
      {links.map((edge, i) => (
        <section key={i}>
          {node(edge.from)}
          <span className="ve-target">
            <ArrowDown />
            {caption(edge)}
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
}: {
  model: ProcessGraph;
  block: ProcessBlock;
  save: (m: ProcessGraph) => void;
  navigate: (id: string) => void;
  link: (id: string) => void;
  begin: () => void;
  insert: (edge: ProcessEdge) => void;
}) {
  const tree = hierarchy(model);
  const all = model.edges;
  const incoming = all.filter((e) => e.to === block.id);
  const outgoing = all.filter((e) => e.from === block.id);
  const full =
    (block.kind === "decision" && outgoing.length >= 2) ||
    model.edges.length >= 1024;
  const candidates = model.blocks
    .filter((b) => b !== block)
    .map((b) => ({ ...b, name: tree.label(b.groupId) + " › " + b.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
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
        <small>{caption(edge)}</small>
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
          <p>Ziel oder Quelle fehlt.</p>
        )}
        <details className="ve-box">
          <summary>Übergang bearbeiten</summary>
          <section>
            {output && (
              <>
                <Choice
                  label="Ziel"
                  options={targets(edge)}
                  value={edge.to}
                  save={(to) => patch({ to })}
                />
                <Choice
                  label="Verbindung"
                  options={flows}
                  value={edge.kind ?? "control"}
                  save={(kind) => patch({ kind: kind as ProcessEdge["kind"] })}
                />
                <Field
                  label="Bezeichnung"
                  limit={240}
                  value={edge.name}
                  save={(name) => patch({ name: name || undefined })}
                />
                {block.kind === "decision" && (
                  <Choice
                    label="Ausgang"
                    options={outcomes}
                    value={edge.when}
                    save={(when) =>
                      save({
                        ...model,
                        edges: all.map((e) =>
                          e.from !== block.id
                            ? e
                            : {
                                ...e,
                                when:
                                  e === edge
                                    ? (when as ProcessEdge["when"])
                                    : when === "yes"
                                      ? "no"
                                      : "yes",
                              },
                        ),
                      })
                    }
                  />
                )}
                <button
                  type="button"
                  className="ve-link"
                  disabled={model.blocks.length >= 512 || all.length >= 1024}
                  onClick={() => insert(edge)}
                >
                  <BetweenVerticalStart />
                  Baustein dazwischen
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
              Verbindung lösen
            </button>
          </section>
        </details>
      </div>
    );
  }
  return (
    <>
      <strong>Ausgänge · {outgoing.length}</strong>
      <p>
        Alle Verbindungen steuern die Reihenfolge. Material und Information
        kennzeichnen die Art der Übergabe. Fahrten und Signale brauchen eigene
        Bausteine.
      </p>
      {!full && (
        <>
          <Choice
            label="Mit Ziel verbinden"
            value=""
            options={targets()}
            empty="Baustein wählen …"
            save={link}
          />
          <button type="button" className="ve-button" onClick={begin}>
            <Link2 />
            Ziel im Plan wählen
          </button>
        </>
      )}
      {outgoing.map((e) => display(e, true))}
      {!outgoing.length && <p>Hier endet dieser Pfad.</p>}
      <strong>Eingänge · {incoming.length}</strong>
      {incoming.map((e) => display(e, false))}
      {!incoming.length && <p>Ohne Eingang startet der Baustein sofort.</p>}
    </>
  );
}
