"use client";

import { usePublication, publicationHref } from "./publication";
import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  BriefcaseBusiness,
  Building2,
  ClipboardList,
  LayoutGrid,
  Menu,
  X,
  Settings2,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  readSelectedCompany,
  selectedCompanyEventName,
  type SelectedCompany,
} from "@/lib/selected-company";

import { cn } from "@/lib/utils";

const mainItems = [
  {
    href: "/portfolio/overview",
    label: "Portfolio",
    icon: BriefcaseBusiness,
    match: (path: string) =>
      [
        "/portfolio/overview",
        "/portfolio/ledger",
        "/portfolio/activity",
        "/portfolio/transactions",
      ].includes(path) || /^\/portfolio\/[^/]+\/decisions$/.test(path),
  },
];

const researchItems = [
  {
    href: "/portfolio/universe",
    label: "Universe",
    icon: BookOpen,
    match: (path: string) => path.startsWith("/portfolio/universe"),
  },
  {
    href: "/portfolio/research",
    label: "Research",
    icon: ClipboardList,
    match: (path: string) => path.startsWith("/portfolio/research"),
  },
];

function NavigationLink({
  href,
  label,
  icon: Icon,
  active,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: typeof BriefcaseBusiness;
  active: boolean;
  onNavigate?: () => void;
}) {
  const publication = usePublication();
  return (
    <Link
      prefetch={publication ? false : undefined}
      href={publication ? publicationHref(publication, href) : href}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={cn(
        "flex min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
        active
          ? "bg-sidebar-accent font-semibold text-accent-foreground"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          "size-4 shrink-0",
          active ? "text-primary" : "text-muted-foreground",
        )}
      />
      <span>{label}</span>
    </Link>
  );
}

export function Navigation() {
  const publication = usePublication();
  const path = usePathname();
  const pathname = publication
    ? publication.area === "company"
      ? "/portfolio/company/" + publication.issuer?.key
      : publication.area === "portfolio"
        ? "/portfolio/overview"
        : "/portfolio/" + publication.area
    : path;
  const menu = useRef<HTMLDialogElement>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hash, setHash] = useState("");
  const [privateSelection, setSelected] = useState<SelectedCompany | null>(
    null,
  );

  const selected = publication
    ? publication.issuer
      ? {
          id: publication.issuer.key,
          name: publication.issuer.name,
          listings: publication.issuer.listings,
        }
      : null
    : privateSelection;
  useEffect(() => {
    if (publication) return;
    const updateHash = () => setHash(window.location.hash);
    updateHash();
    window.addEventListener("hashchange", updateHash);
    const onSelected = (event: Event) => {
      const company = (event as CustomEvent<SelectedCompany>).detail;
      setSelected(company);
    };
    const initialSync = window.setTimeout(
      () => setSelected(readSelectedCompany()),
      0,
    );
    window.addEventListener(selectedCompanyEventName(), onSelected);
    window.addEventListener("storage", updateSelectedFromStorage);
    function updateSelectedFromStorage() {
      setSelected(readSelectedCompany());
    }
    return () => {
      window.clearTimeout(initialSync);
      window.removeEventListener("hashchange", updateHash);
      window.removeEventListener(selectedCompanyEventName(), onSelected);
      window.removeEventListener("storage", updateSelectedFromStorage);
    };
  }, [publication]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 48rem)");
    const dismiss = () => {
      if (desktop.matches) menu.current?.close();
    };
    desktop.addEventListener("change", dismiss);
    return () => desktop.removeEventListener("change", dismiss);
  }, []);

  return (
    <>
      <nav
        aria-label="Main navigation"
        className="hidden min-w-0 flex-1 flex-col md:flex"
      >
        <NavigationLinks pathname={pathname} hash={hash} selected={selected} />
      </nav>
      <nav
        aria-label="Quick navigation"
        className="mobile-dock fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-sidebar px-2 pt-1 md:hidden"
      >
        {[
          mainItems[0],
          ...(publication && !publication.directory ? [] : researchItems),
        ].map(({ href, label, icon: Icon, match }) => (
          <Link
            key={href}
            prefetch={publication ? false : undefined}
            href={publication ? publicationHref(publication, href) : href}
            aria-current={match(pathname) ? "page" : undefined}
            className={cn(
              "flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[11px] font-medium",
              match(pathname)
                ? "bg-sidebar-accent text-accent-foreground"
                : "text-muted-foreground",
            )}
          >
            <Icon aria-hidden="true" className="size-5" />
            {label}
          </Link>
        ))}
        <button
          type="button"
          aria-expanded={mobileOpen}
          aria-haspopup="dialog"
          aria-controls="mobile-main-navigation"
          onClick={() => {
            menu.current?.showModal();
            setMobileOpen(true);
          }}
          className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg text-[11px] font-medium text-muted-foreground"
        >
          <Menu aria-hidden="true" className="size-5" />
          Menu
        </button>
      </nav>
      <dialog
        ref={menu}
        id="mobile-main-navigation"
        aria-labelledby="menu-title"
        onClose={() => setMobileOpen(false)}
        onClick={(event) => {
          if (event.currentTarget === event.target) menu.current?.close();
        }}
        className="inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-2xl border bg-sidebar p-0 text-foreground backdrop:bg-black/45 md:hidden"
      >
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="menu-title" className="text-lg font-semibold">
              Navigation
            </h2>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => menu.current?.close()}
              className="grid size-11 place-items-center rounded-lg hover:bg-muted"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <nav aria-label="Main navigation">
            <NavigationLinks
              pathname={pathname}
              hash={hash}
              selected={selected}
              onNavigate={() => menu.current?.close()}
            />
          </nav>
        </div>
      </dialog>
    </>
  );
}

