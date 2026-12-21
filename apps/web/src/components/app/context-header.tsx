"use client";

import { usePublication, publicationHref } from "./publication";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { CompanyFinder } from "@/components/app/company-finder";
import {
  readSelectedCompany,
  selectedCompanyEventName,
  type SelectedCompany,
} from "@/lib/selected-company";

function currentLabel(pathname: string, selected: SelectedCompany | null) {
  if (pathname === "/portfolio/overview") return "Portfolio";
  if (pathname === "/portfolio/activity") return "Add transaction";
  if (pathname === "/portfolio/transactions") return "Transaction history";
  if (pathname === "/portfolio/ledger") return "Ledger reconciliation";
  if (pathname.startsWith("/portfolio/") && pathname.endsWith("/decisions"))
    return "Portfolio decisions";
  if (pathname === "/portfolio/research") return "Research";
  if (pathname === "/research-queue") return "Research queue";
  if (pathname === "/candidates") return "Candidates";
  if (pathname === "/model-sync") return "Model review";
  if (pathname === "/decisions") return "Decisions";
  if (pathname === "/portfolio/universe") return "Universe";
  if (pathname === "/attention") return "Attention Center";
  if (pathname === "/portfolio/operations") return "Operations";
  if (pathname.startsWith("/portfolio/company/"))
    return selected &&
      pathname === `/portfolio/company/${encodeURIComponent(selected.id)}`
      ? selected.name
      : "Company";
  if (pathname === "/design-system") return "Design system";
  return "Portfolio Research";
}

export function ContextHeader() {
  const publication = usePublication();
  const path = usePathname();
  const pathname = publication
    ? publication.area === "company"
      ? "/portfolio/company/" + publication.issuer?.key
      : publication.area === "portfolio"
        ? "/portfolio/overview"
        : "/portfolio/" + publication.area
    : path;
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
    const sync = () => setSelected(readSelectedCompany());
    sync();
    window.addEventListener(selectedCompanyEventName(), sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(selectedCompanyEventName(), sync);
      window.removeEventListener("storage", sync);
    };
  }, [publication]);

  const link = (href: string) =>
    publication ? publicationHref(publication, href) : href;
  const crumb = currentLabel(pathname, selected);
  const selectedPath = selected
    ? `/portfolio/company/${encodeURIComponent(selected.id)}`
    : null;

  return (
    <div className="grid min-w-0 flex-1 grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(14rem,22rem)]">
      <nav
        aria-label="Breadcrumb"
        className="hidden min-w-0 items-center gap-2 text-sm sm:flex"
      >
        {pathname !== "/portfolio/overview" && (
          <>
            <Link
              href={link("/portfolio/overview")}
              className="shrink-0 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              Portfolio
            </Link>
            <ChevronRight
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground"
            />
          </>
        )}
        <span aria-current="page" className="truncate font-medium">
          {crumb}
        </span>
      </nav>
      <div className="min-w-0">
        {(!publication || publication.directory) && <CompanyFinder />}
      </div>
      {selectedPath === pathname && (
        <div className="col-span-full hidden min-w-0 items-center gap-4 border-t pt-2 text-xs sm:flex">
          <Link
            href={link(selectedPath)}
            className="font-medium text-foreground hover:underline"
          >
            Company Explorer
          </Link>
          <Link
            href={link(`${selectedPath}#canonical-models`)}
            className="text-muted-foreground hover:text-foreground hover:underline"
          >
            Modeling
          </Link>
          <Link
            href={link(`${selectedPath}#source-documents`)}
            className="text-muted-foreground hover:text-foreground hover:underline"
          >
            Research evidence
          </Link>
        </div>
      )}
    </div>
  );
}
