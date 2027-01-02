import { namedRecipes } from "./assistant-recipe-names";
import { recipeContext } from "./assistant-operations";
import { fillingMaterial } from "./resin-filling";
import { shiftLabel, rotationTargets } from "./assistant-rotation";
import { inspectionEvents } from "./inspection-triggers";
import { packContext } from "./assistant-packs";
import { maintenanceSummary } from "./assistant-maintenance";
import { codedRoster, rosterRevision } from "./coded-roster";
import { breaksTarget } from "./assistant-breaks";
import { resourceTargets } from "./assistant-resources";
import type { ModelTarget } from "./assistant-model";
import { targetId, type ObjectChange } from "./assistant-types";
import { applyObjectEdits } from "./assistant-object-edits";
import { contained } from "./geometry";
import { materialUses } from "./materials";
import {
  containersPerSlot,
  deliveryLeadDays,
  materialType,
  materialTypes,
  remainderUnit,
} from "./material-policy";
import { isMachine, names, shiftName, units, type Site } from "./model";
import { codedSite } from "./project-model";
import { usageAt } from "./storage-uses";
import { removalRevision } from "./assistant-removal";
import { storageDetails } from "./assistant-storage";
import {
  heightOf,
  isRoom,
  layoutFor,
  storageConditions,
} from "./storage-layout";

const editors = {
  equipment: "Equipment",
  location: "Location",
  material: "Material",
  operator: "Operator",
};
type Editor = keyof typeof editors;
const addHint: Record<Editor, string> = {
  equipment:
    "Uses the Equipment defaults. No recipes, route approvals or operator qualifications are added automatically.",
  location:
    "Places the object on the plant map. Connections to equipment and materials require explicit links.",
  material:
    "Adds a material to the catalogue. Existing recipes and stock are unchanged.",
  operator:
    "Adds a production operator. Qualifications and assignment are separate from department staffing.",
};

// One local ID per slot, stable across review, retries and accepting unrelated
// proposals. The assistant never assigns a persisted ID. Private people are
// represented only through the same P codes as an exported plant.
const slots = 6;
function availableId(editor: Editor, slot: number, used: Set<string>) {
  for (let n = slot; ; n += slots) {
    const id =
      editor === "operator"
        ? "P" + String(n).padStart(3, "0")
        : editor + "-" + n;
    if (!used.has(id)) return id;
  }
}
function reference(editor: Editor, id: string) {
  if (editor === "material") return { materialId: id };
  if (editor === "operator") return { personId: id };
  return { assetId: id };
}

