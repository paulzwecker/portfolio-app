export const pct = (value: string | null, missing = "Unavailable") =>
  value === null ? missing : value + "%";
export function calendarDate(day: string, monthOnly = false) {
  return new Intl.DateTimeFormat("en-GB", {
    day: monthOnly ? undefined : "numeric",
    month: monthOnly ? "long" : "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(day + (monthOnly ? "-01" : "") + "T00:00:00Z"));
}
export function shiftMonth(month: string, offset: number) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}
