import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import {
  formatCurrency,
  formatPercent,
  quantity,
  statusLabel,
} from "@/lib/display";
import type { Overview } from "@/lib/domain-contracts";
import { formatGap } from "../portfolio/allocation-review";

type AllocationAsset = {
  id: string;
  name: string;
  detail?: string;
  balance: string;
  value: string;
  weight: string | null;
  valuation: string;
};

export function StandaloneAllocation({ overview }: { overview: Overview }) {
  const accountCurrency = overview.valuation_currency;
  const cashTarget =
    overview.target_revision?.status === "ACCEPTED"
      ? overview.target_revision.strategic_cash_weight
      : null;
  const assets: AllocationAsset[] = overview.standalone_positions.map(
    (position) => ({
      id: position.listing_id,
      name: position.security_name,
      detail: [position.ticker, position.venue, position.currency]
        .filter(Boolean)
        .join(" · "),
      balance: quantity(position.quantity),
      value: formatCurrency(position.base_market_value, accountCurrency),
      weight: position.portfolio_weight ?? null,
      valuation: statusLabel(position.valuation_status),
    }),
  );
  const cash = overview.cash_valuations;
  const hasCash =
    cash.length > 0 ||
    cashTarget != null ||
    overview.current_cash_weight != null;

  return (
    <section aria-labelledby="standalone-allocation" className="space-y-2">
      <h3 id="standalone-allocation" className="text-lg font-semibold">
        Standalone securities and cash
      </h3>
      {assets.length > 0 && (
        <ResponsiveDataTable
          caption="Standalone securities allocation"
          mobileSummary={["value", "weight"]}
          rows={assets}
          getRowKey={({ id }) => id}
          columns={[
            {
              id: "asset",
              header: "Position",
              className: "w-[25%]",
              render: ({ name, detail }) => (
                <>
                  <span className="font-medium">{name}</span>
                  {detail && (
                    <span className="block text-xs text-muted-foreground">
                      {detail}
                    </span>
                  )}
                </>
              ),
            },
            {
              id: "balance",
              header: "Units / balance",
              render: (row) => row.balance,
            },
            {
              id: "value",
              header: `Value · ${accountCurrency}`,
              render: (row) => row.value,
            },
            {
              id: "weight",
              header: "Current weight",
              render: ({ weight }) => formatPercent(weight, 2, "Unavailable"),
            },
            {
              id: "valuation",
              header: "Valuation",
              render: (row) => row.valuation,
            },
          ]}
        />
      )}
      {hasCash && (
        <details className="rounded-xl border bg-card px-4 py-3.5">
          <summary className="cursor-pointer rounded-sm text-sm focus-visible:outline-ring">
            <span className="ml-1 font-semibold">Total cash</span>
            <span className="ml-2 tabular-nums text-muted-foreground">
              {formatPercent(
                overview.current_cash_weight ?? null,
                2,
                "Weight unavailable",
              )}
              {cashTarget !== null &&
                ` · ${formatPercent(cashTarget, 2)} target`}
            </span>
          </summary>
          <div className="mt-3 space-y-3 border-t pt-3">
            {overview.cash_allocation_gap != null && (
              <p className="text-xs text-muted-foreground">
                Gap to cash target · {formatGap(overview.cash_allocation_gap)}
              </p>
            )}
            {cash.length ? (
              <dl className="divide-y text-sm">
                {cash.map((row) => (
                  <div
                    key={row.currency}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 py-2"
                  >
                    <dt className="font-medium">{row.currency} cash</dt>
                    <dd className="text-right font-medium tabular-nums">
                      {formatCurrency(row.balance, row.currency)}
                      {row.currency !== accountCurrency && (
                        <span className="block text-xs text-muted-foreground">
                          {row.base_market_value == null
                            ? statusLabel(row.valuation_status)
                            : formatCurrency(
                                row.base_market_value,
                                accountCurrency,
                              )}
                        </span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-xs text-muted-foreground">
                Currency balances unavailable.
              </p>
            )}
          </div>
        </details>
      )}
      {!assets.length && !hasCash && (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No standalone securities or cash balances available.
        </p>
      )}
    </section>
  );
}
