"use client";
import { shiftName } from "./model";
import { useMemo, useRef, useState } from "react";
import {
  Activity,
  Copy,
  FilePlus2,
  Settings2,
  Trash2,
  Workflow as Flow,
  ArrowUpRight,
} from "lucide-react";
import { type Site, uid, type Shift } from "./model";
import { productGraph } from "./process-library";
import {
  type ProcessOptions,
  simulateProcess,
  isProcessGraph,
} from "./process-v7";
import { weekRoutes } from "./week-routes";
import { fromRoute, type Workflow } from "./werk-process";
import { V7Editor } from "./v7-editor";
import { ProcessReport, elapsed } from "./process-report";
import "./process-studio.css";

export type WorkflowFocus = { modelId?: string; blockId?: string };
type Props = {
  site: Site;
  study?: import("./project-model").Scenario;
  onChange: (site: Site) => void;
  workflow?: WorkflowFocus;
  initialProduct?: string;
  onSelect: (id: string, productId?: string) => void;
  onLocate: (id: string) => void;
};

export function ProcessStudio({
  site,
  study,
  onChange,
  workflow,
  initialProduct,
  onSelect,
  onLocate,
}: Props) {
  const [picked, select] = useState(workflow?.modelId);
  const [detail, configure] = useState(false);
  const [start, focus] = useState(workflow?.blockId);
  const root = useRef<HTMLDivElement>(null);
  const list = site.workflows ?? [];
  const routes = useMemo(() => weekRoutes(site).routes, [site]);
  function owner(model?: Workflow) {
    return (
      model?.productId ??
      (model?.routeId
        ? routes.find((r) => r.id === model.routeId)?.upper.product.id
        : undefined)
    );
  }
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
    setBase(owner(next) ?? initialProduct);
    pickEquipment(new Map());
    choose("product");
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
    <div className="ps-page" ref={root}>
      <div className="ps-shell">
        <div className="ps-head">
          <h2>Process model</h2>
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
              className="ps-btn"
              aria-pressed={detail}
              onClick={() => configure(!detail)}
            >
              <FilePlus2 size={16} />
              New or edit model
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
            <h3>Build a process</h3>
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
                      Product route · {product.steps.length} operations
                    </option>
                  )}
                  {!!choices.length && (
                    <optgroup label="Detailed route with transfers and lab checks">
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
                  Equipment for this trial ·{" "}
                  {product.steps
                    .map(
                      (s) =>
                        site.assets.find(
                          (a) =>
                            a.id === (equipment.get(s.id) ?? s.machines[0]),
                        )?.name ?? "Unassigned",
                    )
                    .join(" → ")}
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
                  ? "Each operation starts with its first qualified machine. Review the equipment above, then use Reuse to add product flows. This sketch does not approve delivery routes."
                  : "Start with an activity, then connect a transport, message or decision."}{" "}
              This experiment copies times once. Changes here leave recipes and
              orders untouched.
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
          <Model
            study={study}
            key={item.id}
            site={site}
            item={item}
            change={change}
            locate={onLocate}
            initial={start}
            scroll={() => root.current?.scrollTo(0, 0)}
          />
        )}
      </div>
    </div>
  );
}

