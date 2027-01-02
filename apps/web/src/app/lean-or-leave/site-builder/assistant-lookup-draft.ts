import { namedRecipes } from "./assistant-recipe-names";
import type { Lookup } from "@/app/api/lean-or-leave/lookup-contract";
import { breaksTarget, localAbsenceRates } from "./assistant-breaks";
import { inspectionSummary } from "./assistant-inspection";
import { phaseAction, fillingAction, phaseTime } from "./assistant-mixing";
import { scrapSummary } from "./recipe-scrap";
import { fillingMaterial } from "./resin-filling";
import { maintenanceSummary } from "./assistant-maintenance";
import { rotationTargets, shiftLabel } from "./assistant-rotation";
import { storageDetails } from "./assistant-storage";
import { codedRoster } from "./coded-roster";
import { materialLinks } from "./materials";
import { isMachine, names, shiftName, units, type Site } from "./model";
import {
  heightOf,
  inLayout,
  isRoom,
  layoutFor,
  racksIn,
  storageConditions,
} from "./storage-layout";
import { handoffs, usageAt } from "./storage-uses";
import type { LabDevice, TransportVehicle } from "./resources";

const clean = (s: string) => s.trim().normalize("NFC").toLowerCase();
const join = (...parts: (string | undefined | false)[]) =>
  parts.filter(Boolean).join(" · ");

