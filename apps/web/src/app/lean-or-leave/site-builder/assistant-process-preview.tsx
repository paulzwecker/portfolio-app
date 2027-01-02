import { hasStockDestination, returnDestinations } from "./cargo-options";
import { CargoStockFields, DemandInput } from "./cargo-stock-fields";
import {
  cargoDestinations,
  deliveryPoints,
  isCargoAction,
  isPreparation,
} from "./cargo-stock";
import { cargoValue } from "./assistant-cargo";
import { acceptsCargo, type CargoUnit } from "./process-cargo";
import { CargoEditor } from "./cargo-editor";
import { DemandLog } from "./demand-log";
import { CycleLog } from "./cycle-log";
import { RepeatFields, ModuleRepeatField } from "./repeat-fields";
import { CargoLog } from "./cargo-log";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  GitBranch,
  ListFilter,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { moduleMember, moduleParameters } from "./assistant-modules";
import { AlternativeResources } from "./alternative-resources";
import { reservationOptions, ReservationFields } from "./reservation-fields";
import { ReservationLog } from "./reservation-log";
import { fieldLabel } from "./module-interface";
import { usesOf } from "./shared-process";
import { visitLabels } from "./process-visits";
import { useProposalEditor } from "./assistant-edit";
import { flowOwners, type Site } from "./model";
import { workflowProduct } from "./werk-process";
import { weekRoutes } from "./week-routes";
import { defaultOwner } from "./department-staff";
import { effectiveBlock } from "./process-v7-validation";
import {
  dataKeys,
  dataNames,
  comparisonSymbols,
  readMaterial,
  type DataKey,
} from "./process-data";
import { readName } from "./process-data-palette";
import { outputs, reachedHold } from "./process-ports";
import {
  simulateProcess,
  type ProcessBlock,
  type ProcessEdge,
  type ProcessGroup,
  type ProcessGraph,
} from "./process-v7";
import { hierarchy, inlineGraph, projectGraph } from "./v7-editor-layout";
import { V7Canvas, kinds } from "./v7-editor-canvas";
import { conditions, RequiredInputs } from "./v7-editor-fields";
import "./assistant-process-preview.css";

type Form = NonNullable<ReturnType<typeof useProposalEditor>>;
type Draft = NonNullable<Form["process"]>;
type Item = {
  ref: string;
  tone: "add" | "edit";
  title: string;
  tile?: string;
  block?: ProcessBlock;
  group?: ProcessGroup;
  edge?: ProcessEdge;
};

function itemsFor({ graph, operations, blocks, groups, edges }: Draft) {
  const blockById = new Map(graph.blocks.map((b) => [b.id, b]));
  const groupById = new Map(graph.groups.map((g) => [g.id, g]));
  const items: Item[] = [];
  for (const { ref, op } of operations) {
    const tone = /^[A-Z]/.test(ref) ? "add" : "edit";
    const tag = tone === "add" ? "New " : "Edit ";
    if (op === "edge") {
      const edge = edges.get(ref);
      if (edge)
        items.push({
          ref,
          tone,
          edge,
          title:
            tag +
            "connection · " +
            blockById.get(edge.from)?.name +
            " → " +
            blockById.get(edge.to)?.name,
        });
    } else if (op === "group" || op === "module") {
      const group = groupById.get(groups.get(ref)!);
      if (group)
        items.push({
          ref,
          tone,
          group,
          tile: "g:" + group.id,
          title:
            tag + (op === "module" ? "module" : "group") + " · " + group.name,
        });
    } else {
      const block = blockById.get(blocks.get(ref)!);
      if (block)
        items.push({
          ref,
          tone,
          block,
          tile: "b:" + block.id,
          title:
            (op === "insert" ? "Insert " : tag) +
            kinds[block.kind][0].toLowerCase() +
            " · " +
            block.name,
        });
    }
  }
  return items;
}

// Keep context visible around changed branches. Open every ancestor of an
// affected endpoint without touching the user's saved positions or group state.
function DraftDiagram({
  draft,
  items,
  current,
  pick,
}: {
  draft: Draft;
  items: Item[];
  current: Item;
  pick: (item: Item) => void;
}) {
  const { graph } = draft;
  const tree = hierarchy(graph);
  const expanded = new Set<string>();
  const tiles = new Map<string, Item["tone"]>();
  const edges = new Map<ProcessEdge, Item["tone"]>();
  const parents = new Map(graph.blocks.map((b) => [b.id, b.groupId]));
  function expand(id?: string) {
    for (const g of tree.path(id)) expanded.add(g.id);
  }
  for (const item of items) {
    if (item.tile) tiles.set(item.tile, item.tone);
    if (item.edge) {
      edges.set(item.edge, item.tone);
      expand(parents.get(item.edge.from));
      expand(parents.get(item.edge.to));
    }
    expand(item.group?.id ?? item.block?.groupId);
  }
  const view = inlineGraph(graph, projectGraph(graph), expanded);
  return (
    <V7Canvas
      graph={graph}
      view={view}
      fitKey={current.ref}
      review={{ tiles, edges, tile: current.tile, edge: current.edge }}
      select={(tile) => {
        const target = items.find((i) => i.tile === tile.key);
        if (target) pick(target);
      }}
      editEdge={(edge) => {
        const target = items.find((i) => i.edge === edge);
        if (target) pick(target);
      }}
    />
  );
}

