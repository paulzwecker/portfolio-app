import { useContext, useState, type KeyboardEvent } from "react";
import { LocateFixed, Move, RotateCcw } from "lucide-react";
import { entryEditors, useProposalEditor } from "./assistant-edit";
import { PreviewContext } from "./assistant-preview";
import { place, project, type Camera, type Size } from "./geometry";
import { names, units, type Asset, type Site } from "./model";
import { centreM, gateWalls } from "./room-gate-geometry";
import { GateSymbol } from "./symbols";
import { isRoom, layoutFor } from "./storage-layout";
import { usageAt } from "./storage-uses";
import "./assistant-placement.css";

type Editor = NonNullable<ReturnType<typeof useProposalEditor>>;
type Footprint = { id: string; asset: Asset };
const coordinates = ({ x, y }: Asset) => ({
  x: String(x),
  y: String(y),
});

// During a drag, only the temporary outline and coordinate readout move.
// The ordinary asset drag state and the committed site never see it.
export function usePlacement() {
  const { marks, active } = useContext(PreviewContext);
  const items = marks.flatMap(({ review, previewAsset }) =>
    previewAsset && !review.conflict
      ? [{ id: review.id, asset: previewAsset }]
      : [],
  );
  const [moving, show] = useState<Footprint>();
  const current =
    items.find((item) => item.id === (moving?.id ?? active?.id)) ?? items[0];
  const editor = useProposalEditor(current?.id ?? "");
  function finish(id: string, asset?: Asset) {
    show(undefined);
    if (!editor || editor.disabled || editor.target.id !== id) return;
    if (asset) editor.edit(coordinates(asset));
    else editor.select();
  }
  return { items, current, moving, show, editor, finish };
}
type Placement = ReturnType<typeof usePlacement>;

function gateProposal(asset: Asset, form: Editor) {
  const { gate, gateRemove } = form.values;
  if (!gate || gateRemove) return;
  return gate === "new"
    ? asset.gates?.at(-1)
    : asset.gates?.[Number(gate.slice(1)) - 1];
}

function storageOnly(form: Editor) {
  const v = form.values;
  return (
    !form.target.create &&
    !form.physicalEdit &&
    !!(v.gate || v.scope || v.usage || v.temperatureC || v.allowed)
  );
}

function StorageProposal({ asset, form }: { asset: Asset; form: Editor }) {
  const gate = gateProposal(asset, form),
    v = form.values;
  if (!gate)
    return (
      <span className="sb-proposed-area" title={form.review.after}>
        {asset.name} · {form.review.after}
      </span>
    );
  return (
    <>
      <label className="sb-proposed-name">
        Gate name
        <input
          aria-label="Proposed gate name"
          maxLength={60}
          value={v.gateName ?? gate.name}
          onChange={(event) =>
            form.edit({ gateName: event.currentTarget.value })
          }
        />
      </label>
      <label>
        Wall
        <select
          aria-label="Proposed gate wall"
          value={v.gateWall ?? gate.side}
          onChange={(event) =>
            form.edit({ gateWall: event.currentTarget.value })
          }
        >
          {gateWalls.map((side) => (
            <option key={side}>{side}</option>
          ))}
        </select>
      </label>
      <label>
        Centre (m)
        <input
          aria-label="Proposed gate centre"
          inputMode="decimal"
          value={v.gatePositionM ?? Number(centreM(asset, gate).toFixed(4))}
          onChange={(event) =>
            form.edit({ gatePositionM: event.currentTarget.value })
          }
        />
      </label>
      <label>
        Width (m)
        <input
          aria-label="Proposed gate width"
          inputMode="decimal"
          value={v.gateWidthM ?? gate.widthM}
          onChange={(event) =>
            form.edit({ gateWidthM: event.currentTarget.value })
          }
        />
      </label>
    </>
  );
}

