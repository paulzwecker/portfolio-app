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
import "./v7-editor.css";

type Tab = "Block" | "Übergänge" | "Zustände";
type Props = {
  site: Site;
  model: ProcessGraph;
  onChange: (model: ProcessGraph) => void;
  steps?: ProcessStep[];
  onLocate?: (id: string) => void;
  initialBlockId?: string;
};

export function V7Editor({
  site,
  model,
  onChange,
  steps,
  onLocate,
  initialBlockId,
}: Props) {
  const { groups, blocks, edges } = model;
  const [level, setLevel] = useState(
    blocks.find((b) => b.id === initialBlockId)?.groupId,
  );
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
      onChange({ ...model, blocks: [...blocks, item], edges: next });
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
    choose(origin.id, "Übergänge");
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
        "„" + block.name + "“ mit allen zugehörigen Übergängen entfernen?",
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
    ? "Ressourcen"
    : block
      ? kinds[block.kind][0]
      : group
        ? "Gruppe"
        : "Gesamtwerk";
  const locationField = (
    <Choice
      label="Übergeordnete Gruppe"
      value={block ? block.groupId : group?.parentId}
      options={availableGroups}
      empty="Gesamtwerk"
      save={changeParent}
    />
  );

  return (
    <section
      className="ve-editor"
      ref={board}
      aria-label="Funktionsblöcke und Zustandsautomaten"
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
        <nav className="ve-crumbs" aria-label="Prozessebenen">
          <button type="button" onClick={() => openGroup()}>
            <Factory />
            Gesamtwerk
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
          <div className="ve-switch" role="group" aria-label="Pfadansicht">
            <button
              type="button"
              aria-pressed={!showRun}
              onClick={() => setRun(false)}
            >
              Modell
            </button>
            <button
              type="button"
              aria-pressed={showRun}
              disabled={!steps?.length}
              onClick={() => setRun(true)}
            >
              Lauf
            </button>
          </div>
          <button
            type="button"
            className="ve-button"
            aria-label="Ressourcen verwalten"
            title="Ressourcen verwalten"
            onClick={() => {
              setResources(!resources);
              linkFrom(undefined);
              warn("");
              focusPane(!resources);
            }}
            aria-pressed={resources}
          >
            <Boxes />
            <span className="ve-wide">Ressourcen</span>
          </button>
          <button
            type="button"
            className="ve-button"
            aria-label="Neue Gruppe"
            disabled={!!start || groups.length >= 256}
            onClick={() => openForm("group")}
          >
            <Group />
            Gruppe
          </button>
          <button
            type="button"
            className="ve-button ve-primary"
            aria-label="Neuer Baustein"
            disabled={!!start || blocks.length >= 512}
            onClick={() => openForm("block")}
          >
            <Plus />
            Baustein
          </button>
        </div>
      </div>
      {problems.length > 0 && (
        <details className="ve-validation" open>
          <summary>
            <TriangleAlert /> Modellprüfung · {problems.length}{" "}
            {problems.length === 1 ? "Hinweis" : "Hinweise"}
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
                            ? "Zustände"
                            : issue.includes("Pfad")
                              ? "Übergänge"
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
            aria-label="Hinweis schließen"
            onClick={() => warn("")}
          >
            <X />
          </button>
        </div>
      )}
      {start && (
        <div className="ve-banner" role="status">
          <Link2 />
          Ziel für „{start.name}“ wählen. Gruppen lassen sich weiter öffnen.
          <button
            type="button"
            className="ve-button"
            onClick={() => choose(start.id, "Übergänge")}
          >
            Abbrechen
          </button>
        </div>
      )}
      <div className="ve-work">
        <div className="ve-model">
          <div className="ve-count">
            {showRun ? (
              <span>Ausgelassene Pfade sind grau.</span>
            ) : (
              <span>
                <ListTree />
                {view.tiles.length}{" "}
                {view.tiles.length === 1 ? "Element" : "Elemente"} ·{" "}
                {view.lines.length}{" "}
                {view.lines.length === 1 ? "Verbindung" : "Verbindungen"}
              </span>
            )}
            {view.tiles.some((t) => t.item.position) && (
              <button
                type="button"
                title="Automatisch anordnen"
                onClick={autoPlace}
              >
                <Scan />
                Anordnen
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
          aria-label="Prozesseigenschaften"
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
              Plan
            </button>
            {(block || resources) && (
              <button
                type="button"
                onClick={() => openGroup(parent)}
                aria-label="Auswahl schließen"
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
                label="Name des Bausteins"
                limit={240}
                required
                value={block.name}
                save={(name) => update({ name })}
              />
              <div className="ve-tabs">
                {(["Block", "Übergänge", "Zustände"] as const).map((t) =>
                  t === "Zustände" && block.kind !== "activity" ? null : (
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
              {tab === "Übergänge" ? (
                <BlockLinks
                  model={model}
                  block={block}
                  save={onChange}
                  navigate={(id) => choose(id, "Übergänge")}
                  link={connect}
                  begin={() => {
                    linkFrom(block.id);
                    warn("");
                    focusPane();
                  }}
                  insert={(e) => openForm("block", e)}
                />
              ) : tab === "Zustände" ? (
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
                        Abholung auf Karte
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
                        Ziel auf Karte
                      </button>
                    )}
                  <button
                    type="button"
                    className="ve-danger"
                    onClick={removeBlock}
                  >
                    <Trash2 />
                    Baustein entfernen
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              {group ? (
                <>
                  <Field
                    label="Gruppenname"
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
                    Eine Ebene zurück
                  </button>
                </>
              ) : (
                <>
                  <p>
                    {groups.length} Gruppen · {blocks.length} Bausteine ·{" "}
                    {edges.length} Übergänge
                  </p>
                  <p>
                    Öffne eine Gruppe oder wähle einen Baustein zum Bearbeiten.
                    Die Gruppierung ändert den Ablauf nicht.
                  </p>
                  {!problems.length && (
                    <p className="ve-valid">
                      <CircleCheck />
                      Struktur geprüft
                    </p>
                  )}
                </>
              )}
              <Choice
                label="Direkt zum Baustein"
                options={blocks.map((b) => ({
                  id: b.id,
                  name: tree.label(b.groupId) + " › " + b.name,
                }))}
                value=""
                empty="Baustein wählen …"
                save={(id) => id && choose(id)}
              />
              <GroupLinks
                view={view}
                model={model}
                navigate={(id) => choose(id, "Übergänge")}
              />
              {group && (
                <button
                  type="button"
                  className="ve-danger"
                  onClick={() => {
                    if (
                      window.confirm(
                        "„" +
                          group.name +
                          "“ auflösen? Alle Elemente wandern eine Ebene nach oben. Übergänge bleiben erhalten.",
                      )
                    ) {
                      onChange(dissolve(model, group));
                      openGroup(group.parentId);
                    }
                  }}
                >
                  <Layers />
                  Gruppe auflösen
                </button>
              )}
            </>
          )}
        </aside>
      </div>
      <dialog
        ref={popup}
        className="ve-dialog"
        aria-label={creating === "group" ? "Neue Gruppe" : "Neuer Baustein"}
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
                  Neue Gruppe
                </>
              ) : (
                <>
                  <Component />
                  {inserting ? "Baustein dazwischen" : "Neuer Baustein"}
                </>
              )}
            </strong>
            <button
              type="button"
              aria-label="Schließen"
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
                  ? "z. B. Temperieren"
                  : "z. B. Ofen beladen"
              }
            />
          </label>
          {creating === "group" ? (
            <>
              <p>
                Wähle die Elemente für diese Gruppe. Verbindungen bleiben
                erhalten. Ohne Auswahl entsteht eine leere Gruppe.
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
          <div className="ve-actions">
            <button
              type="button"
              className="ve-button"
              onClick={() => popup.current?.close()}
            >
              Abbrechen
            </button>
            <button type="submit" className="ve-button ve-primary">
              {creating === "group" ? "Gruppe anlegen" : "Einfügen"}
              <ArrowUpRight />
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
