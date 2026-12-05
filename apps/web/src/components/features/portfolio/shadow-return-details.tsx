import type { ShadowBenchmark } from "@/lib/domain-contracts";
import { formatCurrency } from "@/lib/display";

export function ShadowReturnDetails({
  shadow,
  start,
  end,
  hasComparableReturns,
}: {
  shadow: ShadowBenchmark;
  start: number;
  end: number;
  hasComparableReturns: boolean;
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
      {!hasComparableReturns && (
        <p className="text-sm text-warning">
          SPYY return is unavailable for this period. Both series need closing
          returns on the same opening date.
        </p>
      )}
      {(shortfall > 0 || fundingSales > 0) && (
        <dl
          aria-label="Shadow portfolio cash adjustments in this period"
          className="grid gap-3 rounded-lg border px-3 py-2.5 text-sm sm:grid-cols-2"
        >
          {shortfall > 0 && (
            <div>
              <dt className="text-muted-foreground">Cash-capped purchases</dt>
              <dd className="font-medium tabular-nums">
                {formatCurrency(String(shortfall), "EUR")} uninvested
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
      )}
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">
          How the SPYY comparison works
          {shadow.issues.length > 0 &&
            ` · ${shadow.issues.length} coverage ${shadow.issues.length === 1 ? "note" : "notes"}`}
        </summary>
        <p className="mt-2 leading-relaxed">
          The shadow portfolio mirrors deposits and withdrawals. It buys SPYY at
          the Xetra close. When Xetra is closed, trades move to the next
          session. Purchases are capped at available cash. Mirrored sales follow
          the original lots, and any extra sale to fund a withdrawal is shown
          separately. Both lines use time-weighted returns.
        </p>
        {shadow.issues.length > 0 && (
          <ul className="mt-2 space-y-1 text-warning">
            {shadow.issues.map((issue, index) => (
              <li key={`${index}:${issue}`}>{issue}</li>
            ))}
          </ul>
        )}
      </details>
    </div>
  );
}
