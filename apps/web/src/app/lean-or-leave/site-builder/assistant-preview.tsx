import { createContext, useContext, useLayoutEffect, useRef } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import type { ReviewChange } from "./assistant-types";
import type { ModelTarget } from "./assistant-model";
import type { Asset } from "./model";
import { project, type Camera, type Size } from "./geometry";
import "./assistant-preview.css";

type Mark = { target: ModelTarget; review: ReviewChange; previewAsset?: Asset };
// Only the mounted, visible editor reports its current path. React Activity
// tears down layout effects when the user leaves that editor.
export const AssistantLocation = createContext<
  ((path: string) => void) | undefined
>(undefined);
export function useAssistantLocation(path: string) {
  const report = useContext(AssistantLocation);
  useLayoutEffect(() => {
    report?.(path);
    return () => report?.("");
  }, [report, path]);
}

export const PreviewContext = createContext<{
  marks: Mark[];
  active?: { id: string };
  reveal: (id: string) => void;
}>({ marks: [], reveal: () => {} });
export function useAssetMark(id: string) {
  const { marks, active } = useContext(PreviewContext);
  const items = marks.filter((m) => m.target.assetId === id);
  const mark = items.find((m) => m.review.id === active?.id) ?? items[0];
  return (
    mark && {
      tone: tone(mark.review),
      label: items
        .map((m) => m.review.label + " → " + m.review.after)
        .join(", "),
    }
  );
}
function tone(c: ReviewChange) {
  if (c.conflict) return "remove";
  return c.assumption ? "assumption" : c.kind;
}
export function useRowMarks(field: "operator" | "material") {
  const { marks } = useContext(PreviewContext);
  const rows = new Map<string, { tone: string; label: string }>();
  for (const { target, review } of marks) {
    const id = field === "operator" ? target.personId : target.materialId;
    if (id && !target.create)
      rows.set(id, {
        tone: tone(review),
        label: review.label + " → " + review.after,
      });
  }
  return rows;
}

// Show the proposal even when a filtered table hides an existing record, or
// when adding a new object for which there is no editable row yet.
export function ObjectPreviews({
  field,
}: {
  field: "operator" | "material" | "equipment" | "location";
}) {
  const { marks } = useContext(PreviewContext);
  const list = marks.filter(({ target }) => target.field === field);
  if (!list.length) return null;
  const labels = {
    equipment: "Proposed equipment",
    location: "Proposed locations",
    material: "Proposed materials",
    operator: "Proposed production operators",
  };
  return (
    <div role="region" aria-label={labels[field]} className="twin-objects">
      {list.map(({ review }) => (
        <FieldPreview key={review.id} id={review.id} />
      ))}
    </div>
  );
}

// Draw a non-interactive outline only. Map hit testing, drag targets and
// inspectors must keep referring to the user's committed assets.
export function ProposedFootprints({
  camera,
  view,
}: {
  camera: Camera;
  view: Size;
}) {
  const { marks, active } = useContext(PreviewContext);
  return marks.map(({ review, previewAsset: asset }) => {
    if (!asset || review.conflict) return null;
    const { x, y } = project(asset, camera, view);
    const w = asset.width * camera.scale,
      h = asset.height * camera.scale;
    const current = review.id === active?.id;
    const title = "Proposed footprint · " + asset.name;
    return (
      <g
        key={review.id}
        data-mark={tone(review)}
        role="img"
        aria-label={title}
        pointerEvents="none"
        transform={`translate(${x},${y})`}
      >
        <title>{title}</title>
        <rect
          width={w}
          height={h}
          rx={2}
          stroke="var(--mark)"
          strokeWidth={current ? 3 : 2}
          strokeDasharray="5 3"
          fill="var(--mark)"
          fillOpacity={current ? 0.18 : 0.1}
        />
        {(current || w > 46) && (
          <text
            x={w / 2}
            y={-6}
            textAnchor="middle"
            stroke="var(--paper)"
            strokeWidth={4}
            paintOrder="stroke"
            fill="var(--mark)"
            fontSize="12"
            fontWeight="700"
          >
            {asset.name}
          </text>
        )}
      </g>
    );
  });
}

// Previews are rendered alongside committed controls. Keeping the input
// value untouched prevents blur, save, export and simulation from committing
// any of the pending changes.
export function FieldPreview({
  id,
  compact = false,
}: {
  id: string;
  compact?: boolean;
}) {
  const { marks, active, reveal } = useContext(PreviewContext);
  const mark = marks.find((m) => m.review.id === id);
  const c = mark?.review;
  const object = mark?.target.kind === "object";
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (active?.id !== id || !node) return;
    const frame = requestAnimationFrame(() => {
      if (!node.isConnected) return;
      const details = node.closest("details");
      if (details) details.open = true;
      node.scrollIntoView({ block: "center", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, id]);
  return c ? (
    <button
      ref={ref}
      type="button"
      className="twin-proposal"
      data-mark={tone(c)}
      data-current={active?.id === id}
      title={c.conflict ?? c.reason}
      aria-label={
        "Review change · " + c.label + " · " + c.before + " → " + c.after
      }
      onClick={(e) => {
        e.stopPropagation();
        reveal(c.id);
      }}
    >
      <Sparkles size={13} aria-hidden />
      {object && (
        <b>
          {c.kind === "add" ? "New" : "Change"} · {c.label}
        </b>
      )}
      {c.conflict ? (
        "Review conflict"
      ) : (
        <>
          {(!object || c.kind !== "add") && (
            <>
              {!compact && <span>{c.before}</span>}
              <ArrowRight size={13} aria-hidden />
            </>
          )}
          <strong>{c.after}</strong>
          {c.assumption && <em>Assumption</em>}
        </>
      )}
    </button>
  ) : null;
}

export function MaterialPreviews() {
  const { marks } = useContext(PreviewContext);
  const list = marks.filter((m) => m.target.field === "leadDays");
  if (!list.length) return null;
  return (
    <section className="twin-material-review" aria-label="Proposed lead times">
      {list.map(({ review }) => (
        <div key={review.id}>
          {review.label}
          <FieldPreview id={review.id} />
        </div>
      ))}
    </section>
  );
}
