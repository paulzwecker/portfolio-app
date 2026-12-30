import { clock, rosterAt } from "./shift-model";
import { shiftMinutes } from "./shift-policy";
import { rosterCounts } from "./resources";
import {
  flowOwners,
  isMachine,
  shiftName,
  type Asset,
  type FlowOwner,
  type Shift,
  type Site,
} from "./model";
import type { ProcessBlock } from "./process-v7";

export const departments = flowOwners.filter((owner) => owner !== "Production");
export type Department = (typeof departments)[number];
export type DepartmentStaff = Record<Department, Record<Shift, number>>;

// Staffed positions available to process blocks, not machine operators or
// anonymous equipment slots. Existing plants start with editable assumptions.
export function departmentStaff(site: Site): DepartmentStaff {
  const allShifts = (count: number) => ({
    Früh: count,
    Spät: count,
    Nacht: count,
  });
  const counts = site.departmentStaff ?? {
    Planning: allShifts(1),
    Purchasing: allShifts(1),
    Warehouse: allShifts(2),
    Lab: allShifts(2),
    Quality: allShifts(1),
    Maintenance: allShifts(1),
  };
  // An explicit roster, including an empty one, replaces assumed positions.
  if (!site.teams) return counts;
  return {
    ...counts,
    ...(site.teams.Lab && { Lab: rosterCounts(site.teams.Lab) }),
    ...(site.teams.Warehouse && {
      Warehouse: rosterCounts(site.teams.Warehouse),
    }),
  };
}

// A standalone process trial holds one first-Monday roster throughout.
// The production calendar uses the actual minute at every handover.
export const trialAt: Record<Shift, number> = {
  Früh: 0,
  Spät: shiftMinutes,
  Nacht: 2 * shiftMinutes,
};
export const trialTime = (shift: Shift) => clock(trialAt[shift] + 360);

export function trialDepartment(site: Site, owner: Department) {
  const team =
    owner === "Lab" || owner === "Warehouse" ? site.teams?.[owner] : undefined;
  if (!team?.some((p) => p.rotation))
    return { rotating: false, counts: departmentStaff(site)[owner] };
  const count = (shift: Shift) => rosterAt(site, team, trialAt[shift]).length;
  return {
    rotating: true,
    counts: { Früh: count("Früh"), Spät: count("Spät"), Nacht: count("Nacht") },
  };
}

export function validDepartmentStaff(value?: DepartmentStaff) {
  if (value === undefined) return true;
  const shifts = Object.keys(shiftName) as Shift[];
  return (
    !!value &&
    typeof value === "object" &&
    Object.keys(value).length === departments.length &&
    departments.every((owner) => {
      const row = value[owner];
      return (
        !!row &&
        typeof row === "object" &&
        Object.keys(row).length === shifts.length &&
        shifts.every(
          (s) => Number.isInteger(row[s]) && row[s] >= 0 && row[s] <= 99,
        )
      );
    })
  );
}

// A deliberately machine-qualified move (e.g. dropping a roll at the line)
// stays with production. Generic deliveries and tests use dedicated teams.
export function defaultOwner(b: ProcessBlock, asset?: Asset): FlowOwner {
  switch (b.flowRole) {
    case "purchase":
      return "Purchasing";
    case "demand":
      return "Planning";
    case "quarantine":
    case "release":
      return "Quality";
    case "receipt":
    case "putaway":
    case "reserve":
    case "pick":
    case "issue":
      return "Warehouse";
  }
  if (asset?.kind === "lab") return "Lab";
  if (b.skillId || (asset && isMachine(asset))) return "Production";
  return b.kind === "transport" ? "Warehouse" : "Production";
}
