import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Field } from "./fields";
import type { Asset, Site, Place, StorageRole, UseScope } from "./model";
import {
  layoutFor,
  eligibleUseSlots,
  equipmentMaterials,
} from "./storage-layout";
import {
  asLocation,
  handoffs,
  sameScope,
  usageAt,
  capacityAt,
} from "./storage-uses";
import {
  validPlace,
  kanbanRoute,
  productionMachine,
  kanbanConsumers,
} from "./places";
import { containersPerSlot } from "./material-policy";
import { RackReservations } from "./rack-reservations";
import { StorageHelp } from "./storage-help";
import { roles, describeScope } from "./rack-picker";

type Props = {
  site: Site;
  asset: Asset;
  scope: UseScope;
  edit: (patch: Partial<Asset>) => void;
};

export function StorageUsage({ site, asset: a, scope, edit }: Props) {
  const [note, warn] = useState("");
  const rack = a.kind === "rack";
  const selected = usageAt(a, scope);
  const { role } = selected;
  const whole = !scope.bay && !scope.level;
  const inherited = !sameScope(selected, scope);
  const capacity = capacityAt(a, scope);
  // An override starts with the parent's assignment, never its stock or active supply.
  const p: Place = inherited
    ? {
        ...selected.place,
        occupied: 0,
        incoming: 0,
        replenishment: undefined,
        reorderAt: role === "kanban" ? 0 : undefined,
      }
    : selected.place;
  function save(role: StorageRole, place?: Place) {
    if (
      (p.occupied || p.incoming) &&
      (!place ||
        place.materialId !== p.materialId ||
        (place.materialIds ?? []).join(",") !== (p.materialIds ?? []).join(","))
    ) {
      warn(
        "Clear the saved stock values before changing materials or resetting this assignment.",
      );
      return;
    }
    const storage = { ...a.storage };
    if (rack) storage.layout = layoutFor(a);
    const patch: Partial<Asset> = { storage };
    if (whole) {
      storage.mode = role;
      patch.place = place;
    } else {
      const uses = (storage.uses ?? []).filter((u) => !sameScope(u, scope));
      if (place) uses.push({ ...scope, role, place });
      storage.uses = uses.length ? uses : undefined;
    }
    const next = { ...a, ...patch };
    if (
      !validPlace(next, {
        ...site,
        assets: site.assets.map((x) => (x.id === a.id ? next : x)),
      })
    ) {
      warn(
        "Check the parent’s opening stock and reorder level before reassigning these slots.",
      );
      return;
    }
    warn("");
    edit(patch);
  }
  function change(next: StorageRole) {
    if (p.replenishment) {
      warn("Turn off replenishment before changing usage.");
      return;
    }
    if (next === "kanban" && (p.materialIds?.length ?? 0) > 1) {
      warn("Keep only one material before switching to Kanban.");
      return;
    }
    save(next, {
      ...p,
      machineId: !rack && next === "random" ? undefined : p.machineId,
      materialIds: next === "kanban" ? undefined : p.materialIds,
      reorderAt: next === "kanban" ? 0 : undefined,
    });
  }
  function set(patch: Partial<Place>) {
    save(role, { ...p, ...patch });
  }
  return (
    <>
      <div className="sbi-field">
        <StorageHelp label="Usage">
          {rack
            ? "Use storage for random allocation. Delivery stages inputs for equipment, pickup collects outputs and Kanban reserves one material for replenishment."
            : "A buffer is floor space for stock, deliveries or pickups."}{" "}
          {inherited &&
            "Changes here override " + describeScope(selected) + "."}
        </StorageHelp>
        <select
          aria-label="Usage"
          data-intake-field="usage"
          value={role}
          onChange={(e) => change(e.target.value as StorageRole)}
        >
          {(Object.keys(roles) as StorageRole[])
            .filter((r) => rack || r !== "kanban")
            .map((r) => (
              <option key={r} value={r}>
                {roles[r]}
              </option>
            ))}
        </select>
      </div>
      {!!(p.occupied || p.incoming) && (
        <>
          <StorageHelp label={"Saved stock · " + p.occupied + " slots"}>
            These opening values were saved with this location. Clearing them
            also removes the old trial receipt of {p.incoming} slots. Undo
            restores both.
          </StorageHelp>
          <button
            type="button"
            className="sbi-add"
            onClick={() => set({ occupied: 0, incoming: 0 })}
          >
            Clear saved stock values
          </button>
        </>
      )}
      {note && <p role="alert">{note}</p>}
      {!whole && !inherited && (
        <button
          type="button"
          className="sbi-add"
          onClick={() =>
            p.replenishment
              ? warn("Turn off replenishment before resetting usage.")
              : save(role)
          }
        >
          <RotateCcw size={14} />
          Inherit usage
        </button>
      )}
      {inherited && <small>Usage from {describeScope(selected)}</small>}
      <RackReservations
        site={site}
        asset={a}
        scope={scope}
        place={p}
        set={set}
      />
      {role === "kanban" && (
        <Kanban
          site={site}
          a={a}
          scope={scope}
          p={p}
          capacity={capacity}
          set={set}
          inherited={inherited}
        />
      )}
    </>
  );
}

