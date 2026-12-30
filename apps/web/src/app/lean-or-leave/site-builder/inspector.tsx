import { StorageTree, StorageEditor, StorageHeight } from "./storage-editor";
import { isRoom } from "./storage-layout";
import { useMemo, useState } from "react";
import { StorageHelp } from "./storage-help";
import { PlacementTip } from "./plant-tip";
import { recipeUseKey } from "./recipe-groups";
import { batchRoutes } from "./batch-routes";
import { linkedBlocks } from "./werk-process";
import { Field, Group, display } from "./fields";
import { isPlace } from "./places";
import { PlaceAssignment, PlaceEditor, LinkedPlaces } from "./place-editor";
import {
  ArrowUpRight,
  Copy,
  MapPinned,
  MoveHorizontal,
  Plus,
  RotateCw,
  Trash2,
  PanelRightClose,
  Ruler,
} from "lucide-react";
import {
  isMachine,
  names,
  units,
  type Asset,
  type Port,
  type Site,
} from "./model";
import { portLocation, replaceAsset } from "./geometry";
import { icons } from "./symbols";
import "./inspector.css";

type InspectorProps = {
  rack: import("./rack-selection").RackControls;
  finding?: import("./intake-summary").Finding;
  justPlaced?: boolean;
  onBlock?: (modelId: string, blockId: string) => void;
  site: Site;
  asset?: Asset;
  onChange: (site: Site) => void;
  onClose: () => void;
  onRemove: () => void;
  onAddStorage: (a: Asset) => void;
  onEquipment: (recipe?: string) => void;
  activeProduct?: string;
  onProcess: (productId: string) => void;
  onBatch: (productId: string) => void;
  onDuplicate: () => void;
  onFind: (a: Asset, scope?: import("./model").UseScope) => void;
};

const sides: Record<Port["side"], string> = {
  N: "Top",
  E: "Right",
  S: "Bottom",
  W: "Left",
};
const portTypes = { in: "Delivery", out: "Pickup" };

