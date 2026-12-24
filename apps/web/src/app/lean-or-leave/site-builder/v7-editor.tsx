"use client";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  PanelRight,
  UnfoldHorizontal,
  FoldHorizontal,
  Component,
  Group,
  Layers,
  Link2,
  MapPin,
  Plus,
  Scan,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { uid, type Point, type Site } from "./model";
import {
  validateProcess,
  type ProcessBlock,
  type ProcessEdge,
  type ProcessGraph,
  type ProcessKind,
} from "./process-v7";
import {
  projectGraph,
  inlineGraph,
  expandedGraph,
  hierarchy,
  changeLevel,
  dissolve,
  groupTiles,
  type Tile,
} from "./v7-editor-layout";
import { V7Canvas, kinds, ProcessLevels } from "./v7-editor-canvas";
import {
  BlockFields,
  Choice,
  Field,
  ResourceFields,
  StateMachine,
} from "./v7-editor-fields";
import { BlockLinks, GroupLinks, linkBlocks } from "./v7-editor-links";
import { ComponentLibrary, COMPONENT_DRAG } from "./component-library";
import { addFragment } from "./process-library";
import { isProcessGraph } from "./process-v7";
import {
  definitionOf,
  insertShared,
  limit,
  linkedRoot,
  linkSource,
  receivingExample,
  validLinks,
} from "./shared-process";
import { LinkedSettings, SharedEditor, ShareGroup } from "./shared-properties";
import "./v7-editor.css";

type Tab = "Block" | "Transitions" | "States";
type Props = {
  site: Site;
  library?: {
    changeGraph: (graph: ProcessGraph, next: Site) => void;
    save: (next: Site) => void;
    canAdd: boolean;
  };
  model: ProcessGraph;
  onChange: (model: ProcessGraph) => void;
  onLocate?: (id: string) => void;
  initialBlockId?: string;
  onPick: (id?: string) => void;
  productId?: string;
  routeBased?: boolean;
  caption?: string;
  operations?: Map<string, string>;
  onOperation?: (id?: string) => void;
  editing?: string;
  onFocusStation?: (id: string) => void;
};

