import { linkedBlocks } from "./werk-process";
import { Field, Group, display } from "./fields";
import { RecipeEditor } from "./recipe-editor";
import { recipeFor } from "./recipes";
import { ChangeoverEditor } from "./changeover-editor";
import { isPlace } from "./places";
import { PlaceEditor, LinkedPlaces } from "./place-editor";
import {
  ArrowUpRight,
  Box,
  BookOpen,
  Copy,
  MapPinned,
  MoveHorizontal,
  Repeat2,
  Plus,
  RotateCw,
  Trash2,
  Wrench,
  X,
  Workflow,
  Ruler,
  Users,
} from "lucide-react";
import {
  isMachine,
  names,
  units,
  type Asset,
  type Part,
  type Port,
  type Site,
} from "./model";
import { portLocation, replaceAsset } from "./geometry";
import { icons } from "./symbols";
import "./inspector.css";

type InspectorProps = {
  onBlock?: (modelId: string, blockId: string) => void;
  site: Site;
  asset?: Asset;
  onChange: (site: Site) => void;
  onClose: () => void;
  onRemove: () => void;
  onProcess: () => void;
  onDuplicate: () => void;
  onFind: (a: Asset) => void;
};

function Maintenance({
  parts,
  save,
}: {
  parts: Part[];
  save: (next: Part[]) => void;
}) {
  return (
    <Group icon={Wrench} label="Components & maintenance" count={parts.length}>
      <p>Intervals are in operating hours per component.</p>
      {parts.map((part, index) => {
        const edit = (change: Partial<Part>) =>
          save(parts.map((p, i) => (i === index ? { ...p, ...change } : p)));
        return (
          <div key={index} className="sbi-card">
            <Field
              label="Component"
              value={part.name}
              saveText={(name) => edit({ name })}
            />
            <div className="sbi-row">
              <Field
                label="Maintenance interval"
                value={part.hours}
                min={1}
                max={1000000}
                unit="h"
                save={(hours) => edit({ hours })}
              />
              <button
                type="button"
                className="sbi-danger"
                aria-label={part.name + " · Remove"}
                onClick={() => save(parts.filter((_, i) => i !== index))}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        );
      })}
      <button
        type="button"
        className="sbi-add"
        onClick={() =>
          save([
            ...parts,
            { name: "Component " + (parts.length + 1), hours: 500 },
          ])
        }
      >
        <Plus size={16} />
        Add component
      </button>
    </Group>
  );
}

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

function Usage({
  site,
  asset,
  onProcess,
}: {
  site: Site;
  asset: Asset;
  onProcess: () => void;
}) {
  const uses = site.products.flatMap((product) =>
    product.steps
      .filter(
        (step) =>
          step.machines.includes(asset.id) || step.rework.includes(asset.id),
      )
      .map((step) => ({ product, step })),
  );
  return (
    <Group icon={Workflow} label="Processes" count={uses.length}>
      {!uses.length && <p>This machine has no assigned operation yet.</p>}
      {uses.map(({ product, step }) => (
        <div key={product.id + "-" + step.id} className="sbi-card">
          <strong>
            {product.name} · {step.name}
          </strong>
          {step.machines.includes(asset.id) ? (
            (recipeFor(asset, product.id, step.id)?.phases ?? step.phases).map(
              (phase, i) => (
                <div className="sbi-phase" key={i}>
                  <span>{phase.name}</span>
                  <b>{display(phase.minutes)} min</b>
                </div>
              ),
            )
          ) : (
            <p>Approved for rework</p>
          )}
        </div>
      ))}
      <button type="button" className="sbi-add" onClick={onProcess}>
        Open process model
        <ArrowUpRight size={16} />
      </button>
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

function AssetFields({
  site,
  asset: a,
  onBlock,
  onChange,
  onProcess,
  onDuplicate,
  onFind,
  onRemove,
}: InspectorProps & { asset: Asset }) {
  function edit(patch: Partial<Asset>) {
    onChange(replaceAsset(site, a, { ...a, ...patch }));
  }
  const machine = isMachine(a);
  const unit = units[a.kind];
  return (
    <>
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
      {isPlace(a.kind) && (
        <PlaceEditor site={site} asset={a} onChange={edit} onFind={onFind} />
      )}
      <Group icon={Ruler} label="Floor plan" expanded={!isPlace(a.kind)}>
        <div className="sbi-pair">
          {(
            [
              ["x", "Position X", 0, site.width - a.width],
              ["y", "Position Y", 0, site.height - a.height],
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
        {a.kind === "hall" && (
          <p>
            Moving a building also moves its contents. Resizing changes the
            building only.
          </p>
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
      {(unit || machine) && !isPlace(a.kind) && (
        <Group
          icon={machine ? Users : Box}
          label={machine ? "Equipment data" : "Capacity"}
          expanded
        >
          <div className={machine ? "sbi-pair" : ""}>
            {unit && (
              <Field
                label={
                  a.kind === "mixer"
                    ? site.recipeVersion === 6
                      ? "Maximum batch size"
                      : "Usable quantity per batch"
                    : machine
                      ? "Rated speed"
                      : "Capacity"
                }
                unit={unit}
                min={machine ? 0.01 : 1}
                integer={!machine}
                max={1000000}
                value={a.capacity}
                save={(capacity) => edit({ capacity })}
              />
            )}
            {machine && (
              <Field
                label="people"
                min={1}
                max={30}
                integer
                value={a.crew}
                save={(crew) => edit({ crew })}
              />
            )}
          </div>
        </Group>
      )}
      {machine && <Usage site={site} asset={a} onProcess={onProcess} />}
      {machine && (
        <>
          <Group
            icon={BookOpen}
            label="Recipes & bills of materials"
            count={a.recipes?.length ?? 0}
          >
            <RecipeEditor
              site={site}
              asset={a}
              onChange={(recipes) => edit({ recipes })}
            />
          </Group>
          <Group
            icon={Repeat2}
            label="Changeover matrix"
            count={a.changeovers?.length ?? 0}
          >
            <ChangeoverEditor site={site} asset={a} onChange={edit} />
          </Group>
          <LinkedPlaces site={site} asset={a} onFind={onFind} />
        </>
      )}
      {(machine || (unit && (!isPlace(a.kind) || a.ports.length > 0))) && (
        <Ports asset={a} save={(ports) => edit({ ports })} />
      )}
      {machine && (
        <Maintenance parts={a.parts} save={(parts) => edit({ parts })} />
      )}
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
    <div key={asset?.id ?? "site"} className="sbi-pane">
      <div className="sbi-head">
        <span>
          <Icon size={22} />
        </span>
        <div>
          <span>{asset ? names[asset.kind] : "Plant"}</span>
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
        </div>
        <button type="button" aria-label="Close properties" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {asset ? (
        <AssetFields {...props} asset={asset} />
      ) : (
        <SiteSize site={site} onChange={onChange} />
      )}
    </div>
  );
}
