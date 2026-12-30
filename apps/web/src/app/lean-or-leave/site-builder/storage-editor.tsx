import { useState, useRef } from "react";
import {
  ArrowUpRight,
  Box,
  Plus,
  Thermometer,
  Warehouse,
  Layers3,
  RotateCcw,
  PanelRightOpen,
} from "lucide-react";
import { RoomGates } from "./room-gates";
import { RackBulk } from "./rack-bulk";
import {
  type RackControls,
  selectionLabel,
  selectionSlots,
  toggleSlot,
} from "./rack-selection";
import { Field, Group, display } from "./fields";
import {
  type Asset,
  type Site,
  type UseScope,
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
} from "./storage-layout";
import { placeInside } from "./geometry";
import { validPlace } from "./places";
import { sameScope } from "./storage-uses";
import { StorageHelp } from "./storage-help";
import { StorageUsage } from "./storage-usage";
import { RackPicker } from "./rack-picker";
import type { Finding } from "./intake-summary";
import "./storage-editor.css";

type Props = {
  rack: RackControls;
  site: Site;
  asset: Asset;
  finding?: Finding;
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
          <StorageHelp label={room ? "Building" : "Room"}>
            {room
              ? "Add a building to group this room."
              : "Add a room to inherit its storage settings."}
          </StorageHelp>
        ))}
      {notice && <p role="alert">{notice}</p>}
      {(room || hall) && (
        <>
          <div className="sbi-row">
            <strong>
              {hall
                ? items.length + " rooms"
                : (items.length
                    ? items.length +
                      (items.length === 1 ? " rack · " : " racks · ")
                    : "") +
                  a.capacity +
                  " slots"}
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
          {hall && items.length > 0 && (
            <div className="sbi-nested">
              {items.map((x) => (
                <button type="button" key={x.id} onClick={() => onFind(x)}>
                  <Warehouse size={14} />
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
    if (
      [...(a.storage?.overrides ?? []), ...(a.storage?.uses ?? [])].some(
        (e) => !inLayout(layout, e),
      )
    ) {
      warn(
        "Reset usage and conditions on affected bays, levels or slots before removing them.",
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
    const next = { ...a, capacity, width, storage: { ...a.storage, layout } };
    if (!validPlace(next, site)) {
      warn("Reduce the reorder level or opening stock before removing slots.");
      return;
    }
    edit(next);
  }
  const room = parentOf(site, a);
  const maxWidth = ((room ? room.x + room.width : site.width) - a.x) / l.bays;
  return (
    <Group icon={Layers3} label="Rack layout">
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
      <StorageHelp label="Dimensions">
        Each bay spans the rack depth. Levels divide the rack height equally.
        Level 1 is at floor height.
      </StorageHelp>
    </Group>
  );
}

function Conditions({
  asset: a,
  site,
  edit,
  address,
}: Props & { address?: UseScope }) {
  const rack = a.kind === "rack";
  const effective = storageConditions(site, a, address);
  const own = address
    ? a.storage?.overrides?.find((x) => sameScope(x, address))
    : a.storage;
  const customised =
    own?.temperatureC !== undefined || own?.allowed !== undefined;
  const parent = parentOf(site, a);
  const assigned = site.products.some(
    (p) =>
      p.shippingId === a.id ||
      p.flows?.some((f) =>
        [f.from, f.to].some((e) => "assetId" in e && e.assetId === a.id),
      ),
  );
  function patch(changes: StorageCondition) {
    const storage: StorageSettings = conditionPatch(a, address, changes);
    if (rack) storage.layout = layoutFor(a);
    edit({ storage });
  }
  return (
    <>
      {!rack && (
        <>
          <div className="sbi-field">
            <StorageHelp label="Room use">
              This sets the initial temperature and the room’s role in
              simulation. You can adjust the temperature below.
            </StorageHelp>
            <select
              aria-label="Room use"
              value={a.kind}
              disabled={assigned}
              onChange={(e) =>
                edit({
                  kind: e.target.value as "room" | "freezer" | "cold",
                  storage: { ...a.storage, temperatureC: undefined },
                })
              }
            >
              <option value="room">General storage</option>
              <option value="cold">Cold room</option>
              <option value="freezer">Freezer</option>
            </select>
            {assigned && (
              <p role="alert">
                Edit the linked process flow to change room use.
              </p>
            )}
          </div>
          {!racksIn(site, a).length && (
            <Field
              label="Capacity"
              value={a.capacity}
              integer
              min={Math.max(1, a.place?.occupied ?? 0)}
              max={1000000}
              unit="slots"
              save={(capacity) => edit({ capacity })}
            />
          )}
          {a.place?.materialId && (
            <div>
              <StorageHelp label="Existing reservation">
                This room was reserved in an earlier version. Releasing it lets
                the racks manage their own materials.
              </StorageHelp>
              <button
                type="button"
                className="sbi-add"
                onClick={() => edit({ place: undefined })}
              >
                Release {a.place.material || "materials"}
                {a.place.occupied || a.place.incoming
                  ? " and clear saved stock"
                  : ""}
              </button>
            </div>
          )}
        </>
      )}
      <div data-intake-field="conditions" tabIndex={-1}>
        <Field
          label="Temperature"
          value={effective.temperatureC}
          min={-273.15}
          max={1000}
          unit="°C"
          save={(temperatureC) => patch({ temperatureC })}
        />
      </div>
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
      {customised && (
        <button
          type="button"
          className="sbi-add"
          onClick={() => patch({ temperatureC: undefined, allowed: undefined })}
        >
          <RotateCcw size={14} />
          {address || (parent && rack)
            ? "Restore inheritance"
            : "Reset conditions"}
        </button>
      )}
      {rack ? (
        <StorageHelp
          label={
            customised
              ? "Custom conditions"
              : address
                ? "Inherited conditions"
                : parent
                  ? "Inherited from " + parent.name
                  : "Default conditions"
          }
        >
          Temperature and properties follow the room, rack, bay and level until
          changed here. Reset conditions to follow the parent again.
        </StorageHelp>
      ) : (
        <StorageHelp label="Room capacity">
          Without racks the room holds floor stock. After adding racks only
          their slots count towards room capacity. Set material reservations
          directly on the rack.
        </StorageHelp>
      )}
    </>
  );
}

function RackSettings(props: Props) {
  const { asset: a, site, finding } = props;
  const { selection, select } = props.rack;
  const scope = selection[0] ?? {};
  const dims = storageBox(site, a, scope);
  const count = selectionSlots(a, selection);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  function showSelection() {
    panel.current?.scrollIntoView({ block: "start", inline: "nearest" });
  }
  function showGrid() {
    panel.current
      ?.closest("details")
      ?.querySelector("summary")
      ?.scrollIntoView({ block: "start", inline: "nearest" });
  }
  function setOpen(open: boolean) {
    const details = panel.current?.closest("details");
    if (!details) return;
    details.open = open;
    if (open) {
      details
        .querySelector<HTMLButtonElement>(".srk-all button")
        ?.focus({ preventScroll: true });
      showGrid();
    } else opener.current?.focus({ preventScroll: true });
  }
  function update(next: import("./rack-selection").RackSelection) {
    select(next);
    if (window.matchMedia("(min-width: 721px)").matches)
      requestAnimationFrame(showSelection);
  }
  return (
    <>
      <Group
        label="Usage & conditions"
        expanded
        icon={Box}
        toggle={(open) => {
          if (
            open &&
            !finding?.field &&
            window.matchMedia("(max-width: 720px)").matches
          )
            showGrid();
        }}
      >
        <RackPicker
          site={site}
          a={a}
          selection={selection}
          select={(x) => update([x])}
          toggle={(x) => update(toggleSlot(a, selection, x))}
          clear={() => update([])}
          showSelection={showSelection}
          close={() => setOpen(false)}
        />
        <div ref={panel} className="srk-selection">
          <strong>{selectionLabel(selection)}</strong>
          <button type="button" className="srk-back" onClick={showGrid}>
            Front view
          </button>
          <span>
            {selection.length === 1
              ? count +
                (count === 1 ? " slot" : " slots") +
                " · " +
                [dims.width, dims.depth, dims.height].map(display).join(" × ") +
                " m"
              : count
                ? "Changes apply to the selected slots."
                : "Select slots in the front view to edit them."}
          </span>
        </div>
        <div className="srk-settings" key={JSON.stringify(selection)}>
          {selection.length === 1 ? (
            <>
              <StorageUsage {...props} scope={scope} />
              <strong className="srk-divider">Storage conditions</strong>
              <Conditions
                {...props}
                address={scope.bay || scope.level ? scope : undefined}
              />
            </>
          ) : (
            count > 0 && <RackBulk {...props} selection={selection} />
          )}
        </div>
      </Group>
      <button
        ref={opener}
        type="button"
        className="srk-reopen"
        aria-label="Open rack view"
        title="Open rack view"
        onClick={() => setOpen(true)}
      >
        <PanelRightOpen size={19} />
      </button>
    </>
  );
}

export function StorageEditor(props: Props) {
  const { asset: a, edit } = props;
  if (a.kind === "rack")
    return (
      <>
        <LayoutFields {...props} />
        <RackSettings {...props} />
      </>
    );
  if (a.kind === "buffer")
    return (
      <Group icon={Box} label="Usage">
        <Field
          label="Capacity"
          unit="slots"
          min={Math.max(1, a.place?.occupied ?? 0)}
          integer
          max={1000000}
          value={a.capacity}
          save={(capacity) => edit({ capacity })}
        />
        <StorageUsage {...props} scope={{}} />
      </Group>
    );
  return (
    <>
      <RoomGates asset={a} edit={edit} />
      <Group label="Storage conditions" icon={Thermometer}>
        <Conditions {...props} />
      </Group>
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