// "none" inherits the module list, "empty" excludes every fallback.
function reservationList(value: string, defaults: string[] = []) {
  if (value === "none") return defaults;
  return !value || value === "empty"
    ? []
    : value.split(",").map((token) => token.trim());
}

function CargoChanges({
  site,
  before = [],
  after = [],
}: {
  site: Site;
  before?: CargoUnit[];
  after?: CargoUnit[];
}) {
  const prior = new Map(before.map((unit, i) => [unit.id, { unit, i }]));
  const next = new Map(after.map((unit, i) => [unit.id, { unit, i }]));
  const describe = (row: { unit: CargoUnit; i: number } | undefined) => {
    if (!row) return "Absent";
    const { unit: u, i } = row;
    return [
      i + 1,
      site.materials?.find((m) => m.id === u.materialId)?.name ??
        "Missing material",
      u.lot,
      u.carrierId,
      u.container,
      (u.actual ?? u.expected) + " / " + u.expected + " " + u.unit,
      u.damaged ? "Damaged" : "Intact",
    ].join(" · ");
  };
  const changed = [...new Set([...prior.keys(), ...next.keys()])].filter(
    (id) =>
      describe(prior.get(id)) !== describe(next.get(id)) ||
      prior.get(id)?.unit.materialId !== next.get(id)?.unit.materialId,
  );
  if (!changed.length) return null;
  return (
    <div aria-label="Cargo changes" role="group">
      {changed.map((id) => (
        <p key={id}>
          <strong>{id}</strong>
          <br />
          Current · {describe(prior.get(id))}
          <br />
          Proposed · {describe(next.get(id))}
        </p>
      ))}
    </div>
  );
}

