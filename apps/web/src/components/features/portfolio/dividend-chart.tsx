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
  points: GainHistory["points"],
  period: Period,
  start: number,
  end: number,
) {
  const buckets = new Map<string, number | null>();
  for (const point of points) {
    const time = Date.parse(point.day);
    if (time < start || time > end) continue;
    const day = new Date(time);
    const year = day.getUTCFullYear();
    const label =
      period === "All"
        ? String(year)
        : period === "1Y"
          ? `Q${1 + Math.floor(day.getUTCMonth() / 3)} ${year}`
          : monthName.format(day);
    const previous = buckets.has(label) ? buckets.get(label) : 0;
    // The API rounds each day's settled EUR income to cents.
    buckets.set(
      label,
      previous == null || point.net_dividends == null
        ? null
        : previous + Math.round(Number(point.net_dividends) * 100),
    );
  }
  return Array.from(buckets, ([label, cents]) => ({
    label,
    amount: cents == null ? null : cents / 100,
  }));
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
  const raw =
    history.securities_source === "TRANSACTIONS" &&
    history.points.some((p) => p.net_dividends !== undefined);
  const buckets = raw
    ? dividendBuckets(history.points, period, start, end)
    : [];
  const values = buckets.map((b) => b.amount ?? 0);
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const span = high - low || 1;
  const through = history.points.at(-1)?.day;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-medium">Recorded net dividends · EUR</h3>
        <div
          role="group"
          aria-label="Dividend chart period"
          className="flex gap-0.5 rounded-lg bg-muted p-1"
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
            {through && `Journal through ${marketDate(through)}.`}
          </p>
          {history.provisional.length > 0 && (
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
