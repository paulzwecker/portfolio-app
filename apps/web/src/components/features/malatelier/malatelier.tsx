"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent,
} from "react";
import Link from "next/link";
import {
  Camera,
  FlipHorizontal,
  Grid2X2,
  LockKeyhole,
  Maximize,
  Palette,
  RotateCcw,
  Upload,
  UnlockKeyhole,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeSelector } from "@/components/app/theme-selector";
import {
  detectCanvas,
  framePoint,
  initialQuad,
  perspectiveMatrix,
  stagePoint,
  validQuad,
  videoRect,
  type Quad,
} from "./perspective";

const motifs = [
  ["Feurige Chilis", "Gemüse", "chilis", "Rot auf Rosa"],
  ["Sonnige Zitronen", "Obst", "zitronen", "Gelb auf Kobaltblau"],
  ["Avocado", "Obst", "avocado", "Grün auf Lavendel"],
  ["Birne & Apfel", "Obst", "birne", "Warme Pastelltöne"],
  ["Kirschtomaten", "Gemüse", "tomaten", "Rot auf Creme"],
  ["Aubergine", "Gemüse", "aubergine", "Violett auf Petrol"],
] as const;
const motifUrl = (file: string) => "/malatelier/" + file + ".webp";
type Mode = "Kamera" | "Glasspiegelung" | "Vorlage";
const initial = { zoom: 100, rotation: 0, x: 0, y: 0, mirror: false };

