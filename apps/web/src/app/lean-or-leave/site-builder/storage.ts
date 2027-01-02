import { mixingIssue } from "./mixing-program";
import { cargoIssue } from "./process-cargo";
import { validRotations } from "./shift-model";
import { validResources, validSkills } from "./resources";
import { scheduled, serviceDate } from "./maintenance-policy";
import { validGates } from "./room-gate-geometry";
import { validStorage } from "./storage-layout";
import { readBacklog, type BacklogEntry } from "./backlog-records";
import { validInventory } from "./inventory-policy";
import { validDepartmentStaff } from "./department-staff";
import { validUncertainty } from "./distribution-catalog";
import { validAttendance, validPlanner } from "./model";
import { validInterface } from "./module-interface";
import { validLinks, limit as componentLimit } from "./shared-process";
import { isProcessGraph } from "./process-v7";
import { validShiftPolicy } from "./shift-policy";
import { validSupport } from "./support";
import { validProvenance } from "./intake-provenance";
import { validFlow } from "./flows";
import { validMaterials } from "./materials";
import { validPlace } from "./places";
import { validChangeovers, validChangeEvents } from "./changeovers";
import { validRecipes } from "./recipes";
import { validStoredSample } from "./sample-plan";
import {
  isMachine,
  machineKinds,
  names,
  units,
  type Asset,
  type Product,
  type Site,
} from "./model";

const key = "lean-or-leave.builder.v1";

function check(valid: unknown, field: string): asserts valid {
  if (!valid) throw new Error(`Check project data (${field}).`);
}

function label(value: string) {
  return typeof value === "string" && value.trim().length > 0;
}

function inRange(value: number, min: number, max = 1_000_000) {
  return Number.isFinite(value) && value >= min && value <= max;
}

// IDs are scoped to a collection. In particular two products may reuse step IDs.
function index<T extends { id: string; name: string }>(
  rows: T[],
  field: string,
) {
  check(Array.isArray(rows), field);
  const items = new Map<string, T>();
  for (const row of rows) {
    check(label(row?.name) && label(row.id) && !items.has(row.id), field);
    items.set(row.id, row);
  }
  return items;
}

function refs(ids: string[], allowed: (id: string) => boolean) {
  return (
    Array.isArray(ids) && new Set(ids).size === ids.length && ids.every(allowed)
  );
}

function checkAsset(a: Asset, site: Site) {
  check(
    a.groupId === undefined || (label(a.groupId) && a.groupId.length <= 128),
    "Group",
  );
  check(typeof a.kind === "string" && Object.hasOwn(names, a.kind), "Block");
  check(
    inRange(a.width, 0.1) &&
      inRange(a.height, 0.1) &&
      inRange(a.x, 0, site.width - a.width + 1e-8) &&
      inRange(a.y, 0, site.height - a.height + 1e-8),
    "Floor plan",
  );
  const machine = isMachine(a);
  check(validGates(a), "Room gates");
  check(validStorage(a, site), "Room or rack settings");
  check(validPlace(a, site), "Material location");
  check(
    a.changeovers === undefined || (machine && validChangeovers(a.changeovers)),
    "Changeover matrix",
  );
  check(
    a.changeEvents === undefined ||
      (machine && site.recipeVersion === 6 && validChangeEvents(a)),
    "Changeover events",
  );
  check(
    Number.isInteger(a.crew) && inRange(a.crew, machine ? 1 : 0, 30),
    "Shift",
  );
  check(
    machine
      ? inRange(a.capacity, 0.01)
      : inRange(a.capacity, units[a.kind] ? 1 : 0) &&
          Number.isInteger(a.capacity),
    "Capacity",
  );
  check(
    Array.isArray(a.parts) &&
      a.parts.every((p) => {
        if (!label(p?.name) || !inRange(p.hours, 1)) return false;
        const service = p.maintenance;
        return (
          service === undefined ||
          (machine &&
            !!service &&
            (a.kind !== "rewinder" || !scheduled(service)) &&
            (service.scheduled === undefined ||
              typeof service.scheduled === "boolean") &&
            (service.lastService === undefined ||
              serviceDate(service.lastService)) &&
            (service.staff === undefined ||
              (Number.isInteger(service.staff) &&
                inRange(service.staff, 1, 99))) &&
            Object.keys(service).every((key) =>
              [
                "scheduled",
                "lastService",
                "staff",
                "elapsed",
                "duration",
                "requiresStop",
                "requiresCleaning",
              ].includes(key),
            ) &&
            (service.requiresStop === undefined ||
              typeof service.requiresStop === "boolean") &&
            (service.requiresCleaning === undefined ||
              typeof service.requiresCleaning === "boolean") &&
            Number.isInteger(service.elapsed) &&
            inRange(service.elapsed, 0, p.hours) &&
            Number.isInteger(service.duration) &&
            inRange(service.duration, 1, 10080))
        );
      }),
    "Maintenance interval",
  );
  check(
    Array.isArray(a.ports) &&
      a.ports.every(
        (p) =>
          label(p?.name) &&
          ["in", "out"].includes(p.type) &&
          ["N", "E", "S", "W"].includes(p.side) &&
          inRange(p.offset, 0, 100),
      ),
    "Handoff point",
  );
}