function NavigationLinks({
  pathname,
  hash,
  selected,
  onNavigate,
}: {
  pathname: string;
  hash: string;
  selected: SelectedCompany | null;
  onNavigate?: () => void;
}) {
  const publication = usePublication();
  const selectedPath = selected
    ? `/portfolio/company/${encodeURIComponent(selected.id)}`
    : null;
  const isCompanyPage = pathname === selectedPath;
  return (
    <div className="space-y-5">
      <NavigationLink
        href="/"
        label="All apps"
        icon={LayoutGrid}
        active={false}
        onNavigate={onNavigate}
      />
      <NavigationGroup title="Workspace">
        {mainItems.map((item) => (
          <NavigationLink
            key={item.href}
            {...item}
            active={
              item.label === "Decisions"
                ? item.match(pathname) ||
                  (pathname === "/portfolio/overview" &&
                    hash === "#portfolio-rank-heading")
                : item.match(pathname) &&
                  !(
                    item.label === "Portfolio" &&
                    hash === "#portfolio-rank-heading"
                  )
            }
            onNavigate={onNavigate}
          />
        ))}
      </NavigationGroup>
      {(!publication || publication.directory) && (
        <>
          <NavigationGroup title="Research">
            {researchItems.map((item) => (
              <NavigationLink
                key={item.href}
                {...item}
                active={item.match(pathname)}
                onNavigate={onNavigate}
              />
            ))}
          </NavigationGroup>
          <NavigationGroup title="Company">
            {selectedPath ? (
              <>
                <NavigationLink
                  href={selectedPath}
                  label={selected?.name ?? "Company Explorer"}
                  icon={Building2}
                  active={isCompanyPage && !hash.includes("canonical-models")}
                  onNavigate={onNavigate}
                />
                <NavigationLink
                  href={`${selectedPath}#canonical-models`}
                  label="Modeling"
                  icon={Settings2}
                  active={isCompanyPage && hash.includes("canonical-models")}
                  onNavigate={onNavigate}
                />
              </>
            ) : (
              <Link
                href={
                  publication
                    ? publicationHref(publication, "/portfolio/universe")
                    : "/portfolio/universe"
                }
                onClick={onNavigate}
                className="flex min-h-10 items-center gap-2.5 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-sidebar-accent/70 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Building2 aria-hidden="true" className="size-4 shrink-0" />
                <span>Find a company</span>
              </Link>
            )}
          </NavigationGroup>
        </>
      )}
      {!publication && (
        <NavigationGroup title="Operations">
          <NavigationLink
            href="/portfolio/operations"
            label="Data updates"
            icon={Settings2}
            active={pathname.startsWith("/portfolio/operations")}
            onNavigate={onNavigate}
          />
        </NavigationGroup>
      )}
    </div>
  );
}

function NavigationGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2 className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h2>
      <div className="space-y-0.5">{children}</div>
    </section>
  );
}
