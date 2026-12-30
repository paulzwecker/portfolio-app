import {
  useState,
  useRef,
  useEffect,
  useMemo,
  useLayoutEffect,
  type PointerEvent,
} from "react";
import {
  Plus,
  Minus,
  Magnet,
  Group,
  ImagePlus,
  Info,
  MapPinned,
  Warehouse,
  Play,
  ChevronDown,
  Ruler,
  Waypoints,
  Hand,
  X,
  PanelLeftOpen,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { PlantTip } from "./plant-tip";
import { GroupPanel } from "./map-panel";
import { PlanLayer, PlanPanel, useMapPlan } from "./map-plan";
import "./map-tools.css";
import { AssetSymbol, GateSymbol } from "./symbols";
import { useGateEditor } from "./room-gates";
import {
  createGate,
  gateLocation,
  horizontalWall,
  snapGate,
  validGates,
} from "./room-gate-geometry";
import { isRoom } from "./storage-layout";
import { storageMarker } from "./storage-map";
import { StorageMapKey } from "./storage-map-key";
import { BlockPreview, draggedBlock } from "./block-placement";
import {
  PlacementBar,
  ProposedFootprints,
  usePlacement,
} from "./assistant-placement";
import {
  clamp,
  contained,
  envelope,
  fit,
  gridStep,
  place,
  project,
  world,
  zoomAt,
  replaceAsset,
  type Size,
  type Camera,
} from "./geometry";
import {
  isMachine,
  names,
  uid,
  type Asset,
  type Site,
  type Point,
  type Kind,
} from "./model";

type Props = {
  onWeek?: () => void;
  planKey?: string | null;
  site: Site;
  asset?: Asset;
  tool?: Kind;
  focus?: Asset;
  palette: boolean;
  onPalette: () => void;
  onPick: (id?: string) => void;
  onChange: (s: Site) => void;
  onPlace: (kind: Kind, p: Point, grid: number) => void;
  onTool?: (kind: Kind) => void;
  showSite?: boolean;
  onAbort: () => void;
  onSite: () => void;
};
type Drag = {
  at: Point;
  c: Camera;
  a?: Asset;
  resize: boolean;
  pan: boolean;
  moved: boolean;
  pending?: Asset;
  gateId?: string;
  drawing?: boolean;
  proposal?: string;
  tool?: Kind;
  measure: boolean;
};
const layers = (a: Asset) =>
  a.kind === "hall"
    ? 0
    : a.kind === "road"
      ? 1
      : a.kind === "wall"
        ? 2
        : isRoom(a)
          ? 3
          : 4;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const metric = (n: number) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: 2 }) + " m";
