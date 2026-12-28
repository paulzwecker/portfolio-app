import { createContext, useContext, useLayoutEffect, useRef } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import type { ReviewChange } from "./assistant-types";
import type { ModelTarget } from "./assistant-model";
import "./assistant-preview.css";

type Mark = { target: ModelTarget; review: ReviewChange };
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
  const c = marks.find((m) => m.review.id === id)?.review;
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
      {c.conflict ? (
        "Review conflict"
      ) : (
        <>
          {!compact && <span>{c.before}</span>}
          <ArrowRight size={13} aria-hidden />
          <strong>{c.after}</strong>
          {c.assumption && <em>Assumption</em>}
        </>
      )}
    </button>
  ) : null;
}

export function MaterialPreviews() {
  const { marks } = useContext(PreviewContext);
  const list = marks.filter((m) => m.target.materialId);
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
