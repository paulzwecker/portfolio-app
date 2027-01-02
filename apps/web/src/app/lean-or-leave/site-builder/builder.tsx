"use client";
import { hasStockDestination } from "./cargo-options";
import { resolveResources } from "./resource-sources";
import {
  layoutFor,
  syncStorage,
  validStorage,
  isRoom,
  racksIn,
} from "./storage-layout";
import { useRouter } from "next/navigation";
import { GateEditorProvider } from "./room-gates";
import { validGates } from "./room-gate-geometry";
import { type RackSelection, validSelection } from "./rack-selection";
import { AssistantWorkspace } from "./assistant-workspace";
import type { ModelTarget } from "./assistant-model";
import { useThemeSync } from "@/components/app/theme-selector";
import { HorizonSession } from "./horizon-comparison";
import type { Variable } from "./distribution-catalog";
import { recipeUseKey } from "./recipe-groups";
import { scrapFields } from "./recipe-scrap";
import {
  type ReactNode,
  Activity,
  useCallback,
  useEffect,
  useRef,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Moon,
  Sun,
  ChartGantt,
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
  ArrowUpRight,
  X,
  HelpCircle,
  TriangleAlert,
} from "lucide-react";
import "./builder.css";
import { useRecipeDrafts } from "./recipe-drafts";
import { TwinControls } from "./twin-controls";
import { loadTwin, type Twin } from "./twin-api";
import {
  type Asset,
  type Site,
  type Kind,
  type Point,
  withoutAsset,
  isMachine,
} from "./model";
import { validPlace } from "./places";
import { createAsset, emptySite } from "./example";
import { campusSite } from "./campus";
import { freeCopyPosition, placeAtPoint, placeInside } from "./geometry";
import { readLocalDraft, saveProject, parseProject } from "./storage";
import { Canvas } from "./canvas";
import { Inspector } from "./inspector";
import { Palette } from "./palette";
import { Team } from "./team";
import { MaterialsEditor } from "./materials-editor";
import type { LibraryFocus } from "./recipe-library-editor";
import { MachinesEditor } from "./machines-editor";
import {
  exampleScenario,
  planningRoutes,
  standardWeek,
  weekPlan,
} from "./week-defaults";
import { refreshRouteDefaults } from "./process-board";
import { planningEvents } from "./werk-process";
import { WeekDashboard, type PlanLink } from "./week-dashboard";
import type { ActivePlan } from "./planning-session";
import type { ProcessTrial } from "./process-analysis";
import type { WorkflowFocus } from "./process-studio";
import { Process } from "./process";
import { PlantHome, plantsPath, previewPath } from "./plant-home";
import { ProjectLibrary } from "./project-library";
import { useCloud, readCloud, describe } from "./project-api";
import {
  codedSite,
  type Project,
  type ProjectDocument,
  type Scenario,
} from "./project-model";
import { Intake } from "./intake-panel";
import { checkIntake, type Finding } from "./intake-summary";
import { withExampleSources, pruneEvidence } from "./intake-provenance";
type ModelChange = {
  study?: Scenario;
  backlog?: ProjectDocument["backlog"];
  assistant?: boolean;
  site: Site;
  area: number;
  epoch: number;
};
type Snapshot = {
  study?: Scenario;
  backlog?: ProjectDocument["backlog"];
  past: ModelChange[];
  site: Site;
  future: ModelChange[];
  epoch: number;
};
type Confirmation = {
  action?: string;
  title: string;
  description: string;
  apply: () => void;
};
const nav = [
  ["Plant map", Map, "Place buildings, machines and pickup points on the map."],
  [
    "Processes",
    Workflow,
    "Build a product from components, connect its steps and inspect flows at any station.",
  ],
  [
    "People",
    Users,
    "Manage shifts, qualifications, transport vehicles and lab equipment.",
  ],
  ["Equipment", Cog, "Set recipes and changeover times for each machine."],
  ["Materials", Boxes, "Set packaging, storage limits and quality checks."],
  [
    "Simulate",
    Play,
    "Find bottlenecks in one process or compare a full week of orders.",
  ],
  [
    "Plan",
    ChartGantt,
    "Schedule production, check machine capacity and reserve resin for a later campaign.",
  ],
] as const;
const tasks = [
  ["Model", Factory, 0],
  ["Plan", ChartGantt, 6],
  ["Simulate", Play, 5],
] as const;

const narrow = () => window.matchMedia("(max-width: 900px)").matches;
const sheet = () => window.matchMedia("(max-width: 720px)").matches;
function subscribeSheet(refresh: () => void) {
  const query = window.matchMedia("(max-width: 720px)");
  query.addEventListener("change", refresh);
  return () => query.removeEventListener("change", refresh);
}
const subscribe = () => () => {};
const sample = () => withExampleSources(campusSite());
function initial(): ProjectDocument & { error: boolean } {
  try {
    const saved = readLocalDraft();
    if (saved) return { ...saved, error: false };
    const site = sample();
    return { site, study: exampleScenario(site), error: false };
  } catch {
    return { site: sample(), error: true };
  }
}

function usePlantTheme() {
  const { toggleTheme } = useThemeSync();
  return (
    <button
      type="button"
      className="sb-icon sb-theme"
      aria-label="Toggle light and dark mode"
      title="Toggle light and dark mode"
      onClick={toggleTheme}
    >
      <Moon aria-hidden="true" size={18} />
      <Sun aria-hidden="true" size={18} />
    </button>
  );
}

type WorkspaceProps = { privateHome?: boolean; publishing?: boolean };
export function Builder(props: WorkspaceProps) {
  const themeToggle = usePlantTheme();
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!ready) return <div className="sb-loading">Loading projects…</div>;
  return <Workspace {...props} themeToggle={themeToggle} />;
}

