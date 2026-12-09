"use client";

import { useEffect, useRef } from "react";

export const companyViews = [
  { id: "overview", label: "Overview" },
  { id: "financials", label: "Financials" },
  { id: "valuation", label: "Valuation" },
  { id: "mix", label: "Business mix" },
  { id: "operating", label: "Operating KPIs" },
  { id: "history", label: "Prices & history" },
  { id: "thesis", label: "Thesis & risks" },
  { id: "research", label: "Filings & evidence" },
] as const;

export type CompanyView = (typeof companyViews)[number]["id"];

const legacyAnchorViews: Record<string, CompanyView> = {
  overview: "overview",
  attention: "overview",
  "investment-quality": "thesis",
  "market-facts": "history",
  "reported-fundamentals": "financials",
  "asml-geography-outlook-title": "mix",
  "business-mix": "mix",
  "operating-metrics": "operating",
  "company-metric-observations": "operating",
  "management-guidance": "operating",
  "model-driver-projections": "operating",
  "observation-proposals": "operating",
  "source-documents": "research",
  "consensus-estimates": "financials",
  "estimate-momentum": "history",
  "temporal-alignment": "history",
  "valuation-workspace": "valuation",
  "model-proposals-title": "valuation",
  "canonical-models": "valuation",
  "canonical-model-archetypes": "valuation",
  "model-migration-status": "valuation",
  "model-output-history": "valuation",
  "expected-return-history": "history",
  "ranking-context": "history",
  "execution-pace": "history",
  "investment-thesis": "thesis",
  "research-forecasts": "financials",
  "risk-assessments": "research",
  "research-next": "research",
  "research-evidence": "research",
  "research-context": "research",
  "research-interpretations": "research",
  "company-sec-coverage": "research",
  "canonical-model-selector": "valuation",
};

export function companyViewFromLocation(
  search: string,
  hash: string,
): CompanyView {
  const requested = new URLSearchParams(search).get("view");
  if (companyViews.some((view) => view.id === requested))
    return requested as CompanyView;
  return legacyAnchorViews[hash.replace(/^#/, "")] ?? "overview";
}

export function isOperatingCompanyAnchor(hash: string) {
  return legacyAnchorViews[hash.replace(/^#/, "")] === "operating";
}

export function CompanyViewTabs({
  value,
  onChange,
  unifiedFinancials = false,
}: {
  value: CompanyView;
  onChange: (value: CompanyView) => void;
  unifiedFinancials?: boolean;
}) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const views = companyViews.filter(
    (view) => view.id !== (unifiedFinancials ? "operating" : "mix"),
  );
  const selectedIndex = views.findIndex((view) => view.id === value);

  useEffect(() => {
    const tab = tabRefs.current[selectedIndex];
    const rail = tab?.parentElement;
    if (!tab || !rail) return;
    const offset =
      tab.getBoundingClientRect().left - rail.getBoundingClientRect().left;
    if (offset < 0) rail.scrollLeft += offset;
    else if (offset + tab.offsetWidth > rail.clientWidth)
      rail.scrollLeft += offset + tab.offsetWidth - rail.clientWidth;
  }, [selectedIndex]);

  function moveFocus(currentIndex: number, key: string) {
    let nextIndex = currentIndex;
    if (key === "ArrowRight") nextIndex = (currentIndex + 1) % views.length;
    if (key === "ArrowLeft")
      nextIndex = (currentIndex - 1 + views.length) % views.length;
    if (key === "Home") nextIndex = 0;
    if (key === "End") nextIndex = views.length - 1;
    if (nextIndex === currentIndex) return;
    tabRefs.current[nextIndex]?.focus();
    onChange(views[nextIndex].id);
  }

  return (
    <div
      role="tablist"
      aria-label="Company research views"
      className="my-3 flex max-w-full min-w-0 items-stretch gap-1 overflow-x-auto border-b"
    >
      {views.map((view, index) => (
        <button
          key={view.id}
          ref={(node) => {
            tabRefs.current[index] = node;
          }}
          id={`company-tab-${view.id}`}
          type="button"
          role="tab"
          aria-selected={value === view.id}
          aria-controls="company-view-panel"
          tabIndex={value === view.id ? 0 : -1}
          onClick={() => onChange(view.id)}
          onKeyDown={(event) => {
            if (
              ["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)
            ) {
              event.preventDefault();
              moveFocus(index, event.key);
            }
          }}
          className={`shrink-0 whitespace-nowrap rounded-t-md border-b-2 px-3 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
            value === view.id
              ? "border-primary bg-primary/5 text-primary"
              : "border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          }`}
        >
          {view.label}
        </button>
      ))}
    </div>
  );
}
