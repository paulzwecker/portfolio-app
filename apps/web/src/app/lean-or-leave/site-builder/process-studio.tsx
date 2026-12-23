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
import { type ProcessOptions, simulateProcess } from "./process-v7";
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
  onLocate: (id: string) => void;
};

export function ProcessStudio({
  site,
  study,
  onChange,
  workflow,
  onLocate,
}: Props) {
  const [picked, select] = useState(workflow?.modelId);
  const [detail, configure] = useState(false);
  const [start, focus] = useState(workflow?.blockId);
  const root = useRef<HTMLDivElement>(null);
  const list = site.workflows ?? [];
  const item = list.find((w) => w.id === picked) ?? list[0];
  const routes = useMemo(() => weekRoutes(site).routes, [site]);
  const [source, choose] = useState("");
  const sourceRoute = routes.find((r) => r.id === source);
  function open(id: string) {
    select(id);
    focus(undefined);
    configure(false);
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
            name: "Workflow " + (list.length + 1),
            graph: { blocks: [], edges: [], groups: [] },
          };
    onChange({ ...site, workflows: [...list, next] });
    open(id);
  }
  return (
    <div className="ps-page" ref={root}>
      <div className="ps-shell">
        <div className="ps-head">
          <h2>Process model</h2>
          {item && (
            <select
              aria-label="Select a process model"
              value={item.id}
              onChange={(e) => open(e.currentTarget.value)}
            >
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
              <Settings2 size={16} />
              Models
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
            <div className="ps-tools">
              <label>
                New workflow
                <select
                  value={sourceRoute?.id ?? ""}
                  onChange={(e) => choose(e.currentTarget.value)}
                >
                  <option value="">Blank model</option>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.upper.product.name} · {r.upper.mixer.name} →{" "}
                      {r.upper.film.name} → {r.tape.name} → {r.slitter.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="ps-btn ps-strong"
                disabled={list.length >= 64}
                onClick={() => create()}
              >
                <FilePlus2 size={16} />
                Create model
              </button>
            </div>
            <p>
              Start from scratch or use an approved route as a template. Times
              and phases are copied once. Locations, capacities and
              qualifications stay linked to the plant.
            </p>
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
    options.productId ?? route?.upper.product.id ?? site.products[0]?.id;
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
        <V7Editor
          key={focus.n}
          initialBlockId={focus.id}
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