type TwinSession = { initial: Twin; draft: ProjectDocument; key: number };
export function FactoryTwin({
  preview = false,
  owner,
  connected,
}: {
  owner: boolean;
  connected: boolean;
  preview?: boolean;
}) {
  const themeToggle = usePlantTheme();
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
    <Editor
      themeToggle={themeToggle}
      key={session.key}
      visitor
      assistantPreview={preview && !connected && !owner}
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
  );
}
// This disconnected workspace never mounts the archive, its storage or the
// owner chat. A plant file is the only way in or out of this tab.
export function PlantPreview() {
  const themeToggle = usePlantTheme();
  const [doc, start] = useState<ProjectDocument>();
  const [key, reset] = useState(0);
  if (!doc) return <PlantHome themeToggle={themeToggle} preview={start} />;
  return (
    <Editor
      themeToggle={themeToggle}
      key={key}
      visitor
      assistantPreview
      previewPlant
      owner={false}
      twin={{ initial: { document: doc }, draft: doc, key }}
      onReset={() => reset((k) => k + 1)}
      onRestore={() => {}}
    />
  );
}

function Workspace({
  privateHome,
  publishing,
  themeToggle,
}: WorkspaceProps & { themeToggle: ReactNode }) {
  const router = useRouter();
  const projectParam = privateHome ? "project" : "projekt";
  const [id] = useState(() =>
    new URL(location.href).searchParams.get(projectParam),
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
    if (privateHome && !project) {
      router.push("/lean-or-leave/site-builder");
      return;
    }
    if (project) url.searchParams.set(projectParam, project.id);
    else url.searchParams.delete(projectParam);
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
            {privateHome ? (
              <a href={plantsPath}>My plants</a>
            ) : (
              <button onClick={() => activate()}>Open local draft</button>
            )}
          </>
        ) : (
          "Loading plant…"
        )}
      </div>
    );
  if (privateHome && !loaded.project)
    return (
      <PlantHome
        themeToggle={themeToggle}
        publishing={publishing}
        onCreated={activate}
      />
    );
  return (
    <Editor
      themeToggle={themeToggle}
      key={loaded.key}
      project={loaded.project}
      activate={activate}
      privateHome={privateHome}
    />
  );
}
type EditorProps =
  | {
      visitor: true;
      previewPlant?: boolean;
      privateHome?: never;
      assistantPreview?: boolean;
      twin: TwinSession;
      owner: boolean;
      onReset: () => void;
      onRestore: (initial: Twin, draft: ProjectDocument) => void;
      project?: never;
      activate?: never;
    }
  | {
      visitor?: false;
      privateHome?: boolean;
      previewPlant?: never;
      assistantPreview?: never;
      twin?: never;
      owner?: never;
      onReset?: never;
      onRestore?: never;
      project?: Project;
      activate: (p?: Project) => void;
    };