function checkProduct(
  product: Product,
  assets: Map<string, Asset>,
  site: Site,
) {
  check(
    product.shippingId === undefined ||
      (label(product.shippingId) &&
        assets.get(product.shippingId)?.kind === "room"),
    "Shipping area",
  );
  const steps = index(product.steps, "Operations");
  for (const s of steps.values()) {
    check(validStoredSample(site, s), "Sample flow");
    check(
      (s.bottom === undefined ||
        (s.kind === "film" && typeof s.bottom === "boolean")) &&
        machineKinds.includes(s.kind) &&
        refs(s.machines, (id) => assets.get(id)?.kind === s.kind),
      "Equipment approval",
    );
    check(
      refs(s.rework, (id) => {
        const a = assets.get(id);
        return s.kind !== "mixer" && !!a && isMachine(a) && a.kind !== "mixer";
      }),
      "Rework",
    );
    check(
      Array.isArray(s.inputs) &&
        s.inputs.every(
          (p) =>
            label(p?.name) &&
            label(p.unit) &&
            Number.isFinite(p.amount) &&
            p.amount > 0,
        ),
      "Bill of materials",
    );
    check(
      Array.isArray(s.phases) &&
        s.phases.every(
          (p) =>
            label(p?.name) &&
            Number.isFinite(p.minutes) &&
            p.minutes > 0 &&
            validAttendance(p.attendance, p.people),
        ) &&
        !mixingIssue(s, s.kind === "mixer"),
      "Phases",
    );
    check(
      s.position === undefined ||
        (inRange(s.position?.x, 0) && inRange(s.position?.y, 0)),
      "Process position",
    );
  }

  check(Array.isArray(product.links), "Process connections");
  const next = new Map(product.steps.map((s) => [s.id, new Set<string>()]));
  const incoming = new Map(product.steps.map((s) => [s.id, 0]));
  for (const link of product.links) {
    const from = steps.get(link?.from),
      to = steps.get(link?.to);
    check(from && to && !next.get(from.id)!.has(to.id), "Process connection");
    next.get(from.id)!.add(to.id);
    incoming.set(to.id, incoming.get(to.id)! + 1);
    const pairs = new Set<string>();
    check(Array.isArray(link.pairs), "Delivery approvals");
    for (const pair of link.pairs) {
      check(
        Array.isArray(pair) &&
          pair.length === 2 &&
          from.machines.includes(pair[0]) &&
          to.machines.includes(pair[1]) &&
          !pairs.has(JSON.stringify(pair)),
        "Delivery approval",
      );
      pairs.add(JSON.stringify(pair));
    }
  }

  // Rework is modelled separately. Normal production links must be acyclic.
  const queue = [...steps.keys()].filter((id) => incoming.get(id) === 0);
  for (const id of queue) {
    for (const target of next.get(id)!) {
      const count = incoming.get(target)! - 1;
      incoming.set(target, count);
      if (!count) queue.push(target);
    }
  }
  check(queue.length === steps.size, "Process loop");
}

