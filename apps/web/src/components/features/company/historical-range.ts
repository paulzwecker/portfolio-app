export type HistoricalRange = "30D" | "90D" | "1Y" | "3Y" | "ALL";

export function parseTime(value: string | null | undefined) {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function rangeStart(range: HistoricalRange, end: number) {
  if (range === "ALL") return null;
  const days = { "30D": 30, "90D": 90, "1Y": 365, "3Y": 1095 }[range];
  return end - days * 24 * 60 * 60 * 1000;
}

export function filterByHistoricalRange<T>(
  values: T[],
  range: HistoricalRange,
  getTime: (value: T) => string | null | undefined,
) {
  if (range === "ALL" || values.length === 0) return values;
  const times = values
    .map((value) => parseTime(getTime(value)))
    .filter((time): time is number => time !== null);
  if (times.length === 0) return values;
  const start = rangeStart(range, Math.max(...times));
  if (start === null) return values;
  return values.filter((value) => {
    const time = parseTime(getTime(value));
    return time === null || time >= start;
  });
}
