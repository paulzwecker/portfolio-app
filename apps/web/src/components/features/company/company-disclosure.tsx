"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export function CompanyDisclosure({
  title,
  description,
  children,
  aliases = "",
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  aliases?: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function revealTarget() {
      const anchor = window.location.hash.slice(1);
      const disclosure = ref.current;
      if (!anchor || !disclosure) return;
      const target = document.getElementById(anchor);
      if (
        aliases.split(" ").includes(anchor) ||
        (target && disclosure.contains(target))
      ) {
        disclosure.open = true;
        requestAnimationFrame(() =>
          (target ?? disclosure).scrollIntoView({ block: "start" }),
        );
      }
    }
    revealTarget();
    window.addEventListener("hashchange", revealTarget);
    return () => window.removeEventListener("hashchange", revealTarget);
  }, [aliases]);
  return (
    <details ref={ref} className="group min-w-0 rounded-xl border bg-card">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{title}</span>
          {description && (
            <span className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
              {description}
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="min-w-0 space-y-4 border-t p-3 sm:p-4">{children}</div>
    </details>
  );
}