const far = (site: Site) => ({
  x: 0,
  y: 0,
  width: site.width,
  height: site.height,
});
// The ordinary fit reserves space for floating toolbars. On short screens
// the open conversation can leave less height than that fixed allowance.
function fitPlant(site: Site, view: Size) {
  const allowance = view.width < 630 ? 108 : 32;
  return fit(far(site), {
    ...view,
    height: view.height + clamp(360 - view.height, 0, 137 - allowance),
  });
}
function frame(view: Size, site: Site, focus?: Asset, inspect = true) {
  const prod = site.assets.find((a) => a.id === "prod" && a.kind === "hall");
  if (focus) {
    const c = fit(focus, view);
    if (!view.width || !view.height) return c;
    // A proposed location has no inspector. Keep its outline centred in
    // the space left by the conversation, including on compact screens.
    if (!inspect)
      return {
        ...c,
        scale: Math.min(
          24,
          (view.width * 0.5) / focus.width,
          (view.height * 0.38) / focus.height,
        ),
      };
    const mobile = window.innerWidth <= 720;
    const scale = Math.min(
      c.scale,
      view.width /
        (focus.kind === "rack"
          ? 22
          : isRoom(focus) && focus.storage
            ? 32
            : 125),
      (view.height * (mobile ? 0.25 : 0.48)) / focus.height,
    );
    return {
      ...c,
      scale,
      y: c.y + (mobile ? (view.height * 0.24) / scale : 0),
    };
  }
  if (prod && view.width > 0 && view.width < 480) {
    const scale = clamp(
      Math.min(view.width / 83, (view.height - 146) / prod.height),
      0.7,
      6,
    );
    return {
      x: prod.x + (view.width / 2 - 13) / scale,
      y: prod.y + prod.height * 0.47,
      scale,
    };
  }
  return prod ? fit(prod, view) : fitPlant(site, view);
}
export function Canvas({
  planKey = "local",
  site,
  asset,
  focus,
  onWeek,
  tool,
  onPick,
  onChange,
  onPlace,
  onTool,
  showSite: inspectingSite,
  onAbort,
  onSite,
  palette,
  onPalette,
}: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Size>({ width: 0, height: 0 });
  const [current, move] = useState<Camera | "site" | { placement: Camera }>();
  const c = useMemo(() => {
    if (!current) return frame(view, site, focus, !!asset);
    if (current === "site") return fitPlant(site, view);
    if ("scale" in current) return current;
    // The mobile inspector covers the lower half of the map. Only offset
    // the view while it is open so successive placements don't drift.
    const { placement } = current;
    if (!asset || window.innerWidth > 720) return placement;
    return {
      ...placement,
      y: placement.y + (view.height * 0.265) / placement.scale,
    };
  }, [current, view, site, focus, asset]);
  const { scale } = c;
  const [ports, showPorts] = useState(true);
  const [snap, setSnap] = useState(true);
  const { editor, show: showGates } = useGateEditor();
  const drawing =
    !tool && asset && editor?.drawing && editor.roomId === asset.id
      ? asset
      : undefined;
  const [panMode, setHand] = useState(false);
  const [measureMode, setMeasure] = useState(false);
  const hand = panMode && !drawing;
  const measuring = measureMode && !drawing;
  const [points, mark] = useState<Point[]>([]);
  const [ghost, preview] = useState<Asset>();
  const placement = usePlacement();
  const [panel, setPanel] = useState<"plan" | "group" | "key">();
  const localPlan = useMapPlan(planKey);
  const plan = localPlan.plan;
  const activeGroup = (ghost ?? asset)?.groupId;
  const [drop, setDrop] = useState<{ kind: Kind; at: Point }>();
  const [cursor, setCursor] = useState<Point>();
  const over = !!drop;
  const block = drop?.kind ?? tool;
  const drag = useRef<Drag | null>(null);
  const touches = useRef(new Map<number, Point>());
  const anchor = useRef<Camera | null>(null);
  const original = ghost && site.assets.find((a) => a.id === ghost.id);
  const map = useMemo(
    () => (ghost && original ? replaceAsset(site, original, ghost) : site),
    [site, original, ghost],
  );
  const storage = useMemo(
    () =>
      new Map(
        map.assets.flatMap((a) => {
          const marker = storageMarker(map, a);
          return marker ? [[a.id, marker] as const] : [];
        }),
      ),
    [map],
  );
  // A building acts as a zoom target when the tools inside would be too
  // small to hit. Keep the whole campus at one level of detail on a phone.
  const tinyHalls = map.assets.filter(
    (a) =>
      a.kind === "hall" &&
      (a.width * scale < 100 ||
        (view.width <= 720 && a.height * scale < 65 && a.width * scale < 230)),
  );
  const all = map.assets
    .filter(
      (a) =>
        a.kind === "hall" ||
        a.id === asset?.id ||
        !tinyHalls.some((h) => contained(a, h)),
    )
    .sort((a, b) => layers(a) - layers(b));
  const grid = snap ? 1 : 0.1;
  function gateAt(p: Point) {
    if (!drawing) return;
    const gate = createGate(drawing, "");
    if (!gate) return;
    const candidate = snapGate(drawing, gate, p, grid, true);
    if (!candidate) return;
    const centre = gateLocation(drawing, candidate);
    const horizontal = horizontalWall(candidate.side);
    const dx = Math.abs(p.x - centre.x),
      dy = Math.abs(p.y - centre.y);
    const along = Math.max(0, (horizontal ? dx : dy) - candidate.widthM / 2);
    if (Math.hypot(along, horizontal ? dy : dx) * scale <= 26) return candidate;
  }
  const gatePreview = cursor && gateAt(world(cursor, c, view));
  const step = gridStep(scale) * scale;
  const origin = project({ x: 0, y: 0 }, c, view);
  const center = { x: view.width / 2, y: view.height / 2 };
  const line = gridStep(scale) * (view.width < 470 ? 2 : 4);
  const local = (event: { clientX: number; clientY: number }) => {
    const r = holder.current!.getBoundingClientRect();
    return { x: event.clientX - r.left, y: event.clientY - r.top };
  };
  useEffect(() => {
    if (!over) return;
    const clear = () => setDrop(undefined);
    window.addEventListener("dragend", clear);
    return () => window.removeEventListener("dragend", clear);
  }, [over]);
  useLayoutEffect(() => {
    const el = holder.current!;
    const ob = new ResizeObserver(([entry]) =>
      setView({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      }),
    );
    ob.observe(el);
    return () => ob.disconnect();
  }, []);
  useEffect(() => {
    const el = holder.current!;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      const p = local(e);
      move((old) =>
        zoomAt(
          typeof old === "object" && "scale" in old ? old : c,
          view,
          p,
          Math.exp(-clamp(e.deltaY, -150, 150) * 0.002),
        ),
      );
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [view, c]);
  function down(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0 && e.button !== 1) return;
    const at = local(e);
    touches.current.set(e.pointerId, at);
    const target = e.target as SVGElement;
    const marker = target.closest("[data-gate-room]");
    const selected =
      marker?.getAttribute("data-gate-room") ??
      target.closest("[data-asset]")?.getAttribute("data-asset");
    const proposal =
      e.button === 0
        ? target.closest("[data-proposal]")?.getAttribute("data-proposal")
        : undefined;
    const draft = placement.items.find((item) => item.id === proposal);
    const a = draft?.asset ?? site.assets.find((a) => a.id === selected);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (touches.current.size > 1) {
      drag.current = null;
      setCursor(undefined);
      preview(undefined);
      placement.show(undefined);
      anchor.current = c;
      return;
    }
    const pan = hand || e.button === 1;
    if (tool || drawing) setCursor(at);
    if (draft) placement.show(draft);
    drag.current = {
      at,
      c,
      a,
      pan,
      proposal: draft?.id,
      gateId: marker?.getAttribute("data-gate-id") ?? undefined,
      drawing: !!drawing && !pan,
      resize: target.hasAttribute("data-resize"),
      moved: false,
      tool,
      measure: measuring && !tool,
    };
  }
  function motion(e: PointerEvent<SVGSVGElement>) {
    if (!touches.current.has(e.pointerId)) {
      if ((tool || drawing) && !touches.current.size) setCursor(local(e));
      return;
    }
    const at = local(e),
      d = drag.current;
    const [p, q] = touches.current.values();
    touches.current.set(e.pointerId, at);
    if (q) {
      const [u, v] = touches.current.values();
      const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      const next = zoomAt(
        anchor.current ?? c,
        view,
        mid,
        distance(u, v) / Math.max(1, distance(p, q)),
      );
      const cam = {
        ...next,
        x: next.x + (mid.x - (u.x + v.x) / 2) / next.scale,
        y: next.y + (mid.y - (u.y + v.y) / 2) / next.scale,
      };
      anchor.current = cam;
      move(cam);
      return;
    }
    if (d?.tool || d?.drawing) setCursor(at);
    if (d?.drawing) return;
    if (!d || (!d.moved && distance(d.at, at) < 4)) return;
    d.moved = true;
    const dx = (at.x - d.at.x) / d.c.scale,
      dy = (at.y - d.at.y) / d.c.scale;
    if (d.proposal && d.a) {
      d.pending = place(d.a, { x: d.a.x + dx, y: d.a.y + dy }, site, grid);
      placement.show({ id: d.proposal, asset: d.pending });
      return;
    }
    // Pointerdown precedes the field blur that commits any unfinished edit.
    const a = site.assets.find((item) => item.id === d.a?.id);
    if (
      !a ||
      d.pan ||
      d.tool ||
      d.measure ||
      ((a.kind === "hall" || a.kind === "road") && asset?.id !== a.id)
    ) {
      move({ ...d.c, x: d.c.x - dx, y: d.c.y - dy });
      return;
    }
    if (d.gateId) {
      const current = a.gates?.find((g) => g.id === d.gateId);
      const gate = current && snapGate(a, current, world(at, d.c, view), grid);
      if (gate) {
        d.pending = {
          ...a,
          gates: a.gates?.map((g) => (g.id === gate.id ? gate : g)),
        };
        preview(d.pending);
      }
      return;
    }
    const resize = (n: number, max: number) =>
      clamp(
        Math.round(Math.round(n / grid) * grid * 100) / 100,
        Math.min(grid, max),
        max,
      );
    d.pending = d.resize
      ? {
          ...a,
          width: resize(a.width + dx, site.width - a.x),
          height: resize(a.height + dy, site.height - a.y),
        }
      : place(a, { x: a.x + dx, y: a.y + dy }, site, grid);
    if (validGates(d.pending)) preview(d.pending);
  }
  function reveal(p: Point) {
    if (
      window.innerWidth <= 720 &&
      (p.y > view.height * 0.38 || p.y < view.height * 0.14)
    ) {
      move({ ...c, y: c.y + (p.y - view.height * 0.235) / c.scale });
    }
  }
  function up(e: PointerEvent<SVGSVGElement>, cancel = false) {
    touches.current.delete(e.pointerId);
    setCursor(undefined);
    const d = drag.current;
    drag.current = null;
    preview(undefined);
    if (d?.proposal) {
      if (cancel) placement.show(undefined);
      else placement.finish(d.proposal, d.pending);
      return;
    }
    if (!d || cancel) return;
    const p = world(local(e), d.c, view);
    if (d.drawing) {
      const gate = gateAt(p);
      if (drawing && gate) {
        const next = { ...gate, id: uid() };
        onChange(
          replaceAsset(site, drawing, {
            ...drawing,
            gates: [...(drawing.gates ?? []), next],
          }),
        );
        showGates({ roomId: drawing.id, gateId: next.id });
        setHand(false);
        setMeasure(false);
      }
      return;
    }
    if (d.moved) {
      const currentAsset = site.assets.find((item) => item.id === d.a?.id);
      if (d.pending && currentAsset) {
        const { x, y, width, height } = d.pending;
        const geometry = d.gateId
          ? { gates: d.pending.gates }
          : d.resize
            ? { width, height }
            : { x, y };
        if (d.gateId) showGates({ roomId: currentAsset.id, gateId: d.gateId });
        onChange(
          replaceAsset(site, currentAsset, { ...currentAsset, ...geometry }),
        );
        reveal(local(e));
        onPick(currentAsset.id);
      }
      return;
    }
    if (d.tool && d.tool === tool && e.button === 0) {
      reveal(local(e));
      onPlace(d.tool, p, grid);
      return;
    }
    if (d.measure) {
      mark(points.length === 1 ? [points[0], p] : [p]);
      return;
    }
    if (d.pan) return;
    if (d.a && d.gateId) showGates({ roomId: d.a.id, gateId: d.gateId });
    if (d.a) selectAsset(d.a, local(e));
    else onPick();
  }
  function locate(a: Asset) {
    resetTool();
    move(a.kind === "hall" ? fit(a, view) : frame(view, site, a));
    onPick(a.kind === "hall" ? undefined : a.id);
  }
  function selectAsset(a: Asset, at: Point) {
    if (tinyHalls.includes(a)) return locate(a);
    // Opening the inspector removes space from both sides of a manually
    // zoomed view. Keep the newly selected object visible near either edge.
    if (
      !asset &&
      typeof current === "object" &&
      window.innerWidth > 720 &&
      Math.min(at.x, view.width - at.x) < 190
    ) {
      move({ ...c, x: a.x + a.width / 2 });
    }
    reveal(at);
    onPick(a.id);
  }
  const pts = points.map((p) => project(p, c, view));
  const halls = site.assets.filter((a) => a.kind === "hall");
  const machines = site.assets.filter(isMachine);
  const focusHall =
    site.assets.find((a) => a.id === asset?.id && a.kind === "hall") ??
    halls.find(
      (a) =>
        asset &&
        asset.x >= a.x &&
        asset.y >= a.y &&
        asset.x < a.x + a.width &&
        asset.y < a.y + a.height,
    ) ??
    halls[0];
  function showSite() {
    resetTool();
    move("site");
    onPick();
  }
  function showPlan() {
    resetTool();
    setPanel("plan");
  }
  function placeAtCentre(kind: Kind) {
    // A user who has panned off the plant can always return to its centre.
    const placement =
      c.x < 0 || c.x > site.width || c.y < 0 || c.y > site.height
        ? fitPlant(site, view)
        : c;
    if (window.innerWidth <= 720) move({ placement });
    else if (placement !== c) move("site");
    onPlace(kind, { x: placement.x, y: placement.y }, grid);
    resetTool();
  }
  function resetTool() {
    if (editor?.drawing) showGates({ ...editor, drawing: false });
    onAbort();
    setCursor(undefined);
    mark([]);
    setMeasure(false);
    setHand(false);
  }
  return (
    <section className="sb-stage" aria-label="Plant map">
      <span id="sb-building-hint" hidden>
        Zoom in to see contents
      </span>
      {panel === "key" && <StorageMapKey onClose={() => setPanel(undefined)} />}
      {panel === "group" && (
        <GroupPanel
          site={site}
          asset={asset}
          onClose={() => setPanel(undefined)}
          onApply={(next, id, context) => {
            onChange(next);
            onPick(id);
            if (context) {
              // Keep original and duplicate in view, including after undo.
              const sheet = window.innerWidth <= 720;
              const camera = fit(
                envelope(context),
                sheet ? { ...view, height: view.height * 0.52 } : view,
              );
              camera.scale = Math.min(
                camera.scale,
                Math.max(scale, view.width / 90),
              );
              if (sheet) camera.y += (view.height * 0.24) / camera.scale;
              move(camera);
            }
            setPanel(undefined);
          }}
        />
      )}
      {planKey !== null && panel === "plan" && (
        <PlanPanel
          site={site}
          local={localPlan}
          onClose={() => setPanel(undefined)}
        />
      )}
      <div className="sb-strip">
        {!palette && (
          <button
            type="button"
            className="sb-icon sb-toggle sb-panel-toggle"
            aria-label="Open Blocks"
            title="Open Blocks"
            aria-expanded="false"
            onClick={onPalette}
          >
            <PanelLeftOpen size={18} aria-hidden />
            <span>Blocks</span>
          </button>
        )}
        <button
          className="sb-place"
          onClick={onSite}
          title="Edit plant dimensions"
        >
          <span>{site.name}</span>
          <small>
            {site.width} × {site.height} m
          </small>
          <SlidersHorizontal size={14} />
        </button>
        <div className="sb-spacer" />
        <button
          className="sb-icon"
          title="Groups and copies"
          aria-label="Groups and copies"
          aria-pressed={!!activeGroup}
          disabled={!site.assets.length}
          onClick={() => {
            resetTool();
            setPanel("group");
          }}
        >
          <Group size={17} />
          <span>Groups</span>
        </button>
        {planKey !== null && (
          <button
            className="sb-icon"
            title="Local floor plan"
            aria-label="Local floor plan"
            aria-pressed={!!plan}
            disabled={localPlan.loading}
            onClick={showPlan}
          >
            <ImagePlus size={17} />
            <span>Floor plan</span>
          </button>
        )}
        <button
          className="sb-icon"
          title="Pan map"
          aria-label="Pan map"
          aria-pressed={hand}
          onClick={() => {
            resetTool();
            setHand(!hand);
          }}
        >
          <Hand size={17} />
          <span>Pan</span>
        </button>
        <button
          className="sb-icon"
          aria-label="Measure distance"
          title="Measure distance"
          aria-pressed={measuring && !tool}
          onClick={() => {
            resetTool();
            setMeasure(!measuring);
          }}
        >
          <Ruler size={17} />
          <span>Measure</span>
        </button>
        <button
          className="sb-icon"
          aria-label="Snap to metre grid"
          title={snap ? "Grid 1 m" : "Grid 0.1 m"}
          aria-pressed={snap}
          onClick={() => setSnap(!snap)}
        >
          <Magnet size={17} />
          <span>Snap</span>
        </button>
        <button
          className="sb-icon"
          aria-label="Transfer points"
          title="Show transfer points"
          aria-pressed={ports}
          onClick={() => showPorts(!ports)}
        >
          <Waypoints size={17} />
          <span>Points</span>
        </button>
      </div>
      <span id="sb-position-keys" hidden>
        Drag to position or use the arrow keys. Hold Shift to move ten grid
        steps. Changes apply to the proposal only.
      </span>
      <PlacementBar
        placement={placement}
        locate={(a) => move(frame(view, site, a, false))}
      />
      <div
        ref={holder}
        className={"sb-surface" + (over ? " sb-over" : "")}
        data-editing-gates={!!editor}
        data-tool={
          tool || measuring || drawing ? "place" : hand ? "pan" : "move"
        }
        onDragOver={(e) => {
          const kind = draggedBlock(e.dataTransfer);
          if (!kind) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setDrop({ kind, at: local(e) });
        }}
        onDragLeave={(e) => {
          if (
            e.relatedTarget instanceof Node &&
            e.currentTarget.contains(e.relatedTarget)
          )
            return;
          setDrop(undefined);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDrop(undefined);
          const kind = draggedBlock(e.dataTransfer);
          if (kind) {
            resetTool();
            onPlace(kind, world(local(e), c, view), grid);
          }
        }}
      >
        <svg
          width="100%"
          height="100%"
          className="sb-drawing"
          aria-label="Floor plan"
          onPointerDown={down}
          onPointerMove={motion}
          onPointerUp={(e) => up(e)}
          onPointerCancel={(e) => up(e, true)}
          onPointerLeave={() => setCursor(undefined)}
        >
          <defs>
            <pattern
              id="sb-grid"
              width={step}
              height={step}
              x={origin.x}
              y={origin.y}
              patternUnits="userSpaceOnUse"
            >
              <circle cx={1} cy={1} r="1" fill="var(--rule)" />
            </pattern>
            <pattern
              id="sb-floor"
              width={step}
              height={step}
              patternUnits="userSpaceOnUse"
            >
              <path
                d={"M" + step + " 0H0V" + step}
                stroke="var(--line)"
                opacity=".8"
                fill="none"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          {view.width > 0 && (
            <>
              <rect
                x={origin.x}
                y={origin.y}
                width={site.width * scale}
                height={site.height * scale}
                fill="var(--canvas)"
                stroke="var(--technical)"
                strokeWidth="1.5"
                strokeDasharray="9 5"
              />
              <rect
                x={origin.x}
                y={origin.y}
                width={site.width * scale}
                height={site.height * scale}
                fill="url(#sb-grid)"
              />
              {plan && plan.opacity > 0 && (
                <svg
                  x={origin.x}
                  y={origin.y}
                  width={site.width * scale}
                  height={site.height * scale}
                  viewBox={"0 0 " + site.width + " " + site.height}
                  overflow="hidden"
                  pointerEvents="none"
                >
                  <PlanLayer plan={plan} />
                </svg>
              )}
              {all.map((a) => (
                <AssetSymbol
                  key={a.id}
                  a={a}
                  c={c}
                  view={view}
                  active={a.id === (ghost?.id ?? asset?.id)}
                  ports={ports}
                  storage={storage.get(a.id)}
                  underlay={!!plan?.opacity}
                  compact={tinyHalls.includes(a)}
                  overviewKind={
                    tinyHalls.includes(a)
                      ? map.assets.find(
                          (child) =>
                            (isMachine(child) ||
                              ["freezer", "lab", "rack"].includes(
                                child.kind,
                              )) &&
                            contained(child, a),
                        )?.kind
                      : undefined
                  }
                  onChoose={() =>
                    selectAsset(
                      a,
                      project(
                        { x: a.x + a.width / 2, y: a.y + a.height / 2 },
                        c,
                        view,
                      ),
                    )
                  }
                />
              ))}
              {all.map((room) =>
                room.gates?.map((gate) => (
                  <GateSymbol
                    key={gate.id}
                    room={room}
                    gate={gate}
                    c={c}
                    view={view}
                    active={
                      editor?.roomId === room.id &&
                      gate.id === (editor.gateId ?? room.gates?.[0]?.id)
                    }
                    choose={
                      tool || hand || measuring || drawing
                        ? undefined
                        : () => {
                            selectAsset(
                              room,
                              project(gateLocation(room, gate), c, view),
                            );
                            showGates({ roomId: room.id, gateId: gate.id });
                          }
                    }
                  />
                )),
              )}
              {drawing && (
                <rect
                  {...project(drawing, c, view)}
                  width={drawing.width * scale}
                  height={drawing.height * scale}
                  stroke="var(--orange)"
                  strokeWidth="3"
                  strokeDasharray="8 4"
                  fill="none"
                  pointerEvents="none"
                />
              )}
              {drawing && gatePreview && (
                <GateSymbol
                  room={drawing}
                  gate={gatePreview}
                  c={c}
                  view={view}
                  active
                />
              )}
              <ProposedFootprints
                placement={placement}
                site={site}
                enabled={!measuring && !tool && !hand}
                grid={grid}
                camera={c}
                view={view}
              />
              {activeGroup &&
                all
                  .filter((a) => a.groupId === activeGroup)
                  .map((a) => {
                    const p = project(a, c, view);
                    return (
                      <rect
                        key={a.id}
                        x={p.x - 3}
                        y={p.y - 3}
                        width={a.width * scale + 6}
                        height={a.height * scale + 6}
                        fill="none"
                        stroke="var(--route)"
                        strokeDasharray="5 3"
                        strokeWidth="2"
                        rx="4"
                        pointerEvents="none"
                      />
                    );
                  })}
              {block && (
                <BlockPreview
                  kind={block}
                  point={world(drop?.at ?? cursor ?? center, c, view)}
                  camera={c}
                  view={view}
                  site={site}
                  grid={grid}
                />
              )}
              {measuring && !tool && (
                <g pointerEvents="none">
                  {pts.length === 2 && (
                    <path
                      d={
                        "M" +
                        pts[0].x +
                        " " +
                        pts[0].y +
                        "L" +
                        pts[1].x +
                        " " +
                        pts[1].y
                      }
                      stroke="var(--route)"
                      strokeDasharray="6 4"
                      strokeWidth="3"
                    />
                  )}
                  {pts.map((p, i) => (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={6}
                      key={i}
                      fill="var(--orange)"
                      stroke="white"
                      strokeWidth="2"
                    />
                  ))}
                </g>
              )}
            </>
          )}
        </svg>
        {!all.length &&
          !placement.items.length &&
          !plan &&
          !panel &&
          !inspectingSite &&
          !tool &&
          !hand &&
          !measuring &&
          !over &&
          onTool &&
          view.height >= 94 && (
            <section
              className="sb-map-start"
              aria-label="Start your map"
              data-short={view.height < 214}
            >
              <PlantTip step="start" title="Start your plant map">
                {palette ? "Pick a building or machine from " : "Open "}
                <b>Blocks</b>
                {palette
                  ? " and place it on the map"
                  : " to place a building or machine"}
                , or describe your plant to the assistant below.
              </PlantTip>
              <button onClick={() => onTool("hall")}>
                <Plus size={16} aria-hidden /> Place a building
              </button>
              <div>
                <button onClick={onSite}>
                  <SlidersHorizontal size={15} aria-hidden /> Set dimensions
                </button>
                {planKey !== null && (
                  <button disabled={localPlan.loading} onClick={showPlan}>
                    <ImagePlus size={15} aria-hidden /> Use a floor plan
                  </button>
                )}
              </div>
            </section>
          )}
        <div className="sb-view">
          <button onClick={showSite} title="Fit entire plant">
            <MapPinned size={15} />
            Entire plant
          </button>
          {halls.length > 3 && (
            <label className="sb-hall-picker">
              <Search size={16} /> Find on map <ChevronDown size={15} />
              <select
                aria-label="Fit building or locate machine"
                value=""
                onChange={(event) => {
                  const next = site.assets.find(
                    (a) => a.id === event.target.value,
                  );
                  if (next) locate(next);
                }}
              >
                <option value="" disabled>
                  Find on map
                </option>
                <optgroup label="Buildings">
                  {halls.map((h) => (
                    <option value={h.id} key={h.id}>
                      {h.name}
                    </option>
                  ))}
                </optgroup>
                {machines.length > 0 && (
                  <optgroup label="Machines">
                    {machines.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} · {names[a.kind]}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
          )}
          {focusHall && halls.length <= 3 && (
            <button
              aria-label={"Fit building · " + focusHall.name}
              onClick={() => {
                move(fit(focusHall, view));
                if (window.innerWidth <= 720) onPick();
              }}
              title={focusHall.name + " · Fit"}
            >
              <Warehouse size={15} />
              Building
            </button>
          )}
          {storage.size > 0 && (
            <button
              type="button"
              className="sb-storage-map-info"
              aria-label="Map key"
              title="Map key"
              onClick={() => setPanel("key")}
            >
              <Info size={16} /> <span>Map key</span>
            </button>
          )}
        </div>
        {onWeek &&
          site.products.length > 0 &&
          !asset &&
          !tool &&
          !measuring &&
          !hand &&
          tinyHalls.length > 0 &&
          site.height * scale + 260 < view.height && (
            <div className="sb-week-start">
              <span>Select a building to see inside.</span>
              <button type="button" onClick={onWeek}>
                <Play size={15} /> Run production week
              </button>
            </div>
          )}
        {(tool || measuring || ghost || hand) && (
          <div className="sb-guide" role="status" data-placing={!!tool}>
            {ghost
              ? ghost.name +
                " · " +
                metric(ghost.width) +
                " × " +
                metric(ghost.height) +
                " · X " +
                metric(ghost.x) +
                " / Y " +
                metric(ghost.y)
              : tool
                ? names[tool] + " · Tap the map"
                : measuring
                  ? points.length === 2
                    ? "Distance " + metric(distance(points[0], points[1]))
                    : points.length
                      ? "Select endpoint"
                      : "Select starting point"
                  : "Pan map"}
            {!ghost && tool && (
              <button className="sb-centre" onClick={() => placeAtCentre(tool)}>
                Place at centre
              </button>
            )}
            {!ghost && (
              <button aria-label="Exit tool" onClick={resetTool}>
                <X size={16} />
              </button>
            )}
          </div>
        )}
        <div className="sb-scale">
          <span style={{ width: line * scale }} />
          {metric(line)}
        </div>
        <div className="sb-zoom">
          <button
            title="Zoom out"
            aria-label="Zoom out"
            onClick={() => move(zoomAt(c, view, center, 0.8))}
          >
            <Minus size={17} />
          </button>
          <button title="Fit plant" onClick={showSite}>
            {Math.round((100 * c.scale) / fitPlant(site, view).scale)} %
          </button>
          <button
            title="Zoom in"
            aria-label="Zoom in"
            onClick={() => move(zoomAt(c, view, center, 1.25))}
          >
            <Plus size={17} />
          </button>
        </div>
      </div>
      <div className="sb-status">
        {tinyHalls.length > 0 && tinyHalls.length === halls.length ? (
          <span>
            {halls.length} buildings · {machines.length} machines
          </span>
        ) : (
          <>
            <span>
              <i />
              Delivery
            </span>
            <span>
              <i />
              Pickup
            </span>
          </>
        )}
        <span className="sb-spacer" />
        <span>Grid {snap ? "1" : "0.1"} m</span>
        <span>
          {site.assets.length} {site.assets.length === 1 ? "Object" : "Objects"}
        </span>
      </div>
    </section>
  );
}
