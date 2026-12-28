"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import {
  diagramView,
  fitDiagram,
  gesture,
  maxZoom,
  moveDiagram,
} from "./diagram-camera";
import { gridStep, project, type Camera } from "./geometry";
import type { Point } from "./model";
import "./diagram-viewport.css";

type Props = {
  x?: number;
  y?: number;
  width: number;
  height: number;
  fitKey: string;
  // A review can open on a single change. Fit still shows the whole diagram.
  initialFocus?: Point & { width: number; height: number };
  label: string;
  children: (scale: number) => ReactNode;
};

export function DiagramViewport({ fitKey, ...props }: Props) {
  return <Viewport key={fitKey} {...props} />;
}

function Viewport({
  x = 0,
  y = 0,
  width,
  height,
  initialFocus,
  label,
  children,
}: Omit<Props, "fitKey">) {
  const canvas = useRef<HTMLDivElement>(null);
  const free = useRef<{ id: number; clientX: number; clientY: number } | null>(
    null,
  );
  const pointers = useRef(new Map<number, Point>());
  const [panning, setPanning] = useState(false);
  const [view, setView] = useState({ width: 0, height: 0 });
  const [manual, setManual] = useState<Camera | null>();
  const hint = useId();
  const fit = fitDiagram({ x, y, width, height }, view);
  const defaultCamera =
    manual === undefined && initialFocus ? fitDiagram(initialFocus, view) : fit;
  const camera = manual ?? defaultCamera;
  const minZoom = Math.min(0.1, fit.scale, camera.scale);
  const origin = project({ x: 0, y: 0 }, camera, view);
  const center = { x: view.width / 2, y: view.height / 2 };
  const grid = gridStep(camera.scale) * camera.scale;

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setView(diagramView(entry.contentRect)),
    );
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);

  function local(event: { clientX: number; clientY: number }) {
    const rect = canvas.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  function move(from: Point, to: Point, factor = 1) {
    setManual((current) =>
      moveDiagram(current ?? defaultCamera, view, from, to, factor, minZoom),
    );
  }
  function zoom(factor: number) {
    move(center, center, factor);
  }
  function pan(x: number, y: number) {
    move(center, { x: center.x + x, y: center.y + y });
  }
  function reset() {
    setManual((current) => ({ ...(current ?? defaultCamera), scale: 1 }));
  }

  const wheel = useEffectEvent((event: WheelEvent) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    const unit =
      event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.height : 1;
    if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      pan(-(event.deltaX || event.deltaY) * unit, 0);
      return;
    }
    const point = local(event);
    const delta = event.deltaY * unit * (event.ctrlKey ? 0.01 : 0.002);
    move(point, point, Math.exp(-delta));
  });
  useEffect(() => {
    const el = canvas.current!;
    const handler = (event: WheelEvent) => wheel(event);
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  }, []);

  function capture(id: number, point: Point) {
    canvas.current!.setPointerCapture(id);
    pointers.current.set(id, point);
    setPanning(true);
  }
  function prepare(event: PointerEvent<HTMLDivElement>) {
    if (event.isPrimary) {
      free.current = (event.target as Element).closest("[data-diagram-free]")
        ? {
            id: event.pointerId,
            clientX: event.clientX,
            clientY: event.clientY,
          }
        : null;
      return;
    }
    if (event.pointerType !== "touch") return;
    // A second finger can land on a card, especially in a fitted overview.
    // Take over only before the first finger has started a block drag.
    if (free.current) {
      capture(free.current.id, local(free.current));
      free.current = null;
    }
    if (pointers.current.size === 1) {
      event.stopPropagation();
      capture(event.pointerId, local(event));
    }
  }
  function start(event: PointerEvent<HTMLDivElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      pointers.current.size >= 2
    )
      return;
    if (
      (event.target as Element).closest(
        'button, a, input, select, textarea, summary, [role="button"], [contenteditable], [draggable="true"], [data-diagram-interactive], [data-diagram-free]',
      )
    )
      return;
    event.currentTarget.focus({ preventScroll: true });
    capture(event.pointerId, local(event));
  }
  function drag(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    const before = gesture([...pointers.current.values()]);
    pointers.current.set(event.pointerId, local(event));
    const after = gesture([...pointers.current.values()]);
    move(before.center, after.center, after.distance / before.distance);
  }
  function end(event: PointerEvent<HTMLDivElement>) {
    if (free.current?.id === event.pointerId) free.current = null;
    if (pointers.current.delete(event.pointerId) && !pointers.current.size)
      setPanning(false);
  }
  function key(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.target !== event.currentTarget ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    const actions: Record<string, () => void> = {
      "+": () => zoom(1.25),
      "=": () => zoom(1.25),
      "-": () => zoom(0.8),
      "0": () => setManual(null),
      "1": reset,
      ArrowUp: () => pan(0, 60),
      ArrowDown: () => pan(0, -60),
      ArrowLeft: () => pan(60, 0),
      ArrowRight: () => pan(-60, 0),
    };
    if (!actions[event.key]) return;
    event.preventDefault();
    actions[event.key]();
  }

  return (
    <div className="dv-viewport">
      <div role="group" aria-label="Diagram zoom" className="dv-tools">
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out (−)"
          disabled={camera.scale <= minZoom}
          onClick={() => zoom(0.8)}
        >
          <Minus aria-hidden="true" />
        </button>
        <button
          type="button"
          className="dv-percent"
          aria-label="Reset zoom to 100%"
          title="Reset zoom to 100% (1)"
          onClick={reset}
        >
          {Math.round(camera.scale * 100) || "<1"}%
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in (+)"
          disabled={camera.scale >= maxZoom}
          onClick={() => zoom(1.25)}
        >
          <Plus aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Fit to view"
          title="Fit to view (0)"
          onClick={() => setManual(null)}
        >
          <Maximize aria-hidden="true" />
        </button>
      </div>
      <span className="sr-only" id={hint}>
        Drag the background or use arrow keys to pan. Scroll, pinch or press
        plus and minus to zoom. Press 0 to fit or 1 for 100%.
      </span>
      <div
        ref={canvas}
        className="dv-canvas"
        role="region"
        aria-label={label}
        aria-describedby={hint}
        tabIndex={0}
        data-panning={panning}
        style={{
          backgroundPosition: `${origin.x}px ${origin.y}px`,
          backgroundSize: `${grid}px ${grid}px`,
        }}
        onKeyDown={key}
        onPointerDownCapture={prepare}
        onPointerMoveCapture={(event) => {
          // Child drags can expand the bounds in any direction. Pin the camera
          // before their move handlers run without disabling fit on a click.
          const start = free.current;
          if (!start || !event.buttons || start.id !== event.pointerId) return;
          if (
            Math.hypot(
              event.clientX - start.clientX,
              event.clientY - start.clientY,
            ) < 3
          )
            return;
          free.current = null;
          setManual((current) => current ?? defaultCamera);
        }}
        onPointerDown={start}
        onPointerMove={drag}
        onPointerUpCapture={end}
        onPointerCancelCapture={end}
        onLostPointerCapture={(event) => {
          if (event.target === event.currentTarget) end(event);
        }}
        onFocusCapture={(event) => {
          const target = event.target;
          if (
            target === event.currentTarget ||
            !target.matches(":focus-visible")
          )
            return;
          const box = target.getBoundingClientRect();
          const rect = event.currentTarget.getBoundingClientRect();
          const reveal = (offset: number, size: number, span: number) =>
            offset < 8 ? 8 - offset : Math.min(0, span - offset - size - 8);
          const x = reveal(box.left - rect.left, box.width, view.width);
          const y = reveal(box.top - rect.top, box.height, view.height);
          if (x || y) pan(x, y);
        }}
      >
        {view.width > 0 && (
          <div
            data-diagram-world=""
            className="dv-world"
            style={{
              width,
              height,
              transform: `translate(${origin.x}px, ${origin.y}px) scale(${camera.scale})`,
            }}
          >
            {children(camera.scale)}
          </div>
        )}
      </div>
    </div>
  );
}
