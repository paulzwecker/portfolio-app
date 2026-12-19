import { add, daysBetween, localDay } from "./plan";
import { isAnalysis, type Plant } from "./types";

export type Garden = { revision: number; plants: Plant[] };
type Index = { revision: number; ids: string[] };

const unavailable =
  "Der Gerätespeicher ist nicht verfügbar. Prüfe die Browser-Einstellungen.";
const full =
  "Zu wenig Speicherplatz. Schaffe Platz auf deinem Gerät und versuche es erneut.";
const stale =
  "Der Pflegeplan wurde in einem anderen Tab geändert. Lade die Seite neu.";

// The index and the changed plant records commit together. Reading that same
// index inside the write transaction prevents stale tabs from losing changes.
async function transact(change?: {
  before: Garden;
  plants: Plant[];
}): Promise<Garden> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("blattwerk", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("garden");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  }).catch(() => {
    throw new Error(unavailable);
  });

  try {
    return await new Promise<Garden>((resolve, reject) => {
      const tx = db.transaction("garden", change ? "readwrite" : "readonly");
      const store = tx.objectStore("garden");
      const request = store.get("index");
      let failure: string | undefined;
      let garden: Garden;
      tx.oncomplete = () => resolve(garden);
      tx.onabort = () =>
        reject(
          new Error(
            failure ??
              (tx.error?.name === "QuotaExceededError" ? full : unavailable),
          ),
        );
      request.onsuccess = () => {
        const { revision, ids }: Index = request.result ?? {
          revision: 0,
          ids: [],
        };
        if (!change) {
          const plants: Plant[] = [];
          garden = { revision, plants };
          ids.forEach((id, i) => {
            const item = store.get(id);
            item.onsuccess = () => {
              if (!item.result) tx.abort();
              else plants[i] = item.result;
            };
          });
          return;
        }
        const { before, plants } = change;
        if (before.revision !== revision) {
          failure = stale;
          tx.abort();
          return;
        }
        const previous = new Map(
          before.plants.map((plant) => [plant.id, plant]),
        );
        for (const plant of plants) {
          if (previous.get(plant.id) !== plant) store.put(plant, plant.id);
          previous.delete(plant.id);
        }
        for (const id of previous.keys()) store.delete(id);
        garden = { revision: revision + 1, plants };
        store.put(
          { revision: garden.revision, ids: plants.map((plant) => plant.id) },
          "index",
        );
      };
    });
  } finally {
    db.close();
  }
}

export function readGarden() {
  return transact();
}

export function saveGarden(before: Garden, plants: Plant[]) {
  return transact({ before, plants });
}

export function downloadGarden(plants: Plant[], today: string) {
  const json = JSON.stringify({ format: "blattwerk", version: 1, plants });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([json], { type: "application/json" }),
  );
  link.download = `blattwerk-${today}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && !!value && !Array.isArray(value);
const text = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length <= max;
const uuid = (value: unknown) =>
  typeof value === "string" &&
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(
    value,
  );
const days = (value: unknown, min: number, max: number) =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max;

function day(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= "0001-01-01" &&
    value < "9999-01-01" &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

function jpeg(value: unknown) {
  if (
    !text(value, 1_000_000) ||
    !value.startsWith("data:image/jpeg;base64,/9j/")
  )
    return false;
  const bytes = atob(value.slice("data:image/jpeg;base64,".length));
  return bytes.endsWith("\xff\xd9");
}

function plant(value: unknown): value is Plant {
  if (
    !record(value) ||
    !uuid(value.id) ||
    !text(value.name, 80) ||
    !value.name.trim() ||
    !text(value.species, 100) ||
    !text(value.room, 100) ||
    !days(value.waterDays, 1, 90) ||
    !days(value.feedDays, 7, 365) ||
    !day(value.waterDue) ||
    !day(value.feedDue) ||
    typeof value.feedPaused !== "boolean" ||
    !Array.isArray(value.events) ||
    !Array.isArray(value.photos)
  )
    return false;

  // An export made just before traveling west may already contain tomorrow's date.
  const latest = add(localDay(), 1);
  const seen = new Set<string>();
  for (const [i, event] of value.events.entries()) {
    if (
      !record(event) ||
      !day(event.date) ||
      event.date > latest ||
      !day(event.due) ||
      !day(event.next) ||
      (i > 0 && event.date < value.events[i - 1].date) ||
      (event.kind !== "water" && event.kind !== "feed") ||
      (event.result !== "done" &&
        event.result !== (event.kind === "water" ? "moist" : "defer")) ||
      !days(daysBetween(event.date, event.next), 1, 365)
    )
      return false;
    const key = event.kind + event.date;
    if (seen.has(key)) return false;
    seen.add(key);
  }

  return (
    value.photos.every(
      (photo, i, photos) =>
        record(photo) &&
        uuid(photo.id) &&
        day(photo.date) &&
        photo.date <= latest &&
        (i === 0 || photo.date >= photos[i - 1].date) &&
        text(photo.note, 500) &&
        jpeg(photo.image) &&
        (photo.analysis === null || isAnalysis(photo.analysis)),
    ) && new Set(value.photos.map((p) => p.id)).size === value.photos.length
  );
}

export async function readBackup(file: File): Promise<Plant[]> {
  try {
    const data: unknown = JSON.parse(await file.text());
    if (
      record(data) &&
      data.format === "blattwerk" &&
      data.version === 1 &&
      Array.isArray(data.plants) &&
      data.plants.every(plant) &&
      new Set(data.plants.map((p) => p.id)).size === data.plants.length
    )
      return data.plants;
  } catch {
    // Don't expose the failing JSON fragment, which may contain private data.
  }
  throw new Error(
    "Keine gültige Blattwerk-Sicherung. Wähle eine exportierte JSON-Datei.",
  );
}
