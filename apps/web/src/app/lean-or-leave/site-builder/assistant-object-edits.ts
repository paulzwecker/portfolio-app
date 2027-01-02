import {
  destructiveField,
  matrixFields,
} from "@/app/api/lean-or-leave/operation-contract";
import { editOperation } from "./assistant-operations";
import { mixerOutputs } from "./materials-resin";
import { applyShift, editRotation } from "./assistant-rotation";
import {
  checkObjectChange,
  objectFieldGroups,
  type Editor,
} from "@/app/api/lean-or-leave/assistant-contract";
import type { ModelTarget } from "./assistant-model";
import type { ObjectChange } from "./assistant-types";
import { assertRemovalSafe } from "./assistant-removal";
import { editMaintenance } from "./assistant-maintenance";
import { editBreaks } from "./assistant-breaks";
import { createLocation } from "./location-creation";
import { editStorage, rackFields } from "./assistant-storage";
import { usageAt } from "./storage-uses";
import {
  buildingSize,
  contained,
  placeInside,
  replaceAsset,
  withStorageParent,
} from "./geometry";
import { isRoom, layoutFor, racksIn, syncStorage } from "./storage-layout";
import { stageRow, type Edits } from "./intake-data";
import { parameters, readValue, record, type Item } from "./intake-provenance";
import { stockLocation } from "./inventory-policy";
import { positionMachine } from "./machines";
import {
  assignStorageParent,
  editMaterialStorage,
  editStorageLayout,
} from "./assistant-physical";
import {
  materialPackIssue,
  materialType,
  purchased,
  type MaterialType,
} from "./material-policy";
import { blankMaterial, removeMaterial } from "./materials";
import { editInspection } from "./assistant-inspection";
import { additionalPack, switchPackUnit } from "./assistant-packs";
import { withoutAsset } from "./model";
import {
  editQualifications,
  editResource,
  isResourceField,
} from "./assistant-resources";
import { objectLinks } from "./assistant-master-data";
import { type Asset, type Kind, type Person, type Site } from "./model";
import { isStore } from "./places";
import { codedSite } from "./project-model";
import { validateProject } from "./storage";

