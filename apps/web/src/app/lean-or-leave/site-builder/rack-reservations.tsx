import { useState } from "react";
import { Check, Search, X } from "lucide-react";
import {
  isMachine,
  names,
  type Asset,
  type Site,
  type Place,
  type UseScope,
} from "./model";
import {
  scopeAllowed,
  equipmentMaterials,
  eligibleUseSlots,
  parentOf,
  reservedFor,
} from "./storage-layout";

import { usageAt, capacityAt, sameScope } from "./storage-uses";
import { kanbanConsumers } from "./places";
import { StorageHelp } from "./storage-help";

export function RackReservations({
  site,
  asset: a,
  place,
  scope = {},
  set,
  mixed,
}: {
  mixed?: {
    machine: boolean;
    materials: boolean;
    role: boolean;
    kanban: boolean;
  };
  site: Site;
  asset: Asset;
  place: Place;
  scope?: UseScope;
  set: (patch: Partial<Place>) => void;
}) {
  const [query, search] = useState("");
  const [open, show] = useState(false);
  const items = site.materials ?? [];
  const machines = site.assets.filter(isMachine);
  const selected =
    place.materialIds ?? (place.materialId ? [place.materialId] : []);
  const use = usageAt(a, scope);
  const kanban = mixed?.kanban ?? use.role === "kanban";
  const consumers =
    kanban && !mixed?.machine && !place.machineId && place.materialId
      ? kanbanConsumers(site, place.materialId)
      : [];
  const machineFilter = use.role === "random" || kanban;
  const assigned =
    machineFilter && place.machineId
      ? equipmentMaterials(site, place.machineId)
      : undefined;
  const room = parentOf(site, a);
  const choices = items.filter(
    (m) =>
      (!assigned || (kanban && !assigned.size) || assigned.has(m.id)) &&
      (!room || reservedFor(room, m.id)),
  );
  const matches = choices.filter((m) =>
    m.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  function reserve(ids: string[]) {
    const first = items.find((m) => m.id === ids[0]);
    set({
      materialId: first?.id,
      material: first?.name ?? "",
      materialIds: ids.length > 1 ? ids : undefined,
      replenishment: undefined,
    });
    search("");
    show(false);
  }
  return (
    <div className="srk-reservations">
      {(a.kind === "rack" || use.role !== "random") && (
        <div className="sbi-field">
          <StorageHelp label="Assigned equipment">
            Optional. Shared delivery and pickup serve requests in arrival
            order. Shared Kanban supplies equipment that uses the selected
            material. Choosing equipment reserves the location for it.
          </StorageHelp>
          <select
            aria-label="Assigned equipment"
            data-intake-field="machine"
            value={mixed?.machine ? "__mixed" : (place.machineId ?? "")}
            onChange={(e) =>
              set({
                machineId: e.target.value || undefined,
                replenishment: undefined,
              })
            }
          >
            {mixed?.machine && (
              <option value="__mixed" disabled>
                Mixed equipment
              </option>
            )}
            <option value="">
              {mixed?.role
                ? "Shared"
                : use.role === "random"
                  ? "All equipment"
                  : kanban
                    ? "Shared · all consumers"
                    : "Shared · first come, first served"}
            </option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} · {names[m.kind]}
              </option>
            ))}
          </select>
          {!!consumers.length && (
            <small>Consumers · {consumers.map((m) => m.name).join(", ")}</small>
          )}
        </div>
      )}
      <div className="sbi-field">
        <StorageHelp label={kanban ? "Kanban material" : "Reserved materials"}>
          {kanban
            ? "Select one material. Set up a recipe or material flow for automatic replenishment."
            : use.role === "random"
              ? "Leave empty to accept compatible materials. An equipment reservation limits storage to its linked materials."
              : "Leave empty to allow all materials handled by the selected equipment."}{" "}
          {mixed
            ? "Turn off replenishment at individual slots before changing assignments."
            : "Changing these assignments turns off active replenishment."}
        </StorageHelp>
        {mixed?.materials && (
          <small>
            Mixed materials · choosing a material replaces reservations on
            selected slots.
          </small>
        )}
        <span className="sbi-control">
          <Search size={16} />
          <input
            type="search"
            aria-label="Search materials"
            data-intake-field="material"
            value={query}
            placeholder="Search materials"
            onChange={(e) => {
              search(e.target.value);
              show(true);
            }}
            onFocus={() => show(true)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                show(false);
                search("");
              }
            }}
          />
        </span>
      </div>
      {mixed?.materials && (
        <button className="sbi-add" type="button" onClick={() => reserve([])}>
          Clear selected reservations
        </button>
      )}
      {!!selected.length && (
        <div className="srk-tags">
          {selected.map((id) => {
            const m = items.find((x) => x.id === id);
            return (
              <button
                type="button"
                className="sbi-add"
                key={id}
                aria-label={"Remove reservation " + (m?.name ?? id)}
                onClick={() => reserve(selected.filter((k) => k !== id))}
              >
                {m?.name ?? id}
                <X size={13} />
              </button>
            );
          })}
        </div>
      )}
      {open && (
        <div className="srk-results">
          {!matches.length && <p>No matching materials.</p>}
          {matches.map((m) => (
            <button
              type="button"
              aria-pressed={selected.includes(m.id)}
              key={m.id}
              onClick={() =>
                reserve(
                  selected.includes(m.id)
                    ? selected.filter((id) => id !== m.id)
                    : kanban
                      ? [m.id]
                      : [...selected, m.id],
                )
              }
            >
              <span>{m.name}</span>
              {selected.includes(m.id) && <Check size={15} />}
            </button>
          ))}
        </div>
      )}
      <button
        className="sbi-add"
        type="button"
        data-intake-field="additional"
        onClick={() => show(!open)}
      >
        {open ? "Close list" : "Browse materials"}
      </button>
      {selected.map((id) => {
        const m = items.find((x) => x.id === id);
        if (mixed || !m || !sameScope(use, scope)) return null;
        if (!scopeAllowed(site, a, scope, m))
          return (
            <p role="alert" key={id}>
              {m.name} is outside this room or equipment assignment. Remove the
              reservation or change the assignment.
            </p>
          );
        if (a.kind !== "rack") return null;
        const slots = eligibleUseSlots(site, a, scope, m);
        const capacity = capacityAt(a, scope);
        return slots === capacity ? null : (
          <p key={id} role={slots === 0 ? "alert" : undefined}>
            {m.name} · {slots} of {capacity} slots match the carrier and storage
            requirements.
          </p>
        );
      })}
    </div>
  );
}
