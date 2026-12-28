import {
  checkObjectChange,
  type Editor,
} from "@/app/api/lean-or-leave/assistant-contract";
import type { ModelTarget } from "./assistant-model";
import type { ObjectChange } from "./assistant-types";
import { createAsset } from "./example";
import { contained, replaceAsset } from "./geometry";
import { updateRow, type Edits } from "./intake-data";
import { parameters, readValue, record, type Item } from "./intake-provenance";
import { stockLocation } from "./inventory-policy";
import { positionMachine, requiredKg } from "./machines";
import { materialType, purchased, type MaterialType } from "./material-policy";
import { blankMaterial } from "./materials";
import {
  shiftName,
  type Asset,
  type Kind,
  type Person,
  type Shift,
  type Site,
} from "./model";
import { defaultPlace, isPlace } from "./places";
import { codedSite } from "./project-model";
import { validateProject } from "./storage";

type Edit = {
  source: ModelTarget;
  values: Map<string, string>;
  assumption: boolean;
};
type Resolve = (key: string) => string;
const number = (raw: string) => {
  const value = Number(raw.replace(",", "."));
  if (
    !/^(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(raw) ||
    !Number.isFinite(value)
  )
    throw Error("Enter a non-negative number without a unit.");
  return value;
};

// Reuse the master data table for field validation, source attribution and
// propagation to linked recipes and locations. A repeated value must not
// downgrade verified evidence to an estimate.
function cells(item: Item, edit: Edit): Edits {
  const result: Edits = {};
  for (const field of parameters(item)) {
    const value = edit.values.get(field);
    if (value === undefined) continue;
    const previous = readValue(item, field);
    if (
      !edit.source.create &&
      (typeof previous === "number"
        ? number(value) === previous
        : value === previous)
    )
      continue;
    result[field] = {
      text: value,
      status: "estimated",
      source: edit.assumption
        ? "Assistant assumption"
        : "User estimate via Factory Twin Assistant",
    };
  }
  return result;
}

function editMaterial(site: Site, edit: Edit) {
  const { source, values } = edit;
  const id = source.materialId!;
  const previous = site.materials?.find((m) => m.id === id);
  const item = previous ? { ...previous } : blankMaterial(id);
  const type = values.get("materialType") as MaterialType | undefined;
  if (type) item.materialType = type;
  for (const key of [
    "deliveryLeadDays",
    "containersPerSlot",
    "minRest",
  ] as const) {
    const value = values.get(key);
    if (value !== undefined) item[key] = number(value);
  }
  if (!purchased(materialType(site, item))) {
    if (
      values.has("deliveryLeadDays") ||
      site.inventory?.some((p) => p.materialId === id)
    )
      throw Error(
        "Only purchased materials support lead times and a receiving policy.",
      );
    if (type) delete item.deliveryLeadDays;
  }
  return updateRow(site, item, cells(item, edit));
}

function editPlace(
  site: Site,
  asset: Asset,
  values: Edit["values"],
  resolve: Resolve,
) {
  const placeFields = [
    "material",
    "machine",
    "occupied",
    "incoming",
    "reorderAt",
  ];
  if (!placeFields.some((k) => values.has(k))) return;
  if (
    !isPlace(asset.kind) ||
    (asset.kind !== "kanban" && values.has("reorderAt"))
  )
    throw Error(
      "Use a delivery point, pickup point or Kanban for these links. Only Kanban has a reorder level.",
    );
  const p = { ...(asset.place ?? defaultPlace(asset.kind)) };
  const machine = values.get("machine"),
    material = values.get("material");
  if (machine !== undefined)
    p.machineId = machine === "none" ? undefined : resolve(machine);
  if (material !== undefined) {
    const id = material === "none" ? undefined : resolve(material);
    const m = site.materials?.find((m) => m.id === id);
    if (id && !m) throw Error("Review the linked material.");
    if (!id && (p.materialIds?.length ?? 0) > 1)
      throw Error(
        "Review the full material list on the plant map before clearing this link.",
      );
    if (p.materialIds)
      p.materialIds = id
        ? [id, ...p.materialIds.filter((x) => x !== id && x !== p.materialId)]
        : undefined;
    p.materialId = id;
    p.material = m?.name ?? "";
  }
  if (
    p.replenishment &&
    (p.machineId !== asset.place?.machineId ||
      p.materialId !== asset.place?.materialId)
  )
    throw Error(
      "Review the active replenishment rule before changing these links.",
    );
  for (const key of ["occupied", "incoming", "reorderAt"] as const) {
    const value = values.get(key);
    if (value !== undefined) p[key] = number(value);
  }
  asset.place = p;
  if (
    site.inventory?.some(
      (p) => p.locationId === asset.id && !stockLocation(asset, p.materialId),
    )
  )
    throw Error(
      "Keep the storage location compatible with the receiving policy.",
    );
}

function overlaps(a: Asset, b: Asset) {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}
function editMap(site: Site, edit: Edit, resolve: Resolve) {
  const { source, values } = edit;
  const id = source.assetId!;
  const previous = site.assets.find((a) => a.id === id);
  const asset = previous
    ? { ...previous }
    : createAsset(values.get("kind") as Kind, site.assets, id);
  const hallRef = values.get("hall");
  const hall = hallRef
    ? site.assets.find((a) => a.id === resolve(hallRef))
    : undefined;
  if (hallRef && (hall?.kind !== "hall" || asset.kind === "hall"))
    throw Error("Choose a building for the footprint.");
  if (!previous && values.has("x") !== values.has("y"))
    throw Error(
      "Provide both coordinates or let the editor place the new object.",
    );
  if (values.has("capacity") && !parameters(asset).includes("capacity"))
    throw Error("This map object has no capacity.");
  editPlace(site, asset, values, resolve);
  const updated = updateRow(site, asset, cells(asset, edit));
  const result = updated.assets.find((a) => a.id === id)!;
  if (
    result.kind === "mixer" &&
    values.has("capacity") &&
    result.capacity + 1e-8 < requiredKg(result)
  )
    throw Error("The new capacity must fit every existing recipe.");
  const autoPlace =
    (!previous || (hall && !contained(result, hall))) &&
    !values.has("x") &&
    !values.has("y");
  const geometryChanged =
    !previous ||
    autoPlace ||
    (["x", "y", "width", "height"] as const).some(
      (k) => previous[k] !== result[k],
    );
  if (!geometryChanged) return updated;
  if (
    previous?.groupId ||
    (previous?.kind === "hall" &&
      site.assets.some((a) => a.id !== id && contained(a, previous)))
  )
    throw Error(
      "Move occupied buildings and groups together on the plant map.",
    );
  const others = previous
    ? { ...site, assets: site.assets.filter((a) => a.id !== id) }
    : site;
  const next = autoPlace ? positionMachine(others, result, hall) : result;
  if (
    !next ||
    (hall && !contained(next, hall)) ||
    others.assets.some(
      (a) => (next.kind === "hall" || a.kind !== "hall") && overlaps(next, a),
    )
  )
    throw Error(
      "Choose an unoccupied position inside the site and selected building.",
    );
  if (next === result) return updated;
  for (const key of ["x", "y"] as const)
    next.provenance = record(next, key, {
      status: "estimated",
      source: "Automatic placement on the plant map",
    });
  return replaceAsset(updated, result, next);
}

function editOperator(site: Site, { source, values }: Edit, resolve: Resolve) {
  const id = source.personId!;
  const index = codedSite(site).people.findIndex((p) => p.id === id);
  const previous = site.people[index];
  const shift = values.get("shift");
  const person: Person = previous
    ? { ...previous }
    : { id, name: id, shift: "Früh", skills: [] };
  if (shift)
    person.shift = (Object.keys(shiftName) as Shift[]).find(
      (k) => shiftName[k].toLowerCase() === shift,
    )!;
  const skills = values.get("skills");
  if (skills)
    person.skills =
      skills === "none"
        ? []
        : skills.split(",").map((key) => resolve(key.trim()));
  const assignment = values.get("assignment");
  if (assignment)
    person.assignment = assignment === "none" ? undefined : resolve(assignment);
  if (person.assignment && !person.skills.includes(person.assignment))
    throw Error(
      "An assignment requires the corresponding qualification. Review both in People.",
    );
  return {
    ...site,
    people: previous
      ? site.people.map((p) => (p === previous ? person : p))
      : [person, ...site.people],
  };
}

export function applyObjectEdits(
  site: Site,
  changes: ObjectChange[],
  targets: ModelTarget[],
): Site {
  const selected = new Set(changes.map((c) => c.id));
  if (selected.size !== changes.length)
    throw Error("Review each object only once.");
  const available = targets.filter((t) => !t.create || selected.has(t.id));
  const byId = new Map(available.map((t) => [t.id, t]));
  const references = new Map(available.map((t) => [t.id, t.field as Editor]));
  const resolve: Resolve = (ref) => {
    const t = byId.get(ref);
    const id = t?.assetId ?? t?.materialId;
    if (!id) throw Error("Review the linked equipment and materials together.");
    return id;
  };
  const edits = changes.map(({ id, fields, assumption }): Edit => {
    try {
      checkObjectChange(id, fields, references);
    } catch {
      throw Error(
        "Check the editor fields and accept linked new objects together.",
      );
    }
    return {
      source: byId.get(id)!,
      assumption,
      values: new Map(fields.map(({ key, value }) => [key, value.trim()])),
    };
  });

  // Independent of model response order, even a new operator can be
  // assigned to a new machine in a new building in one reviewed action.
  const rank = (e: Edit) =>
    e.source.field === "material"
      ? 0
      : e.values.get("kind") === "hall" ||
          site.assets.some(
            (a) => a.id === e.source.assetId && a.kind === "hall",
          )
        ? 1
        : e.source.field === "equipment"
          ? 2
          : e.source.field === "location"
            ? 3
            : 4;
  let next = site;
  for (const edit of edits.sort(
    (a, b) => rank(a) - rank(b) || a.source.id.localeCompare(b.source.id),
  )) {
    switch (edit.source.field) {
      case "material":
        next = editMaterial(next, edit);
        break;
      case "operator":
        next = editOperator(next, edit, resolve);
        break;
      default:
        next = editMap(next, edit, resolve);
    }
  }
  validateProject(next);
  return next;
}