type Edit = {
  source: ModelTarget;
  rackSelection?: ObjectChange["rackSelection"];
  values: Map<string, string>;
  repeated: Map<string, string>[];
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
  if (values.has("pack")) return additionalPack(site, item, values);
  if (previous && values.has("unit")) switchPackUnit(item, values.get("unit")!);
  if (values.has("resinSystem")) {
    if (
      site.recipeVersion !== 6 ||
      !previous ||
      (!previous.resinSystem && !mixerOutputs(site).has(previous.id))
    )
      throw Error("Choose an existing mixer output to set its resin system.");
    item.resinSystem = values.get("resinSystem");
  }
  const type = values.get("materialType") as MaterialType | undefined;
  if (type) item.materialType = type;
  for (const key of [
    "deliveryLeadDays",
    "supplierLeadHours",
    "purchaseReviewHours",
    "containersPerSlot",
    "minRest",
  ] as const) {
    const value = values.get(key);
    if (value !== undefined) item[key] = number(value);
  }
  if (!purchased(materialType(site, item))) {
    if (
      values.has("deliveryLeadDays") ||
      values.has("supplierLeadHours") ||
      values.has("purchaseReviewHours") ||
      site.inventory?.some((p) => p.materialId === id)
    )
      throw Error(
        "Only purchased materials support lead times and a receiving policy.",
      );
    if (type) {
      delete item.deliveryLeadDays;
      delete item.supplierLeadHours;
      delete item.purchaseReviewHours;
    }
  }
  editMaterialStorage(item, values);
  editInspection(item, values);
  const updated = stageRow(site, item, cells(item, edit));
  // Validate the full load against the final contents, including any unit or
  // quantity change proposed at the same time.
  const issue = materialPackIssue(updated.materials!.find((m) => m.id === id)!);
  if (issue) throw Error(issue);
  return updated;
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
  const { role, place } = usageAt(asset);
  const ordinary = role === "random";
  if (isRoom(asset) && values.has("material"))
    throw Error(
      "Set room conditions and assign materials to a rack or handoff.",
    );
  if (
    (ordinary && !isStore(asset.kind)) ||
    (ordinary && asset.kind !== "rack" && values.has("machine")) ||
    (role !== "kanban" && values.has("reorderAt"))
  )
    throw Error(
      "Assign materials to racks or buffers. Equipment links require a rack or handoff. Only Kanban has a reorder level.",
    );
  const p = { ...place };
  const machine = values.get("machine"),
    material = values.get("material");
  if (machine !== undefined)
    p.machineId = machine === "none" ? undefined : resolve(machine);
  if (material !== undefined) {
    const ids =
      material === "none"
        ? []
        : material.split(",").map((ref) => resolve(ref.trim()));
    if (ids.length > 1 && role === "kanban")
      throw Error("Select just one material for a Kanban bin.");
    if (ids.some((id) => !site.materials?.some((m) => m.id === id)))
      throw Error("Review the linked materials.");
    p.materialId = ids[0];
    p.materialIds = ids.length > 1 ? ids : undefined;
    p.material = site.materials?.find((m) => m.id === p.materialId)?.name ?? "";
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
  if (
    (asset.kind === "rack" || asset.kind === "buffer") &&
    material !== undefined &&
    ((place.occupied && p.occupied) || (place.incoming && p.incoming)) &&
    (place.materialId !== p.materialId ||
      (place.materialIds ?? []).join(",") !== (p.materialIds ?? []).join(","))
  )
    throw Error("Clear saved stock values before changing reserved materials.");
  asset.place =
    ordinary &&
    !p.materialId &&
    !p.machineId &&
    p.reorderAt === undefined &&
    !p.occupied &&
    !p.incoming
      ? undefined
      : p;
  if (
    site.inventory?.some(
      (p) =>
        p.locationId === asset.id && !stockLocation(asset, p.materialId, site),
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
    : createLocation(values.get("kind") as Kind, site.assets, id);
  if (!previous && asset.kind === "hall") {
    Object.assign(
      asset,
      buildingSize(site, asset, {
        width: values.has("width") ? number(values.get("width")!) : undefined,
        height: values.has("height")
          ? number(values.get("height")!)
          : undefined,
      }),
    );
  }
  if (source.field === "equipment")
    for (const row of [values, ...edit.repeated]) editMaintenance(asset, row);
  const hallRef = values.get("hall");
  const hall = hallRef
    ? site.assets.find((a) => a.id === resolve(hallRef))
    : undefined;
  if (hallRef && (hall?.kind !== "hall" || asset.kind === "hall"))
    throw Error("Choose a building for the footprint.");
  const parent = assignStorageParent(site, asset, values, resolve, hall);
  const detach = values.get("parent") === "none";
  editStorageLayout(asset, values);
  if (!previous && values.has("x") !== values.has("y"))
    throw Error(
      "Provide both coordinates or let the editor place the new object.",
    );
  if (values.has("capacity") && !parameters(asset).includes("capacity"))
    throw Error("This map object has no capacity.");
  if (asset.kind === "buffer" && values.has("usage")) {
    const mode = values.get("usage");
    if (mode !== "inbound" && mode !== "outbound" && mode !== "random")
      throw Error("Choose storage, delivery or pickup for a buffer.");
    if (asset.place?.replenishment)
      throw Error("Review active replenishment before changing usage.");
    asset.storage = { ...asset.storage, mode };
    asset.place = {
      ...usageAt(asset).place,
      ...(mode === "random" && { machineId: undefined }),
    };
    values.delete("usage");
  }
  if (asset.kind !== "rack" || !rackFields(values))
    editPlace(site, asset, values, resolve);
  else if (["occupied", "incoming"].some((k) => values.has(k)))
    throw Error("Review stock values separately from rack assignments.");
  const updated = stageRow(site, asset, cells(asset, edit));
  const result = updated.assets.find((a) => a.id === id)!;
  if (!previous && isRoom(result)) result.storage ??= {};
  if (!previous && result.kind === "rack")
    result.storage = {
      ...result.storage,
      mode: result.storage?.mode ?? "random",
      layout: layoutFor(result),
    };
  editStorage(updated, result, values, resolve, edit.rackSelection);
  if (source.field === "location")
    for (const row of edit.repeated) editStorage(updated, result, row, resolve);
  const autoPlace =
    (!previous ||
      (parent && !contained(result, parent)) ||
      (hall && !contained(result, hall))) &&
    !values.has("x") &&
    !values.has("y");
  if (!autoPlace && parent && !contained(result, parent))
    throw Error("The footprint must fit entirely inside its storage parent.");
  const geometryChanged =
    !previous ||
    autoPlace ||
    (["x", "y", "width", "height"] as const).some(
      (k) => previous[k] !== result[k],
    );
  if (!geometryChanged) return updated;
  const children = previous && isRoom(previous) ? racksIn(site, previous) : [];
  // A move into another building translates the room and all contained
  // racks together. Never break a group or silently drop a child on resize.
  const moveTogether =
    autoPlace &&
    parent &&
    children.length &&
    previous?.width === result.width &&
    previous.height === result.height &&
    children.every((a) => !a.groupId);
  if (
    previous?.groupId ||
    (children.length &&
      !moveTogether &&
      (autoPlace ||
        previous?.x !== result.x ||
        previous?.y !== result.y ||
        children.some((a) => !contained(a, result)))) ||
    (previous?.kind === "hall" &&
      site.assets.some((a) => a.id !== id && contained(a, previous)))
  )
    throw Error(
      "Move occupied buildings and groups together on the plant map.",
    );
  const others = previous
    ? {
        ...site,
        assets: site.assets.filter(
          (a) => a.id !== id && a.storage?.parentId !== id,
        ),
      }
    : site;
  const position = autoPlace
    ? parent
      ? placeInside(others, result, parent)
      : positionMachine(others, result, hall)
    : result;
  const next = position && withStorageParent(position, others.assets);
  if (
    !next ||
    next.width !== result.width ||
    next.height !== result.height ||
    (parent && next.storage?.parentId !== parent.id) ||
    (hall && !contained(next, hall)) ||
    others.assets.some(
      (a) =>
        (next.kind === "hall" || a.kind !== "hall") &&
        a.id !== next.storage?.parentId &&
        overlaps(next, a),
    )
  )
    throw Error(
      "Choose an unoccupied position inside the site and selected building.",
    );
  if (next === result) return updated;
  if (autoPlace)
    for (const key of ["x", "y"] as const)
      next.provenance = record(next, key, {
        status: "estimated",
        source: "Automatic placement on the plant map",
      });
  const placed = replaceAsset(updated, result, next);
  if (!detach) return placed;
  // Unlike dragging on the map, an explicit unlink keeps the footprint
  // while removing inherited settings, including when coordinates changed.
  return {
    ...placed,
    assets: placed.assets.map((a) =>
      a.id === id
        ? { ...a, storage: { ...a.storage, parentId: undefined } }
        : a,
    ),
  };
}

function editOperator(site: Site, { source, values }: Edit, resolve: Resolve) {
  const id = source.personId!;
  const index = codedSite(site).people.findIndex((p) => p.id === id);
  const previous = site.people[index];
  const shift = values.get("shift");
  const person: Person = previous
    ? { ...previous }
    : { id, name: id, shift: "Früh", skills: [] };
  applyShift(site, person, shift);
  editQualifications(person, values, resolve);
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
    const id = t?.assetId ?? t?.materialId ?? t?.resourceId;
    if (!id) throw Error("Review linked objects together.");
    return id;
  };
  const removed = new Set(
    changes
      .filter((c) => c.fields.some((f) => f.key === "remove"))
      .map((c) => c.id),
  );
  const edits = changes.map(
    ({ id, fields, assumption, rackSelection }): Edit => {
      try {
        checkObjectChange(id, fields, references);
        if (
          assumption &&
          fields.some(({ key, value }) => destructiveField(key, value))
        )
          throw Error();
        if (
          fields.some(
            (f) =>
              objectLinks.has(f.key) &&
              f.value.split(",").some((key) => removed.has(key.trim())),
          )
        )
          throw Error();
      } catch {
        throw Error(
          "Check the editor fields and accept linked new objects together.",
        );
      }
      const [values, ...repeated] = objectFieldGroups(
        new Map(fields.map(({ key, value }) => [key, value.trim()])),
      );
      const source = byId.get(id)!;
      // An existing gate/pack reference must have been on the original
      // object. Never let a later row overwrite an earlier addition.
      for (const row of repeated) {
        const gate = row.get("gate"),
          pack = row.get("pack");
        if (
          gate &&
          gate !== "new" &&
          !site.assets.find((a) => a.id === source.assetId)?.gates?.[
            Number(gate.slice(1)) - 1
          ]
        )
          throw Error("Choose an existing gate or add another new gate.");
        if (
          pack &&
          pack !== "new" &&
          !site.materials?.find((m) => m.id === source.materialId)
            ?.packVariants?.[Number(pack.slice(1)) - 2]
        )
          throw Error("Choose an existing pack or add another new pack.");
      }
      // Resolve only selected slots. A team must never attach to a later
      // model occupying the same slot after a partial decision.
      const shift = values.get("shift");
      if (shift?.includes("/")) {
        const [ref, team] = shift.split("/");
        const model = byId.get(ref);
        if (!model?.modelId || removed.has(ref))
          throw Error("Review the linked shift model before assigning a team.");
        values.set("shift", "rotation:" + model.modelId + "/" + team);
      }
      return {
        source,
        rackSelection,
        assumption,
        values,
        repeated,
      };
    },
  );

  // Independent of model response order, even a new operator can be
  // assigned to a new machine in a new building in one reviewed action.
  const rank = (e: Edit) => {
    if (e.values.has("remove")) return 7;
    if (e.source.field === "warehouse" || e.source.field === "labstaff")
      return 6;
    if (e.source.field === "material" || e.source.field === "rotation")
      return 0;
    if (e.source.field === "equipment") return 2;
    if (e.source.field !== "location") return 5;
    const kind =
      e.values.get("kind") ??
      site.assets.find((a) => a.id === e.source.assetId)?.kind;
    return kind === "hall" ? 1 : kind === "rack" || kind === "kanban" ? 4 : 3;
  };
  let next = site;
  for (const edit of edits.sort(
    (a, b) => rank(a) - rank(b) || a.source.id.localeCompare(b.source.id),
  )) {
    const { source, values } = edit;
    if (source.field === "rotation") {
      next = editRotation(next, source, values);
      continue;
    }
    if (source.field === "breaks") {
      next = editBreaks(next, values);
      continue;
    }
    if (isResourceField(source.field)) {
      next = editResource(next, source, values, resolve, site);
      continue;
    }
    if (values.get("remove") === "yes") {
      if (source.field === "operator") {
        const index = codedSite(site).people.findIndex(
          (p) => p.id === source.personId,
        );
        if (index < 0) throw Error("Check the selected operator.");
        next = {
          ...next,
          people: next.people.filter((p) => p.id !== site.people[index].id),
        };
      } else if (source.field === "material") {
        const changed = removeMaterial(next, source.materialId!);
        if (changed === next)
          throw Error(
            "This material is still in use. Review its links before removal.",
          );
        next = changed;
      } else if (source.assetId) {
        assertRemovalSafe(next, source.assetId);
        next = withoutAsset(next, source.assetId);
      } else throw Error("Check the selected object.");
      continue;
    }
    if (
      source.field === "equipment" &&
      (values.has("recipe") || matrixFields.some((k) => values.has(k)))
    ) {
      next = editOperation(
        next,
        source.assetId!,
        values,
        resolve,
        changes.find((c) => c.id === source.id)!,
      );
      continue;
    }
    switch (edit.source.field) {
      case "material":
        next = editMaterial(next, edit);
        for (const row of edit.repeated)
          next = additionalPack(
            next,
            { ...next.materials!.find((m) => m.id === source.materialId)! },
            row,
          );
        break;
      case "operator":
        next = editOperator(next, edit, resolve);
        break;
      default:
        next = editMap(next, edit, resolve);
    }
  }
  next = syncStorage(next);
  validateProject(next);
  return next;
}
