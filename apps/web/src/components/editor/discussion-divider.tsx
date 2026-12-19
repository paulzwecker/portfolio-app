import { GripVertical } from "lucide-react";

export function DiscussionDivider({
  right = false,
  split,
  setSplit,
}: {
  right?: boolean;
  split: number;
  setSplit: (value: number) => void;
}) {
  const resize = (value: number) =>
    setSplit(Math.max(26, Math.min(58, Math.round(value))));
  return (
    <div
      role="separator"
      aria-label="Discussion width"
      aria-orientation="vertical"
      tabIndex={0}
      aria-valuenow={split}
      aria-valuemin={26}
      aria-valuemax={58}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          const rect = e.currentTarget.parentElement!.getBoundingClientRect();
          resize(
            (100 * (right ? rect.right - e.clientX : e.clientX - rect.left)) /
              rect.width,
          );
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          resize(split + (right ? -1 : 1) * (e.key === "ArrowRight" ? 2 : -2));
        }
      }}
      className="hidden lg:flex items-center justify-center cursor-col-resize touch-none select-none text-muted-foreground hover:text-primary hover:bg-primary/5"
    >
      <GripVertical size={16} />
    </div>
  );
}
