import type { components } from "@portfolio/contracts";
import { last } from "./plan";
import { isAnalysis, type Plant } from "./types";

export async function compress(file: File) {
  if (
    !file.type.startsWith("image/") ||
    file.type === "image/svg+xml" ||
    file.size > 30 * 1024 * 1024
  )
    throw new Error("Bitte wähle ein Foto bis 30 MB.");
  const source = new Image();
  const url = URL.createObjectURL(file);
  try {
    source.src = url;
    await source.decode();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx || !source.naturalWidth || !source.naturalHeight)
      throw new Error();
    for (const size of [1280, 1024, 800]) {
      const scale = Math.min(
        1,
        size / Math.max(source.naturalWidth, source.naturalHeight),
      );
      canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.84);
      if (
        data.startsWith("data:image/jpeg;base64,") &&
        data.length <= 1_000_000
      )
        return data;
    }
    throw new Error();
  } catch {
    throw new Error(
      "Das Foto lässt sich nicht lesen. Versuche ein JPG oder PNG.",
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function analyze(
  image: string,
  plant: Plant,
  today: string,
  signal: AbortSignal,
) {
  const previous = plant.photos.at(-1);
  const data: components["schemas"]["PlantAnalysisRequest"] = {
    image,
    previous: previous?.image ?? null,
    previous_date: previous?.date ?? null,
    today,
    species: plant.species.trim(),
    water_days: plant.waterDays,
    feed_days: plant.feedDays,
    last_water: last(plant, "water", true)?.date ?? null,
    last_feed: last(plant, "feed", true)?.date ?? null,
  };
  const response = await fetch("/api/plants/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.any([signal, AbortSignal.timeout(70000)]),
  });
  if (!response.ok) throw new Error();
  const result: unknown = await response.json();
  if (!isAnalysis(result)) throw new Error();
  return result;
}
