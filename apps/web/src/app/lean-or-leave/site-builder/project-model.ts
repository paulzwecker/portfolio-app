import { resolveResources } from "./resource-sources";
import { readBacklog, type BacklogEntry } from "./backlog-records";
import type { Period } from "./planning-session";
import type { WeekStudy } from "./week-study";
import type { Site } from "./model";
import { codedRoster } from "./coded-roster";
import { pruneEvidence } from "./intake-provenance";
import { parseProject } from "./storage";
import type { WeekPlan, WeekOptions } from "./week-model";
import {
  validPeriod,
  planningIssue,
  validOptions,
  validPlan,
} from "./week-study";
import { planningRoutes } from "./week-defaults";
import { processIssues } from "./week-process";

export type Scenario = {
  plan: WeekPlan;
  options: WeekOptions;
  period?: Period;
  pinned?: WeekStudy;
};
export type ProjectDocument = {
  site: Site;
  study?: Scenario;
  backlog?: BacklogEntry[];
};
export type ProjectKind = "work" | "draft" | "variant";
export type ProjectInfo = {
  id: string;
  work_id: string;
  parent_id: string | null;
  kind: ProjectKind;
  name: string;
  revision: number;
  updated_at: string;
  shared: boolean;
};
export type Project = ProjectInfo & { document: ProjectDocument };
export type Version = { revision: number; label: string; created_at: string };
export const projectKinds = {
  work: "Plant",
  draft: "Draft",
  variant: "Variant",
} as const;
export const isId = (s: unknown): s is string =>
  typeof s === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s);
export const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
export const isVersion = (v: unknown): v is number =>
  Number.isSafeInteger(v) && Number(v) > 0;
export const isToken = (v: unknown): v is string =>
  typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
export function isInfo(v: unknown): v is ProjectInfo {
  return (
    isRecord(v) &&
    isId(v.id) &&
    isId(v.work_id) &&
    (v.parent_id === null || isId(v.parent_id)) &&
    typeof v.name === "string" &&
    typeof v.kind === "string" &&
    Object.hasOwn(projectKinds, v.kind) &&
    isVersion(v.revision) &&
    typeof v.updated_at === "string" &&
    typeof v.shared === "boolean"
  );
}
export function codedSite(site: Site): Site {
  const { Lab, Warehouse } = site.teams ?? {};
  return pruneEvidence({
    ...site,
    people: codedRoster(site.people, "P"),
    ...(site.teams && {
      teams: {
        ...(Lab && { Lab: codedRoster(Lab, "L") }),
        ...(Warehouse && { Warehouse: codedRoster(Warehouse, "W") }),
      },
    }),
  });
}
// Keep outdated plans while the owner repairs a route. Never silently change
// the order mix or reproduce a study against a different plant.
export function routesAvailable(
  site: Site,
  study: Scenario,
  choices = planningRoutes(site).routes,
) {
  const routes = new Set(choices.map((r) => r.id));
  return (
    validPlan(study.plan, routes, "draft") &&
    (!study.options.fasterAsset ||
      site.assets.some((a) => a.id === study.options.fasterAsset))
  );
}
export function compatible(site: Site, study: Scenario) {
  const choices = planningRoutes(site).routes;
  return (
    routesAvailable(site, study, choices) &&
    study.plan.orders.length > 0 &&
    !processIssues(site, study.plan).length &&
    !planningIssue(site, study.plan, study.options, choices)
  );
}
export function normalizeDocument(data: unknown): ProjectDocument {
  if (!isRecord(data) || !isRecord(data.site))
    throw new Error("Plant data is missing.");
  const site = codedSite(parseProject(JSON.stringify(data.site)));
  const backlog = readBacklog(data.backlog);
  const doc: ProjectDocument = backlog ? { site, backlog } : { site };
  const v = data.study;
  if (v == null) return doc;
  if (
    !isRecord(v) ||
    !validPlan(v.plan, undefined, "draft") ||
    !validOptions(v.options)
  )
    throw new Error("Check the weekly plan.");
  const study: Scenario = {
    plan: v.plan,
    options: resolveResources(site, v.options, v.plan.frozen),
  };
  const { period, pinned } = v;
  if (period != null) {
    if (!validPeriod(period)) throw new Error("Check the planning horizon.");
    study.period = period;
  }
  if (pinned != null) {
    if (
      !isRecord(pinned) ||
      !validPlan(pinned.plan) ||
      !validOptions(pinned.options) ||
      !isRecord(pinned.site)
    )
      throw new Error("Check the pinned comparison.");
    const pinnedSite = codedSite(parseProject(JSON.stringify(pinned.site)));
    study.pinned = {
      site: pinnedSite,
      plan: pinned.plan,
      options: resolveResources(pinnedSite, pinned.options, pinned.plan.frozen),
    };
  }
  return { ...doc, study };
}
export function asProject(data: unknown): Project {
  if (!isInfo(data) || !("document" in data))
    throw new Error("Missing project revision.");
  return { ...data, document: normalizeDocument(data.document) };
}