function Ports({
  asset,
  save,
}: {
  asset: Asset;
  save: (next: Port[]) => void;
}) {
  const { ports } = asset;
  function add(type: Port["type"]) {
    const side = type === "in" ? "W" : "E";
    const offsets = [
      0,
      ...ports.filter((p) => p.side === side).map((p) => p.offset),
      100,
    ].sort((a, b) => a - b);
    // Put the next port midway along the largest free section of the edge.
    let gap = 0,
      offset = 50;
    for (let i = 1; i < offsets.length; i++) {
      const span = offsets[i] - offsets[i - 1];
      if (span > gap) {
        gap = span;
        offset = Math.round((offsets[i - 1] + span / 2) * 100) / 100;
      }
    }
    save([
      ...ports,
      {
        type,
        side,
        offset,
        name:
          portTypes[type] +
          " " +
          (1 + ports.filter((p) => p.type === type).length),
      },
    ]);
  }
  return (
    <Group icon={MoveHorizontal} label="Delivery & pickup" count={ports.length}>
      <p>
        Edge positions start from the left or top. Set up storage capacity under
        Material locations.
      </p>
      {ports.map((port, index) => {
        const { x, y } = portLocation(asset, port);
        const edit = (change: Partial<Port>) =>
          save(ports.map((p, i) => (i === index ? { ...p, ...change } : p)));
        return (
          <div key={index} className="sbi-card">
            <div className="sbi-row">
              <Field
                label={portTypes[port.type]}
                value={port.name}
                saveText={(name) => edit({ name })}
              />
              <button
                type="button"
                className="sbi-danger"
                aria-label={port.name + " · Remove"}
                onClick={() => save(ports.filter((_, i) => i !== index))}
              >
                <Trash2 size={16} />
              </button>
            </div>
            <div className="sbi-pair">
              <label className="sbi-field">
                Edge
                <select
                  aria-label="Edge"
                  value={port.side}
                  onChange={(event) =>
                    edit({ side: event.target.value as Port["side"] })
                  }
                >
                  {Object.entries(sides).map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                label="Position"
                unit="%"
                min={0}
                max={100}
                value={port.offset}
                save={(offset) => edit({ offset })}
              />
            </div>
            <p className="sbi-location">
              <span data-type={port.type} />X {display(x)} m · Y {display(y)} m
            </p>
          </div>
        );
      })}
      <div className="sbi-pair">
        <button type="button" className="sbi-add" onClick={() => add("in")}>
          <Plus size={15} />
          Delivery
        </button>
        <button type="button" className="sbi-add" onClick={() => add("out")}>
          <Plus size={15} />
          Pickup
        </button>
      </div>
    </Group>
  );
}

function SiteSize({
  site,
  onChange,
}: Pick<InspectorProps, "site" | "onChange">) {
  const minWidth = site.assets.reduce((n, a) => Math.max(n, a.x + a.width), 1);
  const minHeight = site.assets.reduce(
    (n, a) => Math.max(n, a.y + a.height),
    1,
  );
  return (
    <Group icon={Ruler} label="Plant area" expanded>
      <div className="sbi-pair">
        <Field
          label="Width"
          min={minWidth}
          max={10000}
          value={site.width}
          unit="m"
          save={(width) => onChange({ ...site, width })}
        />
        <Field
          label="Depth"
          min={minHeight}
          max={10000}
          value={site.height}
          unit="m"
          save={(height) => onChange({ ...site, height })}
        />
      </div>
      <p>
        All objects must fit inside the plant boundary. Minimum required{" "}
        {display(minWidth)} × {display(minHeight)} m.
      </p>
    </Group>
  );
}

function MachineLinks({
  site,
  asset,
  activeProduct,
  onProcess,
  onEquipment,
  onBatch,
}: Pick<
  InspectorProps,
  "site" | "activeProduct" | "onProcess" | "onEquipment" | "onBatch"
> & { asset: Asset }) {
  const [picked, choose] = useState(activeProduct);
  const { products, product, canTest } = useMemo(() => {
    const products = site.products.filter((p) =>
      p.steps.some(
        (step) =>
          step.machines.includes(asset.id) || step.rework.includes(asset.id),
      ),
    );
    const product = products.find((p) => p.id === picked) ?? products[0];
    const canTest =
      product &&
      (asset.kind === "mixer" || asset.kind === "film") &&
      batchRoutes(site, product).routes.some(
        (r) => r.mixer.id === asset.id || r.film.id === asset.id,
      );
    return { products, product, canTest };
  }, [site, picked, asset]);
  function editMachine() {
    const step = product?.steps.find((s) => s.machines.includes(asset.id));
    onEquipment(
      step
        ? recipeUseKey({ productId: product.id, stepId: step.id })
        : undefined,
    );
  }
  return (
    <div className="sbi-destinations">
      {products.length > 1 ? (
        <label className="sbi-field">
          Product on {asset.name}
          <select value={product.id} onChange={(e) => choose(e.target.value)}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      ) : product ? (
        <p>{product.name}</p>
      ) : null}
      <button
        type="button"
        className="sbi-add sb-edit-equipment"
        onClick={editMachine}
      >
        Edit in Equipment <ArrowUpRight size={14} />
      </button>
      {product ? (
        <div className="sbi-row">
          <button
            type="button"
            className="sbi-add"
            onClick={() => onProcess(product.id)}
          >
            Open process <ArrowUpRight size={14} />
          </button>
          {canTest && (
            <button
              type="button"
              className="sbi-add"
              onClick={() => onBatch(product.id)}
            >
              Single batch <ArrowUpRight size={14} />
            </button>
          )}
        </div>
      ) : (
        <p>Approve a product in Equipment to open its process here.</p>
      )}
    </div>
  );
}

function AssetFields({
  site,
  asset: a,
  activeProduct,
  onBatch,
  onBlock,
  onChange,
  onProcess,
  onEquipment,
  onDuplicate,
  onFind,
  onAddStorage,
  finding,
  rack,
  onRemove,
}: InspectorProps & { asset: Asset }) {
  function edit(patch: Partial<Asset>) {
    onChange(replaceAsset(site, a, { ...a, ...patch }));
  }
  const machine = isMachine(a);
  const unit = units[a.kind];
  const storage = isRoom(a) || a.kind === "rack" || a.kind === "buffer";
  const storageProps = {
    site,
    asset: a,
    onAddStorage,
    edit,
    onFind,
    finding,
    rack,
  };
  return (
    <>
      {machine && (
        <MachineLinks
          site={site}
          asset={a}
          activeProduct={activeProduct}
          onProcess={onProcess}
          onEquipment={onEquipment}
          onBatch={onBatch}
        />
      )}
      {(a.kind === "hall" || (storage && a.kind !== "buffer")) && (
        <StorageTree {...storageProps} />
      )}
      {isPlace(a.kind) && (
        <PlaceAssignment
          site={site}
          asset={a}
          onChange={(place) => edit({ place })}
        />
      )}
      <Group
        icon={Ruler}
        label="Floor plan"
        expanded={!storage && (!isPlace(a.kind) || !site.products.length)}
      >
        <div className="sbi-pair">
          {(
            [
              ["width", "Width", 0.1, site.width - a.x],
              ["height", "Depth", 0.1, site.height - a.y],
            ] as const
          ).map(([field, label, min, max]) => (
            <Field
              key={field}
              label={label}
              value={a[field]}
              min={min}
              max={max}
              unit="m"
              save={(value) => edit({ [field]: value })}
            />
          ))}
        </div>
        {storage && <StorageHeight site={site} asset={a} edit={edit} />}
        {unit &&
          !machine &&
          !isPlace(a.kind) &&
          !storage &&
          a.storage?.floorSlots === undefined && (
            <Field
              label="Capacity"
              unit={unit}
              min={Math.max(1, a.place?.occupied ?? 0)}
              integer
              max={1000000}
              value={a.capacity}
              save={(capacity) => edit({ capacity })}
            />
          )}
        {a.kind === "hall" && (
          <StorageHelp label="Move or resize">
            Moving a building also moves its contents. Resizing changes the
            building only.
          </StorageHelp>
        )}
        {(a.kind === "wall" || a.kind === "road") && (
          <button
            type="button"
            className="sbi-add"
            onClick={() =>
              edit({
                width: a.height,
                height: a.width,
                x: Math.min(a.x, site.width - a.height),
                y: Math.min(a.y, site.height - a.width),
              })
            }
            disabled={a.height > site.width || a.width > site.height}
          >
            <RotateCw size={15} />
            Rotate 90°
          </button>
        )}
      </Group>
      {storage && <StorageEditor {...storageProps} />}
      {isPlace(a.kind) && (
        <PlaceEditor site={site} asset={a} onChange={edit} onFind={onFind} />
      )}
      {machine && <LinkedPlaces site={site} asset={a} onFind={onFind} />}
      {!storage &&
        (machine || (unit && (!isPlace(a.kind) || a.ports.length > 0))) && (
          <Ports asset={a} save={(ports) => edit({ ports })} />
        )}
      {onBlock &&
        site.workflows?.map((w) => {
          const linked = linkedBlocks(w.graph, a.id);
          return linked.length ? (
            <details className="v7-links" key={w.id}>
              <summary>
                {linked.length} Function blocks · {w.name}
              </summary>
              {linked.map((b) => (
                <button
                  className="sbi-add"
                  key={b.id}
                  onClick={() => onBlock(w.id, b.id)}
                >
                  {b.name}
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </details>
          ) : null;
        })}
      <div className="sbi-actions">
        <button type="button" onClick={onDuplicate}>
          <Copy size={15} />
          Duplicate
        </button>
        <button type="button" className="sbi-danger" onClick={onRemove}>
          <Trash2 size={15} />
          Remove
        </button>
      </div>
    </>
  );
}

export function Inspector(props: InspectorProps) {
  const { site, asset, onChange, onClose } = props;
  const Icon = asset ? icons[asset.kind] : MapPinned;
  function rename(name: string) {
    if (asset) onChange(replaceAsset(site, asset, { ...asset, name }));
    else onChange({ ...site, name });
  }
  return (
    <div
      key={asset?.id ?? "site"}
      className="sbi-pane"
      data-placed={props.justPlaced}
    >
      <div className="sbi-head">
        <span>
          <Icon size={22} />
        </span>
        <div>
          <span>{asset ? names[asset.kind] : "Plant"}</span>
          {asset && isMachine(asset) ? (
            <input
              className="sbi-machine-title"
              readOnly
              aria-label="Label"
              value={asset.name}
            />
          ) : (
            <Field
              title
              label={asset ? "Label" : "Plant name"}
              value={asset?.name ?? site.name}
              taken={
                asset
                  ? site.assets
                      .filter((a) => a.id !== asset.id)
                      .map((a) => a.name)
                  : undefined
              }
              saveText={rename}
            />
          )}
        </div>
        <button
          type="button"
          className="sb-panel-toggle sb-properties-close"
          aria-label="Close properties"
          onClick={onClose}
        >
          <PanelRightClose size={18} aria-hidden />
        </button>
      </div>
      {props.justPlaced && asset && <PlacementTip asset={asset} />}
      {asset ? (
        <AssetFields {...props} asset={asset} />
      ) : (
        <SiteSize site={site} onChange={onChange} />
      )}
    </div>
  );
}
