"use client";
import { useMemo, useState } from "react";
import { ArrowLeft, Copy, FilePlus2, Play, Trash2 } from "lucide-react";
import { type Site, uid } from "./model";
import { productGraph } from "./process-library";
import { isProcessGraph } from "./process-v7";
import { weekRoutes } from "./week-routes";
import { fromRoute, workflowProduct, type Workflow } from "./werk-process";
import { V7Editor } from "./v7-editor";
import "./process-studio.css";

export type WorkflowFocus = { modelId?: string; blockId?: string };
type Props = {
  site: Site;
  onSimulate: (id: string, blockId?: string, productId?: string) => void;
  back: (productId?: string) => void;
  onChange: (site: Site) => void;
  workflow?: WorkflowFocus;
  initialProduct?: string;
  onSelect: (id: string, productId?: string) => void;
  onLocate: (id: string) => void;
};

export function ProcessStudio({
  site,
  onSimulate,
  back,
  onChange,
  workflow,
  initialProduct,
  onSelect,
  onLocate,
}: Props) {
  const [picked, select] = useState(workflow?.modelId);
  const [detail, configure] = useState(false);
  const [start, focus] = useState(workflow?.blockId);

  const list = site.workflows ?? [];
  const routes = useMemo(() => weekRoutes(site).routes, [site]);
  const owner = (model?: Workflow) => workflowProduct(model, routes);
  const item =
    list.find((w) => w.id === picked) ??
    (initialProduct ? list.find((w) => owner(w) === initialProduct) : list[0]);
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
    select(id);
    onSelect(id, owner(next));
    focus(undefined);
    configure(false);
    warn("");
    setTitle("");
    const nextProduct =
      site.products.find((p) => p.id === (owner(next) ?? initialProduct)) ??
      site.products[0];
    setBase(nextProduct?.id);
    pickEquipment(new Map());
    choose(nextProduct?.steps.length ? "product" : "blank");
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
        ? fromRoute(site, sourceRoute, id)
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
        "Choose equipment for each operation in Product route or start with an empty canvas.",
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
    <div className="ps-page">
      <div className="ps-shell">
        <div className="ps-head ps-editor-head">
          <button className="ps-link" onClick={() => back(owner(item))}>
            <ArrowLeft size={15} />
            Product route
          </button>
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
          {item && (
            <button
              className="ps-btn ps-manage-btn"
              aria-label="Manage models"
              title="Manage models"
              aria-expanded={detail}
              onClick={() => configure(!detail)}
            >
              <FilePlus2 size={16} />
              <span>Manage models</span>
            </button>
          )}
          {item && (
            <button
              className="ps-btn ps-strong"
              onClick={() => onSimulate(item.id, start, owner(item))}
            >
              <Play size={15} />
              Simulate
            </button>
          )}
        </div>
        {(detail || !item) && (
          <section className="ps-panel ps-manage">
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
                <button
                  className="ps-btn"
                  onClick={() => {
                    if (
                      window.confirm(
                        "“" + item.name + "” · Remove from the plant?",
                      )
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
            <h3>{item ? "New model" : "Build a detailed model"}</h3>
            <p>
              Create an independent copy to model decisions, parallel tasks and
              waiting times. Your product route stays unchanged.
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
                          {r.upper.mixer.name} → {r.upper.film.name} →{" "}
                          {r.tape.name} → {r.slitter.name}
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
                          (a) =>
                            a.id === (equipment.get(s.id) ?? s.machines[0]),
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
                        {!s.machines.length && (
                          <option value="">Unassigned</option>
                        )}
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
                  ? "Each step starts with its first qualified machine. Use Reuse to add transfers and messages from the flow map."
                  : "Start with an activity, then connect a transport, message or decision."}
            </p>
            {list.length >= 64 && (
              <p role="alert">
                This plant already has 64 models. Remove an unused model to
                create another.
              </p>
            )}
            {error && <p role="alert">{error}</p>}
          </section>
        )}
        {item && (
          <>
            <div className="ps-context">
              <strong>
                {site.products.find((p) => p.id === owner(item))?.name ??
                  "Independent model"}
              </strong>
              <span>
                Use blocks for tasks and decisions. Edits here leave the product
                route and recipes unchanged.
              </span>
            </div>
            {((item.productId &&
              !site.products.some((p) => p.id === item.productId)) ||
              (item.routeId && !owner(item))) && (
              <p role="alert">
                The source product or route is no longer available. Review the
                model before simulating.
              </p>
            )}
            <V7Editor
              key={item.id}
              initialBlockId={start}
              onPick={focus}
              productId={owner(item)}
              site={site}
              model={item.graph}
              onChange={(graph) => change({ ...item, graph })}
              onLocate={onLocate}
            />
          </>
        )}
      </div>
    </div>
  );
}