export function objectTargets(site: Site): ModelTarget[] {
  const targets: ModelTarget[] = [];
  const { people } = codedSite(site);
  const assets = new Map(site.assets.map((a) => [a.id, a]));
  const assetIds = new Set(assets.keys());
  const materialIds = new Set(site.materials?.map((m) => m.id));
  // A deleted object can still be referenced by an unfinished process.
  // Never reactivate those connections by reusing its identifier.
  for (const { graph } of [
    ...(site.workflows ?? []),
    ...(site.processComponents ?? []),
  ]) {
    for (const block of graph.blocks) {
      for (const key of [block.assetId, block.skillId, block.from, block.to])
        if (key) assetIds.add(key);
      if (block.materialId) materialIds.add(block.materialId);
    }
    for (const resource of graph.resources ?? []) assetIds.add(resource.id);
    for (const group of graph.groups)
      for (const binding of group.shared?.bindings ?? []) {
        if (binding.materialId) materialIds.add(binding.materialId);
        if (binding.to) assetIds.add(binding.to);
      }
  }
  for (const policy of site.inventory ?? []) {
    assetIds.add(policy.locationId);
    materialIds.add(policy.materialId);
  }
  const personIds = new Set(people.map((p) => p.id));
  const halls = site.assets.filter((a) => a.kind === "hall");

  for (const field of Object.keys(editors) as Editor[]) {
    const used =
      field === "operator"
        ? personIds
        : field === "material"
          ? materialIds
          : assetIds;
    for (let slot = 1; slot <= slots; slot++) {
      const id = availableId(field, slot, used);
      targets.push({
        id: "create:" + field + ":" + slot,
        ...reference(field, id),
        field,
        kind: "object",
        configured: false,
        create: true,
        label: "New " + field + " · " + slot,
        current: "Not added",
        unit: "",
        impact:
          field === "location" && slot === 1
            ? addHint[field] +
              " Map bounds " +
              site.width +
              " × " +
              site.height +
              " m."
            : addHint[field],
        fingerprint: id,
      });
    }
  }

  const displayRecipes = new Map<string, string[]>();
  function add(
    field: Editor,
    id: string,
    name: string,
    parts: (string | undefined | false)[],
    impact: string,
    dependencies: unknown,
    shift?: ModelTarget["shift"],
    links?: string[],
  ) {
    const key = targetId(field, id);
    const label = editors[field] + " · " + name;
    const full = [name, ...parts].filter(Boolean).join(" · ");
    // Long lists of allowed packs must not hide their material. The full
    // fingerprint still guards all values and the review shows the exact pack.
    const current =
      (field === "material" || field === "equipment" || field === "location") &&
      full.length > 1200
        ? full.slice(0, 1198) + " …"
        : full;
    // A clipped current value could hide an assignment or reference change.
    if (key.length > 180 || label.length > 240 || current.length > 1200) return;
    const equipment = field === "equipment" && assets.get(id);
    targets.push({
      id: key,
      ...reference(field, id),
      ...((field === "equipment" || field === "location") && {
        removalRevision: removalRevision(site),
      }),
      ...(equipment && {
        recipes: equipment.recipes,
        equipmentKind: equipment.kind,
        recipeLabels: displayRecipes.get(id),
      }),
      ...(equipment &&
        equipment.kind === "mixer" && {
          recipeOutputs: equipment.recipes?.map((recipe) =>
            fillingMaterial(site, equipment, recipe),
          ),
        }),
      ...(shift && { shift }),
      ...(links && { links }),
      field,
      kind: "object",
      configured: true,
      label,
      current,
      unit: "",
      impact: impact.length > 600 ? impact.slice(0, 596) + " …" : impact,
      fingerprint: JSON.stringify([full, impact, dependencies]),
    });
  }

  for (const a of site.assets) {
    const p = a.place;
    const { role } = usageAt(a);
    const fromEquipment =
      (role === "inbound" || role === "outbound") && a.storage && p?.machineId;
    const hall = a.kind !== "hall" && halls.find((h) => contained(a, h));
    const parent = a.storage?.parentId
      ? assets.get(a.storage.parentId)
      : undefined;
    const machine = isMachine(a);
    if (machine && a.recipes?.length)
      displayRecipes.set(
        a.id,
        namedRecipes(site, a).map((r) => r.name),
      );
    const layout = a.kind === "rack" ? layoutFor(a) : undefined;
    const products = machine
      ? site.products.filter((product) =>
          product.steps.some((step) => step.machines.includes(a.id)),
        )
      : [];
    const materialNames = p?.materialIds?.map(
      (id) => site.materials?.find((m) => m.id === id)?.name,
    );
    add(
      machine ? "equipment" : "location",
      a.id,
      a.name,
      [
        names[a.kind],
        units[a.kind] && a.capacity + " " + units[a.kind],
        machine && a.crew + (a.crew === 1 ? " person" : " people"),
        a.width + " × " + a.height + " m at " + a.x + ", " + a.y + " m",
        hall && "Building " + hall.name,
        machine && maintenanceSummary(a.parts),
        machine && recipeContext(displayRecipes.get(a.id) ?? []),
        (isRoom(a) || a.kind === "rack") &&
          "Height " + heightOf(site, a) + " m",
        (isRoom(a) || a.kind === "rack") &&
          (parent
            ? "Parent " + targetId("location", parent.id)
            : "Parent none"),
        a.kind === "rack" && parent && "Room " + parent.name,
        (a.storage || a.kind === "rack") &&
          a.kind !== "buffer" &&
          storageConditions(site, a).temperatureC + " °C",
        layout &&
          [layout.bays, layout.levels, layout.slots].join(" × ") +
            " bays/levels/slots",
        a.storage?.floorSlots !== undefined && "Capacity from racks",
        a.storage?.mode && (role === "random" ? "Storage" : names[role]),
        storageDetails(site, a),
        (role !== "random" || a.kind === "rack") &&
          (p?.machineId
            ? "Equipment " + assets.get(p.machineId)?.name
            : role === "inbound" || role === "outbound"
              ? "Shared · first come, first served"
              : "All equipment"),
        p &&
          "Material " +
            (materialNames?.join(", ") ||
              p.material ||
              (fromEquipment
                ? "from equipment"
                : role === "kanban"
                  ? "missing"
                  : "unrestricted")),
        p && p.occupied + " occupied, " + p.incoming + " incoming",
        p?.reorderAt !== undefined && "Reorder at " + p.reorderAt,
      ],
      machine
        ? products.length
          ? "Used by " +
            products.map((p) => p.name).join(", ") +
            ". Existing recipe quantities stay fixed."
          : "No approved product route. Add recipes and approvals in Equipment."
        : p?.replenishment
          ? "Active replenishment. Review its links in Plant map."
          : "Plant map · " + site.width + " × " + site.height + " m.",
      [
        a.kind,
        a.ports,
        a.parts,
        hall && hall.id,
        a.storage,
        a.gates,
        parent?.storage,
        parent && [parent.id, parent.x, parent.y, parent.width, parent.height],
        isRoom(a) &&
          site.assets
            .filter((child) => child.storage?.parentId === a.id)
            .map((child) => [
              child.id,
              child.x,
              child.y,
              child.width,
              child.height,
              child.storage?.heightM,
            ]),
        p?.machineId,
        p?.materialId,
        p?.materialIds,
        p?.replenishment,
        products.map((p) => p.id),
        a.recipes,
        a.changeovers,
        a.changeEvents,
        a.uncertainty,
        products.map((p) => [
          p.links,
          p.steps.map((s) => [s.id, s.outputMaterialId, s.machines]),
        ]),
      ],
      undefined,
      machine
        ? undefined
        : [
            ...(parent ? [targetId("location", parent.id)] : []),
            ...[p, ...(a.storage?.uses ?? []).map((u) => u.place)].flatMap(
              (place) => [
                ...(place?.machineId
                  ? [targetId("equipment", place.machineId)]
                  : []),
                ...(
                  place?.materialIds ??
                  (place?.materialId ? [place.materialId] : [])
                ).map((id) => targetId("material", id)),
              ],
            ),
          ],
    );
  }
  for (const m of site.materials ?? []) {
    const lead = deliveryLeadDays(site, m);
    const uses = materialUses(site, m.id);
    add(
      "material",
      m.id,
      m.name,
      [
        materialTypes[materialType(site, m)],
        m.resinSystem && "Resin system " + m.resinSystem,
        m.quantity + " " + m.unit + " per " + m.container,
        containersPerSlot(m) + " per slot",
        m.inspection &&
          "Tests " +
            inspectionEvents(site, m).join(",") +
            (m.inspection.agePercent
              ? " at " +
                m.inspection.agePercent +
                "% of " +
                m.inspection.shelfLifeDays +
                " days"
              : ""),
        packContext(m),
        m.storage && "Storage " + m.storage,
        m.carrier &&
          m.carrier.kind +
            " " +
            [m.carrier.widthMm, m.carrier.depthMm, m.carrier.heightMm].join(
              " × ",
            ) +
            " mm, " +
            m.carrier.grossKg +
            " kg gross",
        m.minTemperatureC !== undefined && "Min " + m.minTemperatureC + " °C",
        m.maxTemperatureC !== undefined && "Max " + m.maxTemperatureC + " °C",
        m.hazards.length > 0 && "Properties " + m.hazards.join(", "),

        lead !== undefined && "Lead time " + lead + " days before use",
        lead !== undefined &&
          "Supplier lead time " + (m.supplierLeadHours ?? 0) + " h",
        lead !== undefined &&
          "Purchase review window " + (m.purchaseReviewHours ?? 0) + " h",
        "Thaw " + m.thaw + " h",
        "Preheat " + m.warm + " h",
        m.outtime !== undefined && "Outtime " + m.outtime + " h",
        m.spoolLengthM !== undefined && "Spool " + m.spoolLengthM + " m",
        m.carrier?.tareKg !== undefined && m.carrier.tareKg + " kg tare",
        m.massKg !== undefined && m.massKg + " kg net per container",
        m.twoSigmaPct !== undefined && "±" + m.twoSigmaPct + "% at 2σ",
        m.minRest !== undefined &&
          "Minimum remainder " + m.minRest + " " + remainderUnit(m),
      ],
      uses.length
        ? uses.length +
            " linked uses. Renaming updates references. Packaging does not rescale recipes."
        : "No linked uses.",
      [
        m.materialType,
        m.supplierLeadHours,
        m.purchaseReviewHours,
        uses.length,
        m.inspection,
        m.packVariants,
        m.massKg,
        m.minRestUnit,
        m.twoSigmaPct,
        m.resinSystem,
        m.carrier,
        m.hazards,
        m.minTemperatureC,
        m.maxTemperatureC,
        m.spoolLengthM,
      ],
    );
  }
  targets.push(
    breaksTarget(site),
    ...rotationTargets(site),
    ...resourceTargets(site),
  );
  for (const [i, p] of people.entries()) {
    add(
      "operator",
      p.id,
      p.id,
      [
        shiftLabel(site, p),
        p.absence && "Personal absence override",
        p.training?.length
          ? "Training " +
            p.training.map((id) => assets.get(id)?.name).join(", ")
          : undefined,
        "Qualified " +
          (p.skills.map((id) => assets.get(id)?.name).join(", ") || "none"),
        "Assigned " + (assets.get(p.assignment ?? "")?.name ?? "none"),
      ],
      "Production only. Trainees require qualified supervision.",
      [
        rosterRevision(site.people[i].id),
        p.skills,
        p.training,
        p.assignment,
        p.absence,
        p.rotation,
        p.rotation &&
          site.shiftModels?.find((m) => m.id === p.rotation?.modelId),
      ],
      p.shift,
      [
        ...[...p.skills, ...(p.training ?? [])].map((id) =>
          targetId("equipment", id),
        ),
        ...(p.rotation ? [targetId("rotation", p.rotation.modelId)] : []),
      ],
    );
  }
  return targets;
}

