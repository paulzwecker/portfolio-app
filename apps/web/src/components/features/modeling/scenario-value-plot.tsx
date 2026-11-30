import {
  formatCurrency,
  formatNumber,
  formatPercent,
  marketDate,
} from "@/lib/display";
import type { DcfScenario } from "@/lib/domain-contracts";

type Case = {
  scenario: DcfScenario;
  value: string | null;
  probability: string | null;
};

function finiteValue(value: string | null) {
  if (value == null || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Positions are display coordinates. Every price, valuation and probability comes from the API. */
export function ScenarioValuePlot({
  cases,
  currency,
  close,
  closeDate,
  selected,
  onSelect,
}: {
  cases: Case[];
  currency: string | null;
  close: string | null;
  closeDate: string | null;
  selected: DcfScenario;
  onSelect: (scenario: DcfScenario) => void;
}) {
  const marks = cases.map((row) => finiteValue(row.value));
  const comparableClose = closeDate ? finiteValue(close) : null;
  const points = [...marks, comparableClose].filter(
    (n): n is number => n != null,
  );
  const min = Math.min(...points),
    max = Math.max(...points);
  const span = max - min;
  const position = (n: number) => (span > 0 ? 5 + 90 * ((n - min) / span) : 50);
  const quotePosition =
    comparableClose === null ? null : position(comparableClose);
  const amount = (v: string | null) =>
    currency ? formatCurrency(v, currency, 2, "—") : formatNumber(v, 2, "—");
  const track =
    "grid grid-cols-[3.5rem_minmax(2rem,1fr)_5.5rem] items-center gap-2 px-2.5 sm:grid-cols-[4.25rem_minmax(3rem,1fr)_6.75rem]";
  return (
    <div role="group" aria-label="Valuation scenarios" className="space-y-1">
      {cases.map(({ scenario, value, probability }, index) => {
        const n = marks[index];
        return (
          <button
            type="button"
            key={scenario}
            aria-pressed={scenario === selected}
            onClick={() => onSelect(scenario)}
            aria-label={`${scenario} ${formatPercent(probability, 1, "weight unavailable")} · fair value ${value === null ? "unavailable" : amount(value)}`}
            className={`${track} w-full rounded-md border py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected === scenario ? "border-primary/40 bg-primary/5" : "border-transparent hover:bg-muted/45"}`}
          >
            <span>
              <span className="block text-sm font-semibold capitalize">
                {scenario.toLowerCase()}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {formatPercent(probability, 1, "—")}
              </span>
            </span>
            <span aria-hidden="true" className="relative h-8">
              <span className="absolute inset-x-0 top-1/2 border-t border-border" />
              {quotePosition !== null && (
                <span
                  className="absolute inset-y-0 border-l border-dashed border-muted-foreground"
                  style={{ left: `${quotePosition}%` }}
                />
              )}
              {n !== null && (
                <span
                  className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary ${scenario === selected ? "bg-primary" : "bg-card"}`}
                  style={{ left: `${position(n)}%` }}
                />
              )}
            </span>
            <span className="break-words text-right text-sm font-semibold tabular-nums">
              {amount(value)}
            </span>
          </button>
        );
      })}
      {points.length > 0 && (
        <div
          aria-hidden="true"
          className={`${track} text-[11px] tabular-nums text-muted-foreground`}
        >
          <div
            className={`col-start-2 flex ${span ? "justify-between" : "justify-center"}`}
          >
            <span>{formatNumber(String(min), 2)}</span>
            {span > 0 && <span>{formatNumber(String(max), 2)}</span>}
          </div>
        </div>
      )}
      {quotePosition !== null && closeDate && (
        <p className="flex flex-wrap items-center gap-x-2 pt-1 text-xs text-muted-foreground">
          <span
            aria-hidden="true"
            className="w-6 border-t border-dashed border-muted-foreground"
          />
          Price at acceptance{" "}
          <span className="font-medium tabular-nums text-foreground">
            {amount(close)}
          </span>{" "}
          · {marketDate(closeDate)}
        </p>
      )}
    </div>
  );
}