export function differences(before: ProjectDocument, after: ProjectDocument) {
  const lines: string[] = [];
  function compare(
    label: string,
    left: { id: string; name: string }[],
    right: { id: string; name: string }[],
  ) {
    const map = new Map(left.map((x) => [x.id, x]));
    for (const entry of right) {
      const old = map.get(entry.id);
      if (!old) lines.push(label + " · " + entry.name + " added");
      else if (!same(old, entry))
        lines.push(label + " · " + entry.name + " changed");
      map.delete(entry.id);
    }
    for (const entry of map.values())
      lines.push(label + " · " + entry.name + " removed");
  }
  const a = before.site,
    b = after.site;
  if (a.name !== b.name || a.width !== b.width || a.height !== b.height)
    lines.push("Plant name or dimensions changed");
  compare("Plant map", a.assets, b.assets);
  compare("Material", a.materials ?? [], b.materials ?? []);
  compare("Product", a.products, b.products);
  compare("People", a.people, b.people);
  for (const team of ["Lab", "Warehouse"] as const) {
    const old = a.teams?.[team],
      next = b.teams?.[team];
    if (Boolean(old) !== Boolean(next))
      lines.push(team + (next ? " roster enabled" : " roster removed"));
    compare(team, old ?? [], next ?? []);
  }
  for (const [field, label] of [
    ["vehicles", "Vehicle"],
    ["labDevices", "Lab device"],
  ] as const) {
    const old = a[field],
      next = b[field];
    // An empty register means zero tracked resources. An omitted one leaves
    // the plant's original scenario assumptions in place.
    if (!old?.length && !next?.length && Boolean(old) !== Boolean(next))
      lines.push(label + (next ? " tracking enabled" : " tracking removed"));
    compare(label, old ?? [], next ?? []);
  }
  if (!same(a.inventory, b.inventory))
    lines.push("Material supply, supplier checks or purchases changed");
  if (!same(a.departmentStaff, b.departmentStaff))
    lines.push("Department staffing changed");
  if (!same(a.uncertainty, b.uncertainty))
    lines.push("Shift or team absence changed");
  if (!same(a.planner, b.planner))
    lines.push("Production planning or rescheduling changed");
  compare("Shift model", a.shiftModels ?? [], b.shiftModels ?? []);
  if (!same(a.shiftPolicy, b.shiftPolicy))
    lines.push("Breaks and relief changed");
  compare(
    "Shared process",
    a.processComponents ?? [],
    b.processComponents ?? [],
  );
  compare("Process model", a.workflows ?? [], b.workflows ?? []);
  if (!same(before.backlog, after.backlog))
    lines.push("Private component backlog changed");
  if (!same(before.study, after.study))
    lines.push("Weekly plan or trial settings changed");
  return lines;
}
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a))
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, i) => same(item, b[i]))
    );
  if (!isRecord(a) || !isRecord(b)) return false;
  const ak = Object.keys(a).filter((k) => a[k] !== undefined),
    bk = Object.keys(b).filter((k) => b[k] !== undefined);
  return (
    ak.length === bk.length &&
    ak.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))
  );
}
