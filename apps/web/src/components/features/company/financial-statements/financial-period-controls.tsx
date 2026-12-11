import type { CompanyFinancialStatements } from "@/lib/domain-contracts";
import { Button } from "@/components/ui/button";

type PeriodType = CompanyFinancialStatements["period_type"];

const periodOptions = {
  ANNUAL: { label: "Annual", range: [5, 10, 20, 40], unit: "years" },
  HALF_YEAR: { label: "Half-year", range: [4, 8, 16, 24], unit: "half-years" },
  QUARTERLY: { label: "Quarterly", range: [8, 16, 24, 40], unit: "quarters" },
} as const;

export function FinancialPeriodControls({
  periodType,
  reportedHalfYears,
  onPeriodType,
  range,
  onRange,
  cutoff,
  onCutoff,
}: {
  periodType: PeriodType;
  reportedHalfYears: boolean;
  onPeriodType: (value: PeriodType) => void;
  range: number;
  onRange: (value: number) => void;
  cutoff: string;
  onCutoff: (value: string) => void;
}) {
  const periods: PeriodType[] =
    reportedHalfYears || periodType === "HALF_YEAR"
      ? ["ANNUAL", "HALF_YEAR", "QUARTERLY"]
      : ["ANNUAL", "QUARTERLY"];
  const { range: ranges, unit } = periodOptions[periodType];
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div
        className="inline-flex rounded-lg bg-muted p-1 gap-0.5"
        role="group"
        aria-label="Financial period type"
      >
        {periods.map((value) => (
          <Button
            key={value}
            size="sm"
            variant="ghost"
            className={
              value === periodType
                ? "bg-card shadow-sm hover:bg-card"
                : "text-muted-foreground"
            }
            aria-pressed={value === periodType}
            onClick={() => onPeriodType(value)}
          >
            {periodOptions[value].label}
          </Button>
        ))}
      </div>
      <label className="text-xs font-medium">
        History
        <select
          aria-label="Financial history range"
          value={range}
          onChange={(event) => onRange(Number(event.target.value))}
          className="ml-2 h-9 rounded-md border bg-card px-2 text-sm"
        >
          {ranges.map((n) => (
            <option key={n} value={n}>
              {n} {unit}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-medium">
        As of
        <input
          type="date"
          aria-label="App knowledge cutoff"
          value={cutoff}
          onChange={(event) => onCutoff(event.target.value)}
          className="ml-2 h-9 max-w-full rounded-md border bg-card px-2 text-sm"
        />
      </label>
      {cutoff && (
        <Button size="sm" variant="ghost" onClick={() => onCutoff("")}>
          Latest known
        </Button>
      )}
    </div>
  );
}
