import { describe, expect, it, vi } from "vitest";
import { downloadGarden, readBackup, readGarden } from "./storage";
import type { Plant } from "./types";

const event = {
  kind: "water",
  result: "moist",
  date: "2024-02-28",
  due: "2024-02-27",
  next: "2024-02-29",
} as const;

const photo = {
  id: crypto.randomUUID(),
  date: event.date,
  image: "data:image/jpeg;base64," + btoa("\xff\xd8\xff\xe0\xff\xd9"),
  note: "Nordfenster",
  analysis: {
    species: "Efeutute",
    confidence: "medium",
    observation: "Grüne Blätter",
    concern: "none",
    action: "Erde prüfen",
    water_days: 7,
    feed_days: null,
    reason: "Kein eindeutiger Handlungsbedarf",
  },
} as const;

const plant: Plant = {
  id: crypto.randomUUID(),
  name: "Meine Efeutute",
  species: "Efeutute",
  room: "",
  waterDays: 7,
  feedDays: 120,
  waterDue: event.next,
  feedDue: "2024-04-01",
  feedPaused: false,
  events: [event, { ...event, kind: "feed", result: "done" }],
  photos: [photo, { ...photo, id: crypto.randomUUID(), analysis: null }],
};

function backup(plants: unknown[], version = 1) {
  return new File(
    [JSON.stringify({ format: "blattwerk", version, plants })],
    "sicherung.json",
  );
}

describe("Blattwerk backups", () => {
  it("round trips photos, observations and independent actions on one day", async () => {
    const link = { href: "", download: "", click: vi.fn() };
    vi.stubGlobal("document", { createElement: () => link });
    downloadGarden([plant], event.date);
    expect(link.click).toHaveBeenCalledOnce();
    expect(link.download).toBe("blattwerk-2024-02-28.json");
    const download = await fetch(link.href);
    const file = new File([await download.blob()], link.download);
    await expect(readBackup(file)).resolves.toEqual([plant]);
    URL.revokeObjectURL(link.href);
  });

  it("rejects unknown versions, duplicate plants and unreadable files", async () => {
    for (const file of [
      backup([plant], 2),
      backup([plant, plant]),
      new File(["{"], "broken.json"),
    ]) {
      await expect(readBackup(file)).rejects.toThrow(
        "Keine gültige Blattwerk-Sicherung",
      );
    }
  });

  it.each([
    { id: "index" },
    { name: " " },
    { waterDays: 0 },
    { feedDays: 7.5 },
    { waterDue: "2025-02-29" },
    { events: [event, event] },
    { events: [{ ...event, date: "2999-02-01", next: "2999-02-02" }] },
    { events: [{ ...event, kind: "feed" }] },
    { events: [{ ...event, next: event.date }] },
    { events: [event, { ...event, date: "2024-02-27" }] },
    { photos: [photo, photo] },
    { photos: [{ ...photo, image: "https://example.com/image.jpg" }] },
    { photos: [{ ...photo, image: "data:image/jpeg;base64,/9j/AA==" }] },
    { photos: [{ ...photo, analysis: { ...photo.analysis, water_days: -1 } }] },
  ])("rejects invalid plant data, case %#", async (changes) => {
    await expect(
      readBackup(backup([{ ...plant, ...changes }])),
    ).rejects.toThrow("Keine gültige Blattwerk-Sicherung");
  });

  it("reports unavailable storage rather than pretending the garden is empty", async () => {
    vi.stubGlobal("indexedDB", undefined);
    await expect(readGarden()).rejects.toThrow("Gerätespeicher");
  });
});
