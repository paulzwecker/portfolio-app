import type { WeekEvent } from "./week-model";

// Consolidated cargo still has a single physical vehicle event. A drill-down
// on any one of the rolls should find that same trip.
export function carries(event: WeekEvent, itemId: string): boolean {
  return event.itemId === itemId || !!event.itemIds?.includes(itemId);
}