function Model({
  site,
  study,
  item,
  change,
  locate,
  initial,
  scroll,
}: {
  study?: Props["study"];
  site: Site;
  item: Workflow;
  change: (w: Workflow) => void;
  locate: (id: string) => void;
  initial?: string;
  scroll: () => void;
}) {
  const [mode, setMode] = useState<"editor" | "analysis">("editor");
  const [focus, pick] = useState<{ id?: string; n: number }>({
    id: initial,
    n: 0,
  });
  const [options, set] = useState<ProcessOptions>({
    crewLimit: 4,
    shift: "Früh",
  });
  const [warm, temperature] = useState("recipe");
  const [signals, seed] = useState("");
  const route = useMemo(
    () =>
      item.routeId
        ? weekRoutes(site).routes.find((r) => r.id === item.routeId)
        : undefined,
    [site, item.routeId],
  );
  const product =
    options.productId ??
    route?.upper.product.id ??
    item.productId ??
    site.products[0]?.id;
  const settings = useMemo(
    () => ({
      ...options,
      productId: product,
      warm: warm === "recipe" ? undefined : warm === "heat",
      signals: signals
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    }),
    [options, product, warm, signals],
  );
  const result = useMemo(
    () => simulateProcess(site, item.graph, settings),
    [site, item.graph, settings],
  );
  function uses(c: "warm" | "suspect") {
    return item.graph.blocks.some(
      (b) => b.condition === c || b.states?.some((s) => s.condition === c),
    );
  }
  const [config, show] = useState(false);
  function go(tab: "editor" | "analysis") {
    setMode(tab);
    scroll();
  }
  function inspect(id: string) {
    pick((prev) => ({ id, n: prev.n + 1 }));
    go("editor");
  }
  return (
    <>
      <div className="ps-bar">
        <div role="group" aria-label="Process view">
          <button aria-pressed={mode === "editor"} onClick={() => go("editor")}>
            <Flow size={16} />
            Editor
          </button>
          <button
            aria-pressed={mode === "analysis"}
            onClick={() => go("analysis")}
          >
            <Activity size={16} />
            Bottleneck analysis
          </button>
        </div>
        {mode === "editor" && (
          <button
            className="ps-btn"
            aria-expanded={config}
            onClick={() => show(!config)}
          >
            <Settings2 size={15} />
            {shiftName[options.shift ?? "Früh"]} · max. {options.crewLimit}{" "}
            people
          </button>
        )}
        <button
          className="ps-out"
          onClick={() => go("analysis")}
          data-blocked={!result.complete}
          aria-live="polite"
        >
          {result.complete ? elapsed(result.duration) : "Blocked"}
          <ArrowUpRight size={16} />
        </button>
      </div>
      {(mode === "analysis" || config) && (
        <div className="ps-panel ps-settings">
          <div className="ps-tools">
            <label>
              Product for decision rules
              <select
                value={product ?? ""}
                onChange={(e) => set({ ...options, productId: e.target.value })}
              >
                <option disabled value="">
                  No product
                </option>
                {site.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Shift
              <select
                value={options.shift}
                onChange={(e) =>
                  set({ ...options, shift: e.target.value as Shift })
                }
              >
                {["Früh", "Spät", "Nacht"].map((s) => (
                  <option key={s} value={s}>
                    {shiftName[s as Shift]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Maximum concurrent operators
              <select
                value={options.crewLimit}
                onChange={(e) =>
                  set({ ...options, crewLimit: Number(e.target.value) })
                }
              >
                {Array.from({ length: 30 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1} people
                  </option>
                ))}
              </select>
            </label>
            {uses("warm") && (
              <label>
                Preheating
                <select
                  value={warm}
                  onChange={(e) => temperature(e.target.value)}
                >
                  <option value="recipe">Based on material</option>
                  <option value="heat">Oven required</option>
                  <option value="direct">Already preheated</option>
                </select>
              </label>
            )}
            {uses("suspect") && (
              <label>
                Inspection result
                <select
                  value={options.suspect ? "hold" : "ok"}
                  onChange={(e) =>
                    set({ ...options, suspect: e.target.value === "hold" })
                  }
                >
                  <option value="ok">Clear</option>
                  <option value="hold">Suspect</option>
                </select>
              </label>
            )}
            <label>
              Initial signals
              <input
                placeholder="Separate with commas"
                maxLength={240}
                value={signals}
                onChange={(e) => seed(e.target.value)}
              />
            </label>
          </div>
          <p>
            This run uses one shift with a fixed set of qualifications. The
            product determines which rules apply. The model provides the
            timings.{" "}
            {item.routeId &&
              "The template follows one master roll. The weekly simulation handles orders separately."}
          </p>
          {item.id === "training" && (
            <p>
              Practice without weekly orders. Select H1-A Glass for a preheated
              delivery. For a different product, compare one operator at the
              oven with two.
            </p>
          )}
          {item.routeId && !route && (
            <p role="alert">
              The plant no longer approves the original route. Check the
              assignments.
            </p>
          )}
        </div>
      )}
      <div hidden={mode !== "editor"}>
        <div className="ps-context">
          <strong>
            {site.products.find((p) => p.id === product)?.name ?? "No product"}
          </strong>
          <span>
            {item.graph.groups.length ? "Open a group to see its steps. " : ""}
            Select a block to edit it. Use <b>Transitions</b> for paths and{" "}
            <b>States</b> for an activity’s internal steps.
          </span>
        </div>
        {((item.productId &&
          !site.products.some((p) => p.id === item.productId)) ||
          (item.routeId && !route)) && (
          <p role="alert">
            The source product or route is no longer available. Review the model
            before using its results.
          </p>
        )}
        <V7Editor
          key={focus.n}
          initialBlockId={focus.id}
          productId={product}
          site={site}
          model={item.graph}
          onChange={(graph) => change({ ...item, graph })}
          onLocate={locate}
          steps={result.steps}
        />
      </div>
      {mode === "analysis" && (
        <ProcessReport
          study={study}
          site={site}
          model={item}
          result={result}
          options={settings}
          inspect={inspect}
          onLimit={(crewLimit) => set({ ...options, crewLimit })}
        />
      )}
    </>
  );
}
