import { useState } from "react";
import { Check, Search, X } from "lucide-react";
import { isMachine, names, type Asset, type Site, type Place } from "./model";
import {
  compatibleRack,
  equipmentMaterials,
  eligibleSlots,
  kanbanRack,
  parentOf,
  reservedFor,
} from "./storage-layout";

export function RackReservations({
  site,
  asset: a,
  place,
  set,
}: {
  site: Site;
  asset: Asset;
  place: Place;
  set: (patch: Partial<Place>) => void;
}) {
  const [query, search] = useState("");
  const [open, show] = useState(false);
  const items = site.materials ?? [];
  const machines = site.assets.filter(isMachine);
  const selected =
    place.materialIds ?? (place.materialId ? [place.materialId] : []);
  const assigned = place.machineId
    ? equipmentMaterials(site, place.machineId)
    : undefined;
  const room = parentOf(site, a);
  const choices = items.filter(
    (m) =>
      (!assigned || assigned.has(m.id)) && (!room || reservedFor(room, m.id)),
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
  }
  return (
    <div className="srk-reservations">
      <label className="sbi-field">
        Assigned equipment
        <select
          aria-label="Rack equipment"
          data-intake-field="machine"
          value={place.machineId ?? ""}
          onChange={(e) =>
            set({
              machineId: e.target.value || undefined,
              replenishment: undefined,
            })
          }
        >
          <option value="">All equipment</option>
          {machines.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {names[m.kind]}
            </option>
          ))}
        </select>
      </label>
      {assigned && (
        <p>
          Only materials from this machine’s recipes, operations and handoff
          points are available.
        </p>
      )}
      {assigned && !assigned.size && (
        <p role="alert">Link a material to the equipment first.</p>
      )}
      <label className="sbi-field">
        Reserved materials
        <span className="sbi-control">
          <Search size={16} />
          <input
            type="search"
            aria-label="Search materials for rack"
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
      </label>
      {!!selected.length ? (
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
      ) : (
        <p>
          {kanbanRack(a)
            ? "Choose one material to replenish."
            : "No material reservation. All compatible materials can use these slots."}
        </p>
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
                    : kanbanRack(a)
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
        if (!m) return null;
        if (!compatibleRack(site, a, id))
          return (
            <p role="alert" key={id}>
              {m.name} is outside this room or equipment assignment. Remove the
              reservation or change the assignment.
            </p>
          );
        const slots = eligibleSlots(site, a, m);
        return slots === a.capacity ? null : (
          <p key={id} role={slots === 0 ? "alert" : undefined}>
            {m.name} · {slots} of {a.capacity} slots allow its material
            properties.
          </p>
        );
      })}
      {place.replenishment && (
        <p>Changing a reservation or machine switches off replenishment.</p>
      )}
    </div>
  );
}
