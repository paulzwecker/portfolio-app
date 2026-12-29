import { useState } from "react";
import {
  ArrowUpRight,
  Boxes,
  Plus,
  Thermometer,
  Warehouse,
  Layers3,
  RotateCcw,
} from "lucide-react";
import { Field, Group, display } from "./fields";
import {
  type Asset,
  type Site,
  type StorageAddress,
  type StorageSettings,
  type StorageCondition,
} from "./model";
import {
  isRoom,
  racksIn,
  layoutFor,
  parentOf,
  storageBox,
  storageConditions,
  conditionPatch,
  slotCount,
  hazardOptions,
  heightOf,
  inLayout,
  sameAddress,
  kanbanRack,
} from "./storage-layout";
import { placeInside } from "./geometry";
import { defaultPlace } from "./places";
import "./storage-editor.css";

type Props = {
  site: Site;
  asset: Asset;
  edit: (patch: Partial<Asset>) => void;
  onFind: (a: Asset) => void;
  onAddStorage: (a: Asset) => void;
};

export function StorageTree({
  site,
  asset: a,
  onFind,
  onAddStorage,
  edit,
}: Props) {
  const [notice, explain] = useState("");
  const hall = a.kind === "hall",
    room = isRoom(a);
  const items = hall
    ? site.assets.filter((x) => isRoom(x) && x.storage?.parentId === a.id)
    : racksIn(site, a);
  const parent = parentOf(site, a);
  const choices = site.assets.filter((x) =>
    room ? x.kind === "hall" : isRoom(x),
  );
  const child = hall ? "room" : "rack";
  return (
    <div className="sbi-storage-tree">
      {!hall &&
        (choices.length > 0 ? (
          <div className="sbi-row">
            <label className="sbi-field">
              {room ? "Building" : "Room"}
              <select
                aria-label={room ? "Parent building" : "Parent room"}
                value={parent?.id ?? ""}
                onChange={(e) => {
                  explain("");
                  const to = choices.find((x) => x.id === e.target.value);
                  if (!to) {
                    edit({ storage: { ...a.storage, parentId: undefined } });
                    return;
                  }
                  const item = placeInside(site, a, to);
                  if (
                    !item ||
                    item.width !== a.width ||
                    item.height !== a.height
                  ) {
                    explain(
                      "No space for this footprint. Resize it or move other objects first.",
                    );
                    return;
                  }
                  edit(item);
                }}
              >
                <option value="">Unassigned</option>
                {choices.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            {parent && (
              <button
                type="button"
                className="sbi-add"
                aria-label={"Show " + parent.name}
                onClick={() => onFind(parent)}
              >
                <ArrowUpRight size={16} />
              </button>
            )}
          </div>
        ) : (
          <p>
            {room
              ? "Add a building to group this room."
              : "Add a room to inherit its storage settings."}
          </p>
        ))}
      {notice && <p role="alert">{notice}</p>}
      {(room || hall) && (
        <>
          <div className="sbi-row">
            <strong>
              {hall ? items.length + " rooms" : a.capacity + " slots"}
            </strong>
            <button
              type="button"
              className="sbi-add"
              onClick={() => onAddStorage(a)}
            >
              <Plus size={15} />
              Add {child}
            </button>
          </div>
          {room && (
            <p>
              {items.length
                ? items.length +
                  " rack" +
                  (items.length === 1 ? "" : "s") +
                  " · Capacity from rack slots only."
                : "Floor storage until the first rack is added."}
            </p>
          )}
          {items.length > 0 && (
            <div className="sbi-nested">
              {items.map((x) => (
                <button type="button" key={x.id} onClick={() => onFind(x)}>
                  {hall ? <Warehouse size={14} /> : <Boxes size={14} />}
                  <span>{x.name}</span>
                  <small>{x.capacity} slots</small>
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function LayoutFields({ asset: a, site, edit }: Props) {
  const l = layoutFor(a);
  const [note, warn] = useState("");
  const min = Math.max(
    1,
    a.place?.occupied ?? 0,
    (a.place?.reorderAt ?? -1) + 1,
  );
  function set(key: keyof typeof l, n: number) {
    const layout = { ...l, [key]: n },
      capacity = slotCount(layout);
    if (capacity < min || capacity > 1_000_000) {
      warn(
        "Keep at least " +
          min +
          " slots for occupancy and the reorder level. Maximum 1,000,000.",
      );
      return;
    }
    if (a.storage?.overrides?.some((e) => !inLayout(layout, e))) {
      warn(
        "Reset the conditions on affected bays, levels or slots before removing them.",
      );
      return;
    }
    warn("");
    const width = Math.round((a.width / l.bays) * layout.bays * 100) / 100;
    const parent = parentOf(site, a);
    if (
      width < 0.1 ||
      a.x + width > (parent ? parent.x + parent.width : site.width) + 1e-8
    ) {
      warn(
        "The new width does not fit. Reduce the bay width or reposition the rack.",
      );
      return;
    }
    edit({ capacity, width, storage: { ...a.storage, layout } });
  }
  const room = parentOf(site, a);
  const maxWidth = ((room ? room.x + room.width : site.width) - a.x) / l.bays;
  return (
    <Group icon={Layers3} label="Rack layout" expanded>
      <div className="sbi-pair">
        <Field
          label="Bays"
          integer
          min={1}
          max={1000}
          value={l.bays}
          save={(n) => set("bays", n)}
        />
        <Field
          label="Bay width"
          min={0.1}
          max={maxWidth}
          unit="m"
          value={a.width / l.bays}
          save={(n) => edit({ width: Number((n * l.bays).toFixed(2)) })}
        />
        <Field
          label="Levels per bay"
          integer
          min={1}
          max={1000}
          value={l.levels}
          save={(n) => set("levels", n)}
        />
        <Field
          label="Level height"
          min={0.01}
          max={(room ? heightOf(site, room) : 1000) / l.levels}
          unit="m"
          value={heightOf(site, a) / l.levels}
          save={(n) =>
            edit({
              storage: {
                ...a.storage,
                heightM: Number((n * l.levels).toFixed(2)),
              },
            })
          }
        />
        <Field
          label="Slots per level"
          integer
          min={1}
          max={1000000}
          value={l.slots}
          save={(n) => set("slots", n)}
        />
      </div>
      {note && <p role="alert">{note}</p>}
      <div className="srk-total">
        <span>
          {l.bays} × {l.levels} × {l.slots}
        </span>
        <b>{a.capacity} slots</b>
      </div>
      <p>
        Each bay spans the rack depth. Levels divide the rack height equally.
      </p>
      <label className="sbi-field">
        Rack type
        <select
          value={a.storage?.mode ?? "random"}
          onChange={(e) => {
            const mode = e.target.value === "kanban" ? "kanban" : "random";
            const p = a.place ?? defaultPlace("rack");
            warn("");
            if (mode === "kanban" && (p.materialIds?.length ?? 0) > 1) {
              warn("Keep only one material before switching to Kanban.");
              return;
            }
            if (p.replenishment) {
              warn("Turn off replenishment before switching rack type.");
              return;
            }
            edit({
              storage: { ...a.storage, layout: l, mode },
              place: {
                ...p,
                materialIds: mode === "kanban" ? undefined : p.materialIds,
                reorderAt: mode === "kanban" ? 0 : undefined,
              },
            });
          }}
        >
          <option value="random">Storage · random allocation</option>
          <option value="kanban">Kanban · replenishment</option>
        </select>
      </label>
      {kanbanRack(a) && (
        <p>
          Assign a machine and one material under Material location. Adjust the
          reorder level and switch on replenishment there.
        </p>
      )}
    </Group>
  );
}

const stages = ["Rack", "Bay", "Level", "Slot"] as const;
function AddressField({
  label,
  value,
  max,
  change,
}: {
  label: string;
  value: number;
  max: number;
  change: (n: number) => void;
}) {
  return max <= 50 ? (
    <label className="sbi-field">
      {label}
      <select
        aria-label={label + " number"}
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      >
        {Array.from({ length: max }, (_, i) => (
          <option key={i} value={i + 1}>
            {i + 1}
          </option>
        ))}
      </select>
    </label>
  ) : (
    <Field
      label={label + " number"}
      value={value}
      integer
      min={1}
      max={max}
      save={change}
    />
  );
}
function Conditions({ asset: a, site, edit }: Props) {
  const rack = a.kind === "rack";
  const l = layoutFor(a);
  const [scope, setScope] = useState(0);
  const [indices, select] = useState([1, 1, 1]);
  const sizes = [l.bays, l.levels, l.slots];
  const [bay, level, slot] = indices.map((v, i) => Math.min(v, sizes[i]));
  const address: StorageAddress | undefined = scope
    ? {
        bay,
        level: scope >= 2 ? level : undefined,
        slot: scope === 3 ? slot : undefined,
      }
    : undefined;
  const effective = storageConditions(site, a, address);
  const overrides = a.storage?.overrides ?? [];
  const own = address
    ? overrides.find((x) => sameAddress(address, x))
    : a.storage;
  const customised =
    own?.temperatureC !== undefined || own?.allowed !== undefined;
  const parent = parentOf(site, a);
  const inherited = scope
    ? stages[scope - 1].toLowerCase()
    : rack
      ? parent?.name
      : undefined;
  const dims = storageBox(site, a, address);
  const assigned = site.products.some(
    (p) =>
      p.shippingId === a.id ||
      p.flows?.some((f) =>
        [f.from, f.to].some((e) => "assetId" in e && e.assetId === a.id),
      ),
  );
  function patch(changes: StorageCondition) {
    const storage: StorageSettings = conditionPatch(a, address, changes);
    if (rack) storage.layout = l;
    edit({ storage });
  }
  function navigate(x: StorageAddress) {
    setScope(x.slot ? 3 : x.level ? 2 : 1);
    select([x.bay, x.level ?? 1, x.slot ?? 1]);
  }
  return (
    <Group label="Storage conditions" icon={Thermometer} expanded>
      {rack ? (
        <>
          <div
            className="srk-tabs"
            role="group"
            aria-label="Apply conditions to"
          >
            {stages.map((s, i) => (
              <button
                type="button"
                data-intake-field={i === 0 ? "conditions" : undefined}
                aria-pressed={i === scope}
                key={s}
                onClick={() => setScope(i)}
              >
                {s}
              </button>
            ))}
          </div>
          {!!scope && (
            <div className="srk-address">
              {sizes.slice(0, scope).map((max, i) => (
                <AddressField
                  key={i}
                  label={stages[i + 1]}
                  max={max}
                  value={[bay, level, slot][i]}
                  change={(n) =>
                    select(indices.map((v, j) => (i === j ? n : v)))
                  }
                />
              ))}
            </div>
          )}
          {l.bays * l.levels * l.slots <= 144 &&
            l.bays * l.slots <= 18 &&
            l.levels <= 10 && (
              <div
                className="srk-rack"
                role="group"
                aria-label="Rack front view"
              >
                {Array.from({ length: l.bays }, (_, b) => (
                  <div key={b} className="srk-bay">
                    {Array.from({ length: l.levels }, (_, r) => (
                      <div key={r}>
                        {Array.from({ length: l.slots }, (_, s) => {
                          const x = {
                            bay: b + 1,
                            level: l.levels - r,
                            slot: s + 1,
                          };
                          const t = storageConditions(site, a, x);
                          const label =
                            "Bay " +
                            x.bay +
                            ", level " +
                            x.level +
                            ", slot " +
                            x.slot;
                          const current =
                            (!scope || bay === x.bay) &&
                            (scope < 2 || level === x.level) &&
                            (scope < 3 || slot === x.slot);
                          return (
                            <button
                              type="button"
                              key={s}
                              aria-label={label}
                              title={label + " · " + t.temperatureC + " °C"}
                              aria-pressed={current}
                              data-custom={overrides.some(
                                (o) =>
                                  o.bay === x.bay &&
                                  (!o.level || o.level === x.level) &&
                                  (!o.slot || o.slot === x.slot),
                              )}
                              onClick={() => navigate(x)}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          <div className="srk-measure">
            <b>
              {stages[scope]} · {dims.capacity}{" "}
              {dims.capacity === 1 ? "slot" : "slots"}
            </b>
            <span>
              {[dims.width, dims.depth, dims.height].map(display).join(" × ")} m
              · W × D × H
            </span>
            <span>
              X {display(dims.x)} · Y {display(dims.y)} · Z {display(dims.z)} m
            </span>
          </div>
        </>
      ) : (
        <>
          <label className="sbi-field">
            Room use
            <select
              value={a.kind}
              disabled={assigned}
              onChange={(e) => {
                const kind = e.target.value as "room" | "freezer" | "cold";
                edit({
                  kind,
                  storage: a.storage && {
                    ...a.storage,
                    temperatureC: undefined,
                  },
                });
              }}
            >
              <option value="room">General storage</option>
              <option value="cold">Cold room</option>
              <option value="freezer">Freezer</option>
            </select>
          </label>
          <p>
            {assigned
              ? "Room use is linked to a process. Edit the flow before changing it."
              : "Room use sets the initial temperature and the role in simulation. Adjust the temperature below."}
          </p>
        </>
      )}
      <Field
        key={scope + "-" + bay + "-" + level + "-" + slot}
        label="Temperature"
        value={effective.temperatureC}
        min={-273.15}
        max={1000}
        unit="°C"
        save={(temperatureC) => patch({ temperatureC })}
      />
      {inherited && (
        <p>
          {own?.temperatureC === undefined
            ? "Temperature from " + inherited
            : "Custom temperature"}
        </p>
      )}
      {!a.storage && (
        <p>
          Legacy location. Its material properties are unrestricted until you
          configure storage settings.
        </p>
      )}
      <fieldset className="srk-permissions">
        <legend>Allowed material properties</legend>
        {hazardOptions.map((h) => (
          <label key={h}>
            <input
              type="checkbox"
              checked={effective.allowed.includes(h)}
              onChange={(e) =>
                patch({
                  allowed: e.target.checked
                    ? [...effective.allowed, h]
                    : effective.allowed.filter((v) => v !== h),
                })
              }
            />
            {h}
          </label>
        ))}
      </fieldset>
      {inherited && (
        <p>
          {own?.allowed === undefined
            ? "Permissions from " + inherited
            : "Custom permissions"}
        </p>
      )}
      {customised && (
        <button
          type="button"
          className="sbi-add"
          onClick={() => patch({ temperatureC: undefined, allowed: undefined })}
        >
          <RotateCcw size={14} />
          {inherited ? "Restore inheritance" : "Reset conditions"}
        </button>
      )}
      {overrides.length > 0 && (
        <div className="srk-exceptions">
          <b>Overrides · {overrides.length}</b>
          {overrides.map((x) => (
            <button
              type="button"
              key={[x.bay, x.level, x.slot].join("-")}
              onClick={() => navigate(x)}
            >
              Bay {x.bay}
              {x.level ? " · Level " + x.level : ""}
              {x.slot ? " · Slot " + x.slot : ""}{" "}
              <span>
                {x.temperatureC !== undefined
                  ? x.temperatureC + " °C"
                  : "Permissions"}
              </span>
            </button>
          ))}
        </div>
      )}
    </Group>
  );
}

export function StorageEditor(props: Props) {
  return (
    <>
      {props.asset.kind === "rack" && <LayoutFields {...props} />}
      <Conditions {...props} />
    </>
  );
}

export function StorageHeight({
  asset: a,
  site,
  edit,
}: Pick<Props, "asset" | "site" | "edit">) {
  const parent = parentOf(site, a);
  const racks = racksIn(site, a);
  const min = Math.max(0.1, ...racks.map((r) => r.storage?.heightM ?? 0));
  return (
    <Field
      label="Height"
      min={min}
      max={a.kind === "rack" && parent ? heightOf(site, parent) : 1000}
      unit="m"
      value={heightOf(site, a)}
      save={(heightM) => edit({ storage: { ...a.storage, heightM } })}
    />
  );
}
