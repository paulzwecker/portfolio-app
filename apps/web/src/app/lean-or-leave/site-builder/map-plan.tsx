import { useState, useEffect } from "react";
import { MapPanel } from "./map-panel";
import type { Site } from "./model";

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
  return (
    <MapPanel title="Local floor plan" onClose={onClose}>
      <p>
        Use only approved, anonymised plans. The image stays in this browser
        even after you sign out. It is never uploaded or shared.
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
          <p>
            Position is relative to the upper left corner of the site. Height
            scales with image width.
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
            <button onClick={() => setFields(fitPlan(site, ratio))}>
              Fit to site
            </button>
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
