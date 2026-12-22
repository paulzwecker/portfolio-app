import { describe, expect, it } from "vitest";
import { getOpeningHours } from "./opening-hours";

describe("LF Detail opening hours in Karlsruhe", () => {
  it.each([
    ["2026-03-27T06:59:59Z", false, "Geschlossen · öffnet heute um 8 Uhr"],
    ["2026-03-27T07:00:00Z", true, "Jetzt geöffnet · bis 17 Uhr"],
    ["2026-03-27T15:59:59Z", true, "Jetzt geöffnet · bis 17 Uhr"],
    ["2026-03-27T16:00:00Z", false, "Geschlossen · öffnet morgen um 8 Uhr"],
    ["2026-03-28T12:59:59Z", true, "Jetzt geöffnet · bis 14 Uhr"],
    ["2026-03-28T13:00:00Z", false, "Geschlossen · öffnet Mo. um 8 Uhr"],
    ["2026-03-29T08:00:00Z", false, "Geschlossen · öffnet morgen um 8 Uhr"],
    ["2026-03-30T06:00:00Z", true, "Jetzt geöffnet · bis 17 Uhr"],
    ["2026-10-26T06:00:00Z", false, "Geschlossen · öffnet heute um 8 Uhr"],
  ] as const)("uses Berlin time at %s", (timestamp, open, status) => {
    expect(getOpeningHours(new Date(timestamp))).toMatchObject({
      open,
      status,
    });
  });

  it("shows the Berlin week from Monday to Sunday across New Year", () => {
    const { days } = getOpeningHours(new Date("2026-12-27T23:00:00Z"));
    expect(days.map(({ label, date, hours }) => [label, date, hours])).toEqual([
      ["Mo", "2026-12-28", "8–17"],
      ["Di", "2026-12-29", "8–17"],
      ["Mi", "2026-12-30", "8–17"],
      ["Do", "2026-12-31", "geschlossen"],
      ["Fr", "2027-01-01", "geschlossen"],
      ["Sa", "2027-01-02", "8–14"],
      ["So", "2027-01-03", "geschlossen"],
    ]);
    expect(days.filter((day) => day.today)).toEqual([days[0]]);
  });

  it.each([
    ["2026-01-01", "Neujahr"],
    ["2026-01-06", "Heilige Drei Könige"],
    ["2026-04-03", "Karfreitag"],
    ["2026-04-06", "Ostermontag"],
    ["2026-05-01", "Tag der Arbeit"],
    ["2026-05-14", "Christi Himmelfahrt"],
    ["2026-05-25", "Pfingstmontag"],
    ["2026-06-04", "Fronleichnam"],
    ["2026-10-03", "Tag der Deutschen Einheit"],
    ["2026-11-01", "Allerheiligen"],
    ["2026-12-24", "Heiligabend"],
    ["2026-12-25", "1. Weihnachtsfeiertag"],
    ["2026-12-26", "2. Weihnachtsfeiertag"],
    ["2026-12-31", "Silvester"],
    ["2027-03-29", "Ostermontag"],
    ["2049-04-19", "Ostermontag"],
  ])("closes on %s for %s", (date, reason) => {
    const { days, open } = getOpeningHours(new Date(date + "T10:00:00Z"));
    expect(open).toBe(false);
    expect(days.find((day) => day.today)).toMatchObject({
      date,
      hours: "geschlossen",
      reason,
    });
  });

  it.each([
    ["2026-04-04T12:00:00Z", "Di."],
    ["2026-12-23T16:00:00Z", "Mo."],
    ["2026-12-31T05:00:00Z", "Sa."],
  ])(
    "finds the next opening after multiple closures at %s",
    (timestamp, next) => {
      expect(getOpeningHours(new Date(timestamp)).status).toBe(
        `Geschlossen · öffnet ${next} um 8 Uhr`,
      );
    },
  );
});