export function applyObjects(site: Site, changes: ObjectChange[]): Site {
  if (!changes.length) return site;
  return applyObjectEdits(site, changes, objectTargets(site));
}

// A legacy local roster can be coded by position. If the same batch
// removes someone earlier in the list, follow the original person into
// the preview without exposing their local ID or name.
function previewCode(source: ModelTarget, site: Site, applied: Site) {
  if (!source.personId || source.create) return source.personId;
  const team =
    source.field === "warehouse"
      ? "Warehouse"
      : source.field === "labstaff"
        ? "Lab"
        : undefined;
  const rows = (state: Site) =>
    team ? (state.teams?.[team] ?? []) : state.people;
  const prefix = team === "Warehouse" ? "W" : team === "Lab" ? "L" : "P";
  const before = rows(site);
  const old = codedRoster(before, prefix).findIndex(
    (p) => p.id === source.personId,
  );
  if (old < 0) throw Error("Check the original profile.");
  const after = rows(applied);
  const current = after.findIndex((p) => p.id === before[old].id);
  return codedRoster(after, prefix)[current]?.id;
}

// A create slot remains available for a later conversation turn. Review the
// actual new entity rather than comparing that slot with another blank one.
export function objectResult(
  site: Site,
  applied: Site,
  change: ObjectChange,
  catalogue: ModelTarget[] = objectTargets(site),
  preview: ModelTarget[] = objectTargets(applied),
): ModelTarget {
  const source = catalogue.find((t) => t.id === change.id);
  if (!source) throw Error("The selected object is no longer available.");
  if (source.field === "breaks") return breaksTarget(applied);
  const personId = previewCode(source, site, applied);
  if (
    change.fields.some((f) => f.key === "remove" && f.value.trim() === "yes")
  ) {
    if (source.personId ? personId : preview.some((t) => t.id === source.id))
      throw Error(
        "Removal would affect another record. Check the original entry.",
      );
    return {
      ...source,
      personId: undefined,
      current: "Removed",
      configured: false,
    };
  }
  if (change.fields.some((f) => f.key === "profiles")) {
    const team = source.field === "warehouse" ? "Warehouse" : "Lab";
    const people = applied.teams?.[team] ?? [];
    return {
      ...source,
      personId: undefined,
      label: team + " · Create profiles",
      current:
        people.length +
        " profiles · " +
        (Object.keys(shiftName) as Array<keyof typeof shiftName>)
          .map(
            (s) =>
              shiftName[s] + " " + people.filter((p) => p.shift === s).length,
          )
          .join(" · "),
      impact:
        "Replaces planned positions with individual profiles. Review qualifications in People.",
      configured: true,
    };
  }
  const id =
    source.field === "rotation"
      ? source.modelId
      : (source.assetId ?? source.materialId ?? personId ?? source.resourceId);
  if (!id) throw Error("The referenced object is no longer available.");
  const key = targetId(source.field, id);
  const result = preview.find((t) => t.id === key);
  if (!result)
    throw Error(
      "The proposed object could not be displayed in full. Review the fields and try again.",
    );
  return result;
}
