import { sameDecimal } from "@/lib/model-decimal";
import { formatCurrency, formatPercent } from "@/lib/display";
import type { FinancialModelCalculationOutputs } from "@/lib/domain-contracts";

export type ComparableFinancialOutputs = Pick<
  FinancialModelCalculationOutputs,
  | "bear_fv"
  | "base_fv"
  | "bull_fv"
  | "weighted_fv"
  | "weighted_upside"
  | "expected_cash_flow_irr"
  | "hurdle"
  | "expected_excess"
>;

const outputRows: Array<{
  field: keyof ComparableFinancialOutputs;
  label: string;
  ratio?: boolean;
}> = [
  { field: "bear_fv", label: "Bear fair value" },
  { field: "base_fv", label: "Base fair value" },
  { field: "bull_fv", label: "Bull fair value" },
  { field: "weighted_fv", label: "Weighted fair value" },
  { field: "weighted_upside", label: "Weighted upside", ratio: true },
  {
    field: "expected_cash_flow_irr",
    label: "Expected cash-flow IRR",
    ratio: true,
  },
  { field: "hurdle", label: "Hurdle", ratio: true },
  { field: "expected_excess", label: "Expected excess", ratio: true },
];

function display(value: string | null, ratio: boolean, currency: string) {
  return ratio
    ? formatPercent(value, 2, "Unavailable")
    : formatCurrency(value, currency, 2, "Not supplied");
}

export function FinancialOutputComparison({
  output,
  currency,
  previous,
  returnLabel,
}: {
  output: ComparableFinancialOutputs;
  returnLabel?: string;
  currency: string;
  previous?: ComparableFinancialOutputs | null;
}) {
  return (
    <div className="min-w-0 overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <caption className="sr-only">Model outputs in {currency}</caption>
        <thead className="bg-muted/60 text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="p-2.5 text-left font-medium">
              Measure
            </th>
            {previous !== undefined && (
              <th scope="col" className="p-2.5 text-right font-medium">
                Accepted
              </th>
            )}
            <th scope="col" className="p-2.5 text-right font-medium">
              {previous === undefined ? "Value" : "Proposed"}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {outputRows.map(({ field, label, ratio }) => {
            const changed =
              previous != null && !sameDecimal(previous[field], output[field]);
            return (
              <tr key={field} className={changed ? "bg-primary/5" : undefined}>
                <th scope="row" className="p-2.5 text-left font-medium">
                  {field === "expected_cash_flow_irr" && returnLabel
                    ? returnLabel
                    : label}
                  {changed && (
                    <span className="ml-1.5 text-xs text-primary">Changed</span>
                  )}
                </th>
                {previous !== undefined && (
                  <td className="p-2.5 text-right tabular-nums text-muted-foreground">
                    {previous === null
                      ? "No accepted baseline"
                      : display(previous[field], !!ratio, currency)}
                  </td>
                )}
                <td className="p-2.5 text-right font-medium tabular-nums">
                  {display(output[field], !!ratio, currency)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
