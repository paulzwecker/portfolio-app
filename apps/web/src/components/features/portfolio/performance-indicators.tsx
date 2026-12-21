import type { KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export type PerformanceIndicator = {
  key: string;
  label: string;
  description?: string;
  value: React.ReactNode;
  comparison?: string;
  context?: string;
  tone?: "positive" | "negative";
};

function navigateCarousel(event: KeyboardEvent<HTMLDListElement>) {
  const rail = event.currentTarget;
  if (
    rail.scrollWidth <= rail.clientWidth ||
    !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
  )
    return;
  event.preventDefault();
  const origin = rail.firstElementChild?.getBoundingClientRect().left ?? 0;
  const stops = Array.from(
    rail.children,
    (card) => card.getBoundingClientRect().left - origin,
  );
  const { scrollLeft } = rail;
  const left =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? rail.scrollWidth
        : event.key === "ArrowLeft"
          ? stops.findLast((stop) => stop < scrollLeft - 1)
          : stops.find((stop) => stop > scrollLeft + 1);
  if (left !== undefined) rail.scrollTo({ left });
}

export function PerformanceIndicators({
  cards,
}: {
  cards: PerformanceIndicator[];
}) {
  return (
    <dl
      aria-label="Performance indicators"
      tabIndex={0}
      onKeyDown={navigateCarousel}
      className={cn(
        "mb-4 grid min-w-0 snap-x snap-mandatory auto-cols-[76%] grid-flow-col gap-2 overflow-x-auto overscroll-x-contain rounded-lg pb-1 focus-visible:outline-2 focus-visible:outline-ring md:auto-cols-auto md:grid-flow-row md:overflow-visible md:pb-0",
        cards.length === 5 ? "md:grid-cols-5" : "md:grid-cols-4",
      )}
    >
      {cards.map(
        (
          { key, label, description, value, comparison, context, tone },
          index,
        ) => (
          <div
            key={key}
            className={cn(
              "relative min-w-0 snap-start rounded-lg border bg-background/35 px-3 py-2.5",
              index === 0 && "border-primary/45",
            )}
          >
            <dt
              title={description}
              className="text-xs font-medium text-muted-foreground"
            >
              {label}
            </dt>
            <dd
              className={cn(
                "mt-1 break-words text-base font-semibold leading-tight tracking-tight tabular-nums lg:text-xl",
                tone === "positive" && "text-positive",
                tone === "negative" && "text-negative",
              )}
            >
              <span className="sr-only">Account </span>
              {value}
            </dd>
            {comparison && (
              <dd className="mt-1 text-xs text-muted-foreground tabular-nums">
                <span className="font-medium">SPYY</span> {comparison}
              </dd>
            )}
            {context && (
              <dd className="mt-1 text-xs text-muted-foreground">{context}</dd>
            )}
          </div>
        ),
      )}
    </dl>
  );
}
