"use client";
import { useEffect, useRef } from "react";
import Link, { useLinkStatus } from "next/link";
import { cn } from "@/lib/utils";
import { LoaderCircle } from "lucide-react";
import {
  sections,
  visitorHref,
  type PortfolioSection,
} from "./portfolio-sections";

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? (
    <LoaderCircle
      aria-label="Loading section"
      className="ml-1 size-3.5 animate-spin motion-reduce:animate-none"
    />
  ) : null;
}
export function PortfolioTabs({
  section,
  visitor = false,
}: {
  section: PortfolioSection;
  visitor?: boolean;
}) {
  const active = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const link = active.current;
    const nav = link?.parentElement;
    if (link && nav)
      nav.scrollLeft =
        link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
  }, [section]);
  return (
    <nav
      aria-label="Portfolio sections"
      data-portfolio-tabs=""
      className={cn(
        "relative flex min-w-0 gap-x-1 overflow-x-auto border-b text-sm sm:gap-x-3",
      )}
    >
      {sections.map(({ key, label }) => {
        const Tab = visitor ? Link : "a";
        return (
          <Tab
            {...(visitor ? { prefetch: false as const } : {})}
            key={key}
            ref={section === key ? active : undefined}
            href={visitor ? visitorHref(key) : `#portfolio-${key}`}
            aria-current={section === key ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center justify-center rounded-t-md border-b-2 border-transparent shrink-0 whitespace-nowrap px-2.5 text-center text-xs font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:bg-muted/40 aria-[current=page]:text-foreground sm:px-3 sm:text-sm",
            )}
          >
            {label}
            {visitor && <Pending />}
          </Tab>
        );
      })}
    </nav>
  );
}
