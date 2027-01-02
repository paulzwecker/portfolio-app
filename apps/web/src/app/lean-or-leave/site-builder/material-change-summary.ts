import type { MaterialChange } from "./dynamic-materials";

// One purchase can shrink several times and later disappear. Count its
// final disposition once, and add only the packs and slots actually removed.
export function materialChangeSummary(changes: MaterialChange[]) {
  let releases = 0;
  let transfers = 0;
  let containers = 0;
  let slots = 0;
  const reduced = new Set<string>();
  const cancelled = new Set<string>();
  for (const change of changes) {
    if (change.kind === "release") releases++;
    else if (change.kind === "transfer") transfers++;
    else {
      containers += change.containers;
      slots += change.slots;
      if (change.after > 0) reduced.add(change.lotId);
      else {
        reduced.delete(change.lotId);
        cancelled.add(change.lotId);
      }
    }
  }
  return {
    releases,
    transfers,
    containers,
    slots,
    reduced: reduced.size,
    cancelled: cancelled.size,
  };
}
