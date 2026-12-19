import type { components } from "@portfolio/contracts";

export type Analysis = components["schemas"]["PlantAnalysis"];
export type Kind = "water" | "feed";

export type CareEvent = {
  kind: Kind;
  date: string;
  due: string;
  result: "done" | "moist" | "defer";
  next: string;
};

export type Photo = {
  id: string;
  date: string;
  image: string;
  analysis: Analysis | null;
  note: string;
};

export type Plant = {
  id: string;
  name: string;
  species: string;
  room: string;
  waterDays: number;
  feedDays: number;
  waterDue: string;
  feedDue: string;
  feedPaused: boolean;
  events: CareEvent[];
  photos: Photo[];
};

function interval(value: unknown, min: number, max: number) {
  return (
    value === null ||
    (typeof value === "number" &&
      Number.isInteger(value) &&
      value >= min &&
      value <= max)
  );
}

function prose(value: unknown, max: number) {
  return typeof value === "string" && value.length <= max && !!value.trim();
}

// Validate both API responses and saved observations from imported backups.
export function isAnalysis(value: unknown): value is Analysis {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    Object.keys(row).length === 8 &&
    (row.species === "" || prose(row.species, 100)) &&
    (row.confidence === "low" ||
      row.confidence === "medium" ||
      row.confidence === "high") &&
    prose(row.observation, 500) &&
    (row.concern === "none" ||
      row.concern === "watch" ||
      row.concern === "urgent" ||
      row.concern === "unclear") &&
    prose(row.action, 500) &&
    interval(row.water_days, 1, 90) &&
    interval(row.feed_days, 7, 365) &&
    prose(row.reason, 400)
  );
}
