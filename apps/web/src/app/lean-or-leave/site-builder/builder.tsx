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
import { GuestControls, TwinControls } from "./twin-controls";
import { loadTwin, type Twin } from "./twin-api";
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
  ["Plant map", Map],
  ["Processes", Workflow],
  ["People", Users],
  ["Equipment", Cog],
  ["Materials", Boxes],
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

export function Builder() {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!ready) return <div className="sb-loading">Loading projects…</div>;
  return <Workspace />;
}

type TwinSession = { initial: Twin; draft: ProjectDocument; key: number };
export function FactoryTwin({
  owner,
  connected,
}: {
  owner: boolean;
  connected: boolean;
}) {
  const [session, start] = useState<TwinSession>();
  const [failure, warn] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void loadTwin(owner, connected, controller.signal)
      .then((initial) => {
        if (controller.signal.aborted) return;
        // Older campus fixtures are available only in disconnected previews.
        if (!owner && !connected && window.location.hash === "#campus") {
          const site = sample();
          initial.document = {
            site,
            study: {
              plan: weekPlan(planningRoutes(site).routes),
              options: standardWeek(),
            },
          };
        }
        start({ initial, draft: initial.document, key: 0 });
      })
      .catch((e) => {
        if (!controller.signal.aborted) warn(describe(e));
      });
    return () => controller.abort();
  }, [owner, connected]);
  if (!session)
    return (
      <div className="sb-loading lp-retry">
        {failure ? (
          <>
            <p role="alert">{failure}</p>
            <button onClick={() => location.reload()}>Retry</button>
            <a href="?view=published">Open public plant</a>
          </>
        ) : (
          "Loading plant…"
        )}
      </div>
    );
  return (
    <HorizonSession key={session.key}>
      <Editor
        visitor
        twin={session}
        owner={owner}
        onReset={() =>
          start({
            ...session,
            draft: session.initial.document,
            key: session.key + 1,
          })
        }
        onRestore={(initial, draft) =>
          start({ initial, draft, key: session.key + 1 })
        }
      />
    </HorizonSession>
  );
}
function Workspace() {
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
              Try again
            </button>
            <button onClick={() => activate()}>Open local draft</button>
          </>
        ) : (
          "Loading plant…"
        )}
      </div>
    );
  return (
    <HorizonSession key={loaded.key}>
      <Editor project={loaded.project} activate={activate} />
    </HorizonSession>
  );
}
type EditorProps =
  | {
      visitor: true;
      twin: TwinSession;
      owner: boolean;
      onReset: () => void;
      onRestore: (initial: Twin, draft: ProjectDocument) => void;
      project?: never;
      activate?: never;
    }
  | {
      visitor?: false;
      twin?: never;
      owner?: never;
      onReset?: never;
      onRestore?: never;
      project?: Project;
      activate: (p?: Project) => void;
    };

