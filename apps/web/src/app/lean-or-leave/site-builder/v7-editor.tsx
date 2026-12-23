"use client";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  ChevronRight,
  CircleCheck,
  Component,
  Factory,
  Group,
  Layers,
  Link2,
  ListTree,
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
  type ProcessStep,
} from "./process-v7";
import {
  projectGraph,
  hierarchy,
  changeLevel,
  dissolve,
  groupTiles,
  type Tile,
} from "./v7-editor-layout";
import { V7Canvas, kinds } from "./v7-editor-canvas";
import {
  BlockFields,
  Choice,
  Field,
  ResourceFields,
  StateMachine,
} from "./v7-editor-fields";
import { BlockLinks, GroupLinks, linkBlocks } from "./v7-editor-links";
import { ReuseProcess } from "./reuse-process";
import "./v7-editor.css";

type Tab = "Block" | "Transitions" | "States";
type Props = {
  site: Site;
  model: ProcessGraph;
  onChange: (model: ProcessGraph) => void;
  steps?: ProcessStep[];
  onLocate?: (id: string) => void;
  initialBlockId?: string;
  productId?: string;
};

export function V7Editor({
  site,
  model,
  onChange,
  steps,
  onLocate,
  initialBlockId,
  productId,
}: Props) {
  const { groups, blocks, edges } = model;
  const [level, setLevel] = useState(
    blocks.find((b) => b.id === initialBlockId)?.groupId,
  );
  const [reuse, setReuse] = useState(false);
  const [picked, pick] = useState(initialBlockId);
  const [tab, setTab] = useState<Tab>("Block");
  const [resources, setResources] = useState(false);
  const [source, linkFrom] = useState<string>();
  const [error, warn] = useState("");
  const [run, setRun] = useState(false);
  const [creating, add] = useState<"block" | "group">("block");
  const [inserting, insert] = useState<ProcessEdge>();
  const [kind, setKind] = useState<ProcessKind>("activity");
  const popup = useRef<HTMLDialogElement>(null);
  const board = useRef<HTMLElement>(null);
  const side = useRef<HTMLElement>(null);

  const group = groups.find((g) => g.id === level);
  const parent = group?.id;
  const block = blocks.find((b) => b.id === picked && b.groupId === parent);
  const start = blocks.find((b) => b.id === source);
  const tree = hierarchy(model);
  const view = projectGraph(model, parent);
  const problems = validateProcess(site, model);
  const signals = [...new Set(blocks.map((b) => b.signal).filter(Boolean))];
  const showRun = run && !!steps?.length;
  const availableGroups = groups
    .filter((g) => block || !tree.path(g.id).some((a) => a.id === parent))
    .map((g) => ({ id: g.id, name: tree.label(g.id) }));
  const places = site.assets.filter(
    (a) => a.kind !== "hall" && a.kind !== "road" && a.kind !== "wall",
  );

  function focusPane(editor = false) {
    requestAnimationFrame(() => {
      const panel = side.current,
        root = board.current;
      if (!root || !panel) return;
      if (editor) panel.scrollTop = 0;
      else root.querySelector(".ve-scene")?.scrollTo(0, 0);
      if (editor && root.clientWidth <= 790)
        panel.scrollIntoView({ block: "start" });
      else if (
        root.getBoundingClientRect().top <
        (root.closest(".ps-page")?.getBoundingClientRect().top ?? 0)
      )
        root.scrollIntoView({ block: "start" });
    });
  }
  function openGroup(id?: string) {
    pick(undefined);
    setLevel(id);
    setResources(false);
    warn("");
    focusPane();
  }
  function choose(id: string, section: Tab = "Block") {
    pick(id);
    setLevel(blocks.find((b) => b.id === id)?.groupId);
    setResources(false);
    setTab(section);
    linkFrom(undefined);
    warn("");
    focusPane(true);
  }
  function openForm(action: "block" | "group", edge?: ProcessEdge) {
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
      setRun(false);
      warn("");
      focusPane(true);
    }
    popup.current?.close();
  }
  function move(tile: Tile, position: Point) {
    const id = tile.item.id;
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
  function connect(to: string) {
    const origin = start ?? block;
    if (!origin || !to) return;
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

  return (
    <section
      className="ve-editor"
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
        <nav className="ve-crumbs" aria-label="Process levels">
          <button type="button" onClick={() => openGroup()}>
            <Factory />
            Entire plant
          </button>
          {tree.path(parent).map((g) => (
            <span key={g.id}>
              <ChevronRight />
              <button type="button" onClick={() => openGroup(g.id)}>
                {g.name}
              </button>
            </span>
          ))}
        </nav>
        <div className="ve-controls">
          <div className="ve-switch" role="group" aria-label="Path view">
            <button
              type="button"
              aria-pressed={!showRun}
              onClick={() => setRun(false)}
            >
              Model
            </button>
            <button
              type="button"
              aria-pressed={showRun}
              disabled={!steps?.length}
              onClick={() => setRun(true)}
            >
              Run
            </button>
          </div>
          <button
            type="button"
            className="ve-button"
            aria-label="Manage resources"
            title="Manage resources"
            onClick={() => {
              setResources(!resources);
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
            disabled={!!start || groups.length >= 256}
            onClick={() => openForm("group")}
          >
            <Group />
            Group
          </button>
          <button
            type="button"
            className="ve-button"
            disabled={!!start || blocks.length >= 512}
            onClick={() => setReuse(true)}
          >
            <Layers /> Reuse
          </button>
          <button
            type="button"
            className="ve-button ve-primary"
            aria-label="New block"
            disabled={!!start || blocks.length >= 512}
            onClick={() => openForm("block")}
          >
            <Plus />
            Block
          </button>
        </div>
      </div>
      {problems.length > 0 && (
        <details className="ve-validation" open>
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
        <div className="ve-model">
          <div className="ve-count">
            {showRun ? (
              <span>Skipped paths appear in grey.</span>
            ) : (
              <span>
                <ListTree />
                {view.tiles.length}{" "}
                {view.tiles.length === 1 ? "Element" : "Elements"} ·{" "}
                {view.lines.length}{" "}
                {view.lines.length === 1 ? "Connection" : "Connections"}
              </span>
            )}
            {view.tiles.some((t) => t.item.position) && (
              <button type="button" title="Auto-arrange" onClick={autoPlace}>
                <Scan />
                Arrange
              </button>
            )}
          </div>
          <V7Canvas
            view={view}
            selected={block?.id}
            move={move}
            steps={showRun ? steps : undefined}
            linking={start?.id}
            select={({ item }) => {
              if (!("kind" in item)) openGroup(item.id);
              else if (start) connect(item.id);
              else choose(item.id);
            }}
          />
        </div>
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
              onClick={() => focusPane()}
            >
              <ArrowLeft />
              Diagram
            </button>
            {(block || resources) && (
              <button
                type="button"
                onClick={() => openGroup(parent)}
                aria-label="Close selection"
              >
                <X />
              </button>
            )}
          </div>
          {resources ? (
            <ResourceFields model={model} onChange={onChange} />
          ) : block && properties ? (
            <div className="ve-panel" key={block.id}>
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
              {group ? (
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
                  <button
                    type="button"
                    className="ve-link"
                    onClick={() => openGroup(group.parentId)}
                  >
                    <ArrowLeft />
                    Up one level
                  </button>
                </>
              ) : (
                <>
                  <p>
                    {groups.length} Groups · {blocks.length} Blocks ·{" "}
                    {edges.length} Transitions
                  </p>
                  <p>
                    Open a group or select a block to edit it. Grouping
                    preserves the process sequence.
                  </p>
                  {!problems.length && (
                    <p className="ve-valid">
                      <CircleCheck />
                      Structure checked
                    </p>
                  )}
                </>
              )}
              <Choice
                label="Jump to block"
                options={blocks.map((b) => ({
                  id: b.id,
                  name: tree.label(b.groupId) + " › " + b.name,
                }))}
                value=""
                empty="Choose block …"
                save={(id) => id && choose(id)}
              />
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
      </div>
      {reuse && (
        <ReuseProcess
          site={site}
          product={site.products.find((p) => p.id === productId)}
          target={model}
          parent={parent}
          selected={block}
          onClose={() => setReuse(false)}
          onApply={(graph, id) => {
            const added = graph.blocks.find((b) => b.id === id)!;
            onChange(graph);
            setLevel(added.groupId);
            pick(id);
            setTab("Block");
            setResources(false);
            setRun(false);
            setReuse(false);
            warn("");
            focusPane(true);
          }}
        />
      )}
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
