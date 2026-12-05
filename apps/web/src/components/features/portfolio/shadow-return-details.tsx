import type { ShadowBenchmark } from "@/lib/domain-contracts";
import { formatCurrency } from "@/lib/display";

export function ShadowReturnDetails({
  shadow,
  start,
  end,
  hasComparison,
  metricLabel,
}: {
  shadow: ShadowBenchmark;
  start: number;
  end: number;
  hasComparison: boolean;
  metricLabel: string;
}) {
  let shortfall = 0;
  let fundingSales = 0;
  for (const point of shadow.points) {
    const time = Date.parse(point.day);
    if (time < start || time > end) continue;
    shortfall += Number(point.purchase_shortfall ?? 0);
    fundingSales += Number(point.withdrawal_funding_sale ?? 0);
  }

  return (
    <div className="mt-4 space-y-3">
      {!hasComparison && (
        <p className="text-sm text-warning">
          SPYY {metricLabel.toLowerCase()} is unavailable for this period.
        </p>
      )}
      {(shortfall > 0 || fundingSales > 0) && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">SPYY cash adjustments</summary>
          <dl
            aria-label="Shadow portfolio cash adjustments in this period"
            className="grid gap-3 rounded-lg border px-3 py-2.5 text-sm sm:grid-cols-2"
          >
            {shortfall > 0 && (
              <div>
                <dt className="text-muted-foreground">Cash-capped purchases</dt>
                <dd className="font-medium tabular-nums">
                  {formatCurrency(String(shortfall), "EUR")} unfilled
                </dd>
              </div>
            )}
            {fundingSales > 0 && (
              <div>
                <dt className="text-muted-foreground">
                  Withdrawal funding sales
                </dt>
                <dd className="font-medium tabular-nums">
                  {formatCurrency(String(fundingSales), "EUR")} sold
                </dd>
              </div>
            )}
          </dl>
        </details>
      )}
    </div>
  );
}