function Editor({
  visitor,
  twin,
  owner,
  onRestore,
  onReset,
  project,
  activate,
}: EditorProps) {
  const [first] = useState(() => {
    const draft = twin?.draft ?? project?.document;
    return draft ? { site: draft.site, error: false } : initial();
  });
  const [study, saveStudy] = useState<Scenario | undefined>(
    () => twin?.draft.study ?? project?.document.study,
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
    ["#prozesse", "#processes"].includes(window.location.hash) ? {} : undefined,
  );
  const [baseCase, studyBase] = useState(() =>
    ["#basis", "#baseline"].includes(window.location.hash),
  );
  const [tab, go] = useState(() =>
    single || ["#werkwoche", "#week"].includes(window.location.hash) || baseCase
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
      if (["#prozesse", "#processes"].includes(window.location.hash)) {
        focusFlow({});
        go(1);
      }
      if (
        ["#simulation", "#werkwoche", "#basis", "#week", "#baseline"].includes(
          window.location.hash,
        )
      ) {
        studyBase(["#basis", "#baseline"].includes(window.location.hash));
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
      ? "Cannot read this local draft. Export your changes to a file for now."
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
      site: project || twin ? codedSite(next) : pruneEvidence(next),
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
        "This replaces your local draft. You can undo it or export a permanent copy first.",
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
      title: asset.name + " · Remove?",
      description:
        (asset.kind === "hall"
          ? "This removes the building outline. Equipment and walls stay on the map."
          : asset.kind === "lab"
            ? "Assigned sample flows will have no destination lab."
            : asset.crew
              ? "This removes the equipment approvals, recipes and qualifications. Material locations will be unassigned."
              : "This removes the object from the plant map.") +
        (count
          ? " This also removes the associated value stream flows (" +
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
      notify("No free space nearby. Expand the plant area first.");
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
      notify("Place the object inside the plant boundary.");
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
      if (f.size > 8000000) throw new Error("The file exceeds 8 MB.");
      const next = parseProject(await f.text());
      replace(next, "“" + next.name + "” · Import?");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Unable to read the file.");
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
      message = "Changes could not be saved. Export a copy.";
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
    <div className="sb" lang="en">
      <header className="sb-header">
        <div className="sb-identity">
          <a
            href={
              visitor
                ? "/lean-lab/factory-twin"
                : "/lean-lab/factory-twin/plant"
            }
            aria-label={visitor ? "Back to Factory Twin" : "Back to the plant"}
          >
            <ArrowLeft size={17} />
          </a>
          <div className="sb-logo">
            <Factory size={22} strokeWidth={2} />
          </div>
          <div>
            <small>Factory Twin</small>
            <h1>{visitor ? site.name : "Project archive"}</h1>
          </div>
        </div>
        <nav aria-label="Plant areas">
          {nav.map(([title, Icon], i) => (
            <button
              key={title}
              aria-label={title === "Equipment" ? "Equipment editor" : title}
              aria-pressed={tab === i}
              onClick={() => show(i)}
            >
              <Icon size={17} />
              <span>{title}</span>
              {(i === 0 || i === 4) && (
                <span className="sb-short">
                  {i === 0 ? "Plant" : "Material"}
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
                  : warning || "Changes are saved in this browser"
              }
            >
              {warning || cloud.error ? (
                <TriangleAlert size={16} />
              ) : (
                <CheckCheck size={16} />
              )}
              {warning ? "Unsaved" : cloud.status}
            </span>
          )}
          <button
            className="sb-icon"
            aria-label="Undo"
            disabled={!past.length}
            onClick={undo}
            title="Undo"
          >
            <Undo2 size={18} />
          </button>
          <button
            className="sb-icon"
            aria-label="Redo"
            disabled={!future.length}
            onClick={redo}
            title="Redo"
          >
            <Redo2 size={18} />
          </button>
          {visitor ? (
            <button
              className="sb-icon"
              onClick={() => guide(true)}
              aria-label="Quick guide"
              title="Quick guide"
            >
              <HelpCircle size={18} />
            </button>
          ) : (
            <button
              className="sb-file"
              onClick={() => menu(!file)}
              aria-expanded={file}
              aria-label="Project"
            >
              <FolderOpen size={16} />
              <span>Project</span>
              <ChevronDown size={14} />
            </button>
          )}
        </div>
      </header>
      {visitor ? (
        owner ? (
          <TwinControls
            initial={twin.initial}
            current={cloud.document}
            onRestore={onRestore}
          />
        ) : (
          <GuestControls
            offline={twin.initial.offline}
            reset={() =>
              ask({
                title: "Reset plant?",
                description:
                  "Discard all changes and experiments in this tab and return to the plant you opened?",
                apply: onReset,
              })
            }
          />
        )
      ) : (
        <div className="lp-strip">
          <button
            aria-label="Plants and variants"
            onClick={() => {
              menu(false);
              open({});
            }}
          >
            <Database size={15} />
            Plants &amp; variants
          </button>
          <strong title={cloud.info?.name ?? site.name}>
            {cloud.info?.name ?? site.name}
          </strong>
          {project && <small aria-live="polite">{cloud.status}</small>}
          <button
            className="lp-progress"
            aria-pressed={tab === 6}
            aria-label="Plant data"
            onClick={() => show(6)}
          >
            <ClipboardCheck size={15} />
            Plant data <b>{progress} %</b>
          </button>
        </div>
      )}
      {!visitor && cloud.error && (
        <button className="sb-warning" onClick={() => open({})}>
          Unsaved · {describe(cloud.error)} · Open options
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
            aria-label="Close menu"
          />
          <div className="sb-pop">
            <strong>{site.name}</strong>
            <p>
              {project
                ? "Private database · " + cloud.status
                : warning ||
                  "Saved in this browser. Export a JSON file to keep a copy."}
            </p>
            <button
              onClick={() => {
                menu(false);
                open({});
              }}
            >
              <Database size={16} />
              Plants &amp; variants
            </button>
            <button onClick={download}>
              <Download size={16} />
              Export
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
                  Import
                </button>
                <button
                  onClick={() => replace(emptySite(), "Create an empty plant?")}
                >
                  <FilePlus2 size={16} />
                  New plant
                </button>
                <button onClick={() => replace(sample(), "Restore example?")}>
                  <RotateCcw size={16} />
                  Reset plant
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
              Quick guide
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
                  aria-label="Hide palette"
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
                aria-label="Properties"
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
        {tab === 2 && (
          <Team coded={!!project || !!twin} site={site} onChange={edit} />
        )}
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
        aria-label={confirm?.title ?? "Quick guide"}
        onCancel={dismiss}
        className="sb-dialog"
      >
        <button className="sb-icon" onClick={dismiss} aria-label="Close">
          <X size={18} />
        </button>
        <h2>
          {confirm?.title ?? (visitor ? "Explore the plant" : "Plan a plant")}
        </h2>
        {confirm ? (
          <>
            <p>{confirm.description}</p>
            <div>
              <button onClick={dismiss}>Cancel</button>
              <button
                onClick={() => {
                  confirm.apply();
                  dismiss();
                }}
              >
                Confirm
              </button>
            </div>
          </>
        ) : (
          <>
            {visitor && (
              <p>
                <b>Would a Sunday shift help?</b> Open Simulation and select “B
                · Production 24/7”. How much output still awaits release? Test
                round-the-clock lab coverage and compare the results.
              </p>
            )}
            <p>
              <b>Plant map</b> · Drag an object onto the map or tap the object
              and then its destination. Zoom with the wheel or pinch. Resize
              with the orange handle. Moving a building moves all equipment
              fully inside.
            </p>
            <p>
              <b>Function blocks</b> · Open a group to see tasks. Edit
              transitions in the model. In bottleneck analysis, change the crew
              size and jump from the timeline to a block.
            </p>
            <p>
              <b>Processes</b> · Assign materials, equipment and routes to each
              operation. Follow materials and information in the value stream or
              track a sample alongside its test report.
            </p>
            <p>
              <b>Equipment</b> · Manage approvals, recipes and changeover times.
              Compare the H1 to H2 changeover on M3 with two and three
              operators.
            </p>
            <p>
              <b>Materials</b> · Set packaging, storage conditions, time limits
              and test plans. Assign materials to bills of materials and storage
              locations.
            </p>
            <p>
              <b>People</b> · Check the early shift. Qualify an extra operator
              for M3 and compare shift coverage.
            </p>
            <p>
              <b>Simulation</b> · Run a production week, edit orders and compare
              shift patterns. Try a single batch to see how pickup points affect
              waiting time.
            </p>
            {owner ? (
              <p>
                <b>Private draft</b> · Save your changes before leaving. Publish
                separately to update the public plant.
              </p>
            ) : visitor ? (
              <p>
                <b>Guest</b> · Changes stay in this tab until you reset or
                reload.
              </p>
            ) : (
              <p>
                <b>Plants &amp; variants</b> · Open a local draft or start a new
                plant. Check for missing inputs under Plant data. Only use
                approved examples. Exports include the entire plant.
              </p>
            )}
          </>
        )}
      </dialog>
    </div>
  );
}