// Use the complete editor arrays, never the truncated model catalogue. Only
// display coded profiles, even when a local import contains real names.
export function draftRows(site: Site, q: Lookup): string[] | string {
  // Match the database's literal substring semantics and its stable preference
  // for exact names, even if the exact match would otherwise miss page one.
  function select<T extends { name: string }>(
    records: readonly T[],
  ): readonly T[] {
    if (!q.search) return records;
    const search = clean(q.search);
    const exact: T[] = [],
      partial: T[] = [];
    for (const record of records) {
      const key = clean(record.name);
      if (key === search) exact.push(record);
      else if (!q.exact && key.includes(search)) partial.push(record);
    }
    return [...exact, ...partial];
  }
  const asset = (id?: string) => site.assets.find((a) => a.id === id)?.name;
  if (q.topic === "people") {
    const warehouse = q.role === "warehouse";
    const lab = q.role === "lab";
    const inventory =
      (warehouse
        ? site.vehicles
        : lab
          ? site.labDevices
          : site.assets.filter(isMachine)) ?? [];
    const ids = new Map(inventory.map((r) => [r.id, r.name]));
    const needed: string[] = [];
    for (const skill of q.skills) {
      const found = inventory.filter((r) => clean(r.name) === clean(skill));
      if (found.length !== 1)
        return (
          "Which resource do you mean by “" +
          skill +
          "”? Use one exact, unique name."
        );
      needed.push(found[0].id);
    }
    const people = warehouse
      ? site.teams?.Warehouse
      : lab
        ? site.teams?.Lab
        : site.people;
    return select(codedRoster(people ?? [], warehouse ? "W" : lab ? "L" : "P"))
      .filter(
        (p) =>
          (!q.shift ||
            (!p.rotation && shiftName[p.shift].toLowerCase() === q.shift)) &&
          needed.every((id) => p.skills.includes(id)),
      )
      .map((p) =>
        join(
          p.id,
          shiftLabel(site, p),
          "Qualified " +
            (p.skills.map((id) => ids.get(id)).join(", ") || "none"),
          p.training?.length
            ? "Training " + p.training.map((id) => ids.get(id)).join(", ")
            : undefined,
          p.assignment && "Assigned " + ids.get(p.assignment),
          p.absence && "Absence " + localAbsenceRates(p.absence),
        ),
      );
  }
  if (q.topic === "shiftModels") {
    const summaries = new Map(
      rotationTargets(site).map((t) => [t.modelId, t.current]),
    );
    return select(site.shiftModels ?? []).map((m) => summaries.get(m.id)!);
  }
  if (q.topic === "devices" || q.topic === "vehicles")
    return select<TransportVehicle | LabDevice>(
      (q.topic === "vehicles" ? site.vehicles : site.labDevices) ?? [],
    )
      .filter((r) => !q.kind || r.status === q.kind)
      .map((r) =>
        join(
          r.name,
          "type" in r
            ? join(
                r.type,
                r.status,
                r.slots + " slots",
                r.payloadKg !== undefined && r.payloadKg + " kg payload",
                r.speedKmh !== undefined && r.speedKmh + " km/h",
                r.refrigerated && "refrigerated",
              )
            : join(r.status, asset(r.labId) ?? "No linked lab"),
        ),
      );
  if (q.topic === "materials")
    return select(site.materials ?? [])
      .filter(
        (m) =>
          (!q.kind || (q.kind === "tested") === !!m.inspection) &&
          (!q.hazard ||
            (q.hazard === "any"
              ? m.hazards.length > 0
              : m.hazards.includes(q.hazard))),
      )
      .map((m) =>
        join(
          m.name,
          m.materialType,
          m.resinSystem,
          ...[m, ...(m.packVariants ?? [])].map((p, i) =>
            join(
              (i ? "P" + (i + 1) : "Default") + " " + p.container,
              p.quantity + " " + m.unit,
              p.twoSigmaPct === undefined
                ? undefined
                : "±" + p.twoSigmaPct + "% at 2σ",
              p.massKg !== undefined && p.massKg + " kg",
              p.spoolLengthM !== undefined && p.spoolLengthM + " m",
              p.containersPerSlot !== undefined &&
                p.containersPerSlot + " per slot",
              p.carrier &&
                join(
                  p.carrier.kind,
                  p.carrier.grossKg + " kg gross",
                  [
                    p.carrier.widthMm,
                    p.carrier.depthMm,
                    p.carrier.heightMm,
                  ].join(" × ") + " mm",
                ),
            ),
          ),
          m.minTemperatureC !== undefined && m.minTemperatureC + " °C min",
          m.maxTemperatureC !== undefined && m.maxTemperatureC + " °C max",
          m.deliveryLeadDays !== undefined &&
            m.deliveryLeadDays + " days lead time",
          m.supplierLeadHours !== undefined &&
            m.supplierLeadHours + " h supplier lead time",
          m.purchaseReviewHours !== undefined &&
            m.purchaseReviewHours + " h purchase review window",
          m.thaw + " h thaw",
          m.warm + " h preheat",
          m.outtime !== undefined && m.outtime + " h outtime",
          m.hazards.join(", "),
          m.inspection && inspectionSummary(m.inspection),
        ),
      );
  const assets = select(site.assets).filter(
    (a) =>
      (q.topic === "map" || isMachine(a)) &&
      (!q.kind ||
        (q.kind === "room" && isRoom(a)) ||
        a.kind === q.kind ||
        ((a.kind === "rack" || a.kind === "buffer") &&
          a.storage?.mode === q.kind)),
  );
  if (q.topic === "recipes")
    return assets.flatMap((a) =>
      namedRecipes(site, a).map(({ recipe: r, name }) =>
        join(
          a.name,
          name,
          scrapSummary(r, a.kind),
          r.filling && fillingAction(r, fillingMaterial(site, a, r)),
          ...r.inputs.map(
            (i) =>
              i.name +
              " " +
              i.amount +
              " " +
              i.unit +
              (i.basis ? " per run (" + i.basis + " basis)" : ""),
          ),
          ...r.phases.map((p) =>
            join(
              p.name + " " + phaseTime(r, p),
              p.attendance,
              p.people !== undefined && p.people + " staff",
              phaseAction(r, p),
            ),
          ),
        ),
      ),
    );
  return assets.map((a) => {
    const summary = join(
      a.name,
      names[a.kind],
      units[a.kind] && a.capacity + " " + units[a.kind],
    );
    if (q.topic === "equipment")
      return join(
        summary,
        a.crew + " crew",
        a.recipes && a.recipes.length + " stored recipes",
        a.changeEvents?.resinCleaningCrew !== undefined &&
          a.changeEvents.resinCleaningCrew + " resin cleaning crew",
        a.changeEvents?.afterIdleMinutes !== undefined &&
          a.changeEvents.afterIdleMinutes + " min idle limit",
        maintenanceSummary(a.parts),
        ...(a.changeovers ?? []).map(
          (c) =>
            c.from +
            " → " +
            c.to +
            " · " +
            c.people +
            " staff · " +
            c.setup +
            " min setup · " +
            c.cleaning +
            " min cleaning",
        ),
        ...(a.changeEvents?.times ?? []).map(
          (c) =>
            c.from +
            " → " +
            c.to +
            " · " +
            c.people +
            " staff · " +
            c.minutes +
            " min " +
            c.activity,
        ),
      );
    const layout = a.kind === "rack" && layoutFor(a);
    return join(
      summary,
      a.width + " × " + a.height + " m at " + a.x + ", " + a.y + " m",
      asset(a.storage?.parentId),
      a.storage?.mode && "base use " + a.storage.mode,
      (isRoom(a) || !!layout) &&
        join(
          "height " + heightOf(site, a) + " m",
          storageConditions(site, a).temperatureC + " °C",
        ),
      layout &&
        [layout.bays, layout.levels, layout.slots].join(" × ") +
          " bays/levels/slots",
      storageDetails(site, a),
    );
  });
}

