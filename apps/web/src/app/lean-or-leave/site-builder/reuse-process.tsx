import { useEffect, useRef, useState } from "react";
import { Copy, X } from "lucide-react";
import { type Product, type Site } from "./model";
import { streamItems } from "./flows";
import { hierarchy } from "./v7-editor-layout";
import { addFragment, flowBlock, fragment } from "./process-library";
import type { ProcessBlock, ProcessGraph } from "./process-v7";

export function ReuseProcess({
  site,
  product,
  target,
  parent,
  selected,
  onClose,
  onApply,
}: {
  site: Site;
  product?: Product;
  target: ProcessGraph;
  parent?: string;
  selected?: ProcessBlock;
  onClose: () => void;
  onApply: (graph: ProcessGraph, id: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const models = site.workflows ?? [];
  const flows = product ? streamItems(product, site) : [];
  const [source, pick] = useState(flows.length ? "" : models[0]?.id);
  const [search, query] = useState("");
  const [chosen, select] = useState("");
  const [connect, toggle] = useState(
    !!selected && !target.edges.some((e) => e.from === selected.id),
  );
  const [error, warn] = useState("");
  const model = models.find((m) => m.id === source);
  const tree = model && hierarchy(model.graph);
  const endpoint = (e: import("./model").Endpoint) =>
    "role" in e ? e.role : site.assets.find((a) => a.id === e.assetId)?.name;
  const items = model
    ? [
        ...model.graph.groups.map((g) => ({
          id: "g:" + g.id,
          name: g.name,
          detail: "Group · " + tree!.label(g.parentId),
        })),
        ...model.graph.blocks.map((b) => ({
          id: "b:" + b.id,
          name: b.name,
          detail: b.kind + " · " + tree!.label(b.groupId),
        })),
      ]
    : flows.map(({ flow }) => ({
        id: flow.id,
        name: flow.name,
        detail:
          flow.kind + " · " + endpoint(flow.from) + " → " + endpoint(flow.to),
      }));
  const filtered = items.filter((i) =>
    (i.name + " " + i.detail)
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const key = filtered.find((i) => i.id === chosen)?.id ?? filtered[0]?.id;
  const flow = flows.find((f) => f.flow.id === key)?.flow;
  const part = model && key ? fragment(model.graph, key) : undefined;
  function submit() {
    const piece =
      part ??
      (flow ? { blocks: [flowBlock(flow)], edges: [], groups: [] } : undefined);
    const result =
      piece &&
      addFragment(target, piece, parent, connect ? selected : undefined);
    if (!result) {
      warn(
        "Check the model size and entry points. A linked copy needs one entry and a free output.",
      );
      return;
    }
    onApply(result.graph, result.first);
  }
  return (
    <dialog
      ref={ref}
      className="ve-dialog"
      aria-label="Reuse a process component"
      onCancel={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="ve-heading">
          <strong>
            <Copy />
            Reuse a component
          </strong>
          <button type="button" aria-label="Close" onClick={onClose}>
            <X />
          </button>
        </div>
        <label>
          Copy from
          <select
            value={source}
            onChange={(e) => {
              pick(e.target.value);
              select("");
              query("");
              warn("");
            }}
          >
            {!!flows.length && (
              <option value="">
                Material & information flows · {product?.name}
              </option>
            )}
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Find a component
          <input
            type="search"
            value={search}
            placeholder="Search flows, groups or blocks"
            onChange={(e) => query(e.target.value)}
          />
        </label>
        <div className="ve-library">
          {filtered.map((i) => (
            <button
              type="button"
              key={i.id}
              aria-pressed={i.id === key}
              onClick={() => {
                select(i.id);
                warn("");
              }}
            >
              {i.name}
              <small>{i.detail}</small>
            </button>
          ))}
          {!filtered.length && <p>No matching components.</p>}
        </div>
        {selected && (
          <label className="ve-after">
            <input
              type="checkbox"
              checked={connect}
              onChange={(e) => {
                toggle(e.target.checked);
                warn("");
              }}
            />
            Connect after {selected.name}
          </label>
        )}
        {part && (
          <p>
            {part.blocks.length} blocks · {part.edges.length} internal
            transitions
          </p>
        )}
        <p>
          The copy is independent. Check the equipment, signals and connections
          to the rest of the model.
        </p>
        {error && <p role="alert">{error}</p>}
        <button
          className="ve-button ve-primary"
          disabled={!key || part?.blocks.length === 0}
        >
          Insert copy
        </button>
      </form>
    </dialog>
  );
}
