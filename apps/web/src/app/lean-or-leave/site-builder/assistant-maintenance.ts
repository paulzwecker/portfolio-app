import { defaultService, scheduled } from "./maintenance-policy";
import type { Asset, Part } from "./model";

function matches(parts: Part[], name: string) {
  const canonical = (s: string) => s.trim().normalize("NFC").toLowerCase();
  return parts.filter((p) => canonical(p.name) === canonical(name));
}

function serviceLabel(part: Part) {
  const s = part.maintenance;
  return (
    part.name +
    " every " +
    part.hours +
    " h" +
    (s
      ? (scheduled(s) ? ", scheduled" : ", unscheduled") +
        (s.lastService ? ", last service " + s.lastService : "") +
        ", " +
        (s.staff ?? 1) +
        " staff, " +
        s.elapsed +
        " h elapsed, " +
        s.duration +
        " min, " +
        (s.requiresStop === false ? "no stop" : "stop") +
        (s.requiresCleaning ? ", clean first" : ", no cleaning")
      : ", unscheduled")
  );
}

// Keep the shared equipment entry bounded even for a long component table.
// The local review always identifies the exact component being changed.
export function maintenanceSummary(parts: Part[]) {
  if (!parts.length) return;
  let description = "Components (" + parts.length + ")";
  for (const part of parts) {
    const next = description + " · " + serviceLabel(part);
    if (next.length > 420) return description + " …";
    description = next;
  }
  return description;
}

export function componentReview(asset: Asset | undefined, name: string) {
  const [part] = matches(asset?.parts ?? [], name);
  return part ? serviceLabel(part) : name + " · No component";
}

export function editMaintenance(asset: Asset, values: Map<string, string>) {
  const name = values.get("component");
  if (!name) return;
  const found = matches(asset.parts, name);
  if (found.length > 1)
    throw Error(
      "Several components have this name. Rename one in Equipment first.",
    );
  const part = found[0];
  if (values.get("removeComponent") === "yes") {
    if (!part) throw Error("Select an existing component to remove.");
    asset.parts = asset.parts.filter((p) => p !== part);
    return;
  }
  const interval = values.get("intervalHours");
  if (!part && !interval)
    throw Error("A new component needs its maintenance interval in hours.");
  const next: Part = {
    ...part,
    name: part?.name ?? name,
    hours: interval ? Number(interval.replace(",", ".")) : part.hours,
  };
  const time = values.get("serviceMinutes");
  const schedule = values.get("scheduleService");
  if (time === "none") {
    // Older clients sent this to pause service. Retain the component history.
    if (part?.maintenance)
      next.maintenance = { ...part.maintenance, scheduled: false };
  } else if (
    time ||
    [
      "lastService",
      "serviceStaff",
      "scheduleService",
      "elapsedHours",
      "stopRequired",
      "cleanFirst",
    ].some((k) => values.has(k))
  ) {
    const service = { ...(part?.maintenance ?? defaultService) };
    // Existing "Service … for N minutes" requests opt into scheduling.
    // Other fields are editable independently on an unscheduled component.
    if (schedule || time)
      service.scheduled = schedule ? schedule === "yes" : true;
    if (asset.kind === "rewinder" && scheduled(service))
      throw Error("Rewinder maintenance is for reference only.");
    if (time) service.duration = Number(time);
    const date = values.get("lastService");
    if (date === "none") delete service.lastService;
    else if (date) service.lastService = date;
    if (values.has("serviceStaff"))
      service.staff = Number(values.get("serviceStaff"));
    if (values.has("elapsedHours"))
      service.elapsed = Number(values.get("elapsedHours"));
    if (values.has("stopRequired"))
      service.requiresStop = values.get("stopRequired") === "yes";
    if (values.has("cleanFirst"))
      service.requiresCleaning = values.get("cleanFirst") === "yes";
    next.maintenance = service;
  }
  if (next.maintenance && next.maintenance.elapsed > next.hours)
    throw Error("Hours since service cannot exceed the interval.");
  asset.parts = part
    ? asset.parts.map((p) => (p === part ? next : p))
    : [...asset.parts, next];
}