export function Malatelier() {
  const [mode, setMode] = useState<Mode>("Kamera");
  const [source, setSource] = useState(motifUrl("chilis"));
  const [selected, setSelected] = useState<string | null>("chilis");
  const [name, setName] = useState("Feurige Chilis");
  const [filter, setFilter] = useState("Alle");
  const [transform, setTransform] = useState(initial);
  const [opacity, setOpacity] = useState(55);
  const [locked, setLocked] = useState(false);
  const [grid, setGrid] = useState(false);
  const [outline, setOutline] = useState(false);
  const [drawing, setDrawing] = useState<HTMLImageElement | null>(null);
  const [edgeImage, setEdgeImage] = useState<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState("");
  const [camera, setCamera] = useState(false);
  const [pending, setPending] = useState(false);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [expanded, setExpanded] = useState(false);
  const [dimensions, setDimensions] = useState({ w: 0, h: 0 });
  const [videoSize, setVideoSize] = useState({ w: 0, h: 0 });
  const [perspective, setPerspective] = useState(false);
  const [tracking, setTracking] = useState(true);
  const [corners, setCorners] = useState<Quad | null>(null);
  const [detected, setDetected] = useState(false);
  const [planeRatio, setPlaneRatio] = useState("motif");
  const videoBox = videoRect(
    dimensions.w || 1,
    dimensions.h || 1,
    videoSize.w || 1,
    videoSize.h || 1,
  );
  const activeQuad = camera && perspective ? corners : null;
  const screenQuad = activeQuad?.map((p) => stagePoint(p, videoBox)) as
    Quad | undefined;
  const warp = screenQuad ? perspectiveMatrix(screenQuad) : undefined;
  const warpStyle = warp
    ? { width: 100, height: 100, transformOrigin: "0 0", transform: warp }
    : undefined;
  const cornerDrag = useRef<number | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const objectUrl = useRef<string | null>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    sx: number;
    sy: number;
  } | null>(null);

  function stopCamera() {
    generation.current++;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setCamera(false);
    setPending(false);
    setCorners(null);
    setDetected(false);
  }
  useEffect(() => {
    const stop = () => {
      generation.current++;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
    const onHide = () => {
      stop();
      setCamera(false);
      setPending(false);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      stop();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, []);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const update = () =>
      setDimensions({ w: el.clientWidth, h: el.clientHeight });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    update();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let cancelled = false;
    const image = new window.Image();
    image.onload = () => {
      if (!cancelled) {
        setDrawing(image);
        setEdgeImage(null);
      }
    };
    image.onerror = () => {
      if (!cancelled)
        setStatus(
          "Das Bild konnte nicht geöffnet werden. Bitte wähle JPG, PNG oder WebP.",
        );
    };
    image.src = source;
    return () => {
      cancelled = true;
    };
  }, [source]);
  useEffect(() => {
    if (!outline || !drawing || edgeImage) return;
    const c = document.createElement("canvas");
    const scale = Math.min(
      1,
      1000 / Math.max(drawing.naturalWidth, drawing.naturalHeight),
    );
    c.width = Math.max(1, Math.round(drawing.naturalWidth * scale));
    c.height = Math.max(1, Math.round(drawing.naturalHeight * scale));
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(drawing, 0, 0, c.width, c.height);
    const pixels = ctx.getImageData(0, 0, c.width, c.height);
    const gray = new Float32Array(c.width * c.height);
    for (let i = 0; i < gray.length; i++)
      gray[i] =
        0.299 * pixels.data[4 * i] +
        0.587 * pixels.data[4 * i + 1] +
        0.114 * pixels.data[4 * i + 2];
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++) {
        const i = y * c.width + x;
        const d =
          x > 0 && x < c.width - 1 && y > 0 && y < c.height - 1
            ? Math.hypot(
                gray[i + 1] - gray[i - 1],
                gray[i + c.width] - gray[i - c.width],
              )
            : 0;
        const v = 255 - Math.min(255, Math.max(0, (d - 12) * 4));
        pixels.data.set([v, v, v, 255], 4 * i);
      }
    ctx.putImageData(pixels, 0, 0);
    const frame = requestAnimationFrame(() => setEdgeImage(c));
    return () => cancelAnimationFrame(frame);
  }, [outline, drawing, edgeImage]);
  useEffect(() => {
    if (!camera || !perspective || !tracking || locked) return;
    const frame = document.createElement("canvas");
    const ctx = frame.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    let misses = 0;
    const tick = () => {
      const v = video.current;
      if (!v || v.readyState < 2 || !v.videoWidth) return;
      const scale = Math.min(1, 240 / Math.max(v.videoWidth, v.videoHeight));
      frame.width = Math.max(16, Math.round(v.videoWidth * scale));
      frame.height = Math.max(16, Math.round(v.videoHeight * scale));
      ctx.drawImage(v, 0, 0, frame.width, frame.height);
      const q = detectCanvas(
        ctx.getImageData(0, 0, frame.width, frame.height).data,
        frame.width,
        frame.height,
      );
      if (!q) {
        if (++misses >= 3) setDetected(false);
        return;
      }
      misses = 0;
      setDetected(true);
      setCorners((previous) => {
        if (!previous) return q;
        // Smooth small changes while allowing deliberate camera movement.
        const delta = Math.max(
          ...q.map((p, i) =>
            Math.hypot(p.x - previous[i].x, p.y - previous[i].y),
          ),
        );
        if (delta < 0.003) return previous;
        if (delta > 0.12) return q;
        return q.map((p, i) => ({
          x: 0.45 * p.x + 0.55 * previous[i].x,
          y: 0.45 * p.y + 0.55 * previous[i].y,
        })) as Quad;
      });
    };
    const id = window.setInterval(tick, 180);
    return () => window.clearInterval(id);
  }, [camera, perspective, tracking, locked]);
  useEffect(() => {
    const c = canvas.current;
    const img = outline ? (edgeImage ?? drawing) : drawing;
    if (!c || !dimensions.w || !dimensions.h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ratio =
      planeRatio === "motif"
        ? img
          ? img instanceof HTMLImageElement
            ? img.naturalWidth / img.naturalHeight
            : img.width / img.height
          : 1
        : Number(planeRatio);
    c.width = activeQuad ? 1000 : Math.round(dimensions.w * dpr);
    c.height = activeQuad
      ? Math.max(1, Math.round(1000 / ratio))
      : Math.round(dimensions.h * dpr);
    const ctx = c.getContext("2d");
    if (!ctx || !img) return;
    const w = c.width,
      h = c.height;
    const iw = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
    const ih = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
    let aw = w,
      ah = h;
    if (!activeQuad && camera && videoSize.w && videoSize.h) {
      const aspect = videoSize.w / videoSize.h;
      if (w / h > aspect) aw = h * aspect;
      else ah = w / aspect;
    }
    const scale = (Math.min(aw / iw, ah / ih) * transform.zoom) / 100;
    ctx.translate(w * (0.5 + transform.x), h * (0.5 + transform.y));
    ctx.rotate((transform.rotation * Math.PI) / 180);
    ctx.scale(transform.mirror ? -1 : 1, 1);
    ctx.globalAlpha = camera ? opacity / 100 : 1;
    ctx.drawImage(
      img,
      (-iw * scale) / 2,
      (-ih * scale) / 2,
      iw * scale,
      ih * scale,
    );
  }, [
    drawing,
    edgeImage,
    outline,
    dimensions,
    videoSize,
    activeQuad,
    planeRatio,
    camera,
    opacity,
    transform,
  ]);
  useEffect(() => {
    if (!camera && !locked && !expanded) return;
    let active = true;
    let sentinel: WakeLockSentinel | undefined;
    const request = async () => {
      try {
        if (
          navigator.wakeLock &&
          document.visibilityState === "visible" &&
          !sentinel
        ) {
          const s = await navigator.wakeLock.request("screen");
          if (!active) await s.release();
          else {
            sentinel = s;
            s.addEventListener("release", () => {
              sentinel = undefined;
            });
          }
        }
      } catch {
        /* Optional on supported browsers. */
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", request);
      void sentinel?.release();
    };
  }, [camera, locked, expanded]);

  async function startCamera(direction = facing) {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus(
        "Kamera nicht verfügbar. Öffne Malatelier direkt in einem HTTPS-Browser.",
      );
      return;
    }
    const id = ++generation.current;
    setPending(true);
    setStatus("Kamerazugriff wird angefragt …");
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: direction } },
        audio: false,
      });
      if (id !== generation.current) {
        next.getTracks().forEach((t) => t.stop());
        return;
      }
      if (!video.current) {
        next.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = next;
      video.current.srcObject = next;
      await video.current.play();
      if (id === generation.current) {
        setCamera(true);
        setStatus("");
      }
    } catch (error) {
      if (id === generation.current) {
        stopCamera();
        setStatus(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "Kamera nicht freigegeben. Bitte erlaube den Zugriff im Browser."
            : "Die Kamera konnte nicht geöffnet werden.",
        );
      }
    } finally {
      if (id === generation.current) setPending(false);
    }
  }
  function changeMode(value: Mode) {
    if (value !== mode) {
      stopCamera();
      setMode(value);
      setStatus("");
    }
  }
  function choose(url: string, title: string, id: string | null) {
    setSource(url);
    setName(title);
    setSelected(id);
    setLocked(false);
    setTransform(initial);
    setStatus("");
    if (window.innerWidth < 900)
      stage.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setStatus("Bitte wähle eine Bilddatei.");
      return;
    }
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    const url = URL.createObjectURL(file);
    objectUrl.current = url;
    choose(url, file.name, null);
  }
  function down(event: PointerEvent<HTMLDivElement>) {
    if (locked || (event.target as HTMLElement).closest("button")) return;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      sx: transform.x,
      sy: transform.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (cornerDrag.current !== null && activeQuad && !locked) {
      const bounds = event.currentTarget.getBoundingClientRect();
      const p = framePoint(
        { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
        videoBox,
      );
      const next = activeQuad.slice() as Quad;
      next[cornerDrag.current] = p;
      if (validQuad(next)) setCorners(next);
      return;
    }
    const d = drag.current;
    if (!d || d.id !== event.pointerId || locked) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTransform((t) => ({
      ...t,
      x: d.sx + (event.clientX - d.x) / rect.width,
      y: d.sy + (event.clientY - d.y) / rect.height,
    }));
  }
  const action = (
    label: string,
    active: boolean,
    onClick: () => void,
    Icon: typeof Camera,
    disabled = false,
  ) => (
    <Button
      type="button"
      variant={active ? "default" : "outline"}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon size={16} />
      {label}
    </Button>
  );
  return (
    <div className="ma">
      <header className="ma-header">
        <Link href="/" className="ma-brand">
          <Palette />{" "}
          <span>
            Malatelier<small>Personal Universe</small>
          </span>
        </Link>
        <div>
          <ThemeSelector />
          <Button variant="outline" onClick={() => help.current?.showModal()}>
            So geht’s
          </Button>
        </div>
      </header>
      <main className="ma-main">
        <div className="ma-intro">
          <h1>Dein Motiv. Dein Kunstwerk.</h1>
          <p>
            Vorlage auswählen, ausrichten und auf deine Leinwand übertragen.
          </p>
        </div>
        <div className="ma-layout">
          <section className="ma-panel" aria-label="Zeichenfläche">
            <div className="ma-top">
              <h2>Zeichenfläche</h2>
              <div className="ma-switch">
                {(["Kamera", "Glasspiegelung", "Vorlage"] as const).map((m) => (
                  <button
                    key={m}
                    aria-pressed={mode === m}
                    onClick={() => changeMode(m)}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div
              ref={stage}
              className={
                "ma-stage" +
                (expanded ? " ma-expanded" : "") +
                (locked ? " ma-locked" : "")
              }
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={() => {
                drag.current = null;
                cornerDrag.current = null;
              }}
              onPointerCancel={() => {
                drag.current = null;
                cornerDrag.current = null;
              }}
              onLostPointerCapture={() => {
                drag.current = null;
                cornerDrag.current = null;
              }}
            >
              <video
                ref={video}
                playsInline
                muted
                onLoadedMetadata={() => {
                  const v = video.current;
                  if (v) setVideoSize({ w: v.videoWidth, h: v.videoHeight });
                }}
                style={{ visibility: camera ? "visible" : "hidden" }}
              />
              <canvas
                ref={canvas}
                aria-label={name}
                style={
                  camera && perspective && !activeQuad
                    ? { opacity: 0 }
                    : warpStyle
                }
              />
              {grid && <div className="ma-grid" style={warpStyle} />}
              {camera && perspective && screenQuad && !locked && (
                <div className="ma-corner-layer">
                  {screenQuad.map((pt, i) => (
                    <button
                      type="button"
                      key={i}
                      className="ma-corner"
                      style={{ left: pt.x, top: pt.y }}
                      aria-label={
                        [
                          "Leinwandecke oben links",
                          "Leinwandecke oben rechts",
                          "Leinwandecke unten rechts",
                          "Leinwandecke unten links",
                        ][i]
                      }
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setTracking(false);
                        cornerDrag.current = i;
                        stage.current?.setPointerCapture(e.pointerId);
                      }}
                      onKeyDown={(e) => {
                        const deltas: Record<string, [number, number]> = {
                          ArrowLeft: [-0.008, 0],
                          ArrowRight: [0.008, 0],
                          ArrowUp: [0, -0.008],
                          ArrowDown: [0, 0.008],
                        };
                        const d = deltas[e.key];
                        if (!d || !activeQuad) return;
                        e.preventDefault();
                        setTracking(false);
                        const q = activeQuad.slice() as Quad;
                        q[i] = {
                          x: Math.min(1, Math.max(0, q[i].x + d[0])),
                          y: Math.min(1, Math.max(0, q[i].y + d[1])),
                        };
                        if (validQuad(q)) setCorners(q);
                      }}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
              )}
              <div className="ma-stage-buttons">
                <button
                  onClick={() => setLocked((v) => !v)}
                  aria-pressed={locked}
                >
                  {locked ? (
                    <LockKeyhole size={16} />
                  ) : (
                    <UnlockKeyhole size={16} />
                  )}{" "}
                  {locked ? "Fixiert" : "Fixieren"}
                </button>
                <button
                  onClick={() => setExpanded((v) => !v)}
                  aria-pressed={expanded}
                >
                  <Maximize size={16} />
                  {expanded ? "Schließen" : "Vollbild"}
                </button>
              </div>
              <span className="ma-stage-label">
                {camera
                  ? "Live-Kamera"
                  : mode === "Kamera"
                    ? "Kamera aus · Vorschau"
                    : mode}{" "}
                · {name}
              </span>
            </div>
            <div className="ma-controls">
              {mode === "Kamera" && (
                <div className="ma-actions">
                  <Button
                    disabled={pending}
                    onClick={() => (camera ? stopCamera() : void startCamera())}
                  >
                    <Camera size={17} />
                    {pending
                      ? "Kamera verbindet …"
                      : camera
                        ? "Kamera stoppen"
                        : "Kamera starten"}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      const next =
                        facing === "environment" ? "user" : "environment";
                      setFacing(next);
                      if (camera) {
                        stopCamera();
                        void startCamera(next);
                      } else
                        setStatus(
                          next === "user"
                            ? "Frontkamera ausgewählt."
                            : "Rückkamera ausgewählt.",
                        );
                    }}
                  >
                    Kamera wechseln
                  </Button>
                </div>
              )}
              {mode === "Kamera" && (
                <div className="ma-perspective">
                  <label className="ma-perspective-toggle">
                    <input
                      type="checkbox"
                      checked={perspective}
                      onChange={(e) => {
                        setPerspective(e.target.checked);
                        setTracking(true);
                        setCorners(null);
                        setDetected(false);
                      }}
                    />
                    <strong>Leinwand perspektivisch erfassen</strong>
                  </label>
                  {perspective && (
                    <>
                      <p role="status" className="ma-note">
                        {!camera
                          ? "Starte die Kamera, um die Leinwand zu erkennen."
                          : locked
                            ? "Ausrichtung fixiert."
                            : !tracking
                              ? "Manuelle Ausrichtung · Ziehe die vier Ecken."
                              : detected
                                ? "Leinwand erkannt · Live-Verfolgung aktiv."
                                : corners
                                  ? "Leinwand nicht sicher erkannt · Letzte Position bleibt erhalten."
                                  : "Suche eine helle Leinwand mit sichtbaren vier Ecken …"}
                      </p>
                      <div className="ma-actions">
                        <Button
                          disabled={!camera || locked}
                          variant={tracking ? "default" : "outline"}
                          onClick={() => {
                            setTracking(true);
                            setDetected(false);
                          }}
                        >
                          Automatisch erkennen
                        </Button>
                        <Button
                          disabled={!camera || locked}
                          variant={tracking ? "outline" : "default"}
                          onClick={() => {
                            setTracking(false);
                            setCorners(corners ?? initialQuad);
                          }}
                        >
                          Ecken manuell setzen
                        </Button>
                      </div>
                      <label className="ma-ratio">
                        Leinwandformat
                        <select
                          value={planeRatio}
                          disabled={locked}
                          onChange={(e) => setPlaneRatio(e.target.value)}
                        >
                          <option value="motif">Wie Motiv</option>
                          <option value="1">Quadratisch (1:1)</option>
                          <option value="1.3333333333">Querformat (4:3)</option>
                          <option value="0.75">Hochformat (3:4)</option>
                          <option value="1.5">Querformat (3:2)</option>
                          <option value="0.6666666667">Hochformat (2:3)</option>
                        </select>
                      </label>
                    </>
                  )}
                </div>
              )}
              <p className="ma-note">
                {mode === "Kamera"
                  ? "Stelle dein Handy stabil über die Leinwand und zeichne mit Blick auf das Display."
                  : mode === "Glasspiegelung"
                    ? "Richte das Display an der Glasscheibe aus; nutze Spiegeln und Vollbild."
                    : "Eine Farbreferenz ohne Kamera."}
              </p>
              {status && (
                <p role="status" className="ma-status">
                  {status}
                </p>
              )}
              {mode === "Kamera" && (
                <label className="ma-range">
                  Deckkraft
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={opacity}
                    onChange={(e) => setOpacity(+e.target.value)}
                  />
                  <output>{opacity} %</output>
                </label>
              )}
              <label className="ma-range">
                Größe
                <input
                  disabled={locked}
                  type="range"
                  min="20"
                  max="350"
                  value={transform.zoom}
                  onChange={(e) =>
                    setTransform((t) => ({ ...t, zoom: +e.target.value }))
                  }
                />
                <output>{transform.zoom} %</output>
              </label>
              <label className="ma-range">
                Drehung
                <input
                  disabled={locked}
                  type="range"
                  min="-180"
                  max="180"
                  value={transform.rotation}
                  onChange={(e) =>
                    setTransform((t) => ({ ...t, rotation: +e.target.value }))
                  }
                />
                <output>{transform.rotation}°</output>
              </label>
              <div className="ma-actions">
                {action(
                  "Spiegeln",
                  transform.mirror,
                  () => setTransform((t) => ({ ...t, mirror: !t.mirror })),
                  FlipHorizontal,
                  locked,
                )}
                {action(
                  "Konturen",
                  outline,
                  () => setOutline((v) => !v),
                  Palette,
                )}
                {action("Raster", grid, () => setGrid((v) => !v), Grid2X2)}
                <Button
                  variant="outline"
                  disabled={locked}
                  onClick={() => setTransform(initial)}
                >
                  <RotateCcw size={16} />
                  Zurücksetzen
                </Button>
              </div>
            </div>
          </section>
          <aside className="ma-panel ma-gallery">
            <h2>Motivgalerie</h2>
            <p>Sechs originale Acryl-Stillleben zum Nachmalen.</p>
            <button
              className="ma-upload"
              onClick={() => input.current?.click()}
            >
              <Upload />
              <span>
                <strong>Eigenes Bild öffnen</strong>
                <small>Foto oder Zeichnung vom Gerät</small>
              </span>
            </button>
            <input
              ref={input}
              hidden
              type="file"
              accept="image/*"
              onChange={upload}
            />
            <div className="ma-filters">
              {["Alle", "Obst", "Gemüse"].map((f) => (
                <Button
                  variant={filter === f ? "default" : "outline"}
                  key={f}
                  onClick={() => setFilter(f)}
                  aria-pressed={filter === f}
                >
                  {f}
                </Button>
              ))}
            </div>
            <div className="ma-cards">
              {motifs
                .filter((m) => filter === "Alle" || m[1] === filter)
                .map(([title, , file, subtitle]) => (
                  <button
                    key={file}
                    aria-pressed={selected === file}
                    onClick={() => choose(motifUrl(file), title, file)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={motifUrl(file)} alt="" />
                    <span>
                      <strong>{title}</strong>
                      <small>{subtitle}</small>
                    </span>
                  </button>
                ))}
            </div>
            <div className="ma-tip">
              <strong>Ein Tipp fürs Malen</strong>
              <p>
                Erst die großen Konturen übertragen, dann Farbflächen anlegen
                und zum Schluss Licht und Schatten setzen.
              </p>
            </div>
          </aside>
        </div>
        <footer>
          Keine Werbung · Keine Bild-Uploads · Deine Fotos bleiben auf deinem
          Gerät
        </footer>
      </main>
      <dialog ref={help} className="ma-help">
        <h2>Vom Bild zur Leinwand</h2>
        <p>
          <strong>Kamera:</strong> Positioniere dein Handy stabil über der
          Leinwand, etwa auf einem Halter oder Glas mit überstehendem
          Kameraobjektiv. Erlaube den Kamerazugriff und passe Deckkraft und
          Größe an. Zeichne mit Blick auf das Display. Bei schräger Kamera
          aktiviere die perspektivische Leinwanderkennung. Alle vier Ecken
          sollten sichtbar sein; korrigiere sie bei Bedarf manuell und fixiere
          sie anschließend.
        </p>
        <p>
          <strong>Glasspiegelung:</strong> Richte eine transparente Scheibe so
          aus, dass du die Reflexion des Displays über deiner Malfläche siehst.
          Aktiviere bei Bedarf Spiegeln. Dies ist keine echte Lichtprojektion.
        </p>
        <p>
          <strong>Vorlage:</strong> Farbreferenz ohne Kamera. Verschiebe das
          Motiv mit einem Finger, passe die Größe an und fixiere es.
        </p>
        <Button onClick={() => help.current?.close()}>Los geht’s</Button>
      </dialog>
    </div>
  );
}
