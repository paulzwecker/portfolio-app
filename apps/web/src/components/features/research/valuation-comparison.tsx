"use client";
import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "../portfolio/portfolio-table";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatPercent } from "@/lib/display";
import { isReleaseImpact, type ReleaseImpact } from "@/lib/earnings-inbox";

export function ValuationComparison({
  impact,
  driver,
}: {
  impact: import("@portfolio/contracts").components["schemas"]["ModelImpact"];
  driver?: string;
}) {
  const { before, after, currency } = impact;
  const lines = [
    ["Bear", "bear"],
    ["Base", "base"],
    ["Bull", "bull"],
    ["Weighted FV", "weighted"],
    ["Expected IRR", "irr"],
  ] as const;
  type Line = (typeof lines)[number];
  const unit = ([, key]: Line) => (key === "irr" ? "%" : currency);
  const columns: TableColumn<Line>[] = [
    {
      id: "name",
      label: currency + " / share",
      align: "left",
      kind: "text",
      read: ([l]) => l,
    },
    {
      id: "before",
      label: "Accepted",
      kind: "number",
      read: ([, k]) => before[k],
      currency: unit,
    },
    {
      id: "after",
      label: "Preview",
      kind: "number",
      read: ([, k]) => after[k],
      currency: unit,
    },
  ];
  const controls = usePortfolioTable(
    "research.valuation",
    columns.map((c) => c.id),
    "",
  );
  return (
    <div className="space-y-2 text-sm" aria-label="Model comparison">
      {driver && isReleaseImpact(impact) && (
        <div className="rounded-lg bg-primary/10 p-3 text-primary">
          <span className="block capitalize">
            Base Y1 · {driver.replaceAll("_", " ")}
          </span>
          <strong className="text-lg tabular-nums">
            {formatPercent(impact.accepted, 6)} →{" "}
            {formatPercent(impact.replacement, 6)}
          </strong>
        </div>
      )}
      <PortfolioTable
        controls={controls}
        dense
        columns={columns}
        rows={[...lines]}
        pinned="name"
        groups={[["Comparison", undefined]]}
        searchLabel="Filter valuation"
        searchValues={([name]) => [name]}
        tableLabel="Valuation impact"
        paginationLabel="Valuation"
        empty="No valuations"
        noMatches="No matching outcomes"
        renderRow={(line, displayed) => {
          const [name, key] = line;
          return (
            <tr
              key={key}
              className={key === "weighted" ? "bg-primary/5 font-semibold" : ""}
            >
              {displayed.map((c) => {
                const value = c.read(line);
                return c.id === "name" ? (
                  <th key={c.id} scope="row" className="text-left px-2 py-2">
                    {name}
                  </th>
                ) : (
                  <td
                    key={c.id}
                    className={
                      "px-2 text-right tabular-nums " +
                      (c.id === "after" && before[key] !== after[key]
                        ? "font-semibold text-primary"
                        : "")
                    }
                  >
                    {key === "irr"
                      ? formatPercent(value, 2, "—")
                      : formatCurrency(value, currency)}
                  </td>
                );
              })}
            </tr>
          );
        }}
      />
      <p className="text-xs text-muted-foreground">
        {before.irr === null || after.irr === null
          ? `No comparable return · ${impact.price_status.replaceAll("_", " ")}`
          : `${impact.return_label} · Same price · ${impact.price_date?.slice(0, 10) ?? "Date unavailable"}`}
      </p>
    </div>
  );
}

export function GrowthSensitivity({
  portfolio,
  snapshot,
  listing,
  revision,
  number,
}: {
  portfolio: string;
  snapshot: string;
  listing: string;
  revision: string;
  number: number | null;
}) {
  const [growth, setGrowth] = useState("");
  const [impact, setImpact] = useState<ReleaseImpact>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function calculate() {
    setBusy(true);
    setError("");
    setImpact(undefined);
    try {
      const response = await fetch(
        `/api/research/portfolios/${portfolio}/earnings-inbox/sensitivity/${listing}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            snapshot_id: snapshot,
            revision_id: revision,
            growth_percent: growth.replace(",", "."),
          }),
        },
      );
      if (response.status === 409) {
        setError("Holdings or model changed. Reload the inbox.");
        return;
      }
      const result: unknown = await response.json();
      if (
        !response.ok ||
        !isReleaseImpact(result) ||
        result.revision_id !== revision
      )
        throw new Error();
      setImpact(result);
    } catch {
      setError("Cannot calculate this scenario. Check the input and retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="Current model sensitivity"
      className="space-y-3 rounded-xl border bg-card p-4 text-sm"
    >
      <div className="flex flex-wrap justify-between gap-2">
        <strong>Current DCF {number != null && `· r${number}`}</strong>
        <span className="text-muted-foreground">What-if only · Unsaved</span>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void calculate();
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <label className="min-w-0 flex-1">
          Base Y1 revenue growth (%)
          <input
            className="mt-1 block h-10 w-full rounded-md border bg-background px-2"
            required
            inputMode="decimal"
            pattern="[-]?[0-9]+([.,][0-9]{1,6})?"
            value={growth}
            disabled={busy}
            onChange={(event) => {
              setGrowth(event.target.value);
              setImpact(undefined);
              setError("");
            }}
          />
        </label>
        <Button disabled={busy || !growth} type="submit">
          {busy ? "Calculating…" : "Calculate"}
        </Button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div aria-live="polite">
        {impact && (
          <ValuationComparison impact={impact} driver="revenue_growth" />
        )}
      </div>
    </section>
  );
}
