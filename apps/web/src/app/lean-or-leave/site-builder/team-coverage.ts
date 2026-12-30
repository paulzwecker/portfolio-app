import { departmentStaff } from "./department-staff";
import {
  isMachine,
  names,
  shiftName,
  type Asset,
  type Person,
  type Site,
  type Shift,
} from "./model";
import { vehicleTypes, type TeamKind, type ResourceStatus } from "./resources";
import { availableStations } from "./resource-capacity";
import { clock, weekdays, legacyShiftAt, rosterAt } from "./shift-model";
import { staffing } from "./staffing";

export type Role = TeamKind | "Production";
export type Station = Pick<Asset, "name" | "id" | "crew"> & {
  group: string;
  status?: ResourceStatus;
  typeLabel?: string;
};
export const shifts: Shift[] = ["Früh", "Spät", "Nacht"];

export function coverageAt(
  site: Site,
  machines: Station[],
  roster: Person[],
  at: number,
) {
  const row = staffing(machines, rosterAt(site, roster, at), legacyShiftAt(at));
  const gaps = machines.flatMap((station) => {
    const missing = station.crew - row.assigned.get(station.id)!.length;
    return missing > 0 ? [{ station, missing }] : [];
  });
  return { ...row, gaps };
}

// The same matrix drives People, setup gaps and the readiness check. An
// offline resource keeps its qualifications but contributes no open position.
export function rosterCoverage(site: Site, role: Role) {
  const members = role === "Production" ? site.people : site.teams?.[role];
  const roster = members ?? [];
  const assumed =
    role !== "Production" && !members ? departmentStaff(site)[role] : undefined;
  const inventory = role === "Lab" ? site.labDevices : site.vehicles;
  const machines: Station[] =
    role === "Production"
      ? site.assets
          .filter(isMachine)
          .map((m) => ({ ...m, group: names[m.kind] }))
      : (inventory ?? []).map((r) => ({
          ...r,
          group: role === "Lab" ? "Lab equipment" : "Transport vehicles",
          crew: r.status === "available" ? 1 : 0,
          typeLabel: "type" in r ? vehicleTypes[r.type] : "Device",
        }));
  // Setup checks use the first Monday at 06:00, 14:00 and 22:00.
  // Never count the legacy fallback shift of a rotating member as a duty.
  const rotating = roster.some((person) => person.rotation);
  const coverage = shifts.map((_, index) =>
    coverageAt(site, machines, roster, index * 480),
  );
  const unassigned =
    role === "Lab" ? availableStations(site)?.unassigned : undefined;
  return {
    role,
    roster,
    machines,
    coverage,
    rotating,
    assumed,
    tracked: !!inventory,
    unassigned,
  };
}

type Coverage = ReturnType<typeof rosterCoverage>;

function supportTeams(site: Site) {
  return (["Warehouse", "Lab"] as const).flatMap((team) =>
    site.teams?.[team] ? [{ team, ...rosterCoverage(site, team) }] : [],
  );
}

export function teamCoverageGaps(site: Site) {
  return supportTeams(site).flatMap(({ team, coverage, rotating }) =>
    coverage.flatMap(({ shift, filled, required, gaps }) => {
      if (!gaps.length) return [];
      const names = gaps
        .slice(0, 3)
        .map(({ station }) => station.name)
        .join(", ");
      return [
        {
          team,
          shift,
          label: team + " · " + shiftName[shift] + " shift",
          message: `${rotating ? "First Monday at shift start · " : ""}${filled} of ${required} covered. Check qualifications and assignments for ${names}${gaps.length > 3 ? " and " + (gaps.length - 3) + " more" : ""}.`,
          tab: 2 as const,
        },
      ];
    }),
  );
}

const units = (role: Role, count?: number) =>
  (role === "Lab" ? "device" : "vehicle") + (count === 1 ? "" : "s");

export function teamCoverageNotes(site: Site): string[] {
  return supportTeams(site).flatMap(({ team, roster, coverage, rotating }) => {
    if (!roster.length) return [team + " has no staff on any shift."];
    const short = coverage.filter((row) => row.gaps.length);
    if (!short.length) return [];
    const detail = short.map(
      ({ shift, filled, required }) =>
        shiftName[shift] + " " + filled + "/" + required,
    );
    return [
      team +
        " · " +
        units(team) +
        " covered by qualified staff" +
        (rotating ? " on the first Monday at shift start" : "") +
        " · " +
        detail.join(", ") +
        ".",
    ];
  });
}

// Share only aggregate counts and predefined vehicle categories. Personal
// names, resource names and IDs stay out of the assistant's location string.
export function coverageContext(
  model: Coverage,
  selected?: Shift,
  snapshot?: { at: number; row: ReturnType<typeof coverageAt> },
) {
  const { role, machines, coverage, assumed, tracked, unassigned } = model;
  if (snapshot) {
    const { at, row } = snapshot;
    const min = at + 360;
    const gap = row.gaps[0];
    return [
      "Week " +
        (Math.floor(min / 10080) + 1) +
        " · " +
        weekdays[Math.floor(min / 1440) % 7] +
        " " +
        clock(min % 1440),
      role !== "Production" &&
        (tracked
          ? row.required +
            " of " +
            machines.length +
            " " +
            units(role, machines.length) +
            " available"
          : "No resource register"),
      unassigned ? unassigned + " without a lab" : "",
      row.people.length + " on duty",
      row.filled + "/" + row.required + " covered",
      gap?.station.typeLabel && "Gap · " + gap.station.typeLabel,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const firstGap = coverage.find((row) => row.shift === selected)?.gaps[0];
  const people = coverage.map(
    (row) => assumed?.[row.shift] ?? row.people.length,
  );
  const covered = coverage.map((row) => row.filled);
  const required = coverage[0].required;
  return [
    tracked
      ? `${required} of ${machines.length} ${units(role, machines.length)} available`
      : "No resource register",
    unassigned ? unassigned + " without a lab" : "",
    model.rotating
      ? "First Monday at shift start · Early/Late/Night"
      : "Early/Late/Night",
    people.join("/") + (assumed ? " planned positions" : " people"),
    !assumed && required ? covered.join("/") + " covered" : "",
    firstGap && selected
      ? shiftName[selected] + " gap · " + firstGap.station.typeLabel
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
