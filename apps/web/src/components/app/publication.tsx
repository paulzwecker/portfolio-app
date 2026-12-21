"use client";

import { createContext, useContext } from "react";
import type {
  VisitorComparison,
  VisitorDirectory,
  VisitorIssuer,
  VisitorListing,
} from "@/lib/visitor-portfolio";
import { companyHref, visitorHome } from "../features/portfolio/visitor/links";

export type Publication = {
  area: "portfolio" | "universe" | "company" | "modeling" | "research";
  directory?: VisitorDirectory;
  comparison?: VisitorComparison;
  issuer?: VisitorIssuer;
  listing?: VisitorListing;
};

// Only public projections may cross this boundary, even in an owner session.
const PublicationContext = createContext<Publication | null>(null);
export const usePublication = () => useContext(PublicationContext);

export function publicationHref(page: Publication, href: string) {
  if (href === "/portfolio/overview") return visitorHome;
  if (href === "/portfolio/universe") return visitorHome + "?section=universe";
  if (href === "/portfolio/research") return visitorHome + "?section=research";
  if (href.startsWith("/portfolio/company/") && page.issuer) {
    return companyHref(
      page.issuer,
      page.listing,
      href.endsWith("#canonical-models")
        ? "valuation"
        : href.endsWith("#source-documents")
          ? "research"
          : "overview",
    );
  }
  return "/";
}

export function PublicationProvider({
  publication,
  children,
}: {
  publication?: Publication;
  children: React.ReactNode;
}) {
  return (
    <PublicationContext.Provider value={publication ?? null}>
      {children}
    </PublicationContext.Provider>
  );
}
