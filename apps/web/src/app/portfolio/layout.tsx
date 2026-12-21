import { Account } from "@/components/app/account";
import { OwnerArea } from "@/components/app/owner-area";
import { Button } from "@/components/ui/button";
import { previewWithoutBackend } from "@/lib/server-access";
import type { Metadata } from "next";
import { ChartNoAxesCombined, Palette } from "lucide-react";
import Link from "next/link";

import { ContextHeader } from "@/components/app/context-header";
import { Navigation } from "@/components/app/navigation";
import { ThemeSelector } from "@/components/app/theme-selector";

export const metadata: Metadata = {
  title: "Portfolio Research",
  description:
    "An equity research and portfolio management workspace for long-term ownership.",
};

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/portfolio/overview"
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

export default function PortfolioLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  if (previewWithoutBackend())
    return (
      <OwnerArea>
        <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-5 px-6">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-primary">
              Portfolio Research · Preview
            </span>
            <Account />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">
            Owner access confirmed
          </h1>
          <p className="text-sm leading-6 text-muted-foreground">
            You’re signed in as the owner of this preview. Your live portfolio
            is separate. Portfolio data will appear here once a test database is
            connected.
          </p>
          <Button asChild className="justify-self-start">
            <Link href="/">All apps</Link>
          </Button>
        </main>
      </OwnerArea>
    );
  return (
    <OwnerArea>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <div className="min-h-dvh md:grid md:grid-cols-[var(--app-sidebar-width)_minmax(0,1fr)]">
        <aside className="contents md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:overflow-y-auto md:border-r md:bg-sidebar md:px-3 md:py-6">
          <div className="mb-9 hidden px-3 md:block">
            <Brand />
          </div>
          <Navigation />
          {process.env.NODE_ENV === "development" && (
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
            <Brand compact />
            <ContextHeader />
            <ThemeSelector />
            <Account />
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
    </OwnerArea>
  );
}
