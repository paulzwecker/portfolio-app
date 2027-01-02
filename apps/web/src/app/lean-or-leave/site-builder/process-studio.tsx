"use client";
import { useMemo, useState, useEffect, useRef } from "react";
import { X, Copy, FilePlus2, Trash2 } from "lucide-react";
import { type Site, uid } from "./model";
import { productGraph } from "./process-library";
import { isProcessGraph } from "./process-v7";
import { weekRoutes } from "./week-routes";
import { fromRoute, workflowProduct, type Workflow } from "./werk-process";

import "./process-studio.css";

export type WorkflowFocus = {
  workflow?: import("./support-workflows").PlantWorkflow;
  modelId?: string;
  blockId?: string;
};
type Props = {
  site: Site;
  onClose: () => void;
  onChange: (site: Site) => void;
  item?: Workflow;
  initialProduct?: string;
  onSelect: (id: string, productId?: string) => void;
};
export function ProcessVariants({
  site,
  onClose,
  onSelect,
  item,
  initialProduct,
  onChange,
}: Props) {
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = panel.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const list = site.workflows ?? [];
  const receiving = site.inventory?.some((p) => p.modelId === item?.id);
  const routes = useMemo(() => weekRoutes(site).routes, [site]);
  const owner = (model?: Workflow) => workflowProduct(model, routes);
  const [base, setBase] = useState(initialProduct ?? owner(item));
  const product = site.products.find((p) => p.id === base) ?? site.products[0];
  const [source, choose] = useState(
    product?.steps.length ? "product" : "blank",
  );
  const [equipment, pickEquipment] = useState(new Map<string, string>());
  const [title, setTitle] = useState("");
  const [error, warn] = useState("");
  const choices = routes.filter((r) => r.upper.product.id === product?.id);
  const sourceRoute = choices.find((r) => r.id === source);
  function open(id: string, next = list.find((w) => w.id === id)) {
    onSelect(id, owner(next) ?? initialProduct);
  }
  function change(w: Workflow) {
    onChange({
      ...site,
      workflows: list.map((old) => (old.id === w.id ? w : old)),
    });
  }
  function create(copy?: Workflow) {
    const id = uid();
    const next: Workflow = copy
      ? { ...copy, id, name: copy.name + " · Copy" }
      : sourceRoute
        ? { ...fromRoute(site, sourceRoute, id), productId: product?.id }
        : {
            id,
            name: (product?.name ?? "Workflow") + " · " + (list.length + 1),
            productId: product?.id,
            graph:
              product && source === "product"
                ? productGraph(site, product, equipment)
                : { blocks: [], edges: [], groups: [] },
          };
    if (!copy && title.trim()) next.name = title.trim();
    if (
      !copy &&
      source === "product" &&
      product?.steps.some((s) => !s.machines.length)
    ) {
      warn(
        "Choose equipment for each operation in Operations or start with an empty canvas.",
      );
      return;
    }
    if (!isProcessGraph(next.graph)) {
      warn(
        "This route exceeds the model limits. Start with a blank model and reuse individual steps.",
      );
      return;
    }
    onChange({ ...site, workflows: [...list, next] });
    open(id, next);
  }
  return (
    <dialog
      ref={panel}
      className="pb-variants ps-panel"
      aria-label="Process variants"
      onCancel={onClose}
    >
      <div className="ps-head">
        <h2>Process variants</h2>
        <button
          className="ps-btn"
          aria-label="Close variants"
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </div>
      <section className="ps-manage">
        <div className="ps-tools">
          {list.length > 0 && (
            <select
              aria-label="Select a process model"
              value={item?.id ?? ""}
              onChange={(e) => open(e.currentTarget.value)}
            >
              {!item && (
                <option value="" disabled>
                  Open an existing model…
                </option>
              )}
              {list.map((w, i) => (
                <option key={w.id} value={w.id}>
                  {i + 1} · {w.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {item && (
          <div className="ps-tools">
            <label>
              Model name
              <input
                key={item.id + item.name}
                defaultValue={item.name}
                maxLength={120}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const name = e.currentTarget.value.trim();
                  if (name && name !== item.name) change({ ...item, name });
                  else e.currentTarget.value = item.name;
                }}
              />
            </label>
            <button
              className="ps-btn"
              disabled={list.length >= 64}
              onClick={() => create(item)}
            >
              <Copy size={15} />
              Duplicate
            </button>
            {receiving && (
              <p>
                Disconnect this model under Plant workflows → Receiving before
                removing it.
              </p>
            )}
            <button
              className="ps-btn"
              disabled={receiving}
              onClick={() => {
                if (
                  window.confirm("“" + item.name + "” · Remove from the plant?")
                ) {
                  onChange({
                    ...site,
                    workflows: list.filter((w) => w !== item),
                  });
                  open("");
                }
              }}
            >
              <Trash2 size={15} />
              Remove
            </button>
          </div>
        )}
        <h3>New variant</h3>
        <p>
          Try another sequence on a separate canvas. Variants share the same
          product, recipes and approvals.
        </p>
        <div className="ps-tools">
          <label>
            Product to model
            <select
              value={product?.id ?? ""}
              onChange={(e) => {
                setBase(e.target.value);
                pickEquipment(new Map());
                choose(
                  site.products.find((p) => p.id === e.target.value)?.steps
                    .length
                    ? "product"
                    : "blank",
                );
                warn("");
              }}
            >
              {!product && <option value="">Independent model</option>}
              {site.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Start with
            <select
              value={source}
              onChange={(e) => {
                choose(e.target.value);
                warn("");
              }}
            >
              {!!product?.steps.length && (
                <option value="product">
                  Operations only · {product.steps.length} steps
                </option>
              )}
              {!!choices.length && (
                <optgroup label="Include transfers and lab checks">
                  {choices.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.upper.mixer.name} → {r.upper.film.name} → {r.tape.name}{" "}
                      → {r.slitter.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="blank">Empty canvas</option>
            </select>
          </label>
          <label>
            New model name
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              placeholder={product?.name ?? "Optional"}
            />
          </label>
          <button
            className="ps-btn ps-strong"
            disabled={
              list.length >= 64 ||
              (source !== "product" && source !== "blank" && !sourceRoute)
            }
            onClick={() => create()}
          >
            <FilePlus2 size={16} />
            Create model
          </button>
        </div>
        {source === "product" && product && product.steps.length > 0 && (
          <details className="ps-assumptions">
            <summary>
              Equipment ·{" "}
              {product.steps
                .map(
                  (s) =>
                    site.assets.find(
                      (a) => a.id === (equipment.get(s.id) ?? s.machines[0]),
                    )?.name ?? "Unassigned",
                )
                .join(" · ")}
            </summary>
            <div className="ps-tools">
              {product.steps.map((s) => (
                <label key={s.id}>
                  {s.name}
                  <select
                    disabled={!s.machines.length}
                    value={equipment.get(s.id) ?? s.machines[0] ?? ""}
                    onChange={(e) =>
                      pickEquipment(
                        new Map(equipment).set(s.id, e.target.value),
                      )
                    }
                  >
                    {s.machines.map((id) => (
                      <option key={id} value={id}>
                        {site.assets.find((a) => a.id === id)?.name}
                      </option>
                    ))}
                    {!s.machines.length && <option value="">Unassigned</option>}
                  </select>
                </label>
              ))}
            </div>
          </details>
        )}
        <p>
          {sourceRoute
            ? "The detailed route includes equipment, transfers, lab handoffs and decisions."
            : source === "product" && product?.steps.length
              ? "Each step starts with its first qualified machine. Choose transfers and messages from the component library."
              : "Start with an activity, then connect a transport, message or decision."}
        </p>
        {list.length >= 64 && (
          <p role="alert">
            This plant already has 64 models. Remove an unused model to create
            another.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </dialog>
  );
}
