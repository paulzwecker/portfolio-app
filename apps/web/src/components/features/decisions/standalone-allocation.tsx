import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import {
  formatCurrency,
  formatPercent,
  quantity,
  statusLabel,
} from "@/lib/display";
import type { Overview } from "@/lib/domain-contracts";
import { cn } from "@/lib/utils";
import { formatGap } from "../portfolio/allocation-review";

type AllocationAsset = {
  id: string;
  name: string;
  detail?: string;
  balance: string;
  value: string;
  weight: string | null;
  valuation: string;
  totalCash?: boolean;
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
  for (const cash of overview.cash_valuations) {
    assets.push({
      id: `cash:${cash.currency}`,
      name: `${cash.currency} cash`,
      balance: formatCurrency(cash.balance, cash.currency),
      value: formatCurrency(cash.base_market_value, accountCurrency),
      weight: cash.portfolio_weight ?? null,
      valuation: statusLabel(cash.valuation_status),
    });
  }
  if (
    overview.cash_valuations.length ||
    cashTarget != null ||
    overview.current_cash_weight != null
  ) {
    assets.push({
      id: "cash:total",
      name: "Total cash",
      balance: "—",
      value: "—",
      weight: overview.current_cash_weight ?? null,
      valuation: "—",
      totalCash: true,
    });
  }

  return (
    <section aria-labelledby="standalone-allocation" className="space-y-2">
      <h3 id="standalone-allocation" className="text-lg font-semibold">
        Standalone securities and cash
      </h3>
      <ResponsiveDataTable
        caption="Standalone securities and cash allocation"
        rows={assets}
        getRowKey={({ id }) => id}
        columns={[
          {
            id: "asset",
            header: "Position",
            className: "w-[25%]",
            render: ({ name, detail, totalCash }) => (
              <>
                <span
                  className={cn("font-medium", totalCash && "font-semibold")}
                >
                  {name}
                </span>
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
            id: "target",
            header: "Target weight",
            render: ({ totalCash }) =>
              totalCash ? formatPercent(cashTarget, 2) : "—",
          },
          {
            id: "gap",
            header: "Gap",
            render: ({ totalCash }) =>
              totalCash ? formatGap(overview.cash_allocation_gap ?? null) : "—",
          },
          {
            id: "valuation",
            header: "Valuation",
            render: (row) => row.valuation,
          },
        ]}
      />
    </section>
  );
}
