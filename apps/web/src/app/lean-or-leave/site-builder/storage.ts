import { isProcessGraph } from "./process-v7";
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
  if (!valid) throw new Error(`Bitte die Projektdaten prüfen (${field}).`);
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
    "Gruppe",
  );
  check(typeof a.kind === "string" && Object.hasOwn(names, a.kind), "Baustein");
  check(
    inRange(a.width, 0.1) &&
      inRange(a.height, 0.1) &&
      inRange(a.x, 0, site.width - a.width + 1e-8) &&
      inRange(a.y, 0, site.height - a.height + 1e-8),
    "Grundriss",
  );
  const machine = isMachine(a);
  check(validPlace(a, site), "Materialplatz");
  check(
    a.changeovers === undefined || (machine && validChangeovers(a.changeovers)),
    "Wechselmatrix",
  );
  check(
    a.changeEvents === undefined ||
      (machine && site.recipeVersion === 6 && validChangeEvents(a)),
    "Wechselereignisse",
  );
  check(
    Number.isInteger(a.crew) && inRange(a.crew, machine ? 1 : 0, 30),
    "Besetzung",
  );
  check(
    machine
      ? inRange(a.capacity, 0.01)
      : inRange(a.capacity, units[a.kind] ? 1 : 0) &&
          Number.isInteger(a.capacity),
    "Kapazität",
  );
  check(
    Array.isArray(a.parts) &&
      a.parts.every((p) => label(p?.name) && inRange(p.hours, 1)),
    "Wartungsintervall",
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
    "Übergabeplatz",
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
    "Versandbereich",
  );
  const steps = index(product.steps, "Arbeitsgänge");
  for (const s of steps.values()) {
    check(validStoredSample(site, s), "Probenablauf");
    check(
      (s.bottom === undefined ||
        (s.kind === "film" && typeof s.bottom === "boolean")) &&
        machineKinds.includes(s.kind) &&
        refs(s.machines, (id) => assets.get(id)?.kind === s.kind),
      "Anlagenfreigabe",
    );
    check(
      refs(s.rework, (id) => {
        const a = assets.get(id);
        return s.kind !== "mixer" && !!a && isMachine(a) && a.kind !== "mixer";
      }),
      "Nacharbeit",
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
      "Stückliste",
    );
    check(
      Array.isArray(s.phases) &&
        s.phases.every(
          (p) => label(p?.name) && Number.isFinite(p.minutes) && p.minutes > 0,
        ),
      "Phasen",
    );
    check(
      s.position === undefined ||
        (inRange(s.position?.x, 0) && inRange(s.position?.y, 0)),
      "Position im Prozess",
    );
  }

  check(Array.isArray(product.links), "Prozessverbindungen");
  const next = new Map(product.steps.map((s) => [s.id, new Set<string>()]));
  const incoming = new Map(product.steps.map((s) => [s.id, 0]));
  for (const link of product.links) {
    const from = steps.get(link?.from),
      to = steps.get(link?.to);
    check(from && to && !next.get(from.id)!.has(to.id), "Prozessverbindung");
    next.get(from.id)!.add(to.id);
    incoming.set(to.id, incoming.get(to.id)! + 1);
    const pairs = new Set<string>();
    check(Array.isArray(link.pairs), "Lieferfreigaben");
    for (const pair of link.pairs) {
      check(
        Array.isArray(pair) &&
          pair.length === 2 &&
          from.machines.includes(pair[0]) &&
          to.machines.includes(pair[1]) &&
          !pairs.has(JSON.stringify(pair)),
        "Lieferfreigabe",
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
  check(queue.length === steps.size, "Kreislauf im Prozess");
}

function validate(site: Site) {
  check(
    label(site?.name) &&
      inRange(site.width, 1, 10000) &&
      inRange(site.height, 1, 10000),
    "Werksgelände",
  );
  check(
    site.recipeVersion === undefined || site.recipeVersion === 6,
    "Rezeptversion",
  );
  check(
    site.support === undefined ||
      (site.recipeVersion === 6 && validSupport(site.support)),
    "Unterstützende Prozesse",
  );
  const assets = index(site.assets, "Bausteine");
  for (const asset of assets.values()) checkAsset(asset, site);
  for (const product of index(site.products, "Produkte").values())
    checkProduct(product, assets, site);
  for (const a of assets.values())
    check(
      a.recipes === undefined ||
        (isMachine(a) && validRecipes(a.recipes, a, site)),
      "Anlagenrezept",
    );
  check(validMaterials(site), "Materialstamm");
  check(
    site.weekProfile === undefined || site.weekProfile === "v7",
    "Wochenprofil",
  );
  if (site.workflows !== undefined) {
    check(
      Array.isArray(site.workflows) && site.workflows.length <= 64,
      "Prozessmodelle",
    );
    for (const entry of index(site.workflows, "Prozessmodelle").values())
      check(
        (entry.routeId === undefined || label(entry.routeId)) &&
          isProcessGraph(entry.graph),
        "Funktionsblöcke",
      );
  }
  check(
    site.assets.every((a) => validProvenance(a.provenance, "asset")) &&
      (site.materials ?? []).every((m) =>
        validProvenance(m.provenance, "material"),
      ),
    "Datenherkunft",
  );
  for (const p of site.products)
    if (p.flows !== undefined) {
      const flows = index(p.flows, "Wertstrom");
      for (const flow of flows.values())
        check(validFlow(flow, site), "Material- oder Informationsfluss");
    }
  for (const person of index(site.people, "Personal").values()) {
    check(["Früh", "Spät", "Nacht"].includes(person.shift), "Schicht");
    check(
      refs(person.skills, (id) => {
        const asset = assets.get(id);
        return !!asset && isMachine(asset);
      }),
      "Qualifikationen",
    );
  }
}

export function parseProject(json: string): Site {
  let site: Site;
  try {
    site = JSON.parse(json);
  } catch {
    throw new Error("Die Datei enthält kein gültiges JSON.");
  }
  validate(site);
  return site;
}

export function readProject(): Site | null {
  const json = localStorage.getItem(key);
  return json === null ? null : parseProject(json);
}

export function saveProject(site: Site) {
  validate(site);
  localStorage.setItem(key, JSON.stringify(site));
}
