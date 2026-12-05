import type { GainHistory } from "@/lib/domain-contracts";
import { marketDate } from "@/lib/display";
import { periods, type Period } from "./performance-plot";

const eur = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
});
const monthName = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function dividendBuckets(
  points: ReadonlyArray<{ day: string; net_dividends?: string | null }>,
  period: Period,
  start: number,
  end: number,
) {
  const scale = points.reduce(
    (max, p) => Math.max(max, p.net_dividends?.split(".")[1]?.length ?? 0),
    2,
  );
  const unitsPerCent = BigInt(10) ** BigInt(scale - 2);
  const buckets = new Map<string, bigint | null>();
  for (const point of points) {
    const time = Date.parse(point.day);
    if (time < start || time > end) continue;
    const day = new Date(time);
    const year = day.getUTCFullYear();
    const label =
      period === "All" || period === "2Y" || period === "3Y" || period === "5Y"
        ? String(year)
        : period === "1Y"
          ? `Q${1 + Math.floor(day.getUTCMonth() / 3)} ${year}`
          : monthName.format(day);
    const previous = buckets.get(label);
    if (previous === null || point.net_dividends == null) {
      buckets.set(label, null);
      continue;
    }
    // Exported dividends can contain fractions of a cent. Round each displayed total once.
    const [whole, fraction = ""] = point.net_dividends.split(".");
    const units = BigInt(whole + fraction.padEnd(scale, "0"));
    buckets.set(label, (previous ?? BigInt(0)) + units);
  }
  return Array.from(buckets, ([label, units]) => {
    if (units === null) return { label, amount: null };
    const half = unitsPerCent / BigInt(2);
    const cents = (units + (units < 0 ? -half : half)) / unitsPerCent;
    return { label, amount: Number(cents) / 100 };
  });
}

export function DividendChart({
  history,
  period,
  start,
  end,
  onPeriod,
}: {
  history: GainHistory;
  period: Period;
  start: number;
  end: number;
  onPeriod: (period: Period) => void;
}) {
  const exportHistory = history.account_source === "PARQET_EXPORT";
  const points = exportHistory
    ? (history.account_points ?? [])
    : history.points;
  const raw =
    (exportHistory || history.securities_source === "TRANSACTIONS") &&
    points.some((p) => p.net_dividends !== undefined);
  const buckets = raw ? dividendBuckets(points, period, start, end) : [];
  const values = buckets.map((b) => b.amount ?? 0);
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const span = high - low || 1;
  const through = exportHistory
    ? history.account_export_through
    : points.at(-1)?.day;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-medium">Recorded net dividends · EUR</h3>
        <div
          role="group"
          aria-label="Dividend chart period"
          className="flex flex-wrap gap-0.5 rounded-lg bg-muted p-1"
        >
          {periods.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onPeriod(p)}
              aria-pressed={p === period}
              className="min-h-9 rounded-md px-2.5 text-xs font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground"
            >
              {p}
            </button>
          ))}
        </div>
      </div>
      {buckets.length ? (
        <>
          <div className="mt-4 overflow-x-auto">
            <ul
              aria-label="Net dividends by period"
              className="flex min-w-full gap-2"
            >
              {buckets.map(({ label, amount }) => (
                <li key={label} className="min-w-16 flex-1 text-center text-xs">
                  <div className="relative h-32">
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 border-b border-border"
                      style={{ bottom: `${(-low / span) * 100}%` }}
                    />
                    {amount != null && amount !== 0 && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-1/4 rounded-sm bg-primary"
                        style={{
                          bottom: `${((Math.min(0, amount) - low) / span) * 100}%`,
                          height: `${(Math.abs(amount) / span) * 100}%`,
                        }}
                      />
                    )}
                  </div>
                  <div className="mt-2 text-muted-foreground">{label}</div>
                  <strong className="tabular-nums">
                    {amount == null ? "Unavailable" : eur.format(amount)}
                  </strong>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Settled dividend bookings after recorded withholding.{" "}
            {through &&
              `${exportHistory ? "Parqet activity" : "Journal"} through ${marketDate(through)}.`}
          </p>
          {!exportHistory && history.provisional.length > 0 && (
            <p className="mt-2 text-xs text-warning">
              Dividend review open for {history.provisional.length} positions.
              Recorded totals may be incomplete.
            </p>
          )}
        </>
      ) : (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          No dated dividend history is available for this period.
        </p>
      )}
    </div>
  );
}
