export const sections = [
  { key: "overview", label: "Overview" },
  { key: "holdings", label: "Holdings" },
  { key: "allocation", label: "Allocation" },
  { key: "strategy", label: "Strategy" },
  { key: "calendar", label: "Calendar" },
  { key: "risk", label: "Risk" },
  { key: "decision-context", label: "Review" },
  { key: "transactions", label: "Transaction history" },
] as const;

export type PortfolioSection = (typeof sections)[number]["key"];
export function visitorHref(key: PortfolioSection) {
  return key === "overview"
    ? "/portfolio/visitor"
    : "/portfolio/visitor?tab=" + key;
}
