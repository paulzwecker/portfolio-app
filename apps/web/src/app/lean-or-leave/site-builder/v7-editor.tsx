"use client";
import { useAssistantLocation } from "./assistant-preview";
import { processCoverage } from "./process-coverage";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  CircleCheck,
  PanelLeftClose,
  PanelLeftOpen,
  PanelTopClose,
  PanelTopOpen,
  PanelRightClose,
  PanelRightOpen,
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
import { isMachine, uid, type Point, type Site } from "./model";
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
  hierarchy,
  changeLevel,
  dissolve,
  groupTiles,
  type Tile,
} from "./v7-editor-layout";
import {
  V7Canvas,
  kinds,
  ProcessLevels,
  cycleDuration,
} from "./v7-editor-canvas";
import { BlockFields, Choice, Field, StateMachine } from "./v7-editor-fields";
import { BlockLinks, GroupLinks, linkBlocks } from "./v7-editor-links";
import { ComponentLibrary, COMPONENT_DRAG } from "./component-library";
import { addFragment, fragment, splitReservation } from "./process-library";
import { isProcessGraph } from "./process-v7";
import {
  definitionOf,
  insertShared,
  limit,
  linkIssue,
  linkedRoot,
  linkSource,
  receivingExample,
  validLinks,
} from "./shared-process";
import { visitLabels } from "./process-visits";
import { addTruckArrivals } from "./arrival-module";
import { LinkedSettings, SharedEditor, ShareGroup } from "./shared-properties";
import { ResourceNavigator, resourceUses } from "./resource-navigator";
import { basicBlock } from "./component-catalog";
import { outputs } from "./process-ports";
import { clearStaleDuration } from "./process-duration";
import { GroupTrialDialog } from "./group-trial-dialog";
import { FlaskConical } from "lucide-react";
import { QuickInsert, FlowDialog } from "./process-pickers";
import { duplicateGroup, groupRemoval, linkCopy } from "./group-actions";
import { GroupControls } from "./group-controls";
import { InventoryInspector } from "./inventory-inspector";
import type { WeekPlan } from "./week-model";
import { materialFlow } from "./material-flow";
import { PlantWorkflowCanvas, type FleetView } from "./support-editor";
import { plantWorkflows, type PlantWorkflow } from "./support-workflows";
import "./v7-editor.css";