type Option = { id: string; label: string };
function Fields({
  draft,
  form,
  current,
}: {
  draft: Draft;
  form: Form;
  current: Item;
}) {
  const { graph, model, site } = draft;
  const { block: b, group, edge, ref } = current;
  const value = (key: string, fallback?: string | number) =>
    form.values[ref + "." + key] ?? String(fallback ?? "");
  const edit = (key: string, v: string, extra: Record<string, string> = {}) =>
    form.edit({ [ref + "." + key]: v, ...extra });
  // Keep a pending reset visible even when the editor retains the last
  // valid preview until the user finishes another field.
  function count(key: string, fallback?: number) {
    const input = value(key, fallback);
    return input && input !== "none" ? Number(input) : undefined;
  }
  const currentName =
    ref.toLowerCase() === ref
      ? b
        ? model.graph.blocks.find((o) => o.id === b.id)?.name
        : group
          ? model.graph.groups.find((o) => o.id === group.id)?.name
          : model.graph.edges[Number(ref.slice(1)) - 1]?.name
      : undefined;
  function text(
    key: string,
    label: string,
    fallback?: string | number,
    numeric = false,
    optional = false,
  ) {
    const input = value(key, fallback);
    return (
      <label>
        {label}
        <input
          aria-label={"Proposed " + label.toLowerCase()}
          inputMode={numeric ? "numeric" : "text"}
          maxLength={160}
          value={optional && input === "none" ? "" : input}
          onChange={(e) =>
            edit(key, optional && !e.target.value ? "none" : e.target.value)
          }
        />
      </label>
    );
  }
  function select(
    key: string,
    label: string,
    options: Option[],
    fallback?: string,
    empty?: string,
    change?: (v: string) => void,
  ) {
    const input = value(key, fallback ?? "none");
    return (
      <label>
        {label}
        <select
          aria-label={"Proposed " + label.toLowerCase()}
          value={input}
          onChange={(e) =>
            change ? change(e.target.value) : edit(key, e.target.value)
          }
        >
          {empty && <option value="none">{empty}</option>}
          {!(empty && input === "none") &&
            !options.some((o) => o.id === input) && (
              <option disabled value={input}>
                {input === "none" ? "Choose…" : input}
              </option>
            )}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const work = (o: ProcessEdge | ProcessBlock) => (
    <div className="tp-pair">
      {!("states" in o && o.states?.length) &&
        text("minutes", "Minutes", o.minutes ?? 0, true)}
      {text("people", "People", o.people ?? 0, true)}
    </div>
  );
  const options = form.options.filter((o) => !o.id.startsWith("create:"));
  const places = options.filter(
    (o) => o.asset && o.asset.kind !== "road" && o.asset.kind !== "wall",
  );
  const materials = options.filter((o) => o.field === "material");
  const machines = places.filter((o) => o.field === "equipment");
  const processResources = (model.graph.resources ?? []).map((r, i) => ({
    id: "a" + (i + 1),
    label: r.name,
    resource: r.id,
  }));
  const resourceRef = (id?: string) =>
    processResources.find((o) => o.resource === id)?.id ?? assetRef(id);
  const assetRef = (id?: string) =>
    id
      ? (places.find((o) => o.asset?.id === id)?.id ??
        graph.resources?.find((r) => r.id === id)?.name ??
        id)
      : undefined;
  const linkedMaterial = materials.find(
    (o) => o.materialId === b?.materialId,
  )?.id;
  const tree = hierarchy(graph);
  const allGroups = graph.groups
    .filter((g) =>
      tree.path(g.id).every((a) => !a.shared && a.id !== group?.id),
    )
    .map((g) => ({
      id: reference(draft.groups, g.id)!,
      label: tree.label(g.id),
    }));
  const owners = flowOwners.map((id) => ({ id, label: id }));
  const automatic =
    b &&
    (effectiveBlock(graph, { ...b, owner: undefined }).owner ??
      defaultOwner(
        b,
        site.assets.find((a) => a.id === b.assetId),
      ));
  const control = b && ["decision", "join", "split"].includes(b.kind);
  const decision =
    b?.kind === "decision" && b.condition && b.condition !== "inventory";
  const rule = b && value("condition", b.condition);
  // Raw edits may temporarily be invalid. Keep the ports for the selected
  // source available even when the canvas still shows the last valid graph.
  const source = (id: string) =>
    graph.blocks.find((block) => block.id === draft.blocks.get(id));
  const from =
    edge && source(value("from", reference(draft.blocks, edge.from)));
  function chooseSource(id: string) {
    const named = draft.ports.get(id);
    if (named)
      return edit("from", id, {
        [ref + ".when"]: named.when ?? "none",
        [ref + ".kind"]: named.kind,
      });
    const next = source(id);
    const ports = next?.kind === "decision" ? outputs(graph, next) : [];
    const available = ports.filter(
      (p) =>
        !graph.edges.some(
          (e) => e !== edge && e.from === next?.id && e.when === p.id,
        ),
    );
    const selected =
      available.find((p) => p.id === value("when", edge?.when)) ??
      available[0] ??
      ports[0];
    edit("from", id, { [ref + ".when"]: selected?.id ?? "none" });
  }
  const endpoints = (direction: "in" | "out") => {
    const open = graph.blocks.flatMap((o) => {
      const id = reference(draft.blocks, o.id);
      if (!id || id.includes(".")) return [];
      const shared = tree.path(o.groupId).find((g) => g.shared)?.shared;
      if (
        shared &&
        site.processComponents?.find((def) => def.id === shared.componentId)
          ?.ports
      )
        return [];
      return [{ id, label: o.name }];
    });
    for (const [id, p] of draft.ports)
      if (p.direction === direction)
        open.push({
          id,
          label: id.split(".")[0] + " · " + p.name + " (" + p.kind + ")",
        });
    return open;
  };
  const endpoint = (direction: "in" | "out", id: string) =>
    [...draft.ports].find(
      ([ref, p]) =>
        p.direction === direction &&
        draft.blocks.get(ref) === id &&
        p.kind === (edge?.kind ?? "control") &&
        (direction === "in" || p.when === edge?.when),
    )?.[0] ?? reference(draft.blocks, id);
  // Linked steps are visible in the diagram. Only the local interface can
  // be changed here; never offer the ordinary name or group-field editor.
  if (group?.shared) {
    const definition = site.processComponents?.find(
      (d) => d.id === group.shared!.componentId,
    );
    if (!definition)
      return <p role="alert">This module is no longer available.</p>;
    const visit = visitLabels(site, graph).get(group.id);
    const original = model.graph.groups.find((g) => g.id === group.id);
    const others = usesOf(site, definition.id).filter(
      ({ workflow, group: g }) => workflow.id !== model.id || g.id !== group.id,
    );
    const uses = graph.groups.filter(
      (g) => g.shared?.componentId === definition.id,
    );
    const local = definition.graph.resources ?? [];
    const fieldRef = (id?: string) => {
      if (!id) return;
      const i = local.findIndex((r) => r.id === id);
      return i < 0
        ? (processResources.find((o) => o.resource === id)?.id ??
            places.find((p) => p.asset?.id === id)?.id)
        : "r" + (i + 1);
    };
    return (
      <fieldset
        disabled={form.disabled}
        onFocus={form.select}
        aria-label="Edit proposed process"
      >
        <strong>
          {visit && visit + " · "}
          {group.name} · This use only
        </strong>
        <p>
          {model.name} · Use {uses.indexOf(group) + 1} of {uses.length} ·{" "}
          {original
            ? "Update parameters"
            : value("start") === "independent"
              ? "New independent start"
              : "New linked use"}
        </p>
        <p>
          Shared steps stay unchanged.{" "}
          {others.length > 0 &&
            others.length +
              " other linked " +
              (others.length === 1 ? "use" : "uses") +
              " in the saved plant."}
        </p>
        {moduleParameters(definition).map(({ key, field }, i) => {
          const step = definition.graph.blocks.find((b) => b.id === key)!;
          const memberId = moduleMember(group, key);
          const before = model.graph.blocks.find((b) => b.id === memberId);
          const binding = group.shared!.bindings?.find((b) => b.key === key)?.[
            field
          ];
          const k = "p" + (i + 1);
          const label = step.name + " · " + fieldLabel(field, step);
          if (field === "demandQuantity") {
            const materialId = graph.blocks.find(
              (b) => b.id === memberId,
            )?.materialId;
            const unit = site.materials?.find((m) => m.id === materialId)?.unit;
            return (
              <div key={k}>
                <DemandInput
                  label={
                    "Proposed " +
                    label.toLowerCase() +
                    (unit ? " (" + unit + ")" : "")
                  }
                  unit={unit}
                  inherit={step.demandQuantity}
                  value={count(
                    k,
                    typeof binding === "number" ? binding : undefined,
                  )}
                  save={(next) =>
                    edit(k, next === undefined ? "none" : String(next))
                  }
                />
                <p>
                  {before &&
                    "Current · " +
                      before.demandQuantity +
                      " " +
                      (site.materials?.find((m) => m.id === before.materialId)
                        ?.unit ?? "") +
                      " · "}
                  {binding === undefined
                    ? "Uses shared default"
                    : "Local override"}
                </p>
              </div>
            );
          }
          if (field === "repeatCount" || field === "carriersPerTrip")
            return (
              <div key={k}>
                <ModuleRepeatField
                  block={step}
                  field={field}
                  label={"Proposed " + label.toLowerCase()}
                  value={count(
                    k,
                    typeof binding === "number" ? binding : undefined,
                  )}
                  save={(next) =>
                    edit(k, next === undefined ? "none" : String(next))
                  }
                />
                <p>
                  {before &&
                    "Current · " +
                      (before[field] ??
                        (field === "repeatCount" ? "Once" : "Whole manifest")) +
                      " · "}
                  {binding === undefined
                    ? "Uses shared default"
                    : "Local override"}
                </p>
              </div>
            );
          if (field === "cargo") {
            const proposed = graph.blocks.find((b) => b.id === memberId)?.cargo;
            return (
              <div key={k}>
                <strong>{label}</strong>
                <CargoChanges
                  site={site}
                  before={before?.cargo}
                  after={proposed}
                />
                <CargoEditor
                  key={memberId}
                  site={site}
                  value={proposed}
                  required={!!step.cargo}
                  onChange={(list) => edit(k, cargoValue(list))}
                />
                <button
                  type="button"
                  className="ve-link"
                  onClick={() => edit(k, "none")}
                >
                  Use shared cargo
                </button>
                <p>
                  {binding === undefined
                    ? "Uses shared default"
                    : "Local override"}
                </p>
              </div>
            );
          }
          const sourceId =
            step.cargoSource && moduleMember(group, step.cargoSource);
          const projected = graph.blocks.find((b) => b.id === memberId);
          const units = sourceId
            ? graph.blocks.find((b) => b.id === sourceId)?.cargo
            : undefined;
          const choices: Option[] = [];
          if (field === "materialId") {
            choices.push(
              ...materials.filter(
                (m) =>
                  !units || units.some((u) => u.materialId === m.materialId),
              ),
            );
          } else if (field === "to" && hasStockDestination(step.cargoAction)) {
            for (const r of step.cargoAction === "supply"
              ? deliveryPoints(site, graph, projected ?? step)
              : step.cargoAction === "return"
                ? returnDestinations(site, graph, projected ?? step)
                : cargoDestinations(site, graph, units ?? [])) {
              if (
                r.id === projected?.assetId ||
                projected?.alternatives?.includes(r.id)
              )
                continue;
              const id = fieldRef(r.id);
              if (!id) continue;
              choices.push({
                id,
                label:
                  r.name +
                  " · " +
                  r.capacity +
                  (r.capacity === 1 ? " slot" : " slots"),
              });
            }
          } else {
            const exclude =
              field === "assetId" && hasStockDestination(step.cargoAction)
                ? projected?.to
                : undefined;
            for (const [j, r] of local.entries())
              if (r.id !== exclude)
                choices.push({ id: "r" + (j + 1), label: r.name });
            choices.push(...places.filter((p) => p.asset?.id !== exclude));
          }
          const display = (v?: string | number | string[]): string => {
            if (Array.isArray(v))
              return (
                v.map((id) => display(id)).join(" → ") || "No alternatives"
              );
            if (v === undefined)
              return field === "alternatives" ? "No alternatives" : "Not set";
            if (typeof v === "number") return v + " min";
            return (
              graph.resources?.find((r) => r.id === v)?.name ??
              (field === "materialId" ? site.materials : site.assets)?.find(
                (a) => a.id === v,
              )?.name ??
              "Not available"
            );
          };
          const proposed = field === "minutes" ? step.minutes : undefined;
          const reset = value(k) === "none";
          const defaultLabel = "Default · " + display(step[field]);
          return (
            <div key={k}>
              {field === "alternatives" ? (
                <>
                  <AlternativeResources
                    label={"Proposed " + label.toLowerCase()}
                    options={reservationOptions(site, definition.graph).map(
                      (r) => ({ name: r.name, id: fieldRef(r.id)! }),
                    )}
                    preferred={fieldRef(
                      graph.blocks.find((b) => b.id === memberId)?.assetId,
                    )}
                    value={reservationList(
                      value(
                        k,
                        (
                          group.shared!.bindings?.find((b) => b.key === key)
                            ?.alternatives ??
                          step.alternatives ??
                          []
                        )
                          .map(fieldRef)
                          .join(","),
                      ),
                      step.alternatives?.map((id) => fieldRef(id)!),
                    )}
                    save={(list) => edit(k, list.join(",") || "empty")}
                  />
                  {step.holdUntil && (
                    <p>
                      Held through{" "}
                      {
                        definition.graph.blocks.find(
                          (b) => b.id === step.holdUntil,
                        )?.name
                      }
                    </p>
                  )}
                  <button
                    type="button"
                    className="ve-link"
                    onClick={() => edit(k, "none")}
                  >
                    {defaultLabel}
                  </button>
                </>
              ) : field === "minutes" ? (
                <>
                  <label>
                    {label}
                    <input
                      aria-label={"Proposed " + label.toLowerCase()}
                      inputMode="numeric"
                      value={
                        reset
                          ? String(proposed ?? 0)
                          : value(
                              k,
                              typeof binding === "number"
                                ? binding
                                : (proposed ?? 0),
                            )
                      }
                      onChange={(e) => edit(k, e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="ve-link"
                    onClick={() => edit(k, "none")}
                  >
                    {defaultLabel}
                  </button>
                </>
              ) : (
                select(
                  k,
                  label,
                  choices,
                  typeof binding === "string"
                    ? field === "materialId"
                      ? materials.find((o) => o.materialId === binding)?.id
                      : fieldRef(binding)
                    : undefined,
                  defaultLabel,
                )
              )}
              <p>
                {before && "Current · " + display(before[field]) + " · "}
                {binding === undefined
                  ? "Uses shared default"
                  : "Local override"}
              </p>
            </div>
          );
        })}
        {!!definition.ports?.length && (
          <p>
            {definition.ports
              .map(
                (p) =>
                  (p.direction === "in" ? "Input · " : "Output · ") +
                  p.name +
                  " (" +
                  p.kind +
                  ")",
              )
              .join(" / ")}
          </p>
        )}
      </fieldset>
    );
  }

  // Keep the new action editable while the user is still choosing the
  // required storage destination or oven for a pending proposal.
  const pending = value("cargoAction", b?.cargoAction);
  const stockBlock =
    b &&
    isCargoAction(pending) &&
    (((pending === "store" || pending === "return") &&
      value("to") === "none") ||
      (pending === "preheat" && b.cargoAction !== pending))
      ? {
          ...b,
          cargoAction: pending,
          cargoSource:
            pending === "store"
              ? (draft.blocks.get(value("cargoSource")) ?? b.cargoSource)
              : undefined,
          to: undefined,
        }
      : b;
  function editStock(patch: Partial<ProcessBlock>) {
    const next = { ...stockBlock, ...patch };
    const rate = next.outcomes?.find((o) => o.id === "released")?.probability;
    form.edit({
      [ref + ".cargoAction"]: next.cargoAction ?? "none",
      [ref + ".cargoSource"]: reference(draft.blocks, next.cargoSource),
      [ref + ".demandQuantity"]:
        next.cargoAction === "supply" && next.demandQuantity !== undefined
          ? String(next.demandQuantity)
          : undefined,
      ...(next.cargoAction === "supply" && {
        [ref + ".carriersPerTrip"]: String(next.carriersPerTrip ?? 1),
      }),
      [ref + ".to"]: hasStockDestination(next.cargoAction)
        ? (resourceRef(next.to) ?? "none")
        : undefined,
      [ref + ".releasePercent"]:
        next.cargoAction === "inspect" ? String(rate) : undefined,
      [ref + ".material"]:
        next.cargoAction === "issue" ||
        next.cargoAction === "remove" ||
        next.cargoAction === "supply" ||
        isPreparation(next.cargoAction)
          ? (materials.find((o) => o.materialId === next.materialId)?.id ??
            "none")
          : undefined,
      ...(patch.minutes && { [ref + ".minutes"]: String(patch.minutes) }),
      ...(next.cargoAction &&
        stockBlock?.repeatCount && { [ref + ".repeatCount"]: "none" }),
      ...((!next.cargoAction ||
        next.cargoAction === "inspect" ||
        isPreparation(next.cargoAction)) &&
        stockBlock?.carriersPerTrip && { [ref + ".carriersPerTrip"]: "none" }),
    });
  }
  return (
    <fieldset
      disabled={form.disabled}
      onFocus={form.select}
      aria-label="Edit proposed process"
    >
      {currentName &&
        currentName !== value("name", b?.name ?? group?.name ?? edge?.name) && (
          <p>Current name · {currentName}</p>
        )}
      {group && (
        <>
          {text("name", "Group name", group.name)}
          {select(
            "parent",
            "Parent group",
            allGroups,
            reference(draft.groups, group.parentId),
            "Top level",
          )}
        </>
      )}
      {edge && (
        <>
          {select(
            "kind",
            "Connection type",
            [
              { id: "control", label: "Workflow" },
              { id: "material", label: "Material" },
              { id: "information", label: "Information" },
            ],
            edge.kind ?? "control",
          )}
          {select(
            "from",
            "Source block",
            endpoints("out"),
            endpoint("out", edge.from),
            undefined,
            chooseSource,
          )}
          {select(
            "to",
            "Target block",
            endpoints("in"),
            endpoint("in", edge.to),
          )}
          {from?.kind === "decision" &&
            select(
              "when",
              "Outcome",
              outputs(graph, from).map((o) => ({ id: o.id, label: o.name })),
              edge.when,
            )}
          {text("name", "Connection name", edge.name, false, true)}
          {work(edge)}
          {select("owner", "Owner", owners, edge.owner, "Automatic")}
        </>
      )}
      {b && (
        <>
          {text("name", "Block name", b.name)}
          {b.read && (
            <>
              {select(
                "read",
                "Data source",
                dataKeys.map((id) => ({ id, label: dataNames[id] })),
                b.read,
                undefined,
                (next) =>
                  form.edit({
                    [ref + ".read"]: next,
                    ...(b.read &&
                      value("name", b.name) === readName(b.read) && {
                        [ref + ".name"]: readName(next as DataKey),
                      }),
                    ...(!readMaterial(next as DataKey) && {
                      [ref + ".material"]: undefined,
                    }),
                    ...(next !== "crew" && { [ref + ".owner"]: undefined }),
                  }),
              )}
              {readMaterial(b.read) &&
                select(
                  "material",
                  "Material",
                  materials,
                  linkedMaterial,
                  "From process",
                )}
              {b.read === "crew" &&
                select("owner", "Department", owners, b.owner, "Automatic")}
            </>
          )}
          {b.predicate && (
            <>
              {select(
                "operator",
                "Comparison",
                Object.entries(comparisonSymbols).map(([id, label]) => ({
                  id,
                  label,
                })),
                b.predicate.operator,
              )}
              {b.predicate.value === undefined ? (
                <p>Compare the two connected data reads.</p>
              ) : (
                text("limit", "Limit", b.predicate.value)
              )}
            </>
          )}
          {b.states?.length ? (
            <p>Timing follows the sequence of states.</p>
          ) : b.times?.length ? (
            <p>Duration and staffing follow the crew matrix.</p>
          ) : null}
          {!control && !b.read && !b.times?.length && work(b)}
          {b.maxMinutes !== undefined && (
            <p>Minimum duration above · Maximum {b.maxMinutes} min</p>
          )}
          {b.durationDistribution && (
            <p>
              Nominal duration only. The Monte Carlo distribution stays in
              place.
            </p>
          )}
          {!b.cargoAction && b.outcomes?.length && (
            <p>
              {b.outcomes
                .map((o) => o.name + " " + o.probability + "%")
                .join(" · ")}
            </p>
          )}
          {decision &&
            select(
              "condition",
              "Decision rule",
              Object.entries(conditions)
                .filter(([id]) => id !== "inventory")
                .map(([id, label]) => ({ id, label })),
              b.condition,
              undefined,
              (v) =>
                edit("condition", v, {
                  [ref + ".value"]:
                    v === "crew"
                      ? "1"
                      : v === "product"
                        ? (site.products[0]?.id ?? "none")
                        : "none",
                  ...(v !== "crew" && b.condition === "crew"
                    ? { [ref + ".owner"]: "none", [ref + ".skill"]: "none" }
                    : {}),
                }),
            )}
          {rule === "product" &&
            select(
              "value",
              "Product",
              site.products.map((o) => ({ id: o.id, label: o.name })),
              b.value,
            )}
          {rule === "signal" && text("value", "Expected signal", b.value)}
          {rule === "crew" && text("value", "Minimum crew", b.value, true)}
          {b.flowRole === "reorder" &&
            text("value", "Reorder point", b.value ?? 0, true)}
          {((!control && !b.read) || rule === "crew") && (
            <>
              {select(
                "owner",
                "Owner",
                owners,
                b.owner,
                "Automatic · " + automatic,
              )}
              {(b.owner ?? automatic) === "Production" || b.skillId
                ? select(
                    "skill",
                    "Qualification",
                    machines,
                    assetRef(b.skillId),
                    "Automatic",
                  )
                : null}
            </>
          )}
          {b.kind === "event" && !b.flowRole && (
            <>
              {select(
                "inputRequired",
                "Input rule",
                [
                  { id: "yes", label: "One material and all signals" },
                  { id: "no", label: "Active paths only" },
                ],
                b.inputRequired ? "yes" : "no",
              )}
              {b.inputRequired ? (
                <RequiredInputs model={graph} block={b} />
              ) : (
                <p>Skipped paths do not prevent this event from firing.</p>
              )}
            </>
          )}
          {["wait", "message", "event"].includes(b.kind) &&
            text("signal", "Signal", b.signal, false, true)}
          {(b.kind === "transport" || b.kind === "message") && (
            <>
              {select(
                "from",
                b.kind === "transport" ? "Pickup" : "Sender",
                [...processResources, ...places],
                resourceRef(b.from),
                b.kind === "message" ? "No sender" : undefined,
              )}
              {select(
                "to",
                b.kind === "transport" ? "Destination" : "Recipient",
                [...processResources, ...places],
                resourceRef(b.to),
                b.kind === "message" ? "No recipient" : undefined,
              )}
            </>
          )}
          {b.flowRole === "inventory" &&
            select("to", "Storage location", places, assetRef(b.to))}
          {b.kind === "activity" && stockBlock && (
            <RepeatFields
              block={{
                ...stockBlock,
                repeatCount: count("repeatCount", stockBlock.repeatCount),
                carriersPerTrip: count(
                  "carriersPerTrip",
                  stockBlock.carriersPerTrip,
                ),
              }}
              change={(patch) => {
                for (const key of ["repeatCount", "carriersPerTrip"] as const)
                  if (key in patch)
                    edit(
                      key,
                      patch[key] === undefined ? "none" : String(patch[key]),
                    );
              }}
            />
          )}
          {b.kind === "activity" && stockBlock && (
            <CargoStockFields
              site={site}
              model={{ ...graph, resources: model.graph.resources }}
              block={stockBlock}
              change={editStock}
            />
          )}
          {!stockBlock?.cargoAction && acceptsCargo(b) && (
            <>
              <CargoChanges
                site={site}
                before={model.graph.blocks.find((o) => o.id === b.id)?.cargo}
                after={b.cargo}
              />
              <CargoEditor
                key={b.id}
                site={site}
                value={b.cargo}
                required={graph.blocks.some((s) => s.cargoSource === b.id)}
                onChange={(list) => edit("cargo", cargoValue(list))}
              />
            </>
          )}
          {((b.kind === "activity" &&
            !stockBlock?.cargoAction &&
            !b.cargo &&
            !b.read &&
            !b.outcomes &&
            !b.measurement) ||
            b.kind === "transport") &&
            select(
              "material",
              "Material",
              materials,
              linkedMaterial,
              b.flowRole === "inventory" ? undefined : "No specific material",
            )}
          {!control &&
            !b.read &&
            !b.states?.length &&
            select(
              "asset",
              "Reserve resource",
              [...processResources, ...places],
              resourceRef(b.assetId),
              "No reservation",
              (next) =>
                edit(
                  "asset",
                  next,
                  next === "none" && b.kind === "activity"
                    ? {
                        [ref + ".holdUntil"]: "none",
                        [ref + ".alternatives"]: "none",
                      }
                    : {},
                ),
            )}
          {b.kind === "activity" && !b.read && (
            <ReservationFields
              site={site}
              model={{ ...graph, resources: model.graph.resources }}
              block={b}
              change={(patch) => {
                if ("holdUntil" in patch)
                  edit(
                    "holdUntil",
                    reference(draft.blocks, patch.holdUntil) ?? "none",
                  );
                if ("alternatives" in patch)
                  edit(
                    "alternatives",
                    patch.alternatives?.map(resourceRef).join(",") || "none",
                  );
              }}
            />
          )}
          {select(
            "group",
            "Group",
            allGroups,
            reference(draft.groups, b.groupId),
            "Top level",
          )}
        </>
      )}
    </fieldset>
  );
}

function reference(refs: Map<string, string>, id?: string) {
  return id
    ? [...refs].find(([, candidate]) => candidate === id)?.[0]
    : undefined;
}

function DraftTest({
  draft,
  items,
  close,
}: {
  draft: Draft;
  items: Item[];
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const { site, model, graph } = draft;
  const productId = useMemo(
    () => workflowProduct(model, weekRoutes(site).routes),
    [model, site],
  );
  const [seed, draw] = useState(1);
  const [minute, setMinute] = useState<number>();
  const [forcedOutcomes, force] = useState<Record<string, string>>({});
  const labels = visitLabels(site, graph);
  const members = new Set(
    items.flatMap((i) => i.group?.shared?.members.map((m) => m.id) ?? []),
  );
  const affected = new Set(
    items.flatMap((i) =>
      i.block ? [i.block.id] : i.edge ? [i.edge.from, i.edge.to] : [],
    ),
  );
  for (const id of members) affected.add(id);
  const tests = graph.blocks.filter(
    (b) =>
      b.outcomes && (members.has(b.id) || items.some((i) => i.block === b)),
  );
  // Include downstream recipes so the effect of a hold is visible at each machine.
  const downstream = new Set(affected);
  for (const id of downstream)
    for (const e of graph.edges) if (e.from === id) downstream.add(e.to);
  for (const b of graph.blocks)
    if (b.states?.length && downstream.has(b.id)) affected.add(b.id);
  // Moving the replay slider only reads observed transitions from the same
  // two runs. Resample only when the scenario or the random seed changes.
  const [original, proposed] = useMemo(() => {
    function run(g: ProcessGraph, title: string) {
      const result = simulateProcess(site, g, {
        seed,
        productId,
        forcedOutcomes,
      });
      const names = new Map(g.blocks.map((b) => [b.id, b.name]));
      const hold = reachedHold(g, result);
      const status = hold
        ? "Lot on hold · " + hold.name
        : result.complete
          ? "Complete"
          : "Incomplete";
      return { graph: g, result, status, names, title };
    }
    return [run(model.graph, "Original"), run(graph, "Draft")];
  }, [site, model.graph, graph, seed, productId, forcedOutcomes]);
  const end = Math.max(original.result.duration, proposed.result.duration);
  const at = Math.min(minute ?? end, end);
  const stock = original.result.stock?.length || proposed.result.stock?.length;
  const cycles =
    original.result.cycles?.length || proposed.result.cycles?.length;
  const compare = stock ? "Compare stock" : "Compare cycles";
  return (
    <dialog
      className="ve-dialog tp-trial"
      aria-label="Draft process test"
      ref={dialog}
      onCancel={close}
    >
      <div className="ve-heading">
        <strong>
          <FlaskConical /> Draft process test
        </strong>
        <button type="button" aria-label="Close draft test" onClick={close}>
          <X />
        </button>
      </div>
      <p>
        Isolated run · Early shift · Seed {seed}. Both runs use the current
        plant and initial stock. Other pending edits are excluded. No changes
        are saved.
      </p>
      {tests.map((t) => (
        <label key={t.id}>
          {labels.get(t.id) && labels.get(t.id) + " · "}
          {t.name} · First result
          <select
            value={forcedOutcomes[t.id] ?? ""}
            onChange={(e) => {
              const next = { ...forcedOutcomes };
              if (e.target.value) next[t.id] = e.target.value;
              else delete next[t.id];
              force(next);
            }}
          >
            <option value="">Sample by probability</option>
            {t.outcomes!.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      ))}
      {end > 0 && (stock || cycles) ? (
        <label>
          {compare} · Minute {at} of {end}
          <input
            type="range"
            aria-label={compare + " at minute"}
            min={0}
            max={end}
            value={at}
            onChange={(e) =>
              setMinute(
                e.target.valueAsNumber === end
                  ? undefined
                  : e.target.valueAsNumber,
              )
            }
          />
        </label>
      ) : null}
      <div className="tp-compare">
        {[original, proposed].map(({ title, status, result, graph }) => (
          <section key={title} aria-label={title}>
            <strong>{title}</strong>
            <span>{status}</span>
            <b>{result.duration} min</b>
            <span>{result.personMinutes} person-min</span>
            <DemandLog
              trial
              site={site}
              graph={graph}
              result={result}
              minute={Math.min(at, result.duration)}
            />
            <CycleLog
              site={site}
              graph={graph}
              result={result}
              minute={Math.min(at, result.duration)}
            />
            <CargoLog
              site={site}
              graph={graph}
              result={result}
              minute={Math.min(at, result.duration)}
            />
            <ReservationLog
              site={site}
              graph={graph}
              result={result}
              minute={Math.min(at, result.duration)}
            />
          </section>
        ))}
      </div>
      {[original, proposed].map(({ title, names, result }) => {
        const warnings = [
          ...result.issues,
          ...result.steps
            .filter((s) => s.state === "blocked")
            .map((s) => names.get(s.blockId) + " · " + s.reason),
        ];
        return warnings.length ? (
          <div key={title} className="tp-issues">
            <strong>{title}</strong>
            {warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        ) : null;
      })}
      <div className="tp-result">
        <strong>Affected steps and downstream production</strong>
        {proposed.result.steps
          .filter((s) => affected.has(s.blockId))
          .sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity))
          .map((s) => (
            <div key={s.blockId}>
              <span>{proposed.names.get(s.blockId)}</span>
              <b>
                {s.state === "done" &&
                s.start !== undefined &&
                s.end !== undefined
                  ? s.start + "–" + s.end + " min"
                  : s.state}
              </b>
            </div>
          ))}
      </div>
      {graph.blocks.some((b) => b.outcomes || b.maxMinutes !== undefined) && (
        <button
          type="button"
          className="ve-button"
          onClick={() => draw(seed + 1)}
        >
          Next draw
        </button>
      )}
    </dialog>
  );
}

export function ProcessPreview({
  id,
  onViewOriginal,
}: {
  id: string;
  onViewOriginal: () => void;
}) {
  const form = useProposalEditor(id);
  const draft = form?.process;
  const [selected, choose] = useState<string>();
  const [diagram, toggle] = useState(false);
  const [test, run] = useState(false);
  const items = useMemo(() => (draft ? itemsFor(draft) : []), [draft]);
  const current =
    items.find((i) => i.ref === selected) ??
    items.find((i) => i.block) ??
    items[0];
  if (!form || !draft || !current) return null;
  const index = items.indexOf(current);
  const issue =
    form.error ??
    form.review.conflict ??
    (draft.model.routeId &&
    !workflowProduct(draft.model, weekRoutes(draft.site).routes)
      ? "Resolve the product route before testing this process."
      : undefined);
  function pick(item: Item) {
    form?.select();
    choose(item.ref);
  }
  function inspect(item: Item) {
    pick(item);
    toggle(false);
  }
  return (
    <section
      className="ve-board ve-editor tp-review"
      data-diagram={diagram}
      aria-label="Process proposal"
    >
      <header>
        <button
          type="button"
          className="tp-title"
          title={draft.model.name}
          aria-label="Review process proposal"
          onClick={form.reveal}
        >
          <Sparkles /> <strong>Draft</strong> <span>· {draft.model.name}</span>
        </button>
        {form.changed && (
          <button
            type="button"
            className="tp-reset"
            disabled={form.disabled}
            aria-label="Reset process proposal"
            title="Reset all edits in this proposal"
            onClick={form.reset}
          >
            <RotateCcw /> <span>Reset</span>
          </button>
        )}
        <button
          type="button"
          aria-label="View original"
          onClick={onViewOriginal}
        >
          Original
        </button>
        <button
          type="button"
          className="tp-trial-btn"
          disabled={form.disabled || !!issue}
          onClick={() => run(true)}
        >
          <FlaskConical /> Test draft
        </button>
      </header>
      <div className="tp-body">
        <nav aria-label="Process changes">
          <button
            type="button"
            className="tp-view"
            aria-label={diagram ? "Show fields" : "Show diagram"}
            onClick={() => toggle(!diagram)}
          >
            {diagram ? (
              <>
                <ListFilter />
                Fields
              </>
            ) : (
              <>
                <GitBranch />
                Diagram
              </>
            )}
          </button>
          <button
            type="button"
            aria-label="Previous process change"
            disabled={items.length === 1}
            onClick={() =>
              pick(items[(index + items.length - 1) % items.length])
            }
          >
            <ChevronLeft />
          </button>
          <select
            value={current.ref}
            aria-label="Proposed process change"
            onChange={(e) => pick(items.find((i) => i.ref === e.target.value)!)}
          >
            {items.map((item, i) => (
              <option key={item.ref} value={item.ref}>
                {i + 1}/{items.length} · {item.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="Next process change"
            disabled={items.length === 1}
            onClick={() => pick(items[(index + 1) % items.length])}
          >
            <ChevronRight />
          </button>
        </nav>
        <DraftDiagram
          draft={draft}
          items={items}
          current={current}
          pick={inspect}
        />
        <div
          className="tp-inspector"
          key={current.ref}
          data-mark={current.tone}
        >
          {issue && <p role="alert">{issue}</p>}
          <Fields draft={draft} form={form} current={current} />
          <p>Accept applies the entire process proposal together.</p>
        </div>
      </div>
      {test && !issue && (
        <DraftTest draft={draft} items={items} close={() => run(false)} />
      )}
    </section>
  );
}
