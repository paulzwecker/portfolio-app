import type { CompanyPortfolioContext } from "@/lib/domain-contracts";
import {
  allocationKind,
  allocationLabels,
  formatGap,
} from "../portfolio/allocation-review";
import { formatNumber, formatPercent } from "@/lib/display";

export function allocationGaps(rows: CompanyPortfolioContext[]) {
  return rows
    .filter(
      (row): row is CompanyPortfolioContext & { allocation_gap: string } =>
        row.allocation_gap !== null,
    )
    .sort(
      (a, b) =>
        Math.abs(Number(b.allocation_gap)) - Math.abs(Number(a.allocation_gap)),
    );
}

export function gapSize(gap: string) {
  return formatNumber(String(Math.abs(Number(gap)) * 100)) + " pp";
}

export function gapDirection(gap: string) {
  if (Number(gap) === 0) return "At target";
  return Number(gap) > 0 ? "Below target" : "Above target";
}

export function AllocationGapChart({
  rows,
  onSelect,
}: {
  rows: CompanyPortfolioContext[];
  onSelect?: (id: string) => void;
}) {
  const gaps = allocationGaps(rows)
    .filter((row) => Number(row.allocation_gap) !== 0)
    .slice(0, 5);
  if (!gaps.length) return null;

  const maximum = Math.abs(Number(gaps[0].allocation_gap)) * 100;
  const magnitude = 10 ** Math.floor(Math.log10(maximum));
  const extent =
    ([1, 2, 5, 10].find((step) => step * magnitude >= maximum) ?? 10) *
    magnitude;

  return (
    <figure className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <figcaption>
        <h3 className="font-semibold">Largest differences from target</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Distance from target in percentage points
        </p>
      </figcaption>
      <div
        aria-hidden="true"
        className="grid grid-cols-2 text-xs text-muted-foreground"
      >
        <span>Above target · trim or exit</span>
        <span className="text-right">Below target · add</span>
      </div>
      <ul className="space-y-3">
        {gaps.map((row) => {
          const gap = Number(row.allocation_gap);
          const width = ((Math.abs(gap) * 100) / extent) * 50;
          const kind = allocationKind({
            actual: row.current_weight,
            target: row.target_weight,
            gap: row.allocation_gap,
          });
          return (
            <li key={row.company.id}>
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-sm">
                {onSelect ? (
                  <button
                    type="button"
                    onClick={() => onSelect(row.company.id)}
                    className="rounded text-left font-medium text-primary hover:underline"
                    aria-label={
                      "Inspect allocation gap for " + row.company.name
                    }
                  >
                    {row.company.name}
                  </button>
                ) : (
                  <span className="font-medium">{row.company.name}</span>
                )}
                <span className="text-xs text-muted-foreground tabular-nums">
                  {formatPercent(row.current_weight, 2)} held ·{" "}
                  {formatPercent(row.target_weight, 2)} target
                </span>
              </div>
              <span className="block text-xs font-medium tabular-nums">
                {allocationLabels[kind]} · {formatGap(row.allocation_gap)}
              </span>
              <span className="sr-only">
                {gapSize(row.allocation_gap)}{" "}
                {gapDirection(row.allocation_gap).toLowerCase()}
              </span>
              <div
                aria-hidden="true"
                className="relative my-1.5 h-2 rounded-full bg-muted"
              >
                <span
                  className={`absolute inset-y-0 rounded-full ${gap > 0 ? "left-1/2 bg-primary" : "right-1/2 bg-chart-2"}`}
                  style={{ width: width + "%" }}
                />
                <span className="absolute -inset-y-1 left-1/2 w-px bg-foreground/70" />
              </div>
            </li>
          );
        })}
      </ul>
      <div
        aria-hidden="true"
        className="grid grid-cols-3 border-t pt-2 text-xs tabular-nums text-muted-foreground"
      >
        <span>{extent} pp</span>
        <span className="text-center">0</span>
        <span className="text-right">{extent} pp</span>
      </div>
    </figure>
  );
}
