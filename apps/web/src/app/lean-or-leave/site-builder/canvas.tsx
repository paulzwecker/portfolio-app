import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  type PointerEvent,
} from "react";
import {
  Plus,
  Minus,
  Magnet,
  Group,
  ImagePlus,
  MapPinned,
  Warehouse,
  Play,
  ChevronDown,
  Ruler,
  Waypoints,
  Hand,
  X,
  PanelLeft,
  SlidersHorizontal,
} from "lucide-react";
import { GroupPanel } from "./map-panel";
import { PlanLayer, PlanPanel, useMapPlan } from "./map-plan";
import "./map-tools.css";
import { AssetSymbol } from "./symbols";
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
import { names, type Asset, type Site, type Point, type Kind } from "./model";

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
  tool?: Kind;
  measure: boolean;
};
const layers = (a: Asset) =>
  a.kind === "hall" ? 0 : a.kind === "road" ? 1 : a.kind === "wall" ? 2 : 3;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const metric = (n: number) =>
  n.toLocaleString("de-DE", { maximumFractionDigits: 2 }) + " m";
const far = (site: Site) => ({
  x: 0,
  y: 0,
  width: site.width,
  height: site.height,
});
function frame(view: Size, site: Site, focus?: Asset) {
  const prod = site.assets.find((a) => a.id === "prod" && a.kind === "hall");
  if (focus) {
    const c = fit(focus, view);
    const scale = Math.min(c.scale, Math.max(4, view.width / 75));
    return {
      ...c,
      scale,
      y: c.y + (window.innerWidth <= 720 ? (view.height * 0.24) / scale : 0),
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
  return fit(prod ?? far(site), view);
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
  onAbort,
  onSite,
  palette,
  onPalette,
}: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Size>({ width: 0, height: 0 });
  const [current, move] = useState<Camera | "site">();
  const c =
    current === "site"
      ? fit(far(site), view)
      : (current ?? frame(view, site, focus));
  const { scale } = c;
  const [ports, showPorts] = useState(true);
  const [snap, setSnap] = useState(true);
  const [hand, setHand] = useState(false);
  const [measuring, setMeasure] = useState(false);
  const [points, mark] = useState<Point[]>([]);
  const [ghost, preview] = useState<Asset>();
  const [panel, setPanel] = useState<"plan" | "group">();
  const localPlan = useMapPlan(planKey);
  const plan = localPlan.plan;
  const activeGroup = (ghost ?? asset)?.groupId;
  const [over, setOver] = useState(false);
  const drag = useRef<Drag | null>(null);
  const touches = useRef(new Map<number, Point>());
  const anchor = useRef<Camera | null>(null);
  const original = ghost && site.assets.find((a) => a.id === ghost.id);
  const map = ghost && original ? replaceAsset(site, original, ghost) : site;
  const tinyHalls = map.assets.filter(
    (a) => a.kind === "hall" && a.width * scale < 120,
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
  const step = gridStep(scale) * scale;
  const origin = project({ x: 0, y: 0 }, c, view);
  const center = { x: view.width / 2, y: view.height / 2 };
  const line = gridStep(scale) * (view.width < 470 ? 2 : 4);
  const local = (event: { clientX: number; clientY: number }) => {
    const r = holder.current!.getBoundingClientRect();
    return { x: event.clientX - r.left, y: event.clientY - r.top };
  };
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
          typeof old === "object" ? old : c,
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
    const selected = target.closest("[data-asset]")?.getAttribute("data-asset");
    const a = site.assets.find((a) => a.id === selected);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (touches.current.size > 1) {
      drag.current = null;
      preview(undefined);
      anchor.current = c;
      return;
    }
    const pan = hand || e.button === 1;
    drag.current = {
      at,
      c,
      a,
      pan,
      resize: target.hasAttribute("data-resize"),
      moved: false,
      tool,
      measure: measuring && !tool,
    };
  }
  function motion(e: PointerEvent<SVGSVGElement>) {
    if (!touches.current.has(e.pointerId)) return;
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
    if (!d || (!d.moved && distance(d.at, at) < 4)) return;
    d.moved = true;
    const dx = (at.x - d.at.x) / d.c.scale,
      dy = (at.y - d.at.y) / d.c.scale,
      // Pointerdown precedes the field blur that commits any unfinished edit.
      a = site.assets.find((item) => item.id === d.a?.id);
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
    preview(d.pending);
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
    const d = drag.current;
    drag.current = null;
    preview(undefined);
    if (!d || cancel) return;
    const p = world(local(e), d.c, view);
    if (d.moved) {
      const currentAsset = site.assets.find((item) => item.id === d.a?.id);
      if (d.pending && currentAsset) {
        const { x, y, width, height } = d.pending;
        const geometry = d.resize ? { width, height } : { x, y };
        onChange(
          replaceAsset(site, currentAsset, { ...currentAsset, ...geometry }),
        );
        reveal(local(e));
        onPick(currentAsset.id);
      }
      return;
    }
    if (d.tool) {
      reveal(local(e));
      onPlace(d.tool, p, grid);
      return;
    }
    if (d.measure) {
      mark(points.length === 1 ? [points[0], p] : [p]);
      return;
    }
    if (d.pan) return;
    if (d.a?.kind === "hall" && tinyHalls.includes(d.a)) {
      move(fit(d.a, view));
      onPick();
      return;
    }
    if (d.a) reveal(local(e));
    onPick(d.a?.id);
  }
  const pts = points.map((p) => project(p, c, view));
  const halls = site.assets.filter((a) => a.kind === "hall");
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
    move("site");
    onPick();
  }
  function resetTool() {
    onAbort();
    mark([]);
    setMeasure(false);
    setHand(false);
  }
  return (
    <section className="sb-stage" aria-label="Werkskarte">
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
        <button
          className="sb-icon sb-toggle"
          aria-label="Bausteine einblenden"
          title="Bausteine"
          aria-pressed={palette}
          onClick={onPalette}
        >
          <PanelLeft size={18} />
        </button>
        <button
          className="sb-place"
          onClick={onSite}
          title="Werksgröße bearbeiten"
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
          title="Gruppen und Kopien"
          aria-label="Gruppen und Kopien"
          aria-pressed={!!activeGroup}
          disabled={!site.assets.length}
          onClick={() => {
            resetTool();
            setPanel("group");
          }}
        >
          <Group size={17} />
        </button>
        {planKey !== null && (
          <button
            className="sb-icon"
            title="Lokaler Grundriss"
            aria-label="Lokaler Grundriss"
            aria-pressed={!!plan}
            disabled={localPlan.loading}
            onClick={() => {
              resetTool();
              setPanel("plan");
            }}
          >
            <ImagePlus size={17} />
          </button>
        )}
        <button
          className="sb-icon"
          title="Karte verschieben"
          aria-label="Karte verschieben"
          aria-pressed={hand}
          onClick={() => {
            resetTool();
            setHand(!hand);
          }}
        >
          <Hand size={17} />
        </button>
        <button
          className="sb-icon"
          aria-label="Luftlinie messen"
          title="Luftlinie messen"
          aria-pressed={measuring && !tool}
          onClick={() => {
            resetTool();
            setMeasure(!measuring);
          }}
        >
          <Ruler size={17} />
        </button>
        <button
          className="sb-icon"
          aria-label="Am Meterraster ausrichten"
          title={snap ? "Raster 1 m" : "Raster 0,1 m"}
          aria-pressed={snap}
          onClick={() => setSnap(!snap)}
        >
          <Magnet size={17} />
        </button>
        <button
          className="sb-icon"
          aria-label="Übergabeplätze"
          title="Übergabeplätze anzeigen"
          aria-pressed={ports}
          onClick={() => showPorts(!ports)}
        >
          <Waypoints size={17} />
        </button>
      </div>
      <div
        ref={holder}
        className={"sb-surface" + (over ? " sb-over" : "")}
        data-tool={tool || measuring ? "place" : hand ? "pan" : "move"}
      >
        <svg
          width="100%"
          height="100%"
          className="sb-drawing"
          aria-label="Grundriss"
          onPointerDown={down}
          onPointerMove={motion}
          onPointerUp={(e) => up(e)}
          onPointerCancel={(e) => up(e, true)}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("application/x-werk")) {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              setOver(true);
            }
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const kind = e.dataTransfer.getData("application/x-werk") as Kind;
            if (Object.hasOwn(names, kind)) {
              resetTool();
              onPlace(kind, world(local(e), c, view), grid);
            }
          }}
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
              <circle cx={1} cy={1} r="1" fill="#c6c2b5" />
            </pattern>
            <pattern
              id="sb-floor"
              width={step}
              height={step}
              patternUnits="userSpaceOnUse"
            >
              <path
                d={"M" + step + " 0H0V" + step}
                stroke="#d7d9cc"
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
                fill="var(--sand)"
                stroke="#56756e"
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
                  underlay={!!plan?.opacity}
                  onChoose={() => onPick(a.id)}
                />
              ))}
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
                        stroke="var(--teal)"
                        strokeDasharray="5 3"
                        strokeWidth="2"
                        rx="4"
                        pointerEvents="none"
                      />
                    );
                  })}
              {!all.length && !plan && (
                <text
                  x="50%"
                  y="50%"
                  fill="var(--muted)"
                  textAnchor="middle"
                  fontSize="13"
                >
                  Ersten Baustein auswählen und platzieren
                </text>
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
                      stroke="var(--teal)"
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
        <div className="sb-view">
          <button onClick={showSite} title="Gesamtes Werk einpassen">
            <MapPinned size={15} />
            Gesamtwerk
          </button>
          {halls.length > 3 && (
            <label className="sb-hall-picker">
              <Warehouse size={15} /> Halle wählen <ChevronDown size={14} />
              <select
                aria-label="Halle einpassen"
                value=""
                onChange={(event) => {
                  const hall = halls.find((h) => h.id === event.target.value);
                  if (hall) {
                    move(fit(hall, view));
                    onPick();
                  }
                }}
              >
                <option value="" disabled>
                  Halle wählen
                </option>
                {halls.map((h) => (
                  <option value={h.id} key={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {focusHall && halls.length <= 3 && (
            <button
              onClick={() => {
                move(fit(focusHall, view));
                if (window.innerWidth <= 720) onPick();
              }}
              title={focusHall.name + " einpassen"}
            >
              <Warehouse size={15} />
              Halle
            </button>
          )}
        </div>
        {onWeek &&
          !asset &&
          !tool &&
          !measuring &&
          !hand &&
          tinyHalls.length > 0 &&
          site.height * scale + 260 < view.height && (
            <div className="sb-week-start">
              <span>Wähle eine Halle oder starte die Simulation.</span>
              <button type="button" onClick={onWeek}>
                <Play size={15} /> Werkswoche starten
              </button>
            </div>
          )}
        {(tool || measuring || ghost || hand) && (
          <div className="sb-guide" role="status">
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
                ? names[tool] + " platzieren"
                : measuring
                  ? points.length === 2
                    ? "Luftlinie " + metric(distance(points[0], points[1]))
                    : points.length
                      ? "Endpunkt wählen"
                      : "Startpunkt wählen"
                  : "Karte verschieben"}
            {!ghost && (
              <button aria-label="Werkzeug beenden" onClick={resetTool}>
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
            title="Verkleinern"
            aria-label="Verkleinern"
            onClick={() => move(zoomAt(c, view, center, 0.8))}
          >
            <Minus size={17} />
          </button>
          <button title="Gesamtwerk einpassen" onClick={showSite}>
            {Math.round((100 * c.scale) / fit(far(site), view).scale)} %
          </button>
          <button
            title="Vergrößern"
            aria-label="Vergrößern"
            onClick={() => move(zoomAt(c, view, center, 1.25))}
          >
            <Plus size={17} />
          </button>
        </div>
        <button
          className="sb-add-float"
          onClick={onPalette}
          aria-label="Baustein hinzufügen"
        >
          <Plus size={22} />
        </button>
      </div>
      <div className="sb-status">
        <span>
          <i />
          Anlieferung
        </span>
        <span>
          <i />
          Abholung
        </span>
        <span className="sb-spacer" />
        <span>Raster {snap ? "1" : "0,1"} m</span>
        <span>{site.assets.length} Objekte</span>
      </div>
    </section>
  );
}
