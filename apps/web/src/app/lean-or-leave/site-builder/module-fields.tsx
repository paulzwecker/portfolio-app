"use client";
import { portTargets, wirePort } from "./module-connections";
import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Plus, X } from "lucide-react";
import type { Site } from "./model";
import type {
  ModulePort,
  ProcessComponent,
  ProcessGraph,
  ProcessGroup,
} from "./process-v7";
import {
  availableFields,
  fieldLabel,
  interfaceIssue,
  parameterFields,
} from "./module-interface";
import { outputs } from "./process-ports";
import { usesOf } from "./shared-process";
import { Choice } from "./v7-editor-fields";

const flows = [
  { id: "control", name: "Workflow" },
  { id: "material", name: "Material" },
  { id: "information", name: "Information" },
];

// Start a named interface from the actual caller-owned edges. This prevents
// adopting an interface in one model from disconnecting the other models.
function wiredPorts(site: Site, def: ProcessComponent) {
  const ports: ModulePort[] = [];
  for (const { workflow, group } of usesOf(site, def.id)) {
    const keys = new Map(group.shared!.members.map((m) => [m.id, m.key]));
    for (const e of workflow.graph.edges) {
      const from = keys.get(e.from),
        to = keys.get(e.to);
      if (!!from === !!to) continue;
      const key = (from ?? to)!;
      const direction = from ? "out" : "in";
      const kind = e.kind ?? "control";
      const when = from ? e.when : undefined;
      if (
        ports.some(
          (p) =>
            p.key === key &&
            p.direction === direction &&
            p.kind === kind &&
            p.when === when,
        )
      )
        continue;
      const b = def.graph.blocks.find((block) => block.id === key);
      const name = ports.length + 1 + " · " + (b?.name ?? "Missing step");
      ports.push({ key, direction, kind, when, name: name.slice(0, 160) });
    }
  }
  return ports;
}

type EditorProps = {
  site: Site;
  def: ProcessComponent;
  save: (next: ProcessComponent) => void;
};

export function ModuleFields({ site, def, save }: EditorProps) {
  const [selected, select] = useState("");
  const [expanded, expand] = useState(false);
  const { graph, ports } = def;
  const blocks = graph.blocks.filter((b) => availableFields(b).length);
  const step = blocks.find((b) => b.id === selected) ?? blocks[0];
  const params =
    def.parameters ??
    blocks.flatMap((b) =>
      parameterFields(def, b).map((field) => ({ key: b.id, field })),
    );
  const issue = interfaceIssue(def);
  function add(direction: ModulePort["direction"]) {
    if (!ports || !graph.blocks.length) return;
    const b =
      graph.blocks.find(
        (b) =>
          !graph.edges.some((e) =>
            direction === "in" ? e.to === b.id : e.from === b.id,
          ),
      ) ?? graph.blocks[0];
    const branch = direction === "out" ? outputs(graph, b)[0] : undefined;
    save({
      ...def,
      ports: [
        ...ports,
        {
          direction,
          key: b.id,
          name: b.name.slice(0, 160),
          kind: branch?.kind ?? "control",
          when: b.kind === "decision" ? branch?.id : undefined,
        },
      ],
    });
  }
  return (
    <details
      className="sc-interface"
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>
        Module interface{" "}
        <span>
          {params.length} local parameters ·{" "}
          {ports ? ports.length + " named ports" : "Open connections"}
        </span>
      </summary>
      {expanded && (
        <div className="sc-interface-body">
          <Choice
            label="Temporary visit"
            empty="None"
            value={def.visit}
            options={[
              { id: "truck", name: "Truck" },
              { id: "van", name: "Van" },
              { id: "visitor", name: "Visitor" },
            ]}
            save={(v) =>
              save({
                ...def,
                visit: (v || undefined) as ProcessComponent["visit"],
              })
            }
          />
          <p>Track one visitor per use from arrival until handoff.</p>
          <strong>Local parameters</strong>
          <p>
            Allow each use to override selected fields. Other settings follow
            the shared steps.
          </p>
          {step && (
            <>
              <Choice
                label="Parameter step"
                options={blocks}
                value={step.id}
                save={select}
              />
              <div className="sc-toggles">
                {availableFields(step).map((field) => {
                  const enabled = params.some(
                    (p) => p.key === step.id && p.field === field,
                  );
                  return (
                    <label key={field}>
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() =>
                          save({
                            ...def,
                            parameters: enabled
                              ? params.filter(
                                  (p) => p.key !== step.id || p.field !== field,
                                )
                              : [...params, { key: step.id, field }],
                          })
                        }
                      />
                      {fieldLabel(field, step)}
                    </label>
                  );
                })}
              </div>
            </>
          )}
          {!!params.length && (
            <div className="sc-toggles">
              {params.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  className="ve-button"
                  aria-label={
                    "Lock " +
                    fieldLabel(
                      p.field,
                      graph.blocks.find((b) => b.id === p.key),
                    ) +
                    " on " +
                    (graph.blocks.find((b) => b.id === p.key)?.name ??
                      "missing step")
                  }
                  onClick={() =>
                    save({
                      ...def,
                      parameters: params.filter((_, idx) => idx !== i),
                    })
                  }
                >
                  {graph.blocks.find((b) => b.id === p.key)?.name ??
                    "Missing step"}{" "}
                  ·{" "}
                  {fieldLabel(
                    p.field,
                    graph.blocks.find((b) => b.id === p.key),
                  )}{" "}
                  <X />
                </button>
              ))}
            </div>
          )}
          <strong>Inputs and outputs</strong>
          <label className="sc-enable">
            <input
              type="checkbox"
              checked={!!ports}
              onChange={(e) =>
                save({
                  ...def,
                  ports: e.target.checked ? wiredPorts(site, def) : undefined,
                })
              }
            />
            Use named ports
          </label>
          <p>
            {!ports
              ? "Any step can connect to the surrounding process."
              : ports.length
                ? "Only the listed steps, flow types and branches can connect outside this module."
                : "This module is closed. Add a port to allow an external connection."}
          </p>
          {ports?.map((port, i) => {
            const b = graph.blocks.find((b) => b.id === port.key);
            const change = (patch: Partial<ModulePort>) =>
              save({
                ...def,
                ports: ports.map((p, j) => (i === j ? { ...p, ...patch } : p)),
              });
            return (
              <div key={i} className="sc-port">
                <b>{port.direction === "in" ? "Input" : "Output"}</b>
                <label>
                  Port name
                  <input
                    value={port.name}
                    maxLength={160}
                    onChange={(e) => change({ name: e.target.value })}
                  />
                </label>
                <Choice
                  label="Port step"
                  options={graph.blocks}
                  value={port.key}
                  save={(key) => {
                    const target = graph.blocks.find((v) => v.id === key)!;
                    const branch =
                      port.direction === "out"
                        ? outputs(graph, target)[0]
                        : undefined;
                    change({
                      key,
                      when: target.kind === "decision" ? branch?.id : undefined,
                      kind: branch?.kind ?? port.kind,
                    });
                  }}
                />
                <Choice
                  label="Flow type"
                  options={flows}
                  value={port.kind}
                  save={(value) =>
                    change({ kind: value as ModulePort["kind"] })
                  }
                />
                {port.direction === "out" && b?.kind === "decision" && (
                  <Choice
                    label="Branch"
                    options={outputs(graph, b)}
                    value={port.when}
                    empty="Choose branch"
                    save={(when) => change({ when: when || undefined })}
                  />
                )}
                <button
                  type="button"
                  className="ve-link"
                  aria-label={"Remove port " + port.name}
                  onClick={() =>
                    save({ ...def, ports: ports.filter((_, j) => i !== j) })
                  }
                >
                  <X />
                </button>
              </div>
            );
          })}
          {ports && (
            <div className="sc-toggles">
              <button
                type="button"
                className="ve-button"
                disabled={!graph.blocks.length}
                onClick={() => add("in")}
              >
                <Plus />
                Add input
              </button>
              <button
                type="button"
                className="ve-button"
                disabled={!graph.blocks.length}
                onClick={() => add("out")}
              >
                <Plus />
                Add output
              </button>
            </div>
          )}
          {issue && <p role="alert">{issue}</p>}
        </div>
      )}
    </details>
  );
}

