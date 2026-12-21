"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye } from "lucide-react";
import type { CompanyView } from "../../company/company-view-tabs";
import { visitorHome, visitorCompanyPath, publicationKey } from "./links";

export function ReadOnlyBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
      <Eye className="size-4" aria-hidden /> Visitor view · Read only
    </span>
  );
}

export function VisitorLink({
  href,
  newTab = false,
}: {
  href: string;
  newTab?: boolean;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      target={newTab ? "_blank" : undefined}
      rel={newTab ? "noopener noreferrer" : undefined}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary hover:bg-accent"
    >
      <Eye className="size-4" aria-hidden="true" />
      Visitor view
    </Link>
  );
}

// Only the selected public view travels with the link. No workspace search
// parameters, account references or draft state are copied into a visitor URL.
export function CompanyVisitorLink({
  company,
  listing,
  view,
}: {
  company: string;
  listing: string;
  view: CompanyView;
}) {
  const [target, set] = useState<{
    company: string;
    listing: string;
    issuer: string;
    venue: string;
  }>();
  useEffect(() => {
    let current = true;
    Promise.all([
      publicationKey(company),
      listing ? publicationKey(listing) : "none",
    ])
      .then(([issuer, venue]) => {
        if (current && issuer && venue)
          set({ company, listing, issuer, venue });
      })
      .catch(() => {
        /* The directory remains available without Web Crypto. */
      });
    return () => {
      current = false;
    };
  }, [company, listing]);
  const href =
    target?.company === company && target.listing === listing
      ? visitorCompanyPath(target.issuer, target.venue, view)
      : visitorHome + "?section=universe";
  return <VisitorLink href={href} newTab />;
}
