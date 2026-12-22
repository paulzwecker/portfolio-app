"use client";
import { HorizonSession } from "./horizon-comparison";
import {
  useCallback,
  useEffect,
  useRef,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Play,
  Factory,
  Cog,
  Boxes,
  Map,
  Workflow,
  Users,
  Undo2,
  Redo2,
  FolderOpen,
  FilePlus2,
  Download,
  Upload,
  RotateCcw,
  CheckCheck,
  Database,
  ClipboardCheck,
  ChevronDown,
  ArrowLeft,
  X,
  HelpCircle,
  TriangleAlert,
} from "lucide-react";
import "./builder.css";
import "./visitor.css";
import {
  type Asset,
  type Site,
  type Kind,
  type Point,
  withoutAsset,
  isMachine,
} from "./model";
import { createAsset, emptySite } from "./example";
import { campusSite } from "./campus";
import { freeCopyPosition, place } from "./geometry";
import { readProject, saveProject, parseProject } from "./storage";
import { Canvas } from "./canvas";
import { Inspector } from "./inspector";
import { Palette } from "./palette";
import { Team } from "./team";
import { MaterialsEditor } from "./materials-editor";
import { MachinesEditor } from "./machines-editor";
import { planningRoutes, standardWeek, weekPlan } from "./week-defaults";
import { WeekDashboard } from "./week-dashboard";
import type { WorkflowFocus } from "./process-studio";
import { baselineV7Study } from "./baseline-v7";
import { Process } from "./process";

import { ProjectLibrary } from "./project-library";
import { useCloud, readCloud, describe } from "./project-api";
import {
  codedSite,
  type Project,
  type ProjectDocument,
  type Scenario,
} from "./project-model";
import { Intake } from "./intake-panel";
import { intakeSummary } from "./intake-summary";
import { withExampleSources, pruneEvidence } from "./intake-provenance";
type Snapshot = { past: Site[]; site: Site; future: Site[] };
type Confirmation = { title: string; description: string; apply: () => void };
const nav = [
  ["Werkskarte", Map],
  ["Prozesse", Workflow],
  ["Personal", Users],
  ["Anlagen", Cog],
  ["Materialien", Boxes],
  ["Simulation", Play],
] as const;
const narrow = () => window.matchMedia("(max-width: 900px)").matches;
const sheet = () => window.matchMedia("(max-width: 720px)").matches;
const subscribe = () => () => {};
const sample = () => withExampleSources(campusSite());
function initial() {
  try {
    return {
      site: readProject() ?? sample(),
      error: false,
    };
  } catch {
    return { site: sample(), error: true };
  }
}

export function Builder({
  standalone = false,
  visitor = false,
}: {
  standalone?: boolean;
  visitor?: boolean;
}) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!ready) return <div className="sb-loading">Werk wird geladen …</div>;
  // The public route never mounts Workspace, even with a ?projekt= parameter.
  return visitor ? <Visitor /> : <Workspace standalone={standalone} />;
}

