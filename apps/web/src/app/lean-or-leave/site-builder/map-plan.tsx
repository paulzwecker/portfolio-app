import { useState, useEffect } from "react";
import { Ruler } from "lucide-react";
import { MapPanel } from "./map-panel";
import type { Point, Site } from "./model";
import { calibratedWidth } from "./geometry";

type Plan = {
  image: string;
  ratio: number;
  width: number;
  x: number;
  y: number;
  opacity: number;
};

// Keep rasters outside Site, the undo history, exports and every API payload.
// IndexedDB gives each work its own local plan without using the project quota.
async function localPlan(
  key: string,
  write?: Plan | null,
): Promise<Plan | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("lean-or-leave.plans.v1", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("plans");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<Plan | undefined>((resolve, reject) => {
      const tx = db.transaction(
        "plans",
        write === undefined ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("plans");
      const read = write === undefined ? store.get(key) : undefined;
      if (write === null) store.delete(key);
      else if (write) store.put(write, key);
      tx.oncomplete = () => resolve(read?.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function validPlan(p: Plan) {
  return (
    typeof p.image === "string" &&
    /^data:image\/(webp|png);base64,/.test(p.image) &&
    [p.x, p.y, p.width, p.ratio, p.opacity].every(Number.isFinite) &&
    p.width >= 0.1 &&
    p.width <= 100000 &&
    p.ratio > 0 &&
    p.opacity >= 0 &&
    p.opacity <= 100
  );
}

export function useMapPlan(key: string | null) {
  const [plan, setPlan] = useState<Plan>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (key === null) return;
    let active = true;
    localPlan(key)
      .then((value) => {
        if (!active) return;
        if (value && !validPlan(value)) throw new Error();
        setPlan(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [key]);
  async function save(next: Plan | null) {
    if (key === null) return;
    await localPlan(key, next);
    setPlan(next ?? undefined);
    setFailed(false);
  }
  return { plan: key === null ? undefined : plan, save, loading, failed };
}

async function raster(file: File) {
  if (file.size > 12 * 1024 * 1024) throw new Error();
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const tag = String.fromCharCode(...head);
  const valid =
    (file.type === "image/png" && tag.startsWith("\x89PNG\r\n\x1a\n")) ||
    (file.type === "image/jpeg" && tag.startsWith("\xff\xd8\xff")) ||
    (file.type === "image/webp" &&
      tag.startsWith("RIFF") &&
      tag.endsWith("WEBP"));
  if (!valid) throw new Error();
  const bitmap = await createImageBitmap(file);
  try {
    const factor = Math.min(1, 4096 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * factor));
    canvas.height = Math.max(1, Math.round(bitmap.height * factor));
    canvas
      .getContext("2d")!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return {
      image: canvas.toDataURL("image/webp", 0.92),
      ratio: bitmap.height / bitmap.width,
    };
  } finally {
    bitmap.close();
  }
}

function fitPlan(site: Site, ratio: number) {
  const w = Math.min(site.width, site.height / ratio);
  const metric = (n: number) => String(Math.round(n * 100) / 100);
  return {
    width: metric(w),
    x: metric((site.width - w) / 2),
    y: metric((site.height - w * ratio) / 2),
  };
}

export function PlanLayer({ plan }: { plan: Plan }) {
  return (
    <image
      x={plan.x}
      y={plan.y}
      width={plan.width}
      height={plan.width * plan.ratio}
      opacity={plan.opacity / 100}
      href={plan.image}
      pointerEvents="none"
    />
  );
}

function Calibrate({
  image,
  ratio,
  apply,
  cancel,
}: {
  image: string;
  ratio: number;
  apply: (width: number) => void;
  cancel: () => void;
}) {
  const [points, mark] = useState<Point[]>([]);
  const [length, setLength] = useState("");
  const [start, end] = points;
  const width =
    end && calibratedWidth(start, end, Number(length.trim().replace(",", ".")));
  return (
    <>
      <p className="sb-map-instruction" aria-live="polite">
        {!start
          ? "Select the start of a known distance, such as a wall."
          : !end
            ? "Select the other end of the line."
            : "Enter its real length, or select a new starting point."}
      </p>
      <svg
        className="sb-map-preview sb-map-calibrate"
        aria-label="Select two points on the floor plan"
        viewBox={"0 0 1 " + ratio}
        onClick={(event) => {
          const matrix = event.currentTarget.getScreenCTM();
          if (!matrix) return;
          const { x, y } = new DOMPoint(
            event.clientX,
            event.clientY,
          ).matrixTransform(matrix.inverse());
          if (x < 0 || x > 1 || y < 0 || y > ratio) return;
          mark(start && !end ? [start, { x, y }] : [{ x, y }]);
        }}
      >
        <image
          href={image}
          width={1}
          height={ratio}
          preserveAspectRatio="none"
        />
        {end && (
          <line
            x1={start.x}
            y1={start.y}
            x2={end.x}
            y2={end.y}
            stroke="var(--orange)"
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {points.map(({ x, y }, index) => (
          <circle
            key={index}
            cx={x}
            cy={y}
            r={Math.max(1, ratio) * 0.02}
            fill="var(--orange)"
            stroke="white"
            vectorEffect="non-scaling-stroke"
            strokeWidth="2"
          />
        ))}
      </svg>
      <div className="sb-map-dimensions">
        <label>
          Known distance (m)
          <input
            value={length}
            inputMode="decimal"
            onChange={(e) => setLength(e.target.value)}
          />
        </label>
        <small aria-live="polite">
          {width
            ? "Image width " + width + " m"
            : end && length
              ? "Check the length and use two distinct points."
              : ""}
        </small>
      </div>
      <footer>
        <button onClick={cancel}>Cancel</button>
        <button disabled={!width} onClick={() => width && apply(width)}>
          Apply scale
        </button>
      </footer>
    </>
  );
}

export function PlanPanel({
  site,
  local,
  onClose,
}: {
  site: Site;
  local: ReturnType<typeof useMapPlan>;
  onClose: () => void;
}) {
  const { plan, failed, save } = local;
  const [image, setImage] = useState(plan?.image);
  const [ratio, setRatio] = useState(plan?.ratio ?? 1);
  const [fields, setFields] = useState({
    width: String(plan?.width ?? 0),
    x: String(plan?.x ?? 0),
    y: String(plan?.y ?? 0),
  });
  const [opacity, setOpacity] = useState(plan?.opacity ?? 45);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  async function load(file: File) {
    setError("");
    setBusy(true);
    try {
      const next = await raster(file);
      setImage(next.image);
      setRatio(next.ratio);
      setFields(fitPlan(site, next.ratio));
    } catch {
      setError("Choose a valid PNG, JPEG or WebP file up to 12 MB.");
    } finally {
      setBusy(false);
    }
  }
  async function apply(value: Plan | null) {
    setBusy(true);
    try {
      await save(value);
      onClose();
    } catch {
      setError(
        "Local storage unavailable. Check your browser settings and free space.",
      );
      setBusy(false);
    }
  }
  const parse = (s: string) => (s.trim() ? Number(s.replace(",", ".")) : NaN);
  const x = parse(fields.x),
    y = parse(fields.y),
    width = parse(fields.width);
  const draft = { image: image ?? "", x, y, width, opacity, ratio };
  const valid =
    validPlan(draft) &&
    x < site.width &&
    y < site.height &&
    x + width > 0 &&
    y + width * ratio > 0;
  if (calibrating && image) {
    return (
      <MapPanel title="Scale by distance" onClose={() => setCalibrating(false)}>
        <Calibrate
          image={image}
          ratio={ratio}
          apply={(width) => {
            setFields({ ...fields, width: String(width) });
            setCalibrating(false);
          }}
          cancel={() => setCalibrating(false)}
        />
      </MapPanel>
    );
  }
  return (
    <MapPanel title="Local floor plan" onClose={onClose}>
      <p>
        Use an approved, anonymised image. It stays in this browser after
        sign-out and is excluded from uploads and exports.
      </p>
      {failed && <p role="alert">Could not load the local floor plan.</p>}
      <label className="sb-map-file">
        <span>{image ? "Replace image" : "Choose image"}</span>
        <small>PNG, JPEG or WebP · up to 12 MB</small>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="Choose floor plan"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void load(file);
            e.target.value = "";
          }}
        />
      </label>
      {image && (
        <>
          <svg
            className="sb-map-preview"
            viewBox={"0 0 " + site.width + " " + site.height}
            aria-label="Site preview"
          >
            {valid && <PlanLayer plan={draft} />}
            {site.assets.map((a) => (
              <rect
                key={a.id}
                x={a.x}
                y={a.y}
                width={a.width}
                height={a.height}
                stroke="var(--route)"
                fill={a.kind === "hall" ? "none" : "var(--route)"}
                fillOpacity=".15"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          <div className="sb-map-count">
            <button disabled={busy} onClick={() => setCalibrating(true)}>
              <Ruler size={16} aria-hidden /> Scale by distance
            </button>
            <button onClick={() => setFields(fitPlan(site, ratio))}>
              Fit to site
            </button>
          </div>
          <p>
            Check the image width or measure a known distance. X and Y start at
            the top left of the site.
          </p>
          <div className="sb-map-dimensions">
            {(["width", "x", "y"] as const).map((f) => (
              <label key={f}>
                {f === "width" ? "Image width" : f.toUpperCase()} (m)
                <input
                  inputMode="decimal"
                  value={fields[f]}
                  onChange={(e) =>
                    setFields({ ...fields, [f]: e.target.value })
                  }
                />
              </label>
            ))}
          </div>
          <div className="sb-map-count">
            <small>
              {valid &&
                "Height " +
                  (width * ratio).toLocaleString("en-GB", {
                    maximumFractionDigits: 2,
                  }) +
                  " m"}
            </small>
            {valid &&
              (x < 0 ||
                y < 0 ||
                x + width > site.width + 0.01 ||
                y + width * ratio > site.height + 0.01) && (
                <small>Part of the image is outside the site.</small>
              )}
          </div>
          <label className="sb-map-opacity">
            Opacity {opacity} %
            <input
              type="range"
              min={0}
              max={100}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
            />
          </label>
          {!valid && (
            <p role="alert">
              Check the width and position. The image must overlap the site.
            </p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        {(plan || failed) && (
          <button disabled={busy} onClick={() => apply(null)}>
            Remove image
          </button>
        )}
        <button disabled={!valid || busy} onClick={() => apply(draft)}>
          Save locally
        </button>
      </footer>
    </MapPanel>
  );
}
