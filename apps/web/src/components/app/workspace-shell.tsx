import { ArrowUpRight, ChartNoAxesCombined, Palette } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PublicationProvider, type Publication } from "./publication";
import { ContextHeader } from "./context-header";
import { Navigation } from "./navigation";
import { ThemeSelector } from "./theme-selector";

export function WorkspaceShell({
  publication,
  account,
  children,
}: {
  publication?: Publication;
  account?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <PublicationProvider publication={publication}>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <div className="min-h-dvh md:grid md:grid-cols-[var(--app-sidebar-width)_minmax(0,1fr)]">
        <aside className="contents md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:overflow-y-auto md:border-r md:bg-sidebar md:px-3 md:py-6">
          <div className="mb-9 hidden px-3 md:block">
            <Brand guest={!!publication} />
          </div>
          <Navigation />
          {!publication && process.env.NODE_ENV === "development" && (
            <Link
              href="/design-system"
              className="mt-auto hidden items-center gap-2 px-4 pt-6 text-xs text-muted-foreground hover:text-foreground md:flex"
            >
              <Palette aria-hidden="true" className="size-3.5" /> Design system
            </Link>
          )}
        </aside>
        <div className="min-w-0">
          <header className="flex min-h-16 items-center gap-3 border-b bg-card px-[var(--app-page-gutter)] py-3 sm:gap-4">
            <Brand guest={!!publication} compact />
            <ContextHeader />
            <ThemeSelector />
            {publication ? (
              <Button asChild size="sm" variant="outline">
                <Link prefetch={false} href="/portfolio/overview">
                  <span className="hidden sm:inline">Open workspace</span>
                  <ArrowUpRight
                    aria-label="Open workspace"
                    className="sm:hidden"
                  />
                </Link>
              </Button>
            ) : (
              account
            )}
          </header>
          <main
            id="main-content"
            tabIndex={-1}
            className="app-main outline-none"
          >
            {children}
          </main>
        </div>
      </div>
    </PublicationProvider>
  );
}
function Brand({
  compact = false,
  guest,
}: {
  compact?: boolean;
  guest: boolean;
}) {
  return (
    <Link
      href={guest ? "/portfolio/visitor" : "/portfolio/overview"}
      aria-label="Portfolio home"
      className={
        compact ? "shrink-0 md:hidden" : "flex w-fit items-center gap-2.5"
      }
    >
      <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
        <ChartNoAxesCombined
          aria-hidden="true"
          className="size-5"
          strokeWidth={2.4}
        />
      </span>
      {!compact && (
        <span className="text-xl font-bold tracking-tight">
          Portfolio<span className="text-primary">.</span>
        </span>
      )}
    </Link>
  );
}