export function PlacementBar({
  placement,
  locate,
}: {
  placement: Placement;
  locate: (a: Asset) => void;
}) {
  const { editor: form, moving, current, items } = placement;
  if (!form || !current) return null;
  const a = current.asset;
  const v = form.values;
  const { role } = usageAt(a);
  const handoff = role !== "random";
  const fromEquipment =
    (role === "inbound" || role === "outbound") &&
    a.storage &&
    a.place?.machineId;
  const fixedCapacity =
    a.kind === "rack" ||
    (!form.target.create && a.storage?.floorSlots !== undefined);
  const layout = a.kind === "rack" ? layoutFor(a) : undefined;
  function storageField(key: string, label: string, defaultValue?: number) {
    if (!form) return null;
    return (
      <label>
        {label}
        <input
          aria-label={"Proposed " + label}
          inputMode={
            key === "heightM" || key === "unitsPerSlot" ? "decimal" : "numeric"
          }
          value={v[key] ?? defaultValue ?? ""}
          onChange={(event) => form.edit({ [key]: event.target.value })}
        />
      </label>
    );
  }
  function numberField(
    key: "x" | "y" | "width" | "height" | "capacity",
    label: string,
  ) {
    if (!form) return null;
    const axis = key === "x" || key === "y";
    const value = axis && moving ? moving.asset[key] : (v[key] ?? a[key]);
    return (
      <label>
        {label}
        <input
          aria-label={"Proposed " + label}
          inputMode="decimal"
          value={value}
          onChange={(event) => {
            const next = event.target.value;
            form.edit(
              axis
                ? {
                    x: v.x ?? String(a.x),
                    y: v.y ?? String(a.y),
                    [key]: next,
                  }
                : { [key]: next },
            );
          }}
        />
      </label>
    );
  }
  const materials = (v.material ?? "none")
    .split(",")
    .map((x) => x.trim())
    .filter((x) => x !== "none");
  const materialOptions = form.options.filter((t) => t.field === "material");
  const showAdd =
    role !== "kanban" && materials.length < materialOptions.length;
  function materialLink(index: number) {
    if (!form) return null;
    const label = !index
      ? "Material"
      : materials[index]
        ? "Material " + (index + 1)
        : "Add material";
    return (
      <label key={index} className="sb-proposed-link">
        {label}
        <select
          aria-label={"Proposed " + label.toLowerCase() + " link"}
          value={materials[index] ?? "none"}
          onChange={(event) => {
            const ids = [...materials];
            if (event.target.value === "none") ids.splice(index, 1);
            else ids[index] = event.target.value;
            form.edit({ material: ids.join(",") || "none" });
          }}
        >
          <option value="none">
            {materials[index]
              ? "Remove link"
              : fromEquipment
                ? "Equipment materials"
                : "Unassigned"}
          </option>
          {materialOptions
            .filter(
              (t) => t.id === materials[index] || !materials.includes(t.id),
            )
            .map((t) => (
              <option value={t.id} key={t.id}>
                {t.label}
              </option>
            ))}
        </select>
      </label>
    );
  }
  const unit = units[a.kind];
  const storage = storageOnly(form);
  return (
    <section
      className="sb-placement"
      aria-label="Proposed locations"
      data-mark={form.review.assumption ? "assumption" : form.review.kind}
    >
      <div className="sb-placement-row">
        <button
          type="button"
          className="sb-placement-focus"
          title="Centre proposal on map"
          aria-label="Centre proposal on map"
          onClick={() => {
            form.select();
            locate(a);
          }}
        >
          <LocateFixed size={17} aria-hidden />
          <span>Proposal</span>
        </button>
        <fieldset disabled={form.disabled} aria-label="Edit proposed placement">
          {storage ? (
            entryEditors(form).map((row, i) => (
              <StorageProposal key={i} form={row} asset={a} />
            ))
          ) : (
            <>
              <label className="sb-proposed-name">
                {names[a.kind]}
                {handoff && a.storage && " · " + names[role]}
                <input
                  aria-label="Proposed name"
                  value={v.name ?? a.name}
                  maxLength={160}
                  onChange={(e) => form.edit({ name: e.target.value })}
                />
              </label>
              {numberField("x", "X (m)")}
              {numberField("y", "Y (m)")}
              {numberField("width", "Width (m)")}
              {numberField("height", "Depth (m)")}
              {v.gate &&
                !v.gateRemove &&
                entryEditors(form).map((row, i) => (
                  <StorageProposal key={i} form={row} asset={a} />
                ))}
              {(layout || isRoom(a)) && (
                <>
                  {storageField("heightM", "Height (m)")}
                  <label className="sb-proposed-link">
                    {layout ? "Room" : "Building"}
                    <select
                      aria-label={
                        layout
                          ? "Proposed parent room"
                          : "Proposed parent building"
                      }
                      value={v.parent ?? "none"}
                      onChange={(e) =>
                        form.edit({ parent: e.currentTarget.value })
                      }
                    >
                      <option value="none">Unassigned</option>
                      {form.options
                        .filter(
                          (o) =>
                            o.field === "location" &&
                            o.asset &&
                            (layout
                              ? isRoom(o.asset)
                              : o.asset.kind === "hall"),
                        )
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              )}
              {layout && (
                <>
                  {storageField("bays", "Bays", layout.bays)}
                  {storageField("levels", "Levels", layout.levels)}
                  {storageField("slotsPerLevel", "Slots / level", layout.slots)}
                </>
              )}
              {unit &&
                !fixedCapacity &&
                numberField("capacity", unit === "slots" ? "slots" : unit)}
              {(handoff || a.kind === "rack") && (
                <label className="sb-proposed-link">
                  Equipment
                  <select
                    aria-label="Proposed equipment link"
                    value={v.machine ?? "none"}
                    onChange={(event) =>
                      form.edit({ machine: event.target.value })
                    }
                  >
                    <option value="none">All equipment</option>
                    {form.options
                      .filter((t) => t.field === "equipment")
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {(handoff || a.kind === "rack" || a.kind === "buffer") && (
                <>
                  {materials.map((_, i) => materialLink(i))}
                  {(!materials.length || showAdd) &&
                    materialLink(materials.length)}
                </>
              )}
            </>
          )}
          {(v.unitsPerSlot != null || v.leadMinutes != null) && (
            <>
              {storageField("reorderAt", "Reorder level")}
              {storageField("unitsPerSlot", "Quantity per slot")}
              {storageField("leadMinutes", "Loaded trip (min)")}
            </>
          )}
        </fieldset>
        {form.changed && (
          <button
            type="button"
            title="Reset placement proposal"
            aria-label="Reset placement proposal"
            disabled={form.disabled}
            onClick={form.reset}
          >
            <RotateCcw size={15} aria-hidden />
          </button>
        )}
        {!storage && (
          <span className="sb-position-hint">
            <Move size={14} aria-hidden /> Drag{" "}
            {items.length > 1 ? "an outline" : "the outline"}
          </span>
        )}
      </div>
      {form.error && <div role="alert">{form.error}</div>}
    </section>
  );
}

type Props = {
  camera: Camera;
  view: Size;
  site: Site;
  grid: number;
  enabled: boolean;
  placement: Placement;
};

export function ProposedFootprints(props: Props) {
  return props.placement.items.map((item) => (
    <FootprintControl key={item.id} {...props} item={item} />
  ));
}

function FootprintControl({
  camera,
  view,
  grid,
  site,
  placement,
  item,
  enabled,
}: Props & { item: Footprint }) {
  const { id } = item;
  const form = useProposalEditor(id);
  if (!form) return null;
  const moving = placement.moving?.id === id;
  const asset = moving ? placement.moving!.asset : item.asset;
  const { x, y } = project(asset, camera, view);
  const w = asset.width * camera.scale,
    h = asset.height * camera.scale;
  const active = placement.current?.id === id;
  const gates = entryEditors(form).map((row) => gateProposal(asset, row));
  const interactive = enabled && !form.disabled && !storageOnly(form);
  const title = "Proposed footprint · " + asset.name;
  const previous =
    !form.target.create && site.assets.find((a) => a.id === asset.id);
  // A proposal over an existing object leaves its centre available for
  // selecting the saved object. Use the outline or keyboard to move it.
  const frameOnly =
    asset.kind === "hall" ||
    (previous && previous.x === asset.x && previous.y === asset.y);

  return (
    <g
      transform={`translate(${x},${y})`}
      className="sb-placement-outline"
      data-mark={form.review.assumption ? "assumption" : form.review.kind}
    >
      <g role="img" aria-label={title} pointerEvents="none">
        <title>{title}</title>
        <rect
          width={w}
          height={h}
          rx={2}
          stroke="var(--mark)"
          strokeWidth={active ? 3 : 2}
          strokeDasharray="5 3"
          fill="var(--mark)"
          fillOpacity={active ? 0.18 : 0.1}
        />
        {(active || w > 46) && (
          <text
            x={w / 2}
            y={-6}
            textAnchor="middle"
            stroke="var(--paper)"
            strokeWidth={4}
            paintOrder="stroke"
            fill="var(--mark)"
            fontSize="12"
            fontWeight="700"
          >
            {asset.name}
          </text>
        )}
      </g>
      {gates.map(
        (gate) =>
          gate && (
            <g
              key={gate.id}
              className="sb-proposed-gate"
              transform={`translate(${-x},${-y})`}
              pointerEvents="none"
            >
              <GateSymbol
                room={asset}
                gate={gate}
                c={camera}
                view={view}
                active={false}
              />
            </g>
          ),
      )}
      {interactive && (
        <rect
          role="button"
          aria-label={"Position proposal · " + asset.name}
          data-proposal={id}
          width={w}
          height={h}
          rx={2}
          aria-describedby="sb-position-keys"
          tabIndex={0}
          pointerEvents={frameOnly ? "stroke" : "all"}
          fill="transparent"
          stroke="transparent"
          strokeWidth={10}
          onKeyDown={(event) => nudge(event, form, asset, site, grid)}
          onClick={(event) => {
            if (event.detail === 0) form.select();
          }}
        >
          <title>Drag to position or use arrow keys</title>
        </rect>
      )}
    </g>
  );
}

function nudge(
  event: KeyboardEvent<SVGRectElement>,
  form: Editor,
  asset: Asset,
  site: Site,
  grid: number,
) {
  const { key } = event;
  const x = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
  const y = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
  if (!x && !y && key !== " " && key !== "Enter") return;
  event.preventDefault();
  event.stopPropagation();
  if (!x && !y) return form.select();
  const amount = grid * (event.shiftKey ? 10 : 1);
  const next = place(
    asset,
    { x: asset.x + x * amount, y: asset.y + y * amount },
    site,
    grid,
  );
  form.edit(coordinates(next));
}
