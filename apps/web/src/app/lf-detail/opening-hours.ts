const berlin = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  hourCycle: "h23",
});
const weekdays = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const dayMs = 86_400_000;

// https://im.baden-wuerttemberg.de/de/service/feiertage
const fixedClosures: Record<string, string | undefined> = {
  "01-01": "Neujahr",
  "01-06": "Heilige Drei Könige",
  "05-01": "Tag der Arbeit",
  "10-03": "Tag der Deutschen Einheit",
  "11-01": "Allerheiligen",
  "12-25": "1. Weihnachtsfeiertag",
  "12-26": "2. Weihnachtsfeiertag",
  // Additional workshop closures.
  "12-24": "Heiligabend",
  "12-31": "Silvester",
};
const daysFromEaster: Record<number, string | undefined> = {
  [-2]: "Karfreitag",
  1: "Ostermontag",
  39: "Christi Himmelfahrt",
  50: "Pfingstmontag",
  60: "Fronleichnam",
};

// Gregorian computus: find the first Sunday after the ecclesiastical full moon.
function easterSunday(year: number) {
  const century = Math.floor(year / 100);
  const cycle = year % 19;
  const epact =
    (19 * cycle +
      15 +
      century -
      Math.floor(century / 4) -
      Math.floor((8 * century + 13) / 25)) %
    30;
  const correction = epact === 29 || (epact === 28 && cycle > 10) ? 1 : 0;
  const fullMoon = new Date(Date.UTC(year, 2, 21 + epact - correction));
  return fullMoon.getTime() + (7 - fullMoon.getUTCDay()) * dayMs;
}

function schedule(timestamp: number) {
  const day = new Date(timestamp);
  const date = day.toISOString().slice(0, 10);
  const weekday = (day.getUTCDay() + 6) % 7;
  const reason =
    fixedClosures[date.slice(5)] ??
    daysFromEaster[(timestamp - easterSunday(day.getUTCFullYear())) / dayMs];
  const close = reason || weekday === 6 ? 0 : weekday === 5 ? 14 : 17;
  return { date, weekday, reason, close };
}

export function getOpeningHours(now: Date) {
  const { year, month, day, hour } = Object.fromEntries(
    berlin.formatToParts(now).map(({ type, value }) => [type, Number(value)]),
  );
  // Use UTC only for arithmetic on Berlin calendar dates, even across DST.
  const today = Date.UTC(year, month - 1, day);
  const { weekday, close } = schedule(today);
  const days = weekdays.map((label, index) => {
    const entry = schedule(today + (index - weekday) * dayMs);
    return {
      label,
      date: entry.date,
      today: index === weekday,
      hours: entry.close ? `8–${entry.close}` : "geschlossen",
      ...(entry.reason && { reason: entry.reason }),
    };
  });

  if (hour >= 8 && hour < close) {
    return {
      open: true,
      short: `Geöffnet bis ${close} Uhr`,
      status: `Jetzt geöffnet · bis ${close} Uhr`,
      days,
    };
  }
  let offset = hour < 8 ? 0 : 1;
  while (!schedule(today + offset * dayMs).close) offset++;
  const next =
    offset === 0
      ? "heute"
      : offset === 1
        ? "morgen"
        : weekdays[(weekday + offset) % 7] + ".";
  return {
    open: false,
    short: `Öffnet ${next} um 8 Uhr`,
    status: `Geschlossen · öffnet ${next} um 8 Uhr`,
    days,
  };
}
