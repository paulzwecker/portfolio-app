import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const columnsClass = {
  1: "grid-cols-1",
  2: "grid-cols-1 min-[360px]:grid-cols-2",
  3: "grid-cols-1 min-[360px]:grid-cols-2 xl:grid-cols-3",
  4: "grid-cols-1 min-[360px]:grid-cols-2 xl:grid-cols-4",
} as const;

export function MetricGroup({
  children,
  label,
  columns = 4,
  className,
}: {
  children: ReactNode;
  label: string;
  columns?: keyof typeof columnsClass;
  className?: string;
}) {
  return (
    <div
      aria-label={label}
      className={cn(
        "grid min-w-0 gap-2.5 sm:gap-3",
        columnsClass[columns],
        className,
      )}
    >
      {children}
    </div>
  );
}
