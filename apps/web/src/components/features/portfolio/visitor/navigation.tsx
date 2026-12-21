import Link from "next/link";
import {
  BookOpen,
  BriefcaseBusiness,
  Building2,
  ClipboardList,
  ChartNoAxesCombined,
  Calculator,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  VisitorDirectory,
  VisitorIssuer,
  VisitorListing,
  VisitorPortfolio,
} from "@/lib/visitor-portfolio";
import { companyHref, preferredIssuer, visitorHome } from "./links";

export type Area =
  "portfolio" | "company" | "universe" | "modeling" | "research";

export function VisitorNavigation({
  directory,
  portfolio,
  area,
  issuer,
  listing,
}: {
  directory: VisitorDirectory;
  portfolio: VisitorPortfolio;
  area: Area;
  issuer?: VisitorIssuer;
  listing?: VisitorListing;
}) {
  const target = issuer
    ? { issuer, listing }
    : preferredIssuer(directory, portfolio);
  const universe = visitorHome + "?section=universe";
  const items = [
    {
      id: "portfolio",
      label: "Portfolio",
      href: visitorHome,
      icon: BriefcaseBusiness,
    },
    { id: "universe", label: "Universe", href: universe, icon: BookOpen },
    {
      id: "company",
      label: "Company",
      href: target ? companyHref(target.issuer, target.listing) : universe,
      icon: Building2,
    },
    {
      id: "modeling",
      label: "Modeling",
      href: visitorHome + "?section=modeling",
      icon: Calculator,
    },
    {
      id: "research",
      label: "Research",
      href: visitorHome + "?section=research",
      icon: ClipboardList,
    },
  ];
  return (
    <aside className="contents md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:overflow-y-auto md:border-r md:bg-sidebar md:px-3 md:py-6">
      <Link
        href="/portfolio"
        prefetch={false}
        aria-label="Portfolio home"
        className="mb-9 hidden items-center gap-2 px-3 text-lg font-bold tracking-tight md:flex"
      >
        <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
          <ChartNoAxesCombined className="size-5" aria-hidden />
        </span>
        <span>
          Portfolio<span className="text-primary">.</span>
        </span>
      </Link>
      <nav
        aria-label="Visitor workspace"
        className="mobile-dock fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-card px-1 pb-[env(safe-area-inset-bottom)] md:static md:flex md:flex-col md:gap-1 md:border-0 md:bg-transparent md:px-0"
      >
        {items.map(({ id, href, icon: Icon, label }) => (
          <Link
            aria-current={area === id ? "page" : undefined}
            key={id}
            href={href}
            prefetch={false}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg text-[11px] md:min-h-10 md:flex-row md:justify-start md:gap-2.5 md:px-3 md:py-2 md:text-sm",
              area === id
                ? "font-semibold text-primary md:bg-sidebar-accent md:text-accent-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon
              aria-hidden
              className={cn(
                "size-[18px] shrink-0 md:size-4",
                area === id && "text-primary",
              )}
            />
            {label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
