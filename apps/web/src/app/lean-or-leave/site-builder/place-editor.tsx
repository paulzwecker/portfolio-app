import { RackReservations } from "./rack-reservations";
import {
  kanbanRack,
  eligibleSlots,
  availableSlots,
  racksIn,
  isRoom,
} from "./storage-layout";
import {
  ArrowUpRight,
  Boxes,
  MapPin,
  PackageCheck,
  TriangleAlert,
} from "lucide-react";
import { Field, Group } from "./fields";
import { containersPerSlot } from "./material-policy";
import { stockLocation } from "./inventory-policy";
import { mass } from "./batch-routes";
import {
  isMachine,
  names,
  type Asset,
  type Material,
  type Site,
  type Place,
} from "./model";
import { packBatch, qty } from "./packaging";
import {
  acceptsMaterial,
  batchContainers,
  capacityCheck,
  defaultPlace,
  kanbanRoute,
  isStore,
  materialUnitIssue,
  productionMachine,
} from "./places";

import "./kanban-editor.css";

type LocationProps = { site: Site; asset: Asset; onFind: (a: Asset) => void };
const slots = (n: number) => n + (n === 1 ? " slot" : " slots");

// Checking a pickup only needs the first leg of the product's material flow.
function packedBatches(
  site: Site,
  mixer: Asset,
  outboundId: string,
  material: Material,
) {
  return (mixer.recipes ?? []).flatMap((recipe) => {
    if (!recipe.packaging) return [];
    const product = site.products.find((p) => p.id === recipe.productId);
    if (
      !product?.steps.some(
        (s) => s.id === recipe.stepId && s.machines.includes(mixer.id),
      ) ||
      !product.flows?.some(
        (f) =>
          f.kind === "material" &&
          f.materialId === material.id &&
          "assetId" in f.from &&
          f.from.assetId === mixer.id &&
          "assetId" in f.to &&
          f.to.assetId === outboundId,
      )
    )
      return [];
    const kg = mass(recipe.inputs, mixer.capacity);
    if (!kg || kg > mixer.capacity) return [];
    const packed = packBatch(kg, material.quantity, recipe.packaging);
    if (packed.slots > 1_000_000) return [];
    return [{ product, recipe, kg, packed }];
  });
}

export function LinkedPlaces({ site, asset, onFind }: LocationProps) {
  const links = site.assets.filter((a) => a.place?.machineId === asset.id);
  return (
    <Group icon={Boxes} label="Material locations" count={links.length}>
      {!links.length && (
        <p>
          Add a material location to the map and assign it to this equipment.
        </p>
      )}
      {links.map((a) => (
        <button
          type="button"
          className="sbi-place-link"
          key={a.id}
          onClick={() => onFind(a)}
        >
          <span>
            {a.name} · {names[a.kind]}
            <small>
              {a.place?.materialIds?.length
                ? a.place.materialIds.length + " Materials"
                : a.place?.material || "Material unspecified"}{" "}
              · {a.place?.occupied} / {a.capacity} occupied
            </small>
          </span>
          <ArrowUpRight size={16} />
        </button>
      ))}
    </Group>
  );
}

export function PlaceAssignment({
  asset,
  site,
  onChange,
}: Pick<LocationProps, "site" | "asset"> & { onChange: (p: Place) => void }) {
  const place = asset.place ?? defaultPlace(asset.kind);
  const machines = site.assets.filter(isMachine);
  return (
    <div className="sbi-destinations">
      <label className="sbi-field">
        Assigned equipment
        <select
          data-intake-field="machine"
          value={place.machineId ?? ""}
          disabled={!machines.length}
          onChange={(e) =>
            onChange({
              ...place,
              machineId: e.target.value || undefined,
              replenishment: undefined,
            })
          }
        >
          <option value="">Unassigned</option>
          {machines.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} · {names[x.kind]}
            </option>
          ))}
        </select>
      </label>
      {!machines.length && <p>Add equipment to connect this location.</p>}
    </div>
  );
}

