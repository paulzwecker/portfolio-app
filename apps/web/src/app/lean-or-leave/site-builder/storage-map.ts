import type { Asset, Site, StorageRole } from "./model";
import { hazardOptions, isRoom, storageConditions } from "./storage-layout";
import { visitRegions } from "./storage-uses";

type Role = Exclude<StorageRole, "random">;
export const roleNames: Record<Role, string> = {
  inbound: "Delivery",
  outbound: "Pickup",
  kanban: "Kanban",
};

// This is a visual scale, independent of the selected simulation role.
export function temperatureColor(celsius: number) {
  if (celsius >= 15) return "#edbb29";
  const lightness = Math.min(72, Math.max(26, 55 + celsius));
  return "hsl(211 81% " + lightness + "%)";
}

export function storageMarker(site: Site, a: Asset) {
  const room = isRoom(a);
  if (!room && a.kind !== "rack" && a.kind !== "buffer") return;
  const settings = a.kind === "buffer" ? undefined : storageConditions(site, a);
  // Show a use or permission only if at least one slot still has it.
  // Partition the configured exceptions once, even for large layouts.
  const allowed = new Set(room ? settings?.allowed : []);
  const counts = new Map<Role, number>();
  if (!room) {
    visitRegions(
      a,
      ({ role }, count, permissions) => {
        if (count <= 0) return;
        if (role !== "random")
          counts.set(role, (counts.get(role) ?? 0) + count);
        for (const name of permissions ?? settings?.allowed ?? [])
          allowed.add(name);
      },
      true,
    );
  }
  const permissions = hazardOptions.filter((h) => allowed.has(h));
  const roles = (Object.keys(roleNames) as Role[]).filter((role) =>
    counts.has(role),
  );
  const description = [
    a.capacity + (a.capacity === 1 ? " slot" : " slots"),
    settings && settings.temperatureC + " °C",
    ...roles.map((role) => roleNames[role] + " (" + counts.get(role) + ")"),
    permissions.length ? "Allowed properties · " + permissions.join(", ") : "",
    a.storage?.overrides?.length ? "Local storage overrides" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    temperature: settings?.temperatureC,
    permissions,
    roles,
    description,
  };
}

export type StorageMarker = NonNullable<ReturnType<typeof storageMarker>>;

// Leave the centre of racks free for the label. Rooms keep their icons
// in the same bottom margin as their name, clear of the racks inside.
export function storageFlags(
  marker: StorageMarker | undefined,
  width: number,
  height: number,
  points: boolean,
) {
  const size = height >= 25 ? 17 : 13;
  if (!marker || height < size + 3) return;
  const max = Math.floor((width - 30) / (size + 2));
  if (max < 1) return;
  const flags = [...(points ? marker.roles : []), ...marker.permissions];
  if (!flags.length) return;
  const row = flags.slice(0, max);
  const right = row.length * (size + 2) + 5;
  return { row, right, more: flags.length - row.length, size };
}
