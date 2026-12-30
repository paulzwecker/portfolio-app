import { createAsset } from "./example";
import type { Asset, Kind } from "./model";
import { defaultPlace, isPlace } from "./places";

// Assistant and CSV inputs can still describe a handoff by its original
// kind. Only new map objects use the matching floor or rack configuration.
// Set a rack's layout after applying any explicit capacity from the input.
export function createLocation(
  kind: Kind,
  assets: Asset[],
  id?: string,
): Asset {
  if (!isPlace(kind)) return createAsset(kind, assets, id);
  const asset = createAsset(kind === "kanban" ? "rack" : "buffer", assets, id);
  asset.storage = { mode: kind };
  asset.place = defaultPlace(kind);
  return asset;
}