function Visitor() {
  const [version, reset] = useState(0);
  // Remount to discard the entire history, active experiments and any dialogs.
  return (
    <HorizonSession key={version}>
      <Editor standalone={false} visitor onReset={() => reset((n) => n + 1)} />
    </HorizonSession>
  );
}
function Workspace({ standalone }: { standalone: boolean }) {
  const [id] = useState(() =>
    new URL(location.href).searchParams.get("projekt"),
  );
  const [loaded, set] = useState<
    { project?: Project; key: number } | undefined
  >(() => (id ? undefined : { key: 0 }));
  const [failure, warn] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    void readCloud(id)
      .then((project) => {
        if (alive) set({ project, key: 0 });
      })
      .catch((e) => {
        if (alive) warn(describe(e));
      });
    return () => {
      alive = false;
    };
  }, [id, attempt]);
  function activate(project?: Project) {
    const url = new URL(location.href);
    if (project) url.searchParams.set("projekt", project.id);
    else url.searchParams.delete("projekt");
    window.history.replaceState(null, "", url);
    set((prev) => ({ project, key: (prev?.key ?? 0) + 1 }));
  }
  if (!loaded)
    return (
      <div className="sb-loading lp-retry">
        {failure ? (
          <>
            <p role="alert">{failure}</p>
            <button
              onClick={() => {
                warn("");
                retry((n) => n + 1);
              }}
            >
              Erneut versuchen
            </button>
            <button onClick={() => activate()}>Lokalen Entwurf öffnen</button>
          </>
        ) : (
          "Werk wird geladen …"
        )}
      </div>
    );
  return (
    <HorizonSession key={loaded.key}>
      <Editor
        standalone={standalone}
        project={loaded.project}
        activate={activate}
      />
    </HorizonSession>
  );
}
type EditorProps = { standalone: boolean } & (
  | { visitor: true; onReset: () => void; project?: never; activate?: never }
  | {
      visitor?: false;
      onReset?: never;
      project?: Project;
      activate: (p?: Project) => void;
    }
);
function Editor({
  standalone,
  visitor,
  onReset,
  project,
  activate,
}: EditorProps) {
  const [first] = useState(() => {
    if (visitor) {
      if (window.location.hash === "#campus")
        return { site: sample(), error: false };
      const { site, plan, options } = baselineV7Study();
      return { site, error: false, base: { plan, options } };
    }
    return project ? { site: project.document.site, error: false } : initial();
  });
  // Pin demand before visitor edits. Removing a line must not silently erase orders.
  const [study, saveStudy] = useState<Scenario | undefined>(() =>
    visitor
      ? ("base" in first && first.base) || {
          plan: weekPlan(planningRoutes(first.site).routes),
          options: standardWeek(),
        }
      : project?.document.study,
  );
  const [library, open] = useState<{ selected?: ProjectDocument }>();
  const [{ past, site, future }, set] = useState<Snapshot>({
    past: [],
    site: first.site,
    future: [],
  });
  const cloud = useCloud(project, site, study);
  const progress = useMemo(() => intakeSummary(site).percent, [site]);
  const [single, onSingle] = useState(
    () => window.location.hash === "#simulation",
  );
  const [workflow, focusFlow] = useState<WorkflowFocus | undefined>(() =>
    window.location.hash === "#prozesse" ? {} : undefined,
  );
  const [baseCase, studyBase] = useState(
    () => window.location.hash === "#basis",
  );
  const [tab, go] = useState(() =>
    standalone || single || window.location.hash === "#werkwoche" || baseCase
      ? 5
      : workflow
        ? 1
        : 0,
  );
  const [selected, select] = useState<string | undefined>(() =>
    !visitor && !sheet() && site.assets.some((a) => a.id === "M3")
      ? "M3"
      : undefined,
  );
  useEffect(() => {
    function navigate() {
      if (window.location.hash === "#prozesse") {
        focusFlow({});
        go(1);
      }
      if (
        ["#simulation", "#werkwoche", "#basis"].includes(window.location.hash)
      ) {
        studyBase(window.location.hash === "#basis");
        onSingle(window.location.hash === "#simulation");
        go(5);
      }
    }
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const [initialProduct, focusProduct] = useState<string>();
  const [recipeKey, focusRecipe] = useState<string>();
  const [machineId, chooseMachine] = useState<string>();
  const [showSite, setShowSite] = useState(false);
  const [palette, toggle] = useState(() => !narrow());
  const [tool, arm] = useState<Kind>();
  const [focus, locate] = useState<{ asset?: Asset; key: number }>({ key: 0 });
  const [stepAsset, jump] = useState<string>();
  const [file, menu] = useState(false);
  const [warning, warn] = useState(
    first.error
      ? "Lokaler Stand nicht lesbar. Änderungen vorerst als Datei sichern."
      : "",
  );
  const [note, notify] = useState("");
  const [confirm, ask] = useState<Confirmation>();
  const [help, guide] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const asset = site.assets.find((a) => a.id === selected);
  const pick = useCallback(
    (id?: string) => {
      select(id);
      const chosen = site.assets.find((a) => a.id === id);
      if (chosen && isMachine(chosen)) chooseMachine(id);
      else if (chosen?.place?.machineId) chooseMachine(chosen.place.machineId);
      setShowSite(false);
      arm(undefined);
      if (narrow()) toggle(false);
    },
    [site.assets],
  );
  function show(t: number) {
    focusRecipe(undefined);
    go(t);
    menu(false);
    arm(undefined);
    if (narrow()) toggle(false);
    if (t === 5) studyBase(false);
    if (t === 1) {
      focusFlow(undefined);
      jump(undefined);
      focusProduct(undefined);
    }
  }
  function find(a?: Asset) {
    if (!a) return;
    pick(a.id);
    go(0);
    locate((prev) => ({ key: prev.key + 1, asset: a }));
  }
  function edit(next: Site) {
    if (next === site) return;
    set((s) => ({
      past: [...s.past.slice(-49), s.site],
      site: project ? codedSite(next) : pruneEvidence(next),
      future: [],
    }));
  }
  function undo() {
    set((s) =>
      s.past.length
        ? {
            site: s.past.at(-1)!,
            past: s.past.slice(0, -1),
            future: [s.site, ...s.future],
          }
        : s,
    );
  }
  function redo() {
    set((s) =>
      s.future.length
        ? {
            site: s.future[0],
            past: [...s.past, s.site],
            future: s.future.slice(1),
          }
        : s,
    );
  }
  function replace(next: Site, title: string) {
    menu(false);
    ask({
      title,
      description:
        "Dies ersetzt den lokalen Entwurf. Du kannst den Wechsel rückgängig machen. Eine dauerhafte Kopie erhältst du über „Exportieren“.",
      apply: () => {
        edit(next);
        chooseMachine(undefined);
        show(0);
        pick();
        locate((v) => ({ key: v.key + 1 }));
        setShowSite(next.assets.length === 0);
      },
    });
  }
  function remove() {
    if (!asset) return;
    const count = site.products
      .flatMap((p) => p.flows ?? [])
      .filter((f) =>
        [f.from, f.to].some((e) => "assetId" in e && e.assetId === asset.id),
      ).length;
    ask({
      title: asset.name + " entfernen?",
      description:
        (asset.kind === "hall"
          ? "Der Grundriss der Halle wird entfernt. Anlagen und Wände bleiben auf der Karte."
          : asset.kind === "lab"
            ? "Zugeordnete Probenabläufe bleiben ohne Ziellabor erhalten."
            : asset.crew
              ? "Freigaben, Rezepte und Qualifikationen dieser Anlage werden entfernt. Ihre Materialplätze bleiben ohne Zuordnung erhalten."
              : "Dieses Objekt wird von der Werkskarte entfernt.") +
        (count
          ? " Damit entfallen auch alle zugehörigen Flüsse im Wertstrom (" +
            count +
            ")."
          : ""),
      apply: () => {
        edit(withoutAsset(site, asset.id));
        pick();
      },
    });
  }
  function duplicate() {
    if (!asset) return;
    const free = freeCopyPosition(site, asset);
    if (!free) {
      notify(
        "Kein freier Platz in der Nähe. Bitte zuerst die Fläche vergrößern.",
      );
      return;
    }
    const { id, name } = createAsset(asset.kind, site.assets);
    const copy = {
      ...free,
      id,
      name,
      recipes: undefined,
      groupId: undefined,
      provenance: undefined,
    };
    edit({ ...site, assets: [...site.assets, copy] });
    if (isMachine(copy)) chooseMachine(id);
    find(copy);
  }
  function insert(kind: Kind, p: Point, grid: number) {
    if (p.x < 0 || p.y < 0 || p.x > site.width || p.y > site.height) {
      notify("Bitte innerhalb des Werksgeländes platzieren.");
      return;
    }
    const a = createAsset(kind, site.assets);
    a.width = Math.min(a.width, site.width);
    a.height = Math.min(a.height, site.height);
    const item = place(
      a,
      { x: p.x - a.width / 2, y: p.y - a.height / 2 },
      site,
      grid,
    );
    edit({ ...site, assets: [...site.assets, item] });
    pick(a.id);
    if (isMachine(a)) chooseMachine(a.id);
  }
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(site, null, 2)], { type: "application/json" }),
    );
    link.download = site.name.replace(/[^\p{L}\d_-]/gu, "-") + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    menu(false);
  }
  async function upload(f?: File) {
    if (!f) return;
    try {
      if (f.size > 8000000) throw new Error("Die Datei ist größer als 8 MB.");
      const next = parseProject(await f.text());
      replace(next, "„" + next.name + "“ importieren?");
    } catch (e) {
      notify(
        e instanceof Error
          ? e.message
          : "Die Datei konnte nicht gelesen werden.",
      );
    }
  }
  useEffect(() => {
    if (
      visitor ||
      project ||
      first.error ||
      (site === first.site && !past.length && !future.length)
    )
      return;
    let message = "";
    try {
      saveProject(site);
    } catch {
      message = "Nicht gespeichert. Bitte als Datei exportieren.";
    }
    if (message !== warning) queueMicrotask(() => warn(message));
  }, [site, first, past, future, warning, project, visitor]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => notify(""), 4500);
    return () => clearTimeout(t);
  }, [note]);
  useEffect(() => {
    if (confirm || help) modal.current?.showModal();
    else modal.current?.close();
  }, [confirm, help]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        confirm ||
        help ||
        (e.target instanceof Element &&
          e.target.closest(
            "dialog,input,textarea,select,[contenteditable=true]",
          ))
      )
        return;
      if (e.key === "Escape") {
        if (file) menu(false);
        else if (tool) arm(undefined);
        else if (tab === 0) pick();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [confirm, help, file, tool, tab, pick]);
  function dismiss() {
    ask(undefined);
    guide(false);
  }
  return (
    <div className="sb" lang="de">
      <header className="sb-header">
        <div className="sb-identity">
          {!standalone && !visitor && (
            <a
              href="/lean-or-leave"
              title="Zurück zu Lean or Leave"
              aria-label="Zurück zu Lean or Leave"
            >
              <ArrowLeft size={17} />
            </a>
          )}
          <div className="sb-logo">
            <Factory size={22} strokeWidth={2} />
          </div>
          <div>
            <small>Lean or Leave</small>
            <h1>{visitor ? site.name : "Site Builder"}</h1>
          </div>
        </div>
        <nav aria-label="Planungsbereiche">
          {nav.map(([title, Icon], i) => (
            <button
              key={title}
              aria-label={title === "Anlagen" ? "Anlageneditor" : title}
              aria-pressed={tab === i}
              onClick={() => show(i)}
            >
              <Icon size={17} />
              <span>{title}</span>
              {(i === 0 || i === 4) && (
                <span className="sb-short">
                  {i === 0 ? "Werk" : "Material"}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="sb-actions">
          {!visitor && (
            <span
              className="sb-save"
              title={
                project
                  ? cloud.status
                  : warning || "Änderungen werden lokal im Browser gespeichert"
              }
            >
              {warning || cloud.error ? (
                <TriangleAlert size={16} />
              ) : (
                <CheckCheck size={16} />
              )}
              {warning ? "Ungesichert" : cloud.status}
            </span>
          )}
          <button
            className="sb-icon"
            aria-label="Rückgängig"
            disabled={!past.length}
            onClick={undo}
            title="Rückgängig"
          >
            <Undo2 size={18} />
          </button>
          <button
            className="sb-icon"
            aria-label="Wiederholen"
            disabled={!future.length}
            onClick={redo}
            title="Wiederholen"
          >
            <Redo2 size={18} />
          </button>
          {visitor ? (
            <button
              className="sb-icon"
              onClick={() => guide(true)}
              aria-label="Kurzanleitung"
              title="Kurzanleitung"
            >
              <HelpCircle size={18} />
            </button>
          ) : (
            <button
              className="sb-file"
              onClick={() => menu(!file)}
              aria-expanded={file}
              aria-label="Projekt"
            >
              <FolderOpen size={16} />
              <span>Projekt</span>
              <ChevronDown size={14} />
            </button>
          )}
        </div>
      </header>
      {visitor ? (
        <div className="sb-visitor">
          <strong>Besucherzugang</strong>
          <div className="v7-shortcuts">
            <span>Nur im Tab · Beispieldaten</span>
            <button
              onClick={() => {
                show(1);
                focusFlow({});
              }}
            >
              Funktionsblöcke öffnen
            </button>
            <button
              onClick={() => {
                show(5);
                onSingle(false);
                studyBase(true);
              }}
            >
              Basisfall V7
            </button>
          </div>
          <button
            aria-label="Beispiel zurücksetzen"
            onClick={() =>
              ask({
                title: "Beispiel zurücksetzen?",
                description:
                  "Alle Änderungen und Versuche in diesem Tab gehen verloren. Du startest mit dem ursprünglichen Beispielwerk.",
                apply: onReset,
              })
            }
          >
            <RotateCcw size={15} /> Zurücksetzen
          </button>
        </div>
      ) : (
        <div className="lp-strip">
          <button
            aria-label="Werke und Varianten"
            onClick={() => {
              menu(false);
              open({});
            }}
          >
            <Database size={15} />
            Werke &amp; Varianten
          </button>
          <strong title={cloud.info?.name ?? site.name}>
            {cloud.info?.name ?? site.name}
          </strong>
          {project && <small aria-live="polite">{cloud.status}</small>}
          <button
            className="lp-progress"
            aria-pressed={tab === 6}
            aria-label="Werksaufnahme"
            onClick={() => show(6)}
          >
            <ClipboardCheck size={15} />
            Werksaufnahme <b>{progress} %</b>
          </button>
        </div>
      )}
      {!visitor && cloud.error && (
        <button className="sb-warning" onClick={() => open({})}>
          Ungesichert · {describe(cloud.error)} · Optionen öffnen
        </button>
      )}
      {!visitor && library && (
        <ProjectLibrary
          selected={library.selected}
          cloud={cloud}
          activate={activate}
          close={() => open(undefined)}
        />
      )}
      {!visitor && file && (
        <>
          <button
            className="sb-backdrop"
            onClick={() => menu(false)}
            aria-label="Menü schließen"
          />
          <div className="sb-pop">
            <strong>{site.name}</strong>
            <p>
              {project
                ? "Private Datenbank · " + cloud.status
                : warning ||
                  "Automatisch in diesem Browser gespeichert. Für eine Kopie als JSON exportieren."}
            </p>
            <button
              onClick={() => {
                menu(false);
                open({});
              }}
            >
              <Database size={16} />
              Werke &amp; Varianten
            </button>
            <button onClick={download}>
              <Download size={16} />
              Exportieren
            </button>
            {!project && (
              <>
                <button
                  onClick={() => {
                    menu(false);
                    picker.current?.click();
                  }}
                >
                  <Upload size={16} />
                  Importieren
                </button>
                <button
                  onClick={() => replace(emptySite(), "Leeres Werk anlegen?")}
                >
                  <FilePlus2 size={16} />
                  Neues Werk
                </button>
                <button
                  onClick={() =>
                    replace(sample(), "Beispiel wiederherstellen?")
                  }
                >
                  <RotateCcw size={16} />
                  Beispiel zurücksetzen
                </button>
              </>
            )}
            <button
              onClick={() => {
                menu(false);
                guide(true);
              }}
            >
              <HelpCircle size={16} />
              Kurzanleitung
            </button>
          </div>
        </>
      )}
      {!visitor && (
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      )}
      {warning && (
        <div className="sb-warning" role="status">
          {warning}
        </div>
      )}
      <div className="sb-content">
        {tab === 0 && (
          <>
            {palette && (
              <>
                <button
                  className="sb-backdrop sb-mobile"
                  onClick={() => toggle(false)}
                  aria-label="Palette ausblenden"
                />
                <Palette
                  site={site}
                  active={selected}
                  onClose={() => toggle(false)}
                  tool={tool}
                  onFind={find}
                  onTool={(k) => {
                    arm(k === tool ? undefined : k);
                    if (narrow()) {
                      toggle(false);
                      select(undefined);
                      setShowSite(false);
                    }
                  }}
                />
              </>
            )}
            <Canvas
              key={(project?.work_id ?? "local") + ":" + focus.key}
              planKey={visitor ? null : (project?.work_id ?? "local")}
              focus={focus.asset}
              onWeek={
                visitor
                  ? () => {
                      onSingle(false);
                      show(5);
                    }
                  : undefined
              }
              site={site}
              asset={asset}
              tool={tool}
              onPick={pick}
              onChange={edit}
              onPlace={insert}
              onAbort={() => arm(undefined)}
              onSite={() => {
                pick();
                setShowSite(true);
              }}
              palette={palette}
              onPalette={() => toggle(!palette)}
            />
            {(asset || showSite) && (
              <aside
                className="sb-side"
                aria-label="Eigenschaften"
                key={asset?.id ?? "site"}
              >
                <Inspector
                  onBlock={(modelId, blockId) => {
                    show(1);
                    focusFlow({ modelId, blockId });
                  }}
                  asset={asset}
                  site={site}
                  onClose={() => pick()}
                  onChange={edit}
                  onDuplicate={duplicate}
                  onFind={find}
                  onRemove={remove}
                  onProcess={() => {
                    show(1);
                    jump(asset?.id);
                  }}
                />
              </aside>
            )}
          </>
        )}
        {tab === 1 && (
          <Process
            workflow={workflow}
            study={study}
            key={workflow ? "blocks" : "main"}
            site={site}
            onChange={edit}
            initialProduct={initialProduct}
            onOpenRecipe={(assetId, key) => {
              show(3);
              chooseMachine(assetId);
              focusRecipe(key);
            }}
            initialAsset={stepAsset}
            onLocate={(id) => find(site.assets.find((a) => a.id === id))}
          />
        )}
        {tab === 2 && <Team coded={!!project} site={site} onChange={edit} />}
        {tab === 3 && (
          <MachinesEditor
            machineId={machineId}
            initialRecipe={recipeKey}
            onSelect={(id) => {
              focusRecipe(undefined);
              chooseMachine(id);
            }}
            site={site}
            onChange={edit}
            onLocate={(id) => find(site.assets.find((a) => a.id === id))}
          />
        )}
        {tab === 4 && <MaterialsEditor site={site} onChange={edit} />}
        {!visitor && tab === 6 && (
          <Intake site={site} onChange={edit} onLocate={find} onOpen={show} />
        )}
        {tab === 5 && (
          <WeekDashboard
            basis={baseCase}
            openBasis={studyBase}
            study={study}
            visitor={visitor}
            onStudy={project || visitor ? saveStudy : undefined}
            onCopy={visitor ? undefined : (selected) => open({ selected })}
            single={single}
            onSingle={onSingle}
            site={site}
            onProcess={(id) => {
              show(1);
              focusProduct(id);
            }}
            onLocate={(id) => find(site.assets.find((a) => a.id === id))}
          />
        )}
      </div>
      {note && (
        <div role="status" className="sb-toast">
          {note}
        </div>
      )}
      <dialog
        ref={modal}
        aria-label={confirm?.title ?? "Kurzanleitung"}
        onCancel={dismiss}
        className="sb-dialog"
      >
        <button className="sb-icon" onClick={dismiss} aria-label="Schließen">
          <X size={18} />
        </button>
        <h2>
          {confirm?.title ??
            (visitor ? "Das Beispielwerk erkunden" : "Ein Werk planen")}
        </h2>
        {confirm ? (
          <>
            <p>{confirm.description}</p>
            <div>
              <button onClick={dismiss}>Abbrechen</button>
              <button
                onClick={() => {
                  confirm.apply();
                  dismiss();
                }}
              >
                Bestätigen
              </button>
            </div>
          </>
        ) : (
          <>
            {visitor && (
              <p>
                <b>Was bringt die Sonntagsschicht?</b> Öffne „Simulation“ und
                wähle „B · Produktion 24/7“. Wie viel der geschnittenen Fläche
                wartet noch auf Freigabe? Mit „Labor 24/7 testen“ änderst du nur
                die Laborzeiten und kannst die Auswirkungen vergleichen.
              </p>
            )}
            <p>
              <b>Werkskarte</b> · Ziehe einen Baustein auf die Fläche oder tippe
              erst den Baustein und dann den Zielort an. Per Mausrad oder mit
              zwei Fingern zoomst du. Das orange Quadrat ändert die Größe.
              Verschiebst du eine ausgewählte Halle, folgen vollständig
              eingeschlossene Anlagen. Prüfe am Abholplatz von M3, wie viele
              Stellplätze für ein Los mit 1.000 kg Harz benötigt werden.
            </p>
            <p>
              <b>Funktionsblöcke</b> · Öffne die Gruppen bis zur einzelnen
              Tätigkeit. Im Modell kannst du Übergänge bearbeiten, in der
              Engpassanalyse die Besetzung ändern und vom Zeitverlauf zum
              Baustein springen.
            </p>
            <p>
              <b>Prozesse</b> · Wähle einen Arbeitsgang und ordne
              Ausgangsmaterial, Anlagen und Lieferwege zu. Die Stückliste zeigt
              das wirksame Rezept der gewählten Anlage. Öffne „Wertstrom“, um
              Material und Informationen zwischen Stationen oder Rollen zu
              verfolgen. Für Nacharbeit kannst du eine Anlage außer einem
              Mischer wählen. Unter „Probe“ siehst du die parallelen Wege der
              Probe und der Meldung.
            </p>
            <p>
              <b>Anlagen</b> · Lege Anlagen an und pflege Produktfreigaben,
              Rezepte und Wechselzeiten. Vergleiche an M3 den Wechsel H1 → H2
              mit zwei und drei Personen.
            </p>
            <p>
              <b>Materialien</b> · Definiere Gebinde, Lagerbedingungen und
              Zeitgrenzen sowie Prüfpläne. Wähle das Material anschließend in
              Stücklisten und auf Stellflächen aus.
            </p>
            <p>
              <b>Personal</b> · Prüfe die Besetzung der Frühschicht.
              Qualifiziere eine weitere Person an M3 und beobachte die
              Abdeckung.
            </p>
            <p>
              <b>Simulation</b> · Spiele die Werkswoche ab, bearbeite Aufträge
              und vergleiche die Schichtmodelle A bis C. Im „Einzelbatch“ kannst
              du für die interne Versorgung testen, wie die Anzahl der
              Abholplätze die Wartezeit verändert.
            </p>
            {visitor ? (
              <p>
                <b>Besucherzugang</b> · Bearbeite das Beispielwerk mit fiktiven
                Daten. „Zurücksetzen“ oder Neuladen verwirft alle Änderungen.
              </p>
            ) : (
              <p>
                <b>Werke &amp; Varianten</b> · Übernimm den lokalen Entwurf oder
                beginne mit einem neuen Werk. Unter „Werksaufnahme“ prüfst du
                offene Angaben. Nutze ausschließlich freigegebene Beispieldaten.
                Exporte enthalten das gesamte Werk.
              </p>
            )}
          </>
        )}
      </dialog>
    </div>
  );
}