export function InterfacePorts({
  model,
  root,
  def,
  openStep,
  site,
  save,
}: {
  model: ProcessGraph;
  root: ProcessGroup;
  def: ProcessComponent;
  site: Site;
  save: (graph: ProcessGraph | string) => void;
  openStep?: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState<number>();
  if (!def.ports) return null;
  const ids = new Map(root.shared!.members.map((m) => [m.key, m.id]));
  const inside = new Set(ids.values());
  const blocks = new Map(model.blocks.map((b) => [b.id, b.name]));
  return (
    <div className="sc-params">
      <strong>Inputs and outputs</strong>
      {!def.ports.length && <p>No external connections allowed.</p>}
      {def.ports.map((p, i) => {
        const id = ids.get(p.key)!;
        const input = p.direction === "in";
        const others = model.edges
          .filter(
            (e) =>
              (e.kind ?? "control") === p.kind &&
              (input
                ? e.to === id && !inside.has(e.from)
                : e.from === id && e.when === p.when && !inside.has(e.to)),
          )
          .map((e) => blocks.get(input ? e.from : e.to))
          .join(", ");
        return (
          <section key={i}>
            <button
              key={i}
              type="button"
              className="ve-button sc-jump"
              disabled={!openStep}
              onClick={() => openStep?.(id)}
            >
              {input ? <ArrowDownLeft /> : <ArrowUpRight />}
              <span>
                {p.name}
                <small>
                  {input ? "Input" : "Output"} · {p.kind} · {blocks.get(id)}
                  {p.when ? " · " + p.when : ""}
                </small>
                <small>
                  {others ? (input ? "From " : "To ") + others : "Unconnected"}
                </small>
              </span>
            </button>
            <details
              open={expanded === i}
              onToggle={(e) => {
                const open = e.currentTarget.open;
                setExpanded((active) =>
                  open ? i : active === i ? undefined : active,
                );
              }}
            >
              <summary>
                {input ? "Connect source" : "Connect destination"} · {p.name}
              </summary>
              {expanded === i && (
                <PortChoice
                  site={site}
                  model={model}
                  root={root}
                  port={p}
                  save={save}
                />
              )}
            </details>
          </section>
        );
      })}
    </div>
  );
}

function PortChoice({
  site,
  model,
  root,
  port,
  save,
}: {
  site: Site;
  model: ProcessGraph;
  root: ProcessGroup;
  port: ModulePort;
  save: (graph: ProcessGraph | string) => void;
}) {
  const options = portTargets(site, model, root, port);
  if (!options.length)
    return <p>No compatible unconnected steps outside this module.</p>;
  return (
    <Choice
      label={
        port.name + " · " + (port.direction === "in" ? "Source" : "Destination")
      }
      options={options.map((v, i) => ({ name: v.name, id: String(i) }))}
      empty="Choose a step or port…"
      value=""
      save={(index) => {
        if (index)
          save(wirePort(site, model, root, port, options[Number(index)]));
      }}
    />
  );
}