// Queries involving links or inherited subareas use the same local resolution
// as the corresponding editors. Never report these as a stored revision.
export function relatedRows(site: Site, request: string) {
  const text = clean(request).replace(/[?.!]$/u, "");
  if (
    /^(show|list|zeige?|liste) (breaks|break policy|pausen|pausenregeln)$/.test(
      text,
    )
  )
    return { label: "People", rows: [breaksTarget(site, true).current] };
  const address = text.match(
    /^(?:show|zeige?) (?:slot|platz) b(\d+)l(\d+)s(\d+) in (?:rack |regal )?([\p{L}\d][\p{L}\d_ ./-]{0,119})$/u,
  );
  if (
    address &&
    !/\b(and|or|und|oder|with|without|mit|ohne)\b/u.test(address[4])
  ) {
    const racks = site.assets.filter(
      (a) => a.kind === "rack" && clean(a.name) === address[4],
    );
    const scope = {
      bay: Number(address[1]),
      level: Number(address[2]),
      slot: Number(address[3]),
    };
    const label = "B" + scope.bay + "L" + scope.level + "S" + scope.slot;
    if (racks.length !== 1 || !inLayout(layoutFor(racks[0]), scope))
      return {
        label,
        rows: "Check the rack name and slot address in Front view.",
      };
    const rack = racks[0];
    const { role, place } = usageAt(rack, scope);
    const conditions = storageConditions(site, rack, scope);
    return {
      label,
      rows: [
        join(
          rack.name,
          role,
          conditions.temperatureC + " °C",
          conditions.allowed.join(", "),
          site.assets.find((x) => x.id === place.machineId)?.name,
          (place.materialIds ?? [place.materialId])
            .map((id) => site.materials?.find((m) => m.id === id)?.name)
            .join(", "),
        ),
      ],
    };
  }
  const roles = text.match(
    /^(?:show|list|zeige?|liste) (?:all |alle )?(kanban|delivery|pickup|anliefer|abhol)[ -]?(?:slots|places|plätze)$/,
  );
  if (roles) {
    const role =
      roles[1] === "kanban"
        ? "kanban"
        : /delivery|anliefer/.test(roles[1])
          ? "inbound"
          : "outbound";
    const rows = handoffs(site)
      .filter((a) => a.kind === role)
      .map((a) =>
        join(
          a.name,
          a.capacity + " slots",
          a.place?.machineId
            ? site.assets.find((m) => m.id === a.place?.machineId)?.name
            : "Shared",
          (a.place?.materialIds ?? [a.place?.materialId])
            .map((id) => site.materials?.find((m) => m.id === id)?.name)
            .join(", "),
        ),
      );
    return { label: names[role], rows };
  }
  const link = text.match(
    /^(show (?:the )?uses of|zeige? (?:die )?verwendungen von|show racks in|zeige? regale in) [„“"]?([\p{L}\d][\p{L}\d_ ./-]{0,119})[”"“]?$/u,
  );
  if (!link || /\b(and|or|und|oder|with|without|mit|ohne)\b/u.test(link[2]))
    return;
  const label = link[2];
  const room = link[1].endsWith(" in");
  const sources = (
    room ? site.assets.filter(isRoom) : (site.materials ?? [])
  ).filter((x) => clean(x.name) === label);
  if (sources.length !== 1)
    return {
      label,
      rows:
        "Please specify one exact, unique " +
        (room ? "room" : "material") +
        " name.",
    };
  const source = sources[0];
  const rows =
    "kind" in source
      ? racksIn(site, source).map((a) =>
          join(a.name, a.capacity + " slots", storageDetails(site, a)),
        )
      : materialLinks(site, source.id).map((link) => link.label);
  return { label: source.name, rows };
}