export function V7Editor({
  site,
  model,
  library,
  onChange: commit,
  onLocate,
  initialBlockId,
  onPick,
  productId,
  routeBased,
  caption,
  operations,
  editing,
  onOperation,
  onFocusStation,
}: Props) {
  const { groups, blocks, edges } = model;
  const [editingId, editShared] = useState<string>();
  const [level, setLevel] = useState(
    blocks.find((b) => b.id === initialBlockId)?.groupId,
  );
  const [expanded, expand] = useState(false);
  const [inline, setInline] = useState(new Set<string>());
  const [overview, setOverview] = useState(new Map<string, Point>());
  const [reuse, setReuse] = useState(false);
  const [details, showDetails] = useState(!!initialBlockId && !editing);
  const [arranged, refit] = useState(0);
  const [attach, setAttach] = useState(false);
  const product = site.products.find((p) => p.id === productId);
  const [picked, selectBlock] = useState(initialBlockId);
  function pick(id?: string) {
    selectBlock(id);
    onOperation?.(undefined);
    showDetails(!!id);
    onPick(id);
  }
  const [tab, setTab] = useState<Tab>("Block");
  const [resources, setResources] = useState(false);
  const [source, linkFrom] = useState<string>();
  const [error, warn] = useState("");
  const [creating, add] = useState<"block" | "group">("block");
  const [inserting, insert] = useState<ProcessEdge>();
  const [kind, setKind] = useState<ProcessKind>("activity");
  const popup = useRef<HTMLDialogElement>(null);
  const board = useRef<HTMLElement>(null);
  const side = useRef<HTMLElement>(null);

  const group = groups.find((g) => g.id === level);
  const parent = group?.id;
  const start = blocks.find((b) => b.id === source);
  const tree = hierarchy(model);
  const levelView = projectGraph(model, parent);
  const nested = levelView.tiles.some(
    (t) => !("kind" in t.item) && t.members.length,
  );
  const full = expanded && nested;
  const view = full
    ? expandedGraph(model, parent, overview)
    : inlineGraph(model, levelView, inline);
  const block = blocks.find(
    (b) => b.id === picked && view.visible.get(b.id) === "b:" + b.id,
  );

  const definitions = site.processComponents ?? [];
  const activeDef = definitions.find((c) => c.id === editingId);
  const owningGroup = linkedRoot(model, block?.groupId ?? parent);
  const localGroup = linkedRoot(model, parent);
  const def = definitions.find(
    (c) => c.id === owningGroup?.shared?.componentId,
  );
  const linked = new Set(groups.filter((g) => g.shared).map((g) => g.id));
  const locked = !!library && !!owningGroup;
  function onChange(next: ProcessGraph | string) {
    if (typeof next === "string") return warn(next);
    if (!isProcessGraph(next))
      return warn("Check the block names, sizes and values.");
    if (!validLinks(next, definitions))
      return warn(
        "Edit the shared process to change its steps, or detach this use.",
      );
    warn("");
    commit(next);
  }
  function share() {
    if (!library || !group) return;
    if (!library.canAdd)
      return warn(
        "Remove an unused process variant before sharing this group.",
      );
    const created = definitionOf(model, group);
    if (typeof created === "string") return warn(created);
    if (definitions.length >= limit) return warn("The library is full.");
    if (
      definitions.some(
        (d) => d.name.toLowerCase() === created.name.toLowerCase(),
      )
    )
      return warn(
        "This name already exists in the library. Link a matching group or choose a different name.",
      );
    library.changeGraph(linkSource(model, group, created), {
      ...site,
      processComponents: [...definitions, created],
    });
    showDetails(true);
    warn("");
  }
  function addLinkedGroup(id: string, position?: Point) {
    if (!library || localGroup || locked) return;
    if (!library.canAdd)
      return warn(
        "Remove an unused process variant before saving a new canvas.",
      );
    const component = id
      ? definitions.find((c) => c.id === id)
      : receivingExample(site);
    if (!component) return warn("Choose an existing shared process.");
    if (!id && definitions.length >= limit) return warn("The library is full.");
    const instance = insertShared(model, component, parent, position);
    if (typeof instance === "string") return warn(instance);
    let next = instance.graph;
    if (attach && block) {
      const roots = next.blocks
        .slice(blocks.length)
        .filter((b) => !next.edges.some((e) => e.to === b.id));
      if (roots.length !== 1)
        return warn(
          "This process needs a single entry to connect automatically.",
        );
      const attached = linkBlocks(next, block, roots[0].id);
      if (typeof attached === "string") return warn(attached);
      next = attached;
    }
    const target = id
      ? site
      : { ...site, processComponents: [...definitions, component] };
    if (!validLinks(next, target.processComponents ?? []))
      return warn("Check the selected component.");
    library.changeGraph(next, target);
    openGroup(instance.root);
    showDetails(true);
  }

  function toggleInline(id: string) {
    const next = new Set(inline);
    if (!next.delete(id)) next.add(id);
    else if (block && tree.path(block.groupId).some((g) => g.id === id))
      pick(undefined);
    setInline(next);
  }
  // Inserts and saved drag positions are relative to one group's own canvas.
  function focusLevel() {
    expand(false);
    setInline(new Set());
    if (block) setLevel(block.groupId);
  }

  const problems = validateProcess(site, model);
  const signals = [...new Set(blocks.map((b) => b.signal).filter(Boolean))];
  const availableGroups = groups
    .filter((g) => block || !tree.path(g.id).some((a) => a.id === parent))
    .map((g) => ({ id: g.id, name: tree.label(g.id) }));
  const places = site.assets.filter(
    (a) => a.kind !== "hall" && a.kind !== "road" && a.kind !== "wall",
  );

  function focusPane(editor = false) {
    if (editor) requestAnimationFrame(() => side.current?.scrollTo(0, 0));
  }
  function insertComponent(part: ProcessGraph, position?: Point) {
    const result = addFragment(model, part, parent, attach ? block : undefined);
    if (!result) {
      warn(
        "Check component size and connections. A linked component needs a single entry and an available output.",
      );
      return;
    }
    const { graph, first } = result;
    const added = graph.blocks.slice(blocks.length);
    const roots = [
      ...graph.groups.slice(groups.length).filter((g) => g.parentId === parent),
      ...added.filter((b) => b.groupId === parent),
    ];
    if (position)
      roots.forEach((root, i) => {
        root.position = {
          x: Math.round(position.x),
          y: Math.round(position.y + i * 132),
        };
      });
    if (!isProcessGraph(graph)) {
      warn("Choose a position closer to the process.");
      return;
    }
    onChange(graph);
    setReuse(false);
    expand(false);
    setResources(false);
    linkFrom(undefined);
    warn("");
    if (added.some((b) => b.id === first && b.groupId === parent)) {
      pick(first);
      setTab("Block");
      focusPane(true);
    } else pick(undefined);
  }
  function drop(e: React.DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes(COMPONENT_DRAG) || localGroup) return;
    e.preventDefault();
    const world = e.currentTarget.querySelector<HTMLElement>(
      "[data-diagram-world]",
    );
    if (!world || !world.offsetWidth) return;
    const bounds = world.getBoundingClientRect();
    const scale = bounds.width / world.offsetWidth;
    const data = e.dataTransfer.getData(COMPONENT_DRAG);
    let part: unknown;
    try {
      part = JSON.parse(data);
    } catch {
      part = undefined;
    }
    if (
      part &&
      typeof part === "object" &&
      "sharedId" in part &&
      typeof part.sharedId === "string"
    ) {
      addLinkedGroup(part.sharedId, {
        x: Math.round((e.clientX - bounds.left) / scale - 110),
        y: Math.round((e.clientY - bounds.top) / scale - 49),
      });
      return;
    }
    if (
      !isProcessGraph(part) ||
      !part.blocks.length ||
      part.edges.some(
        (e) =>
          !part.blocks.some((b) => b.id === e.from) ||
          !part.blocks.some((b) => b.id === e.to),
      )
    ) {
      warn("Choose a component from the library.");
      return;
    }
    insertComponent(part, {
      x: (e.clientX - bounds.left) / scale - 110,
      y: (e.clientY - bounds.top) / scale - 49,
    });
  }
  function openGroup(id?: string) {
    expand(false);
    if (id !== parent) setInline(new Set());
    pick(undefined);
    setReuse(false);
    setLevel(id);
    setResources(false);
    warn("");
    focusPane();
  }
  function choose(id: string, section: Tab = "Block") {
    expand(false);
    pick(id);
    setReuse(false);
    if (!view.levels || view.visible.get(id) !== "b:" + id) {
      setInline(new Set());
      setLevel(blocks.find((b) => b.id === id)?.groupId);
    }
    setResources(false);
    setTab(section);
    linkFrom(undefined);
    warn("");
    focusPane(true);
  }
  function openForm(action: "block" | "group", edge?: ProcessEdge) {
    focusLevel();
    add(action);
    insert(edge);
    setKind("activity");
    popup.current?.querySelector("form")?.reset();
    popup.current?.showModal();
    requestAnimationFrame(() =>
      popup.current
        ?.querySelector<HTMLInputElement>("input[name=name]")
        ?.focus(),
    );
  }
  function create(data: FormData) {
    const name = String(data.get("name") ?? "").trim();
    if (!name) return;
    setReuse(false);
    const id = uid();
    if (creating === "group") {
      onChange(
        groupTiles(
          model,
          { id, name, parentId: parent },
          new Set(data.getAll("members").map(String)),
        ),
      );
      openGroup(id);
    } else {
      const item: ProcessBlock = { id, name, kind, groupId: parent };
      if (kind === "decision") item.condition = "warm";
      const next = [...edges];
      if (inserting && next.includes(inserting)) {
        next.splice(
          next.indexOf(inserting),
          1,
          { ...inserting, to: id },
          {
            from: id,
            to: inserting.to,
            kind: "control",
            when: kind === "decision" ? "yes" : undefined,
          },
        );
      }
      const updated = { ...model, blocks: [...blocks, item], edges: next };
      if (block && !inserting && data.has("after")) {
        const linked = linkBlocks(updated, block, id);
        if (typeof linked === "string") {
          warn(linked);
          popup.current?.close();
          return;
        }
        onChange(linked);
      } else onChange(updated);
      pick(id);
      setTab("Block");
      setResources(false);
      warn("");
      focusPane(true);
    }
    popup.current?.close();
  }
  function move(tile: Tile, position: Point) {
    const id = tile.item.id;
    if (full) {
      setOverview(new Map(overview).set(id, position));
      return;
    }
    if ("kind" in tile.item)
      onChange({
        ...model,
        blocks: blocks.map((b) => (b.id === id ? { ...b, position } : b)),
      });
    else
      onChange({
        ...model,
        groups: groups.map((g) => (g.id === id ? { ...g, position } : g)),
      });
  }
  function autoPlace() {
    refit((n) => n + 1);
    if (full) {
      setOverview(new Map());
      return;
    }
    onChange({
      ...model,
      blocks: blocks.map((b) =>
        b.groupId === parent ? { ...b, position: undefined } : b,
      ),
      groups: groups.map((g) =>
        g.parentId === parent ? { ...g, position: undefined } : g,
      ),
    });
  }
  function update(patch: Partial<ProcessBlock>) {
    onChange({
      ...model,
      blocks: blocks.map((b) => (b === block ? { ...b, ...patch } : b)),
    });
  }
  function connect(to: string, origin = start ?? block) {
    if (!origin || !to) return;
    const owner = linkedRoot(model, origin.groupId);
    if (owner?.shared?.members.some((m) => m.id === to)) {
      linkFrom(undefined);
      warn("Open Edit shared process to connect two steps inside this group.");
      return;
    }
    const result = linkBlocks(model, origin, to);
    if (typeof result === "string") {
      warn(result);
      return;
    }
    onChange(result);
    choose(origin.id, "Transitions");
  }
  function changeParent(id: string) {
    const value = id || undefined;
    if (block) {
      onChange(changeLevel(model, "b:" + block.id, value));
      setInline(new Set());
      setLevel(value);
    } else if (group) onChange(changeLevel(model, "g:" + group.id, value));
  }
  function removeBlock() {
    if (
      !block ||
      !window.confirm(
        "“" + block.name + "” and its transitions will be removed. Continue?",
      )
    )
      return;
    onChange({
      ...model,
      blocks: blocks.filter((b) => b !== block),
      edges: edges.filter((e) => e.from !== block.id && e.to !== block.id),
    });
    openGroup(parent);
  }
  const properties = block && { site, model, block, change: update, onLocate };
  const sidebarTitle = resources
    ? "Resources"
    : block
      ? kinds[block.kind][0]
      : group
        ? "Group"
        : "Entire plant";
  const locationField = (
    <Choice
      label="Parent group"
      value={block ? block.groupId : group?.parentId}
      options={availableGroups}
      empty="Entire plant"
      save={changeParent}
    />
  );

  const operation = block && operations?.get(block.id);
  const selectedStation =
    block && (block.kind === "transport" ? block.from : block.assetId);
  const labels = new Map<string, string>();
  for (const b of blocks) {
    const asset = site.assets.find((a) => a.id === b.assetId);
    if (asset && b.kind === "activity") {
      const minutes =
        b.states?.reduce((acc, s) => acc + s.minutes, 0) ?? b.minutes;
      labels.set(
        b.id,
        asset.name +
          " · " +
          (b.times?.length
            ? b.times.map((t) => t.minutes).join(" / ")
            : (minutes ?? 0)) +
          " min",
      );
    }
  }
  if (activeDef && library) {
    return (
      <div className="ve-editor ve-board">
        <SharedEditor
          site={site}
          def={activeDef}
          close={() => editShared(undefined)}
          save={(next) => {
            library.save(next);
            editShared(undefined);
            warn("");
          }}
        >
          {(graph, change) => (
            <V7Editor
              site={site}
              model={graph}
              caption={activeDef.name}
              onChange={change}
              onPick={() => {}}
            />
          )}
        </SharedEditor>
      </div>
    );
  }
  return (
    <section
      className="ve-editor ve-board"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !popup.current?.open) {
          linkFrom(undefined);
          openGroup(parent);
        }
      }}
      ref={board}
      aria-label="Function blocks and state machines"
    >
      <datalist id="v7-signals">
        {signals.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <datalist id="v7-places">
        {places.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </datalist>
      <div className="ve-top">
        <ProcessLevels
          path={tree.path(parent)}
          openGroup={openGroup}
          caption={caption}
        />
        <div className="ve-controls">
          <button
            type="button"
            className="ve-button"
            aria-label="Manage resources"
            title="Manage resources"
            onClick={() => {
              setResources(!resources);
              showDetails(!resources);
              setReuse(false);
              onOperation?.(undefined);
              linkFrom(undefined);
              warn("");
              focusPane(!resources);
            }}
            aria-pressed={resources}
          >
            <Boxes />
            <span className="ve-wide">Resources</span>
          </button>
          <button
            type="button"
            className="ve-button"
            aria-label="New group"
            disabled={locked || !!localGroup || !!start || groups.length >= 256}
            onClick={() => openForm("group")}
          >
            <Group />
            Group
          </button>
          <button
            type="button"
            className="ve-button"
            disabled={locked || !!localGroup || !!start || blocks.length >= 512}
            aria-label="Component library"
            aria-expanded={reuse}
            onClick={() => {
              focusLevel();
              setReuse(!reuse);
              setAttach(!!block && !edges.some((e) => e.from === block.id));
              setResources(false);
              showDetails(false);
              onOperation?.(undefined);
            }}
          >
            <Layers /> Library
          </button>
          <button
            type="button"
            className="ve-button"
            aria-label="New block"
            disabled={locked || !!localGroup || !!start || blocks.length >= 512}
            onClick={() => openForm("block")}
          >
            <Plus />
            Block
          </button>
        </div>
      </div>
      {problems.length > 0 && !!blocks.length && (
        <details className="ve-validation">
          <summary>
            <TriangleAlert /> Model check · {problems.length}{" "}
            {problems.length === 1 ? "Note" : "issues"}
          </summary>
          <ul>
            {problems.map((issue, i) => {
              const offender = blocks.find((b) =>
                issue.startsWith(b.name + " · "),
              );
              return (
                <li key={i}>
                  {offender ? (
                    <button
                      type="button"
                      onClick={() =>
                        choose(
                          offender.id,
                          offender.states?.length
                            ? "States"
                            : issue.includes("Path")
                              ? "Transitions"
                              : "Block",
                        )
                      }
                    >
                      {issue} ↗
                    </button>
                  ) : (
                    issue
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
      {error && (
        <div className="ve-error" role="alert">
          {error}
          <button
            type="button"
            aria-label="Dismiss note"
            onClick={() => warn("")}
          >
            <X />
          </button>
        </div>
      )}
      {start && (
        <div className="ve-banner" role="status">
          <Link2 />
          Choose a destination for “{start.name}”. You can still open groups.
          <button
            type="button"
            className="ve-button"
            onClick={() => choose(start.id, "Transitions")}
          >
            Cancel
          </button>
        </div>
      )}
      <div className="ve-work">
        {reuse && (
          <div className="ve-tray">
            {block && (
              <label className="ve-attach">
                <input
                  type="checkbox"
                  checked={attach}
                  onChange={(e) => setAttach(e.target.checked)}
                />
                Connect after {block.name}
              </label>
            )}
            <ComponentLibrary
              site={site}
              product={product}
              model={model}
              onLink={library ? addLinkedGroup : undefined}
              onInsert={insertComponent}
              onClose={() => setReuse(false)}
            />
          </div>
        )}
        <div
          className="ve-model"
          onDrop={drop}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes(COMPONENT_DRAG)) {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
            }
          }}
        >
          <div className="ve-count">
            <select
              aria-label="Jump to block"
              value=""
              onChange={(e) => e.target.value && choose(e.target.value)}
            >
              <option value="">Find a block · {blocks.length}</option>
              {blocks.map((b) => (
                <option key={b.id} value={b.id}>
                  {tree.label(b.groupId)} › {b.name}
                </option>
              ))}
            </select>
            {nested && (
              <button
                type="button"
                aria-label={full ? "Collapse groups" : "Expand all steps"}
                title={
                  full
                    ? "Return to groups"
                    : "Show every step and connection at this level"
                }
                onClick={() => {
                  const next = !full;
                  openGroup(parent);
                  setInline(new Set());
                  expand(next);
                }}
              >
                {full ? <FoldHorizontal /> : <UnfoldHorizontal />}
                {full ? "Collapse" : "Expand all"}
              </button>
            )}
            {!view.levels && view.tiles.some((t) => t.item.position) && (
              <button type="button" title="Auto-arrange" onClick={autoPlace}>
                <Scan /> Arrange
              </button>
            )}
            {group &&
              library &&
              (localGroup ? (
                <button
                  type="button"
                  className="sc-button"
                  aria-label="Linked process settings"
                  onClick={() => {
                    openGroup(parent);
                    showDetails(true);
                  }}
                >
                  <Link2 />
                  <span>Linked</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="sc-button"
                  aria-label="Share group in library"
                  onClick={() => {
                    openGroup(parent);
                    showDetails(true);
                  }}
                >
                  <Component />
                  <span>Share group</span>
                </button>
              ))}
            <button
              type="button"
              aria-label="Level properties"
              title="Group and connections"
              onClick={() => {
                openGroup(parent);
                showDetails(true);
              }}
            >
              <PanelRight />{" "}
              <span className="ve-wide">
                {group ? "Group settings" : "Connections"}
              </span>
            </button>
          </div>
          <V7Canvas
            linked={linked}
            view={view}
            labels={labels}
            fitKey={JSON.stringify([parent, arranged, full])}
            port={(from, to) => {
              if (to)
                connect(
                  to,
                  blocks.find((b) => b.id === from),
                );
              else {
                linkFrom(from);
                setReuse(false);
                onOperation?.(undefined);
                showDetails(false);
                warn("");
              }
            }}
            selected={
              editing
                ? [...(operations ?? [])].find(([, id]) => id === editing)?.[0]
                : block?.id
            }
            move={view.levels ? undefined : move}
            toggleInline={full ? undefined : toggleInline}
            linking={start?.id}
            select={({ item }) => {
              if (!("kind" in item)) openGroup(item.id);
              else if (start) connect(item.id);
              else {
                choose(item.id);
                if (!routeBased && operations?.get(item.id) === item.id) {
                  showDetails(false);
                  onOperation?.(item.id);
                }
              }
            }}
          />
        </div>
        {details && !editing && !start && (
          <aside
            className="ve-inspector"
            aria-label="Process properties"
            ref={side}
          >
            <div className="ve-heading">
              <strong>{sidebarTitle}</strong>
              <button
                type="button"
                className="ve-back"
                onClick={() => openGroup(parent)}
              >
                <ArrowLeft />
                Diagram
              </button>
              <button
                type="button"
                onClick={() => openGroup(parent)}
                aria-label="Close selection"
              >
                <X />
              </button>
            </div>
            {!resources && locked && owningGroup && def && (
              <>
                <LinkedSettings
                  site={site}
                  model={model}
                  root={owningGroup}
                  def={def}
                  save={onChange}
                  edit={() => editShared(def.id)}
                />
                {block && (
                  <>
                    <strong>{block.name}</strong>
                    <p>
                      Shared steps are edited in the library. Connect this step
                      to the rest of the product here.
                    </p>
                    <BlockLinks
                      model={model}
                      block={block}
                      save={onChange}
                      navigate={(id) => choose(id, "Transitions")}
                      link={connect}
                      begin={() => {
                        linkFrom(block.id);
                        showDetails(false);
                      }}
                      insert={(e) => openForm("block", e)}
                    />
                  </>
                )}
              </>
            )}
            {resources ? (
              <ResourceFields model={model} onChange={onChange} />
            ) : locked ? null : block && properties ? (
              <div className="ve-panel" key={block.id}>
                {operation && (
                  <button
                    type="button"
                    className="ve-link"
                    onClick={() => {
                      showDetails(false);
                      onOperation?.(operation);
                    }}
                  >
                    Operation, approvals &amp; samples <ArrowUpRight />
                  </button>
                )}
                {selectedStation &&
                  onFocusStation &&
                  places.some((a) => a.id === selectedStation) && (
                    <button
                      type="button"
                      className="ve-link"
                      onClick={() => onFocusStation(selectedStation)}
                    >
                      Station flows <ArrowUpRight />
                    </button>
                  )}
                <Field
                  label="Block name"
                  limit={240}
                  required
                  value={block.name}
                  save={(name) => update({ name })}
                />
                <div className="ve-tabs">
                  {(["Block", "Transitions", "States"] as const).map((t) =>
                    t === "States" && block.kind !== "activity" ? null : (
                      <button
                        type="button"
                        key={t}
                        aria-pressed={t === tab}
                        onClick={() => setTab(t)}
                      >
                        {t}
                      </button>
                    ),
                  )}
                </div>
                {tab === "Transitions" ? (
                  <BlockLinks
                    model={model}
                    block={block}
                    save={onChange}
                    navigate={(id) => choose(id, "Transitions")}
                    link={connect}
                    begin={() => {
                      linkFrom(block.id);
                      showDetails(false);
                      warn("");
                      focusPane();
                    }}
                    insert={(e) => openForm("block", e)}
                  />
                ) : tab === "States" ? (
                  <StateMachine {...properties} />
                ) : (
                  <>
                    <BlockFields {...properties} />
                    {locationField}
                    {block.kind === "transport" &&
                      block.from &&
                      onLocate &&
                      places.some((a) => a.id === block.from) && (
                        <button
                          type="button"
                          className="ve-link"
                          onClick={() => onLocate(block.from!)}
                        >
                          <MapPin />
                          Pickup on map
                        </button>
                      )}
                    {block.kind === "transport" &&
                      block.to &&
                      onLocate &&
                      places.some((a) => a.id === block.to) && (
                        <button
                          type="button"
                          className="ve-link"
                          onClick={() => onLocate(block.to!)}
                        >
                          <MapPin />
                          Destination on map
                        </button>
                      )}
                    <button
                      type="button"
                      className="ve-danger"
                      onClick={removeBlock}
                    >
                      <Trash2 />
                      Remove block
                    </button>
                  </>
                )}
              </div>
            ) : (
              <>
                {group && (
                  <>
                    <Field
                      label="Group name"
                      limit={240}
                      required
                      value={group.name}
                      save={(name) =>
                        onChange({
                          ...model,
                          groups: groups.map((g) =>
                            g === group ? { ...g, name } : g,
                          ),
                        })
                      }
                    />
                    {locationField}
                    {library && (
                      <ShareGroup
                        site={site}
                        model={model}
                        root={group}
                        save={onChange}
                        share={share}
                      />
                    )}
                    <button
                      type="button"
                      className="ve-link"
                      onClick={() => openGroup(group.parentId)}
                    >
                      <ArrowLeft />
                      Up one level
                    </button>
                  </>
                )}
                <GroupLinks
                  view={view}
                  model={model}
                  navigate={(id) => choose(id, "Transitions")}
                />
                {group && (
                  <button
                    type="button"
                    className="ve-danger"
                    onClick={() => {
                      if (
                        window.confirm(
                          "“" +
                            group.name +
                            "” will be ungrouped. All elements move up one level and keep their transitions. Continue?",
                        )
                      ) {
                        onChange(dissolve(model, group));
                        openGroup(group.parentId);
                      }
                    }}
                  >
                    <Layers />
                    Ungroup
                  </button>
                )}
              </>
            )}
          </aside>
        )}
      </div>
      <dialog
        ref={popup}
        className="ve-dialog"
        aria-label={creating === "group" ? "New group" : "New block"}
      >
        <form
          method="dialog"
          key={creating}
          onSubmit={(e) => {
            e.preventDefault();
            create(new FormData(e.currentTarget));
          }}
        >
          <div className="ve-heading">
            <strong>
              {creating === "group" ? (
                <>
                  <Layers />
                  New group
                </>
              ) : (
                <>
                  <Component />
                  {inserting ? "Insert block between" : "New block"}
                </>
              )}
            </strong>
            <button
              type="button"
              aria-label="Close"
              onClick={() => popup.current?.close()}
            >
              <X />
            </button>
          </div>
          <label>
            Name
            <input
              name="name"
              required
              maxLength={240}
              pattern=".*\S.*"
              placeholder={
                creating === "group"
                  ? "e.g. Temperature conditioning"
                  : "e.g. Load oven"
              }
            />
          </label>
          {creating === "group" ? (
            <>
              <p>
                Select the elements to group. Connections stay intact. Leave the
                selection empty to create an empty group.
              </p>
              <div className="ve-members">
                {view.tiles.map(({ item, key }) => (
                  <label key={key}>
                    <input type="checkbox" name="members" value={key} />
                    {item.name}
                  </label>
                ))}
              </div>
            </>
          ) : (
            <div className="ve-kinds">
              {(Object.keys(kinds) as ProcessKind[]).map((id) => {
                const [name, Icon, detail] = kinds[id];
                return (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={kind === id}
                    onClick={() => setKind(id)}
                  >
                    <Icon />
                    <span>
                      {name}
                      <small>{detail}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {creating === "block" && block && !inserting && (
            <label className="ve-after">
              <input
                key={block.id}
                type="checkbox"
                name="after"
                disabled={
                  edges.length >= 1024 ||
                  (block.kind === "decision" &&
                    edges.filter((e) => e.from === block.id).length >= 2)
                }
                defaultChecked={
                  edges.length < 1024 && !edges.some((e) => e.from === block.id)
                }
              />
              Connect after {block.name}
            </label>
          )}
          <div className="ve-actions">
            <button
              type="button"
              className="ve-button"
              onClick={() => popup.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" className="ve-button ve-primary">
              {creating === "group" ? "Create group" : "Insert"}
              <ArrowUpRight />
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