function Editor({
  themeToggle,
  privateHome,
  previewPlant,
  assistantPreview,
  visitor,
  twin,
  owner,
  onRestore,
  onReset,
  project,
  activate,
}: EditorProps & { themeToggle: ReactNode }) {
  const [first] = useState(() => {
    const draft = twin?.draft ?? project?.document;
    return draft ? { ...draft, error: false } : initial();
  });

  const [library, open] = useState<{ selected?: ProjectDocument }>();
  const [{ past, site, future, epoch, backlog, study: savedStudy }, set] =
    useState<Snapshot>(() => ({
      past: [],
      site: planningEvents(first.site),
      backlog: first.backlog,
      study: first.study,
      epoch: 0,
      future: [],
    }));
  const study = useMemo(() => {
    if (!savedStudy) return;
    const options = resolveResources(
      site,
      savedStudy.options,
      savedStudy.plan.frozen,
    );
    return options === savedStudy.options
      ? savedStudy
      : { ...savedStudy, options };
  }, [site, savedStudy]);
  const saveStudy = useCallback(
    (value?: Scenario | ((old?: Scenario) => Scenario)) => {
      set((s) => ({
        ...s,
        study: typeof value === "function" ? value(s.study) : value,
      }));
    },
    [],
  );
  const cloud = useCloud(project, site, study, backlog);
  const [leaving, returnHome] = useState(false);
  // If the last field was just committed, let the queued revision finish
  // before unloading. A failed write must leave the recovery options open.
  const waitForSave = privateHome
    ? (e: React.MouseEvent<HTMLAnchorElement>) => {
        if (
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey ||
          !(cloud.busy || cloud.dirty)
        )
          return;
        e.preventDefault();
        if (cloud.error) open({});
        else returnHome(true);
      }
    : undefined;
  useEffect(() => {
    if (!leaving || cloud.dirty || cloud.busy || cloud.error) return;
    window.location.assign(plantsPath);
  }, [leaving, cloud.dirty, cloud.busy, cloud.error]);
  if (leaving && cloud.error) returnHome(false);
  const {
    summary: { percent: progress },
    findings,
  } = useMemo(() => checkIntake(site), [site]);
  const [trial, setTrial] = useState<ProcessTrial>();
  const [workflow, focusFlow] = useState<WorkflowFocus | undefined>(() =>
    ["#prozesse", "#processes"].includes(window.location.hash) ? {} : undefined,
  );
  const [simulation, simulate] = useState<
    "week" | "batch" | "baseline" | "process"
  >(() =>
    window.location.hash === "#simulation"
      ? "batch"
      : ["#basis", "#baseline"].includes(window.location.hash)
        ? "baseline"
        : "week",
  );
  const [tab, go] = useState(() =>
    window.location.hash === "#planning"
      ? 6
      : simulation !== "week" ||
          ["#werkwoche", "#week"].includes(window.location.hash)
        ? 5
        : workflow
          ? 1
          : 0,
  );
  const [lastTask, rememberTask] = useState(tab);
  const [modelTab, rememberModel] = useState(tab === 1 ? 1 : 0);
  const smallScreen = useSyncExternalStore(subscribeSheet, sheet, () => false);
  const [modelMenu, expandModel] = useState(false);
  const [processKey, resetProcess] = useState(0);
  const [batch, chooseBatch] = useState<{
    productId: string;
    machineId?: string;
  }>();
  const [historyHost, setHistoryHost] = useState<HTMLDivElement | null>(null);
  const recipeDrafts = useRecipeDrafts(epoch, site.assets);
  const [activePlan, setActivePlan] = useState<ActivePlan>();
  const temporary = activePlan?.temporary ?? false;
  const canOpenFleet =
    activePlan?.canOpenFleet ??
    (!!study?.plan.orders.length && !study.plan.frozen);
  useEffect(() => {
    if (!temporary && !activePlan?.hasUnsavedImport && !recipeDrafts.pending)
      return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [temporary, activePlan?.hasUnsavedImport, recipeDrafts.pending]);
  const [planLink, requestPlan] = useState<PlanLink>();
  const analysis = tab === 5 || tab === 6;
  if (modelMenu && (!smallScreen || analysis)) expandModel(false);
  const processTest = tab === 5 && simulation === "process";
  const modelHistory = !analysis || processTest;
  const canUndo = !!past.length && (!processTest || past.at(-1)?.area === 1);
  const canRedo = !!future.length && (!processTest || future[0]?.area === 1);
  if (analysis && lastTask !== tab) rememberTask(tab);
  const [opened, markOpen] = useState({
    process: tab === 1,
    people: tab === 2,
    materials: tab === 4,
    dashboard: analysis,
  });
  if (
    (tab === 1 && !opened.process) ||
    (tab === 2 && !opened.people) ||
    (tab === 4 && !opened.materials) ||
    (analysis && !opened.dashboard)
  )
    markOpen({
      process: opened.process || tab === 1,
      people: opened.people || tab === 2,
      materials: opened.materials || tab === 4,
      dashboard: opened.dashboard || analysis,
    });
  if (tab < 5 && modelTab !== tab) rememberModel(tab);

  const [selected, select] = useState<string | undefined>(() =>
    !visitor &&
    !privateHome &&
    !sheet() &&
    site.assets.some((a) => a.id === "M3")
      ? "M3"
      : undefined,
  );
  const [help, guide] = useState(
    () => visitor && window.location.hash === "#guide",
  );
  useEffect(() => {
    function navigate() {
      expandModel(false);
      if (window.location.hash === "#planning") {
        simulate("week");
        go(6);
        return;
      }
      if (visitor && window.location.hash === "#guide") {
        guide(true);
        return;
      }
      if (["#prozesse", "#processes"].includes(window.location.hash)) {
        focusFlow({});
        resetProcess((k) => k + 1);
        go(1);
      }
      if (
        ["#simulation", "#werkwoche", "#basis", "#week", "#baseline"].includes(
          window.location.hash,
        )
      ) {
        simulate(
          window.location.hash === "#simulation"
            ? "batch"
            : ["#basis", "#baseline"].includes(window.location.hash)
              ? "baseline"
              : "week",
        );
        go(5);
      }
    }
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [visitor]);
  const [initialProduct, focusProduct] = useState<string>();
  const [fromProcess, setFromProcess] = useState(false);
  const [baseRecipe, focusBase] = useState<LibraryFocus>();
  const [equipmentView, setEquipmentView] = useState<"details" | "procedure">();
  const [recipeKey, focusRecipe] = useState<string>();
  const [target, focusVariable] = useState<Variable>();
  const [finding, focusFinding] = useState<Finding>();
  const modelPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const field = finding?.field ?? target?.field;
    if (!field) return;
    // Let the destination panel (including a material dialog) finish opening.
    const frame = requestAnimationFrame(() => {
      const attr = finding ? "data-intake-field" : "data-source-field";
      const control = Array.from(
        modelPanel.current?.querySelectorAll<HTMLElement>("[" + attr + "]") ??
          [],
      ).find(
        (el) => el.getAttribute(attr) === field && !el.closest("[hidden]"),
      );
      if (!control) return;
      for (
        let section = control.closest("details");
        section;
        section = section.parentElement?.closest("details") ?? null
      )
        section.open = true;
      control.scrollIntoView({ block: "center", inline: "center" });
      control.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [target, finding]);
  const [machineId, chooseMachine] = useState<string>();
  const [equipmentFocus, focusEquipment] = useState({
    key: 0,
    cleaning: false,
  });
  const [mapSource, reviewMap] = useState<{ notes: string; image: string }>();
  const [showSite, setShowSite] = useState(false);
  const [palette, toggle] = useState(
    () =>
      (!site.assets.length && (!visitor || !!previewPlant)) ||
      (!visitor && !privateHome && !narrow()),
  );
  const [placed, guidePlacement] = useState<Asset>();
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
  const areaLinks = useRef<HTMLElement>(null);
  const modelTools = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!modelMenu) return;
    modelTools.current
      ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
  }, [modelMenu]);
  function closeModelMenu() {
    expandModel(false);
    areaLinks.current?.querySelector("button")?.focus({ preventScroll: true });
  }
  const modal = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const asset = site.assets.find((a) => a.id === selected);
  const [rackChoice, chooseRack] = useState<RackSelection>([{}]);
  const rackSelection = useMemo(
    () =>
      asset?.kind === "rack" && validSelection(asset, rackChoice)
        ? rackChoice
        : [{}],
    [asset, rackChoice],
  );
  const pick = useCallback(
    (id?: string) => {
      focusFinding(undefined);
      select(id);
      chooseRack([{}]);
      guidePlacement(undefined);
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
    focusFinding(undefined);
    guidePlacement(undefined);
    if (equipmentFocus.cleaning)
      focusEquipment((prev) => ({ ...prev, cleaning: false }));
    focusVariable(undefined);
    focusRecipe(undefined);
    focusBase(undefined);
    setEquipmentView(undefined);
    setFromProcess(false);
    expandModel(false);
    go(t);
    menu(false);
    arm(undefined);
    if (narrow()) toggle(false);
    if (t === 5 || t === 6) simulate("week");
  }
  function visitSuggestion(field: ModelTarget, previewAsset?: Asset) {
    if (field.field === "workflow") {
      openProcess(undefined, undefined, {
        workflow: field.workflow ?? "intake",
      });
    } else if (field.field === "process") {
      openProcess(field.productId, undefined, { modelId: field.modelId });
    } else if (field.field === "location") {
      show(0);
      if (field.create || selected !== field.assetId) pick();
      const asset =
        previewAsset ?? site.assets.find((a) => a.id === field.assetId);
      if (asset) locate((prev) => ({ key: prev.key + 1, asset }));
    } else if (
      [
        "operator",
        "warehouse",
        "labstaff",
        "vehicle",
        "device",
        "rotation",
        "breaks",
      ].includes(field.field)
    )
      show(2);
    else if (field.field === "equipment" && field.create) {
      chooseMachine(field.assetId);
      show(3);
      focusEquipment((prev) => ({ key: prev.key + 1, cleaning: false }));
    } else if (field.assetId) {
      show(3);
      chooseMachine(field.assetId);
      const changedRecipe = previewAsset?.recipes?.find((recipe) =>
        field.recipes?.some(
          (old) =>
            old.productId === recipe.productId &&
            old.stepId === recipe.stepId &&
            (JSON.stringify(recipe.filling) !== JSON.stringify(old.filling) ||
              scrapFields.some((k) => recipe[k] !== old[k])),
        ),
      );
      if (changedRecipe) focusRecipe(recipeUseKey(changedRecipe));
      else if (field.field === "capacity" || field.field === "equipment")
        setEquipmentView("details");
      if (field.field === "cycle") setEquipmentView("procedure");
      focusEquipment((prev) => ({
        key: prev.key + 1,
        cleaning: field.field === "resinCleaningCrew",
      }));
      if (field.productId && field.stepId)
        focusRecipe(
          recipeUseKey({ productId: field.productId, stepId: field.stepId }),
        );
    } else if (field.materialId) show(4);
    else if (field.department) show(2);
  }
  function confirmDiscard(apply: () => void) {
    ask({
      title: "Discard experiment?",
      description:
        "This temporary plan and its comparison will be lost. Changes to the plant will stay.",
      action: "Discard experiment",
      apply,
    });
  }
  function openLivePlan(
    kind: "orders" | "schedule" | "capacity" | "simulate" | "experiment",
    orderId?: string,
    materialId?: string,
  ) {
    const open = () => {
      requestPlan((prev) => ({
        key: (prev?.key ?? 0) + 1,
        kind,
        orderId,
        materialId,
      }));
      show(kind === "simulate" || kind === "experiment" ? 5 : 6);
    };
    if (temporary && kind !== "experiment") confirmDiscard(open);
    else open();
  }
  function openProcess(
    productId?: string,
    assetId?: string,
    flow?: WorkflowFocus,
  ) {
    show(1);
    focusFlow(flow);
    jump(assetId);
    if (productId) focusProduct(productId);
    resetProcess((k) => k + 1);
  }
  function openFinding(item: Finding) {
    if (item.tab === 1 && (item.productId || item.asset))
      openProcess(item.productId, item.asset?.id);
    else show(item.tab);
    if (item.tab === 0 && !item.asset) {
      pick();
      toggle(true);
    }
    if (item.tab === 0 && item.asset) find(item.asset, item.scope);
    if (item.tab === 3 && item.asset) {
      chooseMachine(item.asset.id);
      focusEquipment((prev) => ({ key: prev.key + 1, cleaning: false }));
    }
    focusFinding({ ...item, group: item.team });
  }
  function openVariable(variable: Variable) {
    const { assetId, productId, stepId, shift, materialId, modelId, blockId } =
      variable;
    if (modelId && blockId)
      openProcess(undefined, undefined, { modelId, blockId });
    else if (assetId) {
      show(3);
      chooseMachine(assetId);
      if (productId && stepId) focusRecipe(recipeUseKey({ productId, stepId }));
    } else if (shift) show(2);
    else if (materialId) show(4);
    else if (productId && stepId) openProcess(productId);
    else return;
    focusVariable({ ...variable });
  }
  function find(a?: Asset, scope?: import("./model").UseScope) {
    if (!a) return;
    pick(a.id);
    if (scope && a.kind === "rack") chooseRack([scope]);
    go(0);
    locate((prev) => ({ key: prev.key + 1, asset: a }));
    if (scope && (a.kind === "rack" || a.kind === "buffer"))
      focusFinding({
        label: a.name,
        tab: 0,
        asset: a,
        message: "",
        scope,
        field: "machine",
      });
  }
  function edit(
    next: Site,
    replace = false,
    assistant = false,
    nextStudy?: Scenario,
  ) {
    if (next === site) return;
    if (next.assets !== site.assets && !replace) {
      if (next.assets.some((a) => !validGates(a))) {
        notify(
          "Adjust room gates before resizing. Gates must fit without overlapping.",
        );
        return;
      }
      next = syncStorage(next);
      const issue = next.assets.find(
        (a) =>
          a.storage &&
          (!validStorage(a, next) ||
            !validPlace(a, next) ||
            a.capacity > 1_000_000 ||
            (a.place?.occupied ?? 0) > a.capacity ||
            (a.place?.reorderAt ?? -1) >= a.capacity),
      );
      if (issue) {
        notify(
          issue.name +
            " · Check the parent, dimensions, occupied slots and reorder level before continuing.",
        );
        return;
      }
    }
    next = replace ? planningEvents(next) : refreshRouteDefaults(site, next);
    set((s) => ({
      past: [
        ...s.past.slice(-49),
        {
          site: s.site,
          area: tab,
          epoch: s.epoch,
          assistant,
          backlog: replace ? s.backlog : undefined,
          study: replace ? s.study : undefined,
        },
      ],
      epoch: replace ? s.epoch + 1 : s.epoch,
      study: replace ? nextStudy : s.study,
      backlog: replace ? undefined : s.backlog,
      site: project || twin ? codedSite(next) : pruneEvidence(next),
      future: [],
    }));
  }
  function undo() {
    set((s) =>
      s.past.length
        ? {
            site: s.past.at(-1)!.site,
            study:
              s.past.at(-1)!.epoch === s.epoch ? s.study : s.past.at(-1)!.study,
            backlog:
              s.past.at(-1)!.epoch === s.epoch
                ? s.backlog
                : s.past.at(-1)!.backlog,
            epoch: s.past.at(-1)!.epoch,
            past: s.past.slice(0, -1),
            future: [
              {
                ...s.past.at(-1)!,
                site: s.site,
                epoch: s.epoch,
                backlog: s.backlog,
                study: s.study,
              },
              ...s.future,
            ],
          }
        : s,
    );
  }
  function redo() {
    set((s) =>
      s.future.length
        ? {
            site: s.future[0].site,
            study: s.future[0].epoch === s.epoch ? s.study : s.future[0].study,
            backlog:
              s.future[0].epoch === s.epoch ? s.backlog : s.future[0].backlog,
            epoch: s.future[0].epoch,
            past: [
              ...s.past,
              {
                ...s.future[0],
                site: s.site,
                epoch: s.epoch,
                backlog: s.backlog,
                study: s.study,
              },
            ],
            future: s.future.slice(1),
          }
        : s,
    );
  }
  function replace(next: Site, title: string, example = false) {
    menu(false);
    ask({
      title,
      description:
        "This replaces your local draft. You can undo it or export a permanent copy first.",
      apply: () => {
        edit(next, true, false, example ? exampleScenario(next) : undefined);
        requestPlan(undefined);
        setActivePlan(undefined);
        resetProcess((k) => k + 1);
        chooseMachine(undefined);
        show(0);
        pick();
        locate((v) => ({ key: v.key + 1 }));
        if (!next.assets.length) toggle(true);
      },
    });
  }
  function remove() {
    if (!asset) return;
    const binding = [
      ...(site.workflows ?? []),
      ...(site.processComponents ?? []),
    ].find(
      ({ graph }) =>
        graph.groups.some((g) =>
          g.shared?.bindings?.some((b) =>
            [b.to, b.from, b.assetId, ...(b.alternatives ?? [])].includes(
              asset.id,
            ),
          ),
        ) ||
        graph.blocks.some(
          (b) =>
            (hasStockDestination(b.cargoAction) && b.to === asset.id) ||
            b.alternatives?.includes(asset.id) ||
            ((b.holdUntil ||
              b.alternatives?.length ||
              b.cargoAction === "preheat") &&
              b.assetId === asset.id),
        ),
    );
    if (binding) {
      notify(
        "Change the linked resource in Processes · " +
          binding.name +
          " before removing " +
          asset.name +
          ".",
      );
      return;
    }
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
          : isRoom(asset) && racksIn(site, asset).length
            ? "The racks stay on the map. They will lose the room’s inherited settings."
            : asset.kind === "lab"
              ? "Assigned sample flows will have no destination lab."
              : asset.crew
                ? "This removes the equipment approvals, recipes and qualifications. Material locations will be unassigned."
                : "This removes the object from the plant map.") +
        (site.assets.some(
          (a) =>
            a.place?.machineId === asset.id ||
            a.storage?.uses?.some((u) => u.place.machineId === asset.id),
        )
          ? " Its handoffs will be shared and their automatic replenishment will turn off."
          : "") +
        (recipeDrafts.get(asset.id)
          ? " This also discards its unfinished recipe."
          : "") +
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
      storage: free.storage?.uses
        ? {
            ...free.storage,
            uses: free.storage.uses.map((u) => ({
              ...u,
              place: {
                ...u.place,
                replenishment: undefined,
                occupied: 0,
                incoming: 0,
              },
            })),
          }
        : free.storage,
      place: free.place && {
        ...free.place,
        replenishment: undefined,
        occupied: 0,
        incoming: 0,
      },
      id,
      name,
      recipes: undefined,
      groupId: undefined,
      provenance: undefined,
    };
    edit({ ...site, assets: [...site.assets, copy] });
    if (isMachine(copy)) chooseMachine(id);
    find(copy);
    guidePlacement(copy);
  }
  function addStorage(parent: Asset) {
    const kind = parent.kind === "hall" ? "room" : "rack";
    const item = placeInside(site, createAsset(kind, site.assets), parent);
    if (!item) {
      notify(
        "No free space inside " +
          parent.name +
          ". Resize it or move another object.",
      );
      return;
    }
    prepareStorage(item);
    edit({ ...site, assets: [...site.assets, item] });
    find(item);
    guidePlacement(item);
  }
  function prepareStorage(item: Asset) {
    if (isRoom(item)) item.storage ??= {};
    if (item.kind === "rack")
      item.storage = {
        ...item.storage,
        mode: "random",
        layout: layoutFor(item),
      };
  }
  function insert(kind: Kind, p: Point, grid: number) {
    const item = placeAtPoint(createAsset(kind, site.assets), p, site, grid);
    if (!item) {
      notify(
        ["hall", "rack", "room", "cold", "freezer"].includes(kind)
          ? "Check the plant boundary and leave room for the new block."
          : "Place the object inside the plant boundary.",
      );
      return;
    }
    prepareStorage(item);
    edit({ ...site, assets: [...site.assets, item] });
    pick(item.id);
    guidePlacement(item);
    if (isMachine(item)) chooseMachine(item.id);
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
      (site === first.site &&
        backlog === first.backlog &&
        !past.length &&
        !future.length)
    )
      return;
    let message = "";
    try {
      saveProject(site, backlog);
    } catch {
      message = "Changes could not be saved. Export a copy.";
    }
    if (message !== warning) queueMicrotask(() => warn(message));
  }, [site, first, past, future, warning, project, visitor, backlog]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => notify(""), 4500);
    return () => clearTimeout(t);
  }, [note]);
  useLayoutEffect(() => {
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
        if (modelMenu) closeModelMenu();
        else if (file) menu(false);
        else if (tool) arm(undefined);
        else if (tab === 0) pick();
      }
      if (
        modelHistory &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "z"
      ) {
        e.preventDefault();
        if (e.shiftKey) {
          if (canRedo) redo();
        } else if (canUndo) undo();
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [
    confirm,
    help,
    file,
    tool,
    tab,
    pick,
    modelHistory,
    canUndo,
    canRedo,
    modelMenu,
  ]);
  function dismiss() {
    if (help && window.location.hash === "#guide") {
      // The welcome link is a one-time entry action, not part of a shared draft.
      window.history.replaceState(
        null,
        "",
        location.pathname + location.search,
      );
    }
    ask(undefined);
    guide(false);
  }
  const section = nav[tab]?.[0] ?? "Intake";
  const equipment =
    tab === 0
      ? asset
      : tab === 3
        ? machineId
          ? site.assets.find((a) => a.id === machineId)
          : (site.assets.find((a) => isMachine(a) && a.changeovers?.length) ??
            site.assets.find(isMachine))
        : undefined;
  const activity =
    analysis && activePlan?.snapshot
      ? "Viewing a copy · edits affect the live plant"
      : tab === 5
        ? simulation
        : undefined;
  const context = [section, equipment?.name, activity]
    .filter(Boolean)
    .join(" / ")
    .slice(0, 240);
  return (
    <div className="sb" lang="en">
      <header className="sb-header">
        <div className="sb-identity">
          <a
            onClick={waitForSave}
            href={
              privateHome
                ? plantsPath
                : previewPlant
                  ? previewPath
                  : visitor
                    ? "/lean-lab/factory-twin"
                    : "/lean-lab/factory-twin/plant"
            }
            aria-label={
              privateHome || previewPlant
                ? "Back to my plants"
                : visitor
                  ? "Back to Factory Twin"
                  : "Back to the plant"
            }
          >
            <ArrowLeft size={17} />
          </a>
          <div className="sb-logo">
            <Factory size={22} strokeWidth={2} />
          </div>
          <div className="sb-name">
            <small>Factory Twin</small>
            <h1 title={visitor || privateHome ? site.name : undefined}>
              {privateHome
                ? cloud.info?.name
                : visitor
                  ? site.name
                  : "Project archive"}
            </h1>
          </div>
          {visitor && !owner && (
            <div
              className="sb-guest"
              title="Guest changes are discarded on reload"
            >
              <strong>
                {assistantPreview ? "Assistant preview" : "Guest"}
              </strong>
              <span>Changes stay in this tab</span>
            </div>
          )}
        </div>
        <nav ref={areaLinks} aria-label="Plant areas">
          {tasks.map(([title, Icon, area]) => (
            <button
              key={title}
              className={area === 0 ? "sb-model-title" : undefined}
              aria-label={title}
              aria-controls={
                area === 0 && !analysis ? "sb-model-tools" : undefined
              }
              aria-expanded={area === 0 && smallScreen ? modelMenu : undefined}
              aria-pressed={area === 0 ? !analysis : tab === area}
              onClick={() => {
                if (area === 0) {
                  show(modelTab);
                  if (smallScreen) expandModel(analysis || !modelMenu);
                } else show(area);
              }}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{title}</span>
              {area === 0 && (
                <ChevronDown
                  size={14}
                  className="sb-model-chevron"
                  aria-hidden="true"
                />
              )}
            </button>
          ))}
        </nav>
        <div className="sb-actions">
          {!visitor && !privateHome && (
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
          {themeToggle}
          <div className="sb-history" ref={setHistoryHost} />
          {modelHistory && (
            <>
              <button
                className="sb-icon"
                aria-label="Undo"
                disabled={!canUndo}
                onClick={undo}
                title={
                  canUndo
                    ? "Undo " + nav[past.at(-1)!.area]?.[0] + " change"
                    : "Undo model change"
                }
              >
                <Undo2 size={18} />
              </button>
              <button
                className="sb-icon"
                aria-label="Redo"
                disabled={!canRedo}
                onClick={redo}
                title={
                  canRedo
                    ? "Redo " + nav[future[0].area]?.[0] + " change"
                    : "Redo model change"
                }
              >
                <Redo2 size={18} />
              </button>
            </>
          )}
          {visitor && !owner && (
            <button
              type="button"
              className="sb-icon sb-reset"
              aria-label="Reset plant"
              title="Reset plant and discard changes in this tab"
              onClick={() =>
                ask({
                  title: "Reset plant?",
                  description:
                    "Discard all changes and experiments in this tab and return to the plant you opened?",
                  apply: onReset,
                })
              }
            >
              <RotateCcw size={17} />
            </button>
          )}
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
      {privateHome || previewPlant ? (
        <div className="ph-editor-bar">
          <a
            onClick={waitForSave}
            href={privateHome ? plantsPath : previewPath}
          >
            <FolderOpen size={16} /> My plants
          </a>
          <span role="status">{privateHome ? cloud.status : "Tab only"}</span>
          {leaving && (
            <button onClick={() => returnHome(false)}>Stay here</button>
          )}
          {privateHome ? (
            <button aria-pressed={tab === 7} onClick={() => show(7)}>
              <ClipboardCheck size={16} />
              Plant data
            </button>
          ) : (
            <button onClick={download}>
              <Download size={16} />
              Export plant
            </button>
          )}
        </div>
      ) : visitor ? (
        owner ? (
          <TwinControls
            initial={twin.initial}
            current={cloud.document}
            temporary={temporary}
            recipeOpen={recipeDrafts.pending}
            onRestore={onRestore}
          />
        ) : (
          twin.initial.offline && (
            <div className="ft-toolbar" role="status">
              <span>
                Published plant unavailable. Showing the built-in example.
              </span>
              <button onClick={() => location.reload()}>Retry</button>
            </div>
          )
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
            aria-pressed={tab === 7}
            aria-label="Plant data"
            onClick={() => show(7)}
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
                <button
                  onClick={() => replace(sample(), "Restore example?", true)}
                >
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
      <AssistantWorkspace
        key={epoch}
        enabled={!visitor || !!owner || !!assistantPreview}
        saved={
          cloud.info && {
            id: cloud.info.id,
            revision: cloud.info.revision,
            dirty: cloud.dirty || cloud.busy || !!cloud.error,
          }
        }
        preview={assistantPreview}
        backlog={backlog}
        onBacklog={(items) =>
          set((s) =>
            s.epoch === epoch
              ? { ...s, backlog: items.length ? items : undefined }
              : s,
          )
        }
        onExperiment={() => openLivePlan("experiment")}
        plan={study?.plan}
        site={site}
        context={context}
        assetId={tab === 3 && machineId ? machineId : equipment?.id}
        section={section}
        rackSelection={
          tab === 0 && asset?.kind === "rack" ? rackSelection : undefined
        }
        onCommit={(next) => edit(next, false, true)}
        findings={findings}
        onFinding={openFinding}
        onNavigate={visitSuggestion}
        onProcess={(modelId, productId, blockId) =>
          openProcess(productId, undefined, { modelId, blockId })
        }
        onMap={
          site.recipeVersion === 6 && site.products.length
            ? (notes, image) => {
                show(1);
                reviewMap({ notes, image });
              }
            : undefined
        }
        canUndo={!!past.at(-1)?.assistant}
        onUndo={undo}
      >
        <div className="sb-workspace">
          {!analysis && (
            <>
              {modelMenu && (
                <button
                  className="sb-model-shade"
                  aria-label="Close model tools"
                  onClick={closeModelMenu}
                />
              )}
              <nav
                aria-label="Model tools"
                ref={modelTools}
                id="sb-model-tools"
                className="sb-model-tools"
                data-expanded={modelMenu}
              >
                {[0, 1, 3, 2, 4].map((i) => {
                  const [title, Icon, description] = nav[i];
                  return (
                    <button
                      key={title}
                      title={description}
                      aria-pressed={tab === i}
                      aria-label={i === 3 ? "Equipment editor" : title}
                      onClick={() => {
                        if (modelMenu) closeModelMenu();
                        show(i);
                      }}
                    >
                      <Icon size={19} aria-hidden="true" />
                      <span>
                        {title}
                        <small>{description}</small>
                      </span>
                    </button>
                  );
                })}
              </nav>
            </>
          )}
          <div
            className="sb-content"
            data-blank={!site.assets.length && !tool && !showSite}
            ref={modelPanel}
            inert={modelMenu}
          >
            {tab === 0 && (
              <GateEditorProvider selected={asset?.id}>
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
                  showSite={showSite}
                  onTool={
                    !visitor || previewPlant
                      ? (kind) => {
                          pick();
                          arm(kind);
                          toggle(false);
                        }
                      : undefined
                  }
                  focus={focus.asset}
                  onWeek={visitor ? () => show(5) : undefined}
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
                      rack={{ selection: rackSelection, select: chooseRack }}
                      finding={
                        finding?.asset?.id === asset?.id ? finding : undefined
                      }
                      justPlaced={!!asset && placed?.id === asset.id}
                      onBlock={(modelId, blockId) => {
                        openProcess(undefined, undefined, { modelId, blockId });
                      }}
                      asset={asset}
                      site={site}
                      onClose={() => pick()}
                      onChange={edit}
                      onDuplicate={duplicate}
                      onFind={find}
                      onRemove={remove}
                      onAddStorage={addStorage}
                      onEquipment={(key) => {
                        show(3);
                        if (!key) setEquipmentView("details");
                        focusRecipe(key);
                        chooseMachine(asset?.id);
                      }}
                      activeProduct={initialProduct}
                      onProcess={(id) => openProcess(id, asset?.id)}
                      onBatch={(productId) => {
                        focusProduct(productId);
                        chooseBatch({ productId, machineId: asset?.id });
                        show(5);
                        simulate("batch");
                      }}
                    />
                  </aside>
                )}
              </GateEditorProvider>
            )}
            {opened.process && (
              <Activity mode={tab === 1 ? "visible" : "hidden"}>
                <Process
                  mapSource={mapSource}
                  onMapClose={() => reviewMap(undefined)}
                  allowAI={!visitor || !!owner}
                  study={study}
                  onPlan={openLivePlan}
                  onMaterials={() => show(4)}
                  onPeople={() => show(2)}
                  fleet={{
                    options: activePlan?.snapshot
                      ? activePlan.options
                      : (study?.options ?? activePlan?.options),
                    frozen: activePlan?.snapshot
                      ? activePlan.frozen
                      : (study?.plan.frozen ?? activePlan?.frozen),
                    snapshot: activePlan?.snapshot,
                    open: canOpenFleet
                      ? () => {
                          requestPlan((prev) => ({
                            key: (prev?.key ?? 0) + 1,
                            kind: "fleet",
                          }));
                          show(6);
                        }
                      : undefined,
                  }}
                  workflow={workflow}
                  rememberProduct={focusProduct}
                  onSimulateWeek={() => openLivePlan("simulate")}
                  onSimulate={(modelId, blockId, productId) => {
                    if (productId) focusProduct(productId);
                    setTrial((prev) =>
                      prev?.modelId === modelId
                        ? { ...prev, blockId }
                        : { modelId, blockId },
                    );
                    show(5);
                    simulate("process");
                  }}
                  key={processKey}
                  site={site}
                  onChange={edit}
                  initialProduct={workflow ? undefined : initialProduct}
                  initialSample={target?.assetId ? undefined : target?.stepId}
                  onOpenRecipe={(assetId, key) => {
                    show(3);
                    chooseMachine(assetId);
                    setFromProcess(true);
                    focusRecipe(key);
                  }}
                  initialAsset={stepAsset}
                  onLocate={(id) => find(site.assets.find((a) => a.id === id))}
                />
              </Activity>
            )}
            {opened.people && (
              <Activity
                key={"people-" + epoch}
                mode={tab === 2 ? "visible" : "hidden"}
              >
                <Team
                  target={finding?.shift || finding?.people ? finding : target}
                  planCopy={!!activePlan?.snapshot}
                  planMode={(activePlan?.options ?? study?.options)?.breakMode}
                  machineId={machineId}
                  coded={!!project || !!twin}
                  site={site}
                  onChange={edit}
                />
              </Activity>
            )}
            {tab === 3 && (
              <MachinesEditor
                key={equipmentFocus.key}
                initialLibrary={baseRecipe}
                initialApproval={finding?.field === "approval"}
                initialDetails={
                  equipmentView === "details" || target?.group === "Maintenance"
                }
                initialProcedure={
                  equipmentView === "procedure" ||
                  target?.group === "Production"
                }
                initialCleaning={equipmentFocus.cleaning}
                plan={study?.plan}
                previous={
                  past.at(-1)?.area === 3 && past.at(-1)?.epoch === epoch
                    ? past.at(-1)?.site
                    : undefined
                }
                drafts={recipeDrafts}
                onBackToProcess={fromProcess ? () => show(1) : undefined}
                machineId={machineId}
                initialRecipe={recipeKey}
                initialCell={
                  target?.assetId === machineId ? target?.cell : undefined
                }
                onSelect={(id) => {
                  focusVariable(undefined);
                  focusRecipe(undefined);
                  chooseMachine(id);
                }}
                site={site}
                onChange={edit}
                onLocate={(id) => find(site.assets.find((a) => a.id === id))}
              />
            )}
            {opened.materials && (
              <Activity
                key={"materials-" + epoch}
                mode={tab === 4 ? "visible" : "hidden"}
              >
                <MaterialsEditor
                  onOpenRecipe={(assetId, key) => {
                    show(3);
                    chooseMachine(assetId);
                    focusRecipe(key);
                  }}
                  onLocate={(id) => find(site.assets.find((a) => a.id === id))}
                  onOpenBase={(kind, key) => {
                    show(3);
                    focusBase({ kind, key });
                  }}
                  target={finding?.materialId ? finding : target}
                  site={site}
                  onChange={edit}
                />
              </Activity>
            )}
            {!visitor && tab === 7 && (
              <Intake
                site={site}
                onChange={edit}
                onLocate={find}
                onFinding={openFinding}
                onOpen={show}
              />
            )}
            {opened.dashboard && (
              <Activity mode={analysis ? "visible" : "hidden"}>
                <HorizonSession
                  key={epoch}
                  openVariable={openVariable}
                  draftPin={study?.pinned}
                  pinDraft={
                    owner || project
                      ? (pinned, active) => {
                          saveStudy((prev) => ({
                            ...prev,
                            plan: active.plan,
                            options: active.options,
                            pinned,
                          }));
                        }
                      : undefined
                  }
                >
                  <WeekDashboard
                    historyHost={
                      analysis && simulation === "week" ? historyHost : null
                    }
                    onActivePlan={setActivePlan}
                    confirmDiscard={confirmDiscard}
                    planLink={planLink}
                    openMaterials={() => show(4)}
                    openPeople={() => show(2)}
                    initialBatch={batch}
                    planning={lastTask === 6}
                    openSimulation={() => show(5)}
                    openPlanning={() => show(6)}
                    mode={simulation}
                    onMode={simulate}
                    trial={trial}
                    onTrial={(trial, productId) => {
                      setTrial(trial);
                      if (productId) focusProduct(productId);
                    }}
                    onEditModel={(modelId, blockId) => {
                      if (modelId)
                        openProcess(undefined, undefined, { modelId, blockId });
                      else show(1);
                    }}
                    study={study}
                    visitor={visitor}
                    onStudy={saveStudy}
                    onCopy={
                      visitor ? undefined : (selected) => open({ selected })
                    }
                    site={site}
                    onProcess={(id) => openProcess(id)}
                    onLocate={(id) =>
                      find(site.assets.find((a) => a.id === id))
                    }
                  />
                </HorizonSession>
              </Activity>
            )}
          </div>
        </div>
      </AssistantWorkspace>
      {note && (
        <div role="status" className="sb-toast">
          {note}
        </div>
      )}
      <dialog
        ref={modal}
        aria-label={confirm?.title ?? "Quick guide"}
        onCancel={dismiss}
        className={help && !confirm ? "sb-dialog sb-welcome" : "sb-dialog"}
      >
        <button className="sb-icon" onClick={dismiss} aria-label="Close">
          <X size={18} />
        </button>
        {help && !confirm && (
          <small className="sb-guide-name">Factory Twin</small>
        )}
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
                {confirm.action ?? "Confirm"}
              </button>
            </div>
          </>
        ) : help ? (
          <>
            <p>
              Model the plant, plan orders and simulate the same schedule.{" "}
              {visitor
                ? "Use the help icon to reopen this guide."
                : "Find this guide in the Project menu."}
            </p>
            <nav aria-label="Choose a plant area">
              {tasks.map(([title, Icon, area], index) => (
                <button
                  key={title}
                  aria-label={title}
                  aria-describedby={"sb-tip-" + index}
                  onClick={() => {
                    modal.current?.close();
                    dismiss();
                    show(area);
                    areaLinks.current
                      ?.querySelectorAll("button")
                      [index]?.focus();
                  }}
                >
                  <Icon size={20} aria-hidden="true" />
                  <b>{title}</b>
                  <span id={"sb-tip-" + index}>
                    {area === 0
                      ? "Explore the map, processes, equipment, people and materials."
                      : nav[area][2]}
                  </span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </button>
              ))}
            </nav>
            <footer>
              {owner ? (
                <>
                  <b>Private draft</b> Save your changes, then use Publish when
                  you want to share them.
                </>
              ) : visitor ? (
                <>
                  <b>Guest mode</b> Changes stay in this tab until you reset or
                  reload.
                </>
              ) : (
                <>
                  <b>Project archive</b> Open a draft under Plants &amp;
                  variants. Exports include the entire plant.
                </>
              )}
            </footer>
          </>
        ) : null}
      </dialog>
    </div>
  );
}
