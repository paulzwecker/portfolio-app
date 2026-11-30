import { formatPercent, marketDate } from "@/lib/display";
import type { HoldingDecision } from "@/lib/portfolio-decisions";

export function ModelValueSignals({
  model,
}: {
  model: HoldingDecision["models"][number];
}) {
  const price = model.price === null ? null : Number(model.price);
  const fairValue = Number(model.fair_value);
  const comparable =
    model.price_status === "FRESH" &&
    model.price_date !== null &&
    price !== null &&
    price > 0 &&
    Number.isFinite(price) &&
    Number.isFinite(fairValue);
  return (
    <div className="space-y-1">
      {comparable && (
        <p className="text-xs text-muted-foreground">
          {price === fairValue
            ? "Price at modeled fair value"
            : price < fairValue
              ? "Price below modeled fair value"
              : "Price above modeled fair value"}
        </p>
      )}
      <p>
        {model.return_label}{" "}
        <strong className="tabular-nums">
          {formatPercent(model.modeled_return, 1, "Unavailable")}
        </strong>
      </p>
      {model.review_date && (
        <p className="text-xs text-muted-foreground">
          Reviewed {marketDate(model.review_date)}
        </p>
      )}
      {comparable &&
        model.modeled_return !== null &&
        model.hurdle_met !== null && (
          <p className="text-xs">
            {model.hurdle_met ? "Meets" : "Below"} 15% equity hurdle
          </p>
        )}
    </div>
  );
}
