import type { GainHistory, ShadowBenchmark } from "@/lib/domain-contracts";
import { dayInMs, type Period } from "./performance-plot";

type DividendPoint = { day: string; net_dividends?: string | null };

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
  points: readonly DividendPoint[],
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

// Full-account and benchmark histories report daily observations. Both series must
// cover a bucket's dated interval to display its total, including a confirmed zero.
export function accountDividendBuckets(
  account: readonly DividendPoint[],
  benchmark: readonly DividendPoint[] | undefined,
  period: Period,
  start: number,
  end: number,
) {
  const sources = [account, benchmark ?? []].filter(
    (source) => source.length > 0,
  );
  const first = Math.max(
    start,
    Math.min(...sources.map((s) => Date.parse(s[0].day))),
  );
  const last = Math.min(
    end,
    Math.max(...sources.map((s) => Date.parse(s[s.length - 1].day))),
  );
  const days: string[] = [];
  for (let time = first; time <= last; time += dayInMs)
    days.push(new Date(time).toISOString().slice(0, 10));

  function byPeriod(source: readonly DividendPoint[]) {
    const byDay = new Map(source.map((p) => [p.day, p]));
    return dividendBuckets(
      days.map((day) => byDay.get(day) ?? { day }),
      period,
      first,
      last,
    );
  }
  const comparison = benchmark ? byPeriod(benchmark) : undefined;
  return byPeriod(account).map((bucket, index) => ({
    ...bucket,
    benchmark: comparison?.[index].amount ?? null,
  }));
}

export function DividendChart({
  history,
  period,
  start,
  end,
  shadow,
}: {
  history: GainHistory;
  period: Period;
  start: number;
  end: number;
  shadow?: ShadowBenchmark | null;
}) {
  const exportHistory = history.account_source === "PARQET_EXPORT";
  const points = exportHistory
    ? (history.account_points ?? [])
    : history.points;
  const buckets = exportHistory
    ? accountDividendBuckets(points, shadow?.points, period, start, end)
    : history.securities_source === "TRANSACTIONS" &&
        points.some((p) => p.net_dividends !== undefined)
      ? dividendBuckets(points, period, start, end).map((bucket) => ({
          ...bucket,
          benchmark: null,
        }))
      : [];
  const comparison = exportHistory && shadow != null;
  const values = buckets
    .flatMap(({ amount, benchmark }) => [amount, benchmark])
    .filter((v) => v !== null);
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const height = (value: number) =>
    high === low ? 50 : 4 + (92 * (value - low)) / (high - low);
  const zero = height(0);
  return (
    <div>
      <h3 className="text-sm font-medium">Net dividends · EUR</h3>
      {buckets.length > 0 && values.length > 0 ? (
        <>
          {comparison && (
            <div
              className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground"
              aria-label="Dividend series"
            >
              <span>
                <span
                  aria-hidden="true"
                  className="mr-1.5 inline-block size-2 rounded-sm bg-primary"
                />
                Actual account
              </span>
              <span>
                <span
                  aria-hidden="true"
                  className="mr-1.5 inline-block w-4 align-middle border-t-2 border-dashed border-chart-2"
                />
                SPYY shadow portfolio
              </span>
            </div>
          )}
          <div className="mt-4 overflow-x-auto">
            <div
              className="relative"
              style={{ minWidth: `${buckets.length * 3.9}rem` }}
            >
              <ul
                aria-label="Net dividends by period"
                className="grid"
                style={{
                  gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))`,
                }}
              >
                {buckets.map(({ label, amount, benchmark }) => (
                  <li key={label} className="min-w-0 text-center text-xs">
                    <div className="relative h-32">
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 border-b border-border"
                        style={{ bottom: `${zero}%` }}
                      />
                      {amount != null && (
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-1/4 rounded-sm bg-primary"
                          style={{
                            bottom: `${Math.min(zero, height(amount))}%`,
                            height:
                              amount === 0
                                ? "2px"
                                : `${Math.abs(height(amount) - zero)}%`,
                          }}
                        />
                      )}
                      {comparison && benchmark != null && (
                        <span
                          aria-hidden="true"
                          className="absolute left-1/2 z-10 size-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-chart-2 ring-1 ring-card"
                          style={{ bottom: `${height(benchmark)}%` }}
                        />
                      )}
                    </div>
                    <div className="mt-1 text-muted-foreground">{label}</div>
                    <div className="font-semibold tabular-nums">
                      <span className="sr-only">Actual account </span>
                      {amount == null ? "Unavailable" : eur.format(amount)}
                    </div>
                    {comparison && (
                      <div className="text-muted-foreground tabular-nums">
                        <span className="sr-only">SPYY </span>
                        {benchmark == null
                          ? "Unavailable"
                          : eur.format(benchmark)}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {comparison && (
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-32 w-full stroke-chart-2"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                >
                  {buckets.map(({ label, benchmark }, i) => {
                    const previous = buckets[i - 1]?.benchmark;
                    if (benchmark == null || previous == null) return null;
                    return (
                      <line
                        key={label}
                        x1={`${(100 * (i - 0.5)) / buckets.length}%`}
                        y1={`${100 - height(previous)}%`}
                        x2={`${(100 * (i + 0.5)) / buckets.length}%`}
                        y2={`${100 - height(benchmark)}%`}
                      />
                    );
                  })}
                </svg>
              )}
            </div>
          </div>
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