export function validateProject(site: Site) {
  check(
    label(site?.name) &&
      inRange(site.width, 1, 10000) &&
      inRange(site.height, 1, 10000),
    "Plant area",
  );
  check(
    site.recipeVersion === undefined || site.recipeVersion === 6,
    "Recipe version",
  );
  check(
    site.support === undefined ||
      (site.recipeVersion === 6 && validSupport(site.support)),
    "Support processes",
  );
  check(
    site.shiftPolicy === undefined || validShiftPolicy(site.shiftPolicy),
    "Shift breaks and relief",
  );
  check(validInventory(site), "Material inventory and open purchases");
  check(validDepartmentStaff(site.departmentStaff), "Department staffing");
  check(validPlanner(site.planner), "Production planning");
  const assets = index(site.assets, "Objects");
  for (const asset of assets.values()) checkAsset(asset, site);
  check(validResources(site), "Teams, transport vehicles and lab equipment");
  for (const product of index(site.products, "Products").values())
    checkProduct(product, assets, site);
  for (const a of assets.values())
    check(
      a.recipes === undefined ||
        (isMachine(a) && validRecipes(a.recipes, a, site)),
      "Equipment recipe",
    );
  check(validMaterials(site), "Material master");
  check(
    site.weekProfile === undefined || site.weekProfile === "v7",
    "Weekly profile",
  );
  if (site.processComponents !== undefined) {
    check(
      Array.isArray(site.processComponents) &&
        site.processComponents.length <= componentLimit,
      "Shared processes",
    );
    for (const entry of index(
      site.processComponents,
      "Shared processes",
    ).values()) {
      check(
        entry.id.length <= 160 &&
          entry.name.length <= 240 &&
          isProcessGraph(entry.graph) &&
          entry.graph.blocks.every(
            (b) => !b.cargo || !cargoIssue(site, b.cargo),
          ) &&
          entry.graph.blocks.length > 0 &&
          validInterface(entry) &&
          entry.graph.groups.every((g) => !g.shared),
        "Shared process definition",
      );
    }
  }
  if (site.workflows !== undefined) {
    check(
      Array.isArray(site.workflows) && site.workflows.length <= 64,
      "Process models",
    );
    for (const entry of index(site.workflows, "Process models").values())
      check(
        (entry.routeId === undefined || label(entry.routeId)) &&
          (entry.productId === undefined || label(entry.productId)) &&
          isProcessGraph(entry.graph) &&
          entry.graph.blocks.every(
            (b) => !b.cargo || !cargoIssue(site, b.cargo),
          ) &&
          validLinks(entry.graph, site.processComponents ?? []) &&
          entry.graph.groups.every(
            (g) =>
              !g.shared?.bindings?.some(
                (binding) =>
                  [
                    binding.to,
                    binding.from,
                    binding.assetId,
                    ...(binding.alternatives ?? []),
                  ].some(
                    (id) =>
                      id &&
                      !assets.has(id) &&
                      !entry.graph.resources?.some((r) => r.id === id),
                  ) ||
                  (binding.materialId &&
                    !site.materials?.some((m) => m.id === binding.materialId)),
              ),
          ),
        "Function blocks",
      );
  }
  check(
    site.assets.every((a) => validProvenance(a.provenance, "asset")) &&
      (site.materials ?? []).every((m) =>
        validProvenance(m.provenance, "material"),
      ),
    "Data source",
  );
  for (const p of site.products)
    if (p.flows !== undefined) {
      const flows = index(p.flows, "Value stream");
      for (const flow of flows.values())
        check(validFlow(flow, site), "Material or information flow");
    }
  for (const person of index(site.people, "People").values()) {
    check(["Früh", "Spät", "Nacht"].includes(person.shift), "Shift");
    check(
      validSkills(person, (id) => {
        const asset = assets.get(id);
        return !!asset && isMachine(asset);
      }),
      "Qualifications / Assigned equipment",
    );
  }
  check(validRotations(site), "Shift models and assignments");
  check(validUncertainty(site), "Distributions and origins");
}

export function parseProject(json: string): Site {
  let site: Site;
  try {
    site = JSON.parse(json);
  } catch {
    throw new Error("The file does not contain valid JSON.");
  }
  validateProject(site);
  return site;
}

// Keep the archive's single local write atomic. Older drafts are plain sites.
// A site file import/export deliberately excludes the private review table.
export function readLocalDraft(): {
  site: Site;
  backlog?: BacklogEntry[];
} | null {
  const json = localStorage.getItem(key);
  if (json === null) return null;
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw Error("The file does not contain valid JSON.");
  }
  if (data?.format === "private-plant-draft/1") {
    validateProject(data.site);
    return { site: data.site, backlog: readBacklog(data.backlog) };
  }
  validateProject(data);
  return { site: data };
}
export function readProject(): Site | null {
  return readLocalDraft()?.site ?? null;
}
export function saveProject(site: Site, backlog?: BacklogEntry[]) {
  validateProject(site);
  const items = readBacklog(backlog);
  localStorage.setItem(
    key,
    JSON.stringify(
      items ? { format: "private-plant-draft/1", site, backlog: items } : site,
    ),
  );
}