type Tab = "Block" | "Transitions" | "States";
type Props = {
  site: Site;
  plant?: {
    fleet: FleetView;
    flow?: PlantWorkflow;
    open: (id?: PlantWorkflow) => void;
  };
  library?: {
    changeGraph: (graph: ProcessGraph, next: Site) => void;
    save: (next: Site) => void;
    canAdd: boolean;
  };
  model: ProcessGraph;
  modelId?: string;
  plan?: WeekPlan;
  definitionId?: string;
  onChange: (model: ProcessGraph) => void;
  onLocate?: (id: string) => void;
  initialBlockId?: string;
  initialGroupId?: string;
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
  modelId,
  plan,
  definitionId,
  plant,
  library,
  onChange: commit,
  onLocate,
  initialBlockId,
  initialGroupId,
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
  const [editingShared, editShared] = useState<{
    id: string;
    graph?: ProcessGraph;
    selected?: string;
  }>();
  const [testing, testGroup] = useState(false);
  const [edge, editEdge] = useState<ProcessEdge>();
  const [quick, quickInsert] = useState<{
    source: string;
    port?: string;
    position: Point;
  }>();
  const [level, setLevel] = useState(
    initialGroupId ?? blocks.find((b) => b.id === initialBlockId)?.groupId,
  );
  const [inline, setInline] = useState(new Set<string>());
  const [reuse, setReuse] = useState(true);
  const [details, showDetails] = useState(!!initialBlockId && !editing);
  const [arranged, refit] = useState(0);
  const [attach, setAttach] = useState(false);
  const product = site.products.find((p) => p.id === productId);
  const [picked, selectBlock] = useState(initialBlockId);
  function pick(id?: string) {
    selectBlock(id);
    setAttach(false);
    onOperation?.(undefined);
    showDetails(!!id);
    onPick(id);
  }
  const [tab, setTab] = useState<Tab>("Block");
  const [resources, setResources] = useState(false);
  const [resource, highlight] = useState<string>();
  const used = resources ? resourceUses(site, model) : [];
  const selectedResource = used.find((r) => r.key === resource);
  const [dropTarget, markTarget] = useState<string>();
  const [source, linkFrom] = useState<string>();
  const [output, setOutput] = useState<string>();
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
  // Every visible group uses the same framed projection, including Expand all.
  const expandable = new Set<string>();
  for (const tile of levelView.tiles)
    for (const b of tile.members)
      for (const g of tree.path(b.groupId)) expandable.add(g.id);
  for (const g of tree.path(parent)) expandable.delete(g.id);
  const nested = expandable.size > 0;
  const full = nested && [...expandable].every((id) => inline.has(id));
  const view = inlineGraph(model, levelView, inline);
  const block = blocks.find(
    (b) => b.id === picked && view.visible.get(b.id) === "b:" + b.id,
  );

  useAssistantLocation(
    plant?.flow
      ? plantWorkflows[plant.flow].name
      : [
          product?.name,
          caption,
          ...tree.path(parent).map((g) => g.name),
          block?.name,
        ]
          .filter(Boolean)
          .join(" / "),
  );
  const definitions = site.processComponents ?? [];
  const activeDef = definitions.find((c) => c.id === editingShared?.id);
  const owningGroup = linkedRoot(model, block?.groupId ?? parent);
  const localGroup = linkedRoot(model, parent);
  const def = definitions.find(
    (c) => c.id === owningGroup?.shared?.componentId,
  );
  const linked = new Set(groups.filter((g) => g.shared).map((g) => g.id));
  const locked = !!library && !!owningGroup;
  const coverage =
    details && !resources && plan && modelId && block && !definitionId
      ? processCoverage(
          site,
          model,
          modelId,
          block,
          plan,
          !!operations?.has(block.id),
          routeBased,
        )
      : undefined;
  const review =
    details &&
    !resources &&
    !block &&
    group &&
    (!locked || group === owningGroup)
      ? groupRemoval(model, group, site, modelId, plan, definitionId)
      : undefined;
  function copyGroup(linked: boolean) {
    if (!group) return;
    if (library && !library.canAdd)
      return warn("Remove an unused process variant first.");
    const reservationIssue = splitReservation(
      model,
      new Set(review?.part.blocks.map((b) => b.id)),
    );
    if (reservationIssue) return warn(reservationIssue);
    const result = linked
      ? linkCopy(model, group, site)
      : duplicateGroup(model, group);
    if (!result) return warn("This copy exceeds the process limits.");
    if (typeof result === "string") return warn(result);
    const next = "site" in result ? (result.site as Site) : site;
    if (!validLinks(result.graph, next.processComponents ?? []))
      return warn("Check the shared process links.");
    if (library) library.changeGraph(result.graph, next);
    else onChange(result.graph);
    openGroup(result.root);
    showDetails(true);
    focusPane(true);
  }
  function onChange(next: ProcessGraph | string) {
    if (typeof next === "string") return warn(next);
    if (!isProcessGraph(next))
      return warn("Check the block names, sizes and values.");
    const issue = linkIssue(next, definitions);
    if (issue) return warn(issue);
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
  function arrivals(
    target = parent,
    position?: Point,
    variant: boolean | "demand" = false,
  ) {
    if (!library?.canAdd)
      return warn("Open an editable process with space for a new group.");
    if (start || attach)
      return warn(
        "The example has its own schedule. Cancel the current connection first.",
      );
    const demo = addTruckArrivals(site, model, target, position, variant);
    if (typeof demo === "string") return warn(demo);
    library.changeGraph(demo.graph, demo.site);
    openGroup(demo.root);
  }
  function addLinkedGroup(id: string, position?: Point, targetGroup = parent) {
    if (!library) return;
    if (linkedRoot(model, targetGroup))
      return warn(
        "A shared process can contain ordinary groups. Detach this use before adding another linked process.",
      );
    if (!library.canAdd)
      return warn(
        "Remove an unused process variant before saving a new canvas.",
      );
    const component = id
      ? definitions.find((c) => c.id === id)
      : receivingExample(site);
    if (!component) return warn("Choose an existing shared process.");
    if (!id && definitions.length >= limit) return warn("The library is full.");
    const instance = insertShared(model, component, targetGroup, position);
    if (typeof instance === "string") return warn(instance);
    const next = connectInsertion(instance.graph);
    if (typeof next === "string") return warn(next);
    const target = id
      ? site
      : { ...site, processComponents: [...definitions, component] };
    const issue = linkIssue(next, target.processComponents ?? []);
    if (issue) return warn(issue);
    library.changeGraph(next, target);
    linkFrom(undefined);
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
  // Keep the exact port selected on the canvas when the next step is
  // chosen from the library rather than an existing destination.
  function connectInsertion(graph: ProcessGraph) {
    const origin = start ?? (attach ? block : undefined);
    if (!origin) return graph;
    const roots = graph.blocks
      .slice(blocks.length)
      .filter((b) => !graph.edges.some((e) => e.to === b.id && !e.retryLimit));
    if (roots.length !== 1)
      return "This component needs a single entry to connect automatically.";
    return linkBlocks(graph, origin, roots[0].id, start ? output : undefined);
  }
  function insertComponent(
    part: ProcessGraph,
    position?: Point,
    target?: string,
  ) {
    if (
      part.blocks.some(
        (b) =>
          b.cargoSource &&
          !part.blocks.some((source) => source.id === b.cargoSource),
      )
    )
      return warn(
        "Include the source cargo manifest when copying a stock action. Choose the enclosing group.",
      );
    if (
      part.blocks.some(
        (b) =>
          b.holdUntil && !part.blocks.some((end) => end.id === b.holdUntil),
      )
    )
      return warn(
        "Include the release step when copying a reservation. Choose the enclosing group.",
      );
    // A linked group is a view of one shared definition. Adding a block
    // starts a draft there and still requires the explicit Apply to all.
    const shared = linkedRoot(model, target);
    if (shared?.shared) {
      if (start)
        return warn(
          "Connect to an existing step here or edit the shared process first.",
        );
      const component = definitions.find(
        (d) => d.id === shared.shared!.componentId,
      );
      if (!component || !library)
        return warn("Open the shared process to edit these steps.");
      const key = (localId?: string) =>
        shared.shared!.members.find((m) => m.id === localId)?.key;
      const after =
        attach && block
          ? component.graph.blocks.find((b) => b.id === key(block.id))
          : undefined;
      const draft = addFragment(component.graph, part, key(target), after);
      if (!draft)
        return warn("Check the connections and size of this shared process.");
      editShared({
        id: component.id,
        graph: draft.graph,
        selected: draft.first,
      });
      return;
    }
    const result = addFragment(model, part, target);
    if (!result) {
      warn(
        "Check component size and connections. A linked component needs a single entry and an available output.",
      );
      return;
    }
    const graph = connectInsertion(result.graph);
    if (typeof graph === "string") return warn(graph);
    const { first } = result;
    const added = graph.blocks.slice(blocks.length);
    const roots = [
      ...graph.groups.slice(groups.length).filter((g) => g.parentId === target),
      ...added.filter((b) => b.groupId === target),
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
    setResources(false);
    linkFrom(undefined);
    warn("");
    if (target && target !== parent)
      setInline(new Set([...inline, ...tree.path(target).map((g) => g.id)]));
    const inventory = added.find((b) => b.flowRole === "inventory");
    if (inventory) {
      setLevel(inventory.groupId);
      setInline(new Set());
      pick(inventory.id);
      setTab("Block");
      focusPane(true);
    } else if (added.some((b) => b.id === first && b.groupId === target)) {
      pick(first);
      setTab("Block");
      focusPane(true);
    } else pick(undefined);
  }
  // Frames intentionally ignore pointer events for panning. Target the
  // innermost matching frame in screen coordinates, even after zooming.
  function dropGroup(e: React.DragEvent<HTMLDivElement>) {
    const groups =
      e.currentTarget.querySelectorAll<HTMLElement>("[data-drop-group]");
    let match: HTMLElement | undefined;
    for (const node of groups) {
      const r = node.getBoundingClientRect();
      if (
        e.clientX >= r.left &&
        e.clientX <= r.right &&
        e.clientY >= r.top &&
        e.clientY <= r.bottom &&
        (!match || node.offsetWidth < match.offsetWidth)
      )
        match = node;
    }
    return match;
  }
  function drop(e: React.DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes(COMPONENT_DRAG)) return;
    e.preventDefault();
    const world = e.currentTarget.querySelector<HTMLElement>(
      "[data-diagram-world]",
    );
    if (!world || !world.offsetWidth) return;
    const bounds = world.getBoundingClientRect();
    const scale = bounds.width / world.offsetWidth;
    markTarget(undefined);
    const target = dropGroup(e)?.dataset.dropGroup ?? parent;
    // The automatic layout of a framed group is independent of the stored
    // positions inside that group's own coordinate system.
    const position =
      target !== parent || view.levels
        ? undefined
        : {
            x: Math.round((e.clientX - bounds.left) / scale - 110),
            y: Math.round((e.clientY - bounds.top) / scale - 49),
          };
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
      "arrivals" in part &&
      (part.arrivals === true ||
        part.arrivals === "one-slot" ||
        part.arrivals === "demand")
    ) {
      arrivals(
        target,
        position,
        part.arrivals === "demand" ? "demand" : part.arrivals === "one-slot",
      );
      return;
    }
    if (
      part &&
      typeof part === "object" &&
      "sharedId" in part &&
      typeof part.sharedId === "string"
    ) {
      addLinkedGroup(part.sharedId, position, target);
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
    insertComponent(part, position, target);
  }
  function openGroup(id?: string) {
    if (id !== parent) setInline(new Set());
    pick(undefined);
    setLevel(id);
    setResources(false);
    warn("");
    focusPane();
  }
  function choose(id: string, section: Tab = "Block") {
    pick(id);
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
      const item: ProcessBlock = {
        ...basicBlock(kind, name).blocks[0],
        id,
        groupId: parent,
      };
      const next = [...edges];
      if (inserting && next.includes(inserting)) {
        const input = {
          ...inserting,
          to: id,
          kind: item.inputRequired ? ("material" as const) : inserting.kind,
        };
        if (item.inputRequired && inserting.kind === "information") {
          popup.current?.close();
          return warn("A transport needs a material input.");
        }
        next.splice(next.indexOf(inserting), 1, input);
        const port = outputs(
          { ...model, blocks: [...blocks, item], edges: next },
          item,
        )[0];
        const destination = blocks.find((b) => b.id === inserting.to);
        // Release events can receive both the material and a plan signal.
        // Splitting the signal must not create another material input.
        const material =
          destination?.inputRequired &&
          (destination.kind !== "event" || inserting.kind === "material");
        if (material && port?.kind === "information") {
          popup.current?.close();
          return warn(
            "Choose a step that delivers material to this destination.",
          );
        }
        next.push({
          from: id,
          to: inserting.to,
          kind: material ? "material" : (port?.kind ?? "control"),
          when: kind === "decision" ? port?.id : undefined,
        });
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
      blocks: blocks.map((b) =>
        b === block ? clearStaleDuration({ ...b, ...patch }) : b,
      ),
    });
  }
  function connect(
    to: string,
    origin = start ?? block,
    choice = start ? output : undefined,
  ) {
    if (!origin || !to) return;
    const owner = linkedRoot(model, origin.groupId);
    if (owner?.shared?.members.some((m) => m.id === to)) {
      linkFrom(undefined);
      warn("Open Edit shared process to connect two steps inside this group.");
      return;
    }
    const result = linkBlocks(model, origin, to, choice);
    if (typeof result === "string") {
      warn(result);
      return;
    }
    const issue = linkIssue(result, definitions);
    if (issue) return warn(issue);
    onChange(result);
    const target = result.blocks.find((b) => b.id === to);
    if (target?.kind === "decision") choose(target.id);
    else if (origin.kind === "decision") choose(origin.id);
    else choose(origin.id, "Transitions");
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
    const action = block && blocks.find((b) => b.cargoSource === block.id);
    if (action)
      return warn(
        "Change the source manifest on " +
          action.name +
          " before removing this step.",
      );
    const owner =
      block && blocks.find((b) => b.holdUntil === block.id && b !== block);
    if (owner)
      return warn(
        "Change the resource release step on " +
          owner.name +
          " before removing this step.",
      );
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
  const properties = block && {
    site,
    model,
    modelId,
    block,
    change: update,
    onLocate,
  };
  const sidebarTitle = resources
    ? "Resources"
    : block
      ? block.read
        ? "Read data"
        : block.predicate
          ? "Compare"
          : kinds[block.kind][0]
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
  const relatedFlow: PlantWorkflow | undefined =
    routeBased && block
      ? block.id === "request"
        ? "intake"
        : ["warm", "load", "heat", "unload"].includes(block.id)
          ? "oven"
          : block.id === "creel"
            ? "creel"
            : block.id === "direct"
              ? "supply"
              : undefined
      : undefined;
  const selectedStation =
    block && (block.kind === "transport" ? block.from : block.assetId);
  const labels = new Map<string, string>();
  const visits = visitLabels(site, model);
  for (const g of groups) {
    const visit = visits.get(g.id);
    if (visit) labels.set(g.id, visit + " · Linked");
  }
  for (const b of blocks) {
    const asset = site.assets.find((a) => a.id === b.assetId);
    if (b.cargoAction === "supply" && b.materialId) {
      const material = site.materials?.find((m) => m.id === b.materialId);
      labels.set(
        b.id,
        material
          ? (b.demandQuantity ?? "—") +
              " " +
              material.unit +
              " · " +
              (cycleDuration(b) ?? "Set trip size")
          : "Missing material",
      );
    } else if (b.read && b.materialId) {
      const material = site.materials?.find((m) => m.id === b.materialId);
      labels.set(
        b.id,
        material ? material.name + " · " + material.unit : "Missing material",
      );
    } else if (
      b.kind === "activity" &&
      (b.holdUntil || b.alternatives?.length)
    ) {
      const first =
        asset?.name ??
        model.resources?.find((r) => r.id === b.assetId)?.name ??
        "Missing resource";
      const release =
        b.holdUntil && blocks.find((item) => item.id === b.holdUntil);
      labels.set(
        b.id,
        first +
          (b.alternatives?.length ? " + " + b.alternatives.length : "") +
          (release ? " · Until " + release.name : ""),
      );
    } else if (asset && b.kind === "activity") {
      const minutes =
        b.states?.reduce((acc, s) => acc + s.minutes, 0) ?? b.minutes;
      labels.set(
        b.id,
        asset.name +
          " · " +
          (cycleDuration(b) ??
            (b.times?.length
              ? b.times.map((t) => t.minutes).join(" / ")
              : (minutes ?? 0)) + " min"),
      );
    }
  }
  if (plant?.flow && library) {
    return (
      <PlantWorkflowCanvas
        key={plant.flow}
        site={site}
        fleet={plant.fleet}
        tab={plant.flow}
        open={plant.open}
        onChange={library.save}
        addFlow={
          localGroup || !library.canAdd || start || attach
            ? undefined
            : () => {
                plant.open();
                // This plant action adds a peer of production at the product
                // root, even if a nested group was open before Receiving.
                insertComponent(materialFlow(site, product));
              }
        }
      />
    );
  }
  if (activeDef && library) {
    return (
      <div className="ve-editor ve-board">
        <SharedEditor
          site={site}
          def={
            editingShared?.graph
              ? { ...activeDef, graph: editingShared.graph }
              : activeDef
          }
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
              plan={plan}
              definitionId={activeDef.id}
              caption={activeDef.name}
              productId={productId}
              initialBlockId={editingShared?.selected}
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
        if (e.target instanceof Element && e.target.closest("dialog")) return;
        if (e.key === "Escape" && !popup.current?.open && !edge && !quick) {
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
        <button
          type="button"
          className="ve-button ve-library-toggle sb-panel-toggle"
          aria-label="Component library"
          aria-expanded={reuse}
          onClick={() => {
            setReuse(!reuse);
            if (
              board.current &&
              board.current.clientWidth <= 860 &&
              (details || editing)
            ) {
              setReuse(true);
              setResources(false);
              showDetails(false);
              onOperation?.(undefined);
            }
          }}
        >
          {reuse ? <PanelLeftClose /> : <PanelLeftOpen />} Library
        </button>
        <ProcessLevels
          path={tree.path(parent)}
          openGroup={openGroup}
          caption={caption}
        />
        <div className="ve-controls">
          {!!blocks.length && !problems.length && (
            <span className="ve-valid" title="Ready to simulate">
              <CircleCheck />
              <span>Ready to simulate</span>
            </span>
          )}
          <button
            type="button"
            className="ve-button"
            aria-label="Manage resources"
            title="Manage resources"
            onClick={() => {
              setResources(!resources);
              highlight(undefined);
              showDetails(!resources);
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
            {problems.length === 1 ? "issue" : "issues"} · Review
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
          Connect “{start.name}” to a block or choose a library item.
          <button
            type="button"
            className="ve-button"
            onClick={() => choose(start.id, "Transitions")}
          >
            Cancel
          </button>
        </div>
      )}
      <div
        className="ve-work"
        data-resources={resources && details && !editing}
      >
        {reuse && (
          <div className="ve-tray">
            {block && !locked && !start && (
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
              onLink={library && !localGroup ? addLinkedGroup : undefined}
              onArrivals={(singleSlot) =>
                arrivals(parent, undefined, singleSlot)
              }
              shared={!!localGroup}
              onInsert={(part) => insertComponent(part, undefined, parent)}
              onWorkflow={
                plant &&
                ((id) => {
                  linkFrom(undefined);
                  setAttach(false);
                  plant.open(id);
                })
              }
              onClose={() => setReuse(false)}
            />
          </div>
        )}
        <div
          className="ve-model"
          onDrop={drop}
          onDragLeave={(e) => {
            if (
              !(e.relatedTarget instanceof Node) ||
              !e.currentTarget.contains(e.relatedTarget)
            )
              markTarget(undefined);
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes(COMPONENT_DRAG)) {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              markTarget(dropGroup(e)?.dataset.dropGroup);
            }
          }}
        >
          <div className="ve-count">
            <select
              aria-label="Jump to block"
              value=""
              title="Find a block or expand a group"
              onChange={(e) => {
                const id = e.target.value;
                if (!id) return;
                if (!expandable.has(id)) choose(id);
                else if (view.levels?.has("g:" + id)) toggleInline(id);
                else {
                  // A fitted diagram may be too small to touch its buttons.
                  // Expand hidden ancestors along with the requested group.
                  const next = new Set(inline);
                  for (const g of tree.path(id))
                    if (expandable.has(g.id)) next.add(g.id);
                  setInline(next);
                }
              }}
            >
              <option value="">
                {nested ? "Find a block or group" : "Find a block"} ·{" "}
                {blocks.length}
              </option>
              {nested && (
                <optgroup label="Groups">
                  {[...expandable].map((id) => (
                    <option key={id} value={id}>
                      {view.levels?.has("g:" + id) ? "Collapse" : "Expand"} ·{" "}
                      {tree.label(id)}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Blocks">
                {blocks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {tree.label(b.groupId)} › {b.name}
                  </option>
                ))}
              </optgroup>
            </select>
            {dropTarget && (
              <span className="ve-drop" role="status">
                Add to {groups.find((g) => g.id === dropTarget)?.name}
              </span>
            )}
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
                  openGroup(parent);
                  setInline(full ? new Set() : expandable);
                }}
              >
                {full ? <PanelTopClose /> : <PanelTopOpen />}
                {full ? "Collapse" : "Expand all"}
              </button>
            )}
            {!view.levels && view.tiles.some((t) => t.item.position) && (
              <button type="button" title="Auto-arrange" onClick={autoPlace}>
                <Scan /> Arrange
              </button>
            )}
            {group && (
              <button
                type="button"
                aria-label="Test group"
                title="Test this group in isolation"
                onClick={() => {
                  const part = fragment(model, "g:" + group.id);
                  const issue = splitReservation(
                    model,
                    new Set(part.blocks.map((b) => b.id)),
                  );
                  if (issue) return warn(issue);
                  testGroup(true);
                }}
              >
                <FlaskConical />
                <span className="ve-wide">Test group</span>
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
              <PanelRightOpen />{" "}
              <span className="ve-wide">
                {group ? "Group settings" : "Connections"}
              </span>
            </button>
          </div>
          <V7Canvas
            graph={model}
            linked={linked}
            highlighted={
              selectedResource &&
              new Set(selectedResource.blocks.map((b) => b.id))
            }
            linkingPort={start ? output : undefined}
            editEdge={(connection) => {
              const owner = linkedRoot(
                model,
                blocks.find((b) => b.id === connection.from)?.groupId,
              );
              if (owner?.shared?.members.some((m) => m.id === connection.to)) {
                choose(connection.from);
                warn("Edit the shared process to change this connection.");
                return;
              }
              editEdge(connection);
            }}
            view={view}
            labels={labels}
            fitKey={JSON.stringify([parent, arranged, full])}
            port={(from, to, port, drop) => {
              const origin = blocks.find((b) => b.id === from);
              if (to) connect(to, origin, port);
              else if (drop) {
                if (linkedRoot(model, origin?.groupId)) {
                  choose(from);
                  warn(
                    "Edit the shared process to add a step here, or connect to a product block.",
                  );
                  return;
                }
                linkFrom(undefined);
                quickInsert({ source: from, port, position: drop });
              } else {
                setOutput(port);
                linkFrom(from);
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
            toggleInline={toggleInline}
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
                className="sb-panel-toggle"
                aria-label="Close selection"
              >
                <PanelRightClose />
              </button>
            </div>
            {coverage && (
              <p className="ve-coverage" aria-label="Weekly use">
                <strong>{coverage.label}</strong> {coverage.hint}
              </p>
            )}
            {!resources && block?.mapSource && (
              <p className="ve-coverage" aria-label="VSM source">
                <strong>VSM source</strong> {block.mapSource}
              </p>
            )}
            {group && review && (
              <GroupControls
                key={group.id}
                model={model}
                group={group}
                review={review}
                copy={copyGroup}
                canLink={
                  !!library &&
                  (!!group.shared || !review.part.groups.some((g) => g.shared))
                }
                change={onChange}
                remove={() => {
                  if (review.reasons.length) return;
                  onChange(review.graph);
                  openGroup(group.parentId);
                }}
                ungroup={() => {
                  if (
                    !review.ungroupIssue &&
                    window.confirm(
                      "Ungroup “" +
                        group.name +
                        "”? All elements move up one level and keep their transitions.",
                    )
                  ) {
                    onChange(dissolve(model, group));
                    openGroup(group.parentId);
                  }
                }}
              />
            )}
            {!resources && library && (block || group) && (
              <InventoryInspector
                site={site}
                model={model}
                modelId={modelId}
                block={block}
                group={
                  owningGroup ??
                  groups.find((g) => g.id === block?.groupId) ??
                  group
                }
                onChange={library.save}
              />
            )}
            {!resources && locked && owningGroup && def && (
              <>
                <LinkedSettings
                  site={site}
                  model={model}
                  root={owningGroup}
                  openStep={(id) => choose(id, "Transitions")}
                  def={def}
                  save={onChange}
                  edit={() => editShared({ id: def.id })}
                />
                {block && (
                  <>
                    <strong>{block.name}</strong>
                    <p>
                      Shared steps are edited in the library. Connect this step
                      to the rest of the product here.
                    </p>
                    <BlockLinks
                      editFlow={editEdge}
                      model={model}
                      block={block}
                      save={onChange}
                      navigate={(id) => choose(id, "Transitions")}
                      link={connect}
                      begin={() => {
                        setOutput(undefined);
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
              <ResourceNavigator
                model={model}
                rows={used}
                selected={selectedResource}
                select={(key) => {
                  highlight(key);
                  const resource = used.find((row) => row.key === key);
                  if (
                    resource &&
                    !resource.blocks.some((b) => view.visible.has(b.id))
                  ) {
                    setLevel(undefined);
                    setInline(new Set());
                  }
                }}
                jump={(id) => {
                  refit((n) => n + 1);
                  setLevel(blocks.find((b) => b.id === id)?.groupId);
                  setInline(new Set());
                  choose(id);
                }}
              />
            ) : locked ? null : block && properties ? (
              <div className="ve-panel" key={block.id}>
                {relatedFlow && plant && (
                  <button
                    type="button"
                    className="ve-link"
                    onClick={() => plant.open(relatedFlow)}
                  >
                    <Link2 /> {plantWorkflows[relatedFlow].name} · Plant
                    workflow
                  </button>
                )}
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
                    t === "States" &&
                    (block.kind !== "activity" || block.read) ? null : (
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
                    editFlow={editEdge}
                    model={model}
                    block={block}
                    save={onChange}
                    navigate={(id) => choose(id, "Transitions")}
                    link={connect}
                    begin={() => {
                      setOutput(undefined);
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
                    <BlockFields {...properties} saveGraph={onChange} />
                    {product &&
                      block.assetId &&
                      block.kind === "activity" &&
                      site.assets.some(
                        (a) => a.id === block.assetId && isMachine(a),
                      ) &&
                      !product.steps.some((s) =>
                        s.machines.includes(block.assetId!),
                      ) && (
                        <p role="status">
                          No qualified operation for {product.name} on this
                          machine. You can try the activity here. Qualify
                          production in Equipment before scheduling.
                        </p>
                      )}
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
              </>
            )}
          </aside>
        )}
      </div>
      {testing && group && (
        <GroupTrialDialog
          key={group.id}
          model={model}
          group={group}
          site={site}
          productId={productId}
          close={() => testGroup(false)}
        />
      )}
      {quick && (
        <QuickInsert
          site={site}
          model={model}
          {...quick}
          save={(next, id) => {
            onChange(next);
            setLevel(next.blocks.find((b) => b.id === id)?.groupId);
            setInline(new Set());
            pick(id);
            setTab("Block");
            setResources(false);
            linkFrom(undefined);
            quickInsert(undefined);
          }}
          close={() => quickInsert(undefined)}
        />
      )}
      {edge && (
        <FlowDialog
          model={model}
          edge={edge}
          save={onChange}
          close={() => editEdge(undefined)}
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
                    edges.filter((e) => e.from === block.id).length >=
                      outputs(model, block).length)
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