function Kanban({
  site,
  a,
  scope,
  p,
  capacity,
  set,
  inherited,
}: {
  site: Site;
  a: Asset;
  scope: UseScope;
  p: Place;
  capacity: number;
  set: (patch: Partial<Place>) => void;
  inherited: boolean;
}) {
  const bin = asLocation(a, { ...scope, place: p, role: "kanban" }, capacity);
  const { source, minutes } = kanbanRoute(site, bin);
  const other = handoffs(site).find(
    (b) =>
      b.id !== bin.id &&
      b.place?.replenishment &&
      b.place.machineId === p.machineId &&
      b.place.materialId === p.materialId,
  );
  const m = site.materials?.find((x) => x.id === p.materialId);
  const machine = site.assets.find((x) => x.id === p.machineId);
  const supply = p.replenishment;
  const issue = !capacity
    ? "All slots have their own usage."
    : !m
      ? "Choose one Kanban material."
      : other
        ? "Already supplied by " + other.name + "."
        : (
              p.machineId
                ? !productionMachine(machine) ||
                  !equipmentMaterials(site, p.machineId).has(m.id)
                : !kanbanConsumers(site, m.id).length
            )
          ? "Link this material to a consuming machine in a recipe or material flow before simulating supply."
          : !inherited && eligibleUseSlots(site, a, scope, m) !== capacity
            ? "Check carrier dimensions, temperature and permissions for these slots."
            : !source
              ? "Add a supply room, rack or incoming flow."
              : "";
  return (
    <div className="sbi-kanban">
      {capacity > 0 && (
        <Field
          label="Reorder level"
          unit="slots"
          min={0}
          max={capacity - 1}
          integer
          value={p.reorderAt ?? 0}
          save={(reorderAt) => set({ reorderAt })}
        />
      )}
      <label>
        <input
          type="checkbox"
          checked={!!supply}
          disabled={!supply && !!issue}
          onChange={(e) =>
            set({
              replenishment:
                e.target.checked && m
                  ? {
                      unitsPerSlot: Math.min(
                        1_000_000_000,
                        Math.max(0.01, m.quantity * containersPerSlot(m)),
                      ),
                      leadMinutes:
                        minutes && minutes > 0
                          ? Math.min(10080, Math.ceil(minutes))
                          : 60,
                    }
                  : undefined,
            })
          }
        />
        Simulate Kanban replenishment
      </label>
      {issue && <StorageHelp label="Supply setup">{issue}</StorageHelp>}
      {supply && m && (
        <>
          <Field
            label="Quantity per Kanban slot"
            value={supply.unitsPerSlot}
            min={0.01}
            max={1_000_000_000}
            unit={m.unit}
            save={(unitsPerSlot) =>
              set({ replenishment: { ...supply, unitsPerSlot } })
            }
          />
          <Field
            label="Loaded trip"
            value={supply.leadMinutes}
            min={1}
            max={10080}
            integer
            unit="min"
            save={(leadMinutes) =>
              set({ replenishment: { ...supply, leadMinutes } })
            }
          />
          <StorageHelp
            label={"Supply from " + (source?.name ?? "unassigned source")}
          >
            The simulation refills this location at or below the reorder level.
            Changing equipment or material turns off replenishment.
          </StorageHelp>
        </>
      )}
    </div>
  );
}
