import { scrapKg } from "./web-scrap";
import { handoffs, sourceAsset, sourceScope } from "./storage-uses";
import { StorageHelp } from "./storage-help";
import { ArrowUpRight, Boxes, MapPin } from "lucide-react";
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
  type UseScope,
  type Place,
} from "./model";
import { fillingPlan } from "./resin-filling";
import { packBatch, qty } from "./packaging";
import {
  acceptsMaterial,
  batchContainers,
  capacityCheck,
  defaultPlace,
  kanbanRoute,
  kanbanConsumers,
  materialUnitIssue,
  productionMachine,
} from "./places";

import "./kanban-editor.css";

type LocationProps = {
  site: Site;
  asset: Asset;
  onFind: (a: Asset, scope?: UseScope) => void;
};
const slots = (n: number) => n + (n === 1 ? " slot" : " slots");

// Checking a pickup only needs the first leg of the product's material flow.
function packedBatches(
  site: Site,
  mixer: Asset,
  outboundId: string,
  material: Material,
) {
  return (mixer.recipes ?? []).flatMap((recipe) => {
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
    const gross = mass(recipe.inputs, mixer.capacity);
    if (!gross || gross > mixer.capacity) return [];
    const kg = gross - scrapKg(recipe);
    if (kg <= 0) return [];
    const filling = fillingPlan(recipe, material, kg);
    if (recipe.filling && !filling) return [];
    const packed = packBatch(
      kg,
      filling?.quantity ?? material.quantity,
      recipe.packaging,
      filling?.perSlot ?? containersPerSlot(material),
    );
    if (packed.slots > 1_000_000) return [];
    return [{ product, recipe, kg, packed, filling }];
  });
}

export function LinkedPlaces({ site, asset, onFind }: LocationProps) {
  const links = handoffs(site).filter((a) =>
    a.place?.machineId
      ? a.place.machineId === asset.id
      : a.kind !== "kanban" ||
        (!!a.place?.materialId &&
          kanbanConsumers(site, a.place.materialId).some(
            (m) => m.id === asset.id,
          )),
  );
  return (
    <Group icon={Boxes} label="Material locations" count={links.length}>
      {!links.length && (
        <p>Assign a rack or buffer to this equipment under Usage.</p>
      )}
      {links.map((a) => (
        <button
          type="button"
          className="sbi-place-link"
          key={a.id}
          onClick={() => onFind(sourceAsset(site, a), sourceScope(a))}
        >
          <span>
            {a.name} · {names[a.kind]}
            <small>
              {a.place?.materialIds?.length
                ? a.place.materialIds.length + " Materials"
                : a.place?.material || "Material unspecified"}{" "}
              · {slots(a.capacity)}
              {!a.place?.machineId && " · Shared"}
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
          <option value="">
            {asset.kind === "kanban"
              ? "Shared · all consumers"
              : "Shared · first come, first served"}
          </option>
          {machines.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} · {names[x.kind]}
            </option>
          ))}
        </select>
      </label>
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
  const kanban = a.kind === "kanban";
  const set = (patch: Partial<Place>) =>
    onChange({ place: { ...p, ...patch } });
  const m = site.materials?.find((m) => m.id === p.materialId);
  const perSlot = m ? containersPerSlot(m) : 1;
  const machine = site.assets.find((x) => x.id === p.machineId);
  const { replenish } = capacityCheck(a.capacity, p);
  const minimum = Math.max(1, p.occupied, (p.reorderAt ?? -1) + 1);
  const supply = p.replenishment;
  const { source, minutes } = kanban ? kanbanRoute(site, a) : {};
  const other =
    kanban &&
    handoffs(site).find(
      (b) =>
        b.id !== a.id &&
        b.place?.replenishment &&
        b.place.machineId === p.machineId &&
        b.place.materialId === p.materialId,
    );
  const hasConsumer =
    m &&
    (p.machineId
      ? productionMachine(machine)
      : kanbanConsumers(site, m.id).length > 0);
  const canSupply = hasConsumer && source && !other;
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
        <label className="sbi-field">
          Material at location
          <select
            data-intake-field="material"
            value={p.materialId ?? ""}
            onChange={(e) => {
              const next = site.materials?.find((m) => m.id === e.target.value);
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
                : "Unspecified or free text"}
            </option>
            {site.materials?.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        {m ? (
          <p>
            {options.length > 0 && "Material default · "}
            {m.container} · {m.quantity.toLocaleString("en-GB")} {m.unit} per
            container · {perSlot} per slot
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
        {m && !kanban && (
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
        <div className="sbi-pair">
          <Field
            label="Capacity"
            min={minimum}
            max={1_000_000}
            integer
            value={a.capacity}
            save={(capacity) => onChange({ capacity })}
          />
          <Field
            label="Occupied"
            min={0}
            max={a.capacity}
            integer
            value={p.occupied}
            save={(occupied) => set({ occupied })}
          />
        </div>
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
                    : !hasConsumer
                      ? "Choose a material used by production equipment."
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
        {batch !== undefined && batch <= 1_000_000 && (
          <StorageHelp label="Batch packaging">
            Material default at capacity · {batch} containers ·{" "}
            {slots(batchSlots)}
            {options.map(({ product, recipe, kg, packed, filling }) => (
              <span key={JSON.stringify([product.id, recipe.stepId])}>
                <br />
                {product.name} · {recipe.name} · {qty(kg)} kg ·{" "}
                {filling
                  ? qty(filling.containers) + " × " + filling.container
                  : packed.summary}{" "}
                · {slots(packed.slots)}
              </span>
            ))}
          </StorageHelp>
        )}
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
    </>
  );
}
