import { createContext, useContext, useLayoutEffect, useRef } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import type { ProcessFocus } from "./assistant-process";
import type { ReviewChange } from "./assistant-types";
import type { ModelTarget } from "./assistant-model";
import type { Asset } from "./model";
import { ObjectForm } from "./assistant-object-form";
import { ValueForm } from "./assistant-value-form";
import "./assistant-preview.css";

type Mark = { target: ModelTarget; review: ReviewChange; previewAsset?: Asset };
// Only the mounted, visible editor reports its current path. React Activity
// tears down layout effects when the user leaves that editor.
export const AssistantProcessLocation = createContext<
  ((focus?: ProcessFocus) => void) | undefined
>(undefined);
export function useProcessLocation(modelId?: string, blockId?: string) {
  const report = useContext(AssistantProcessLocation);
  useLayoutEffect(() => {
    if (!modelId || !report) return;
    report({ modelId, blockId });
    return () => report(undefined);
  }, [report, modelId, blockId]);
}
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
type RowKind =
  "operator" | "material" | "warehouse" | "labstaff" | "vehicle" | "device";
export function useRowMarks(field: RowKind) {
  const { marks } = useContext(PreviewContext);
  const rows = new Map<string, { tone: string; label: string }>();
  for (const { target, review } of marks) {
    const id =
      field === "material"
        ? target.materialId
        : field === target.field
          ? (target.personId ?? target.resourceId)
          : undefined;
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
  field: RowKind | "equipment" | "rotation";
}) {
  const { marks } = useContext(PreviewContext);
  const list = marks.filter(({ target }) => target.field === field);
  if (!list.length) return null;
  const labels = {
    equipment: "Proposed equipment",
    material: "Proposed materials",
    rotation: "Proposed shift models",
    operator: "Proposed production operators",
    vehicle: "Proposed transport vehicles",
    device: "Proposed lab devices",
    warehouse: "Proposed warehouse team",
    labstaff: "Proposed lab team",
  };
  return (
    <div role="region" aria-label={labels[field]} className="twin-objects">
      {list.map(({ review }) => (
        <ObjectForm key={review.id} id={review.id} />
      ))}
    </div>
  );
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
    <>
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
      {!object && <ValueForm id={id} compact={compact} />}
    </>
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
