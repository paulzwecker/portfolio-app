"use client";

import { useEffect } from "react";

export default function DecisionsPage() {
  useEffect(() => {
    const { hash, search } = window.location;
    const destination =
      hash === "#decision-opportunity" ||
      hash === "#decision-execution" ||
      hash === "#portfolio-rank-heading"
        ? hash
        : "#portfolio-allocation";
    const portfolio = new URLSearchParams(search).getAll("portfolio");
    const query =
      portfolio.length === 1
        ? "?" + new URLSearchParams({ portfolio: portfolio[0] })
        : "";
    window.location.replace("/portfolio/overview" + query + destination);
  }, []);

  return (
    <p role="status" className="text-sm text-muted-foreground">
      Opening Portfolio allocation…
    </p>
  );
}