export function PlaceEditor({
  asset: a,
  site,
  onChange,
  onFind,
}: LocationProps & { onChange: (patch: Partial<Asset>) => void }) {
  const p = a.place ?? defaultPlace(a.kind);
  const store = isStore(a.kind);
  const rack = a.kind === "rack";
  const kanban = a.kind === "kanban" || kanbanRack(a);
  const set = (patch: Partial<Place>) => {
    const next = { ...p, ...patch };
    onChange({
      place:
        store &&
        !next.machineId &&
        !next.materialId &&
        !next.occupied &&
        !next.incoming &&
        next.reorderAt === undefined
          ? undefined
          : next,
    });
  };
  const m = site.materials?.find((m) => m.id === p.materialId);
  const perSlot = m ? containersPerSlot(m) : 1;
  const machine = site.assets.find((x) => x.id === p.machineId);
  const racks = isRoom(a) ? racksIn(site, a) : [];
  const usable =
    m && (p.materialIds?.length ?? 0) <= 1
      ? availableSlots(site, a, m)
      : a.capacity;
  const { free, missing, remaining, replenish } = capacityCheck(usable, p);
  const minimum = Math.max(1, p.occupied, (p.reorderAt ?? -1) + 1);
  const supply = p.replenishment;
  const { source, minutes } = kanban ? kanbanRoute(site, a) : {};
  const other =
    kanban &&
    site.assets.find(
      (b) =>
        b.id !== a.id &&
        b.place?.replenishment &&
        b.place.machineId === p.machineId &&
        b.place.materialId === p.materialId,
    );
  const canSupply =
    m &&
    productionMachine(machine) &&
    source &&
    !other &&
    (!rack || eligibleSlots(site, a, m) === a.capacity);
  const mixerPickup =
    a.kind === "outbound" &&
    machine?.kind === "mixer" &&
    m?.unit.trim().toLowerCase() === "kg";
  const batch = mixerPickup
    ? batchContainers(machine.capacity, m.quantity)
    : undefined;
  const batchSlots = batch ? Math.ceil(batch / perSlot) : 0;
  const allowed = (site.materials ?? []).filter((x) =>
    acceptsMaterial(p, x.id),
  );
  const excluded = site.inventory?.filter(
    (policy) =>
      policy.locationId === a.id && !stockLocation(a, policy.materialId, site),
  );
  const options = mixerPickup
    ? allowed.flatMap((x) => packedBatches(site, machine, a.id, x))
    : [];
  return (
    <>
      <Group icon={Boxes} label="Material location" expanded>
        {rack ? (
          <RackReservations site={site} asset={a} place={p} set={set} />
        ) : (
          <label className="sbi-field">
            Material at location
            <select
              data-intake-field="material"
              value={p.materialId ?? ""}
              onChange={(e) => {
                const next = site.materials?.find(
                  (m) => m.id === e.target.value,
                );
                // Switching to an already assigned material just changes the
                // primary container shown. Keep the rest of the approved list.
                const replace =
                  next && acceptsMaterial(p, next.id) ? next.id : p.materialId;
                const ids =
                  next && p.materialIds
                    ? [next.id, ...p.materialIds.filter((id) => id !== replace)]
                    : undefined;
                set({
                  materialId: next?.id,
                  material: next?.name ?? "",
                  materialIds: ids,
                  replenishment: undefined,
                });
              }}
            >
              <option value="" disabled={allowed.length > 1}>
                {allowed.length > 1
                  ? "Remove additional materials first"
                  : store
                    ? "No assigned material"
                    : "Unspecified or free text"}
              </option>
              {site.materials?.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {m ? (
          <p>
            {options.length > 0 && "Material default · "}
            {m.container} · {m.quantity.toLocaleString("en-GB")} {m.unit} per
            container · {perSlot} per slot
          </p>
        ) : rack ? null : store ? (
          <p>
            Choose a material from Materials. You can add others that share
            these slots.
          </p>
        ) : (
          <>
            <label className="sbi-field">
              Free-text material
              <span className="sbi-control">
                <input
                  key={p.material}
                  defaultValue={p.material}
                  maxLength={70}
                  placeholder="Enter material"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    const material = e.target.value.trim();
                    if (material !== p.material) set({ material });
                  }}
                />
              </span>
            </label>
            <p>
              For container details, add the material under “Materials” and
              select it here.
            </p>
          </>
        )}
        {excluded?.map((policy) => (
          <p role="alert" key={policy.materialId}>
            Receiving uses{" "}
            {site.materials?.find((x) => x.id === policy.materialId)?.name ??
              "another material"}{" "}
            here. Include it at this location or update the stock location in
            Processes.
          </p>
        ))}
        {machine?.kind === "mixer" &&
          allowed.map((x) => {
            const issue = materialUnitIssue(site, x);
            return (
              issue && (
                <p role="alert" key={x.id}>
                  {issue} Edit the container in Materials.
                </p>
              )
            );
          })}
        {m && !rack && !kanban && (
          <details className="sbi-allowed">
            <summary data-intake-field="additional">
              Additional materials · {allowed.length - 1}
            </summary>
            <p>All approved materials share the capacity of this location.</p>
            {site.materials
              ?.filter((x) => x.id !== m.id)
              .map((x) => (
                <label key={x.id}>
                  <input
                    type="checkbox"
                    checked={acceptsMaterial(p, x.id)}
                    onChange={(event) => {
                      const ids = p.materialIds ?? [m.id];
                      set({
                        materialIds: event.target.checked
                          ? [...ids, x.id]
                          : ids.filter((id) => id !== x.id),
                      });
                    }}
                  />{" "}
                  {x.name}
                </label>
              ))}
          </details>
        )}
        {racks.length > 0 ? (
          <p>
            Occupied slots and receipts are managed on the racks.{" "}
            {racks.reduce((sum, r) => sum + (r.place?.occupied ?? 0), 0)} of{" "}
            {a.capacity} slots occupied.
          </p>
        ) : (
          <div className="sbi-pair">
            {!store && (
              <Field
                label="Capacity"
                min={minimum}
                max={1_000_000}
                integer
                value={a.capacity}
                save={(capacity) => onChange({ capacity })}
              />
            )}
            <Field
              label="Occupied"
              min={0}
              max={usable}
              integer
              value={p.occupied}
              save={(occupied) => set({ occupied })}
            />
          </div>
        )}
        {p.reorderAt !== undefined && (
          <>
            <Field
              label="Reorder level"
              unit="slots"
              min={0}
              max={a.capacity - 1}
              integer
              value={p.reorderAt}
              save={(reorderAt) => set({ reorderAt })}
            />
            <p>
              {replenish
                ? "Reorder level reached · replenish stock."
                : "Stock above reorder level."}{" "}
              {!supply &&
                "This map check does not trigger a replenishment order or a trip in the production week."}
            </p>
            <div className="sbi-kanban">
              <label>
                <input
                  type="checkbox"
                  checked={!!supply}
                  disabled={!supply && !canSupply}
                  onChange={(event) =>
                    set({
                      replenishment:
                        event.target.checked && m
                          ? {
                              unitsPerSlot: Math.min(
                                1_000_000_000,
                                Math.max(0.01, m.quantity * perSlot),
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
              {!canSupply && (
                <p>
                  {other
                    ? "Already supplied by " + other.name + "."
                    : !m || !productionMachine(machine)
                      ? "Choose a material and a mixer, film line, tape line or slitter."
                      : rack && usable < a.capacity
                        ? "Every Kanban slot must accept this material. Check the rack and room settings."
                        : "Add a supply room, rack or incoming material flow."}
                </p>
              )}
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
                  <p>
                    Opening stock {qty(p.occupied * supply.unitsPerSlot)}{" "}
                    {m.unit}. At or below{" "}
                    {qty((p.reorderAt ?? 0) * supply.unitsPerSlot)} {m.unit},
                    refill to {qty(a.capacity * supply.unitsPerSlot)} {m.unit}{" "}
                    from {source?.name ?? "an unassigned source"}.
                  </p>
                  <p>
                    Recipe starts draw stock. A shortfall requests a refill and
                    delays the machine. Trips share the plant fleet. Changing
                    equipment or material turns this rule off.
                  </p>
                </>
              )}
            </div>
          </>
        )}
      </Group>
      {!racks.length && (
        <Group icon={PackageCheck} label="Check capacity" expanded>
          {usable < a.capacity && (
            <p role={usable < p.occupied ? "alert" : undefined}>
              {slots(usable)} compatible with {m?.name}.{" "}
              {usable < p.occupied &&
                "Reduce occupied slots or revise the storage conditions."}
            </p>
          )}
          <Field
            label="Next receipt"
            unit="slots"
            min={0}
            max={1_000_000}
            integer
            value={p.incoming}
            save={(incoming) => set({ incoming })}
          />
          {batch !== undefined && batch <= 1_000_000 && (
            <button
              type="button"
              className="sbi-add"
              onClick={() => set({ incoming: batchSlots })}
            >
              Prepare full batch · {batch} Container
              {perSlot > 1 ? " · " + slots(batchSlots) : ""}
            </button>
          )}
          {options.map(({ product, recipe, kg, packed }) => (
            <button
              type="button"
              className="sbi-place-link"
              key={JSON.stringify([product.id, recipe.stepId])}
              onClick={() => set({ incoming: packed.slots })}
            >
              <span>
                Prepare recipe · {slots(packed.slots)}
                <small>
                  {product.name} · {recipe.name}
                </small>
                <small>
                  {qty(kg)} kg · {packed.summary}
                </small>
              </span>
            </button>
          ))}
          <div className="sbi-balance" role="status" data-short={missing > 0}>
            <strong>
              {missing ? (
                <TriangleAlert size={16} />
              ) : (
                <PackageCheck size={16} />
              )}
              {missing
                ? slots(missing) + (missing === 1 ? " missing" : " short")
                : p.incoming
                  ? "Receipt fits"
                  : slots(free) + " free"}
            </strong>
            <div>
              <i style={{ width: (p.occupied / a.capacity) * 100 + "%" }} />
              <i
                style={{
                  width:
                    (Math.max(0, Math.min(free, p.incoming)) / a.capacity) *
                      100 +
                    "%",
                }}
              />
            </div>
            {p.occupied} occupied · {Math.max(free, 0)} free · {p.incoming}{" "}
            planned
            {!!p.incoming && !missing && (
              <span>Afterwards {slots(remaining)} free</span>
            )}
          </div>
          <p>
            {supply && <span>Next receipt is a capacity check only. </span>}
            {m && !supply && allowed.length === 1 && (
              <>
                Each standard slot holds {perSlot}{" "}
                {perSlot === 1 ? "container" : "containers"} (
                {qty(m.quantity * perSlot)} {m.unit}).{" "}
              </>
            )}
            {allowed.length > 1 &&
              "Shared slots do not specify opening stock by material. "}
            {options.length > 0 &&
              "Recipe pallets and crates use their own packing rules."}{" "}
            This test leaves inventory unchanged.
          </p>
          {machine && (
            <button
              type="button"
              className="sbi-add"
              onClick={() => onFind(machine)}
            >
              <MapPin size={15} />
              {machine.name} on the map
            </button>
          )}
        </Group>
      )}
    </>
  );
}
