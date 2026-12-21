import { useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Box,
  ChevronDown,
  Copy,
  MapPinned,
  MoveHorizontal,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
  Wrench,
  X,
  Workflow,
  Ruler,
  Users,
  type LucideIcon,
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
  site: Site;
  asset?: Asset;
  onChange: (site: Site) => void;
  onClose: () => void;
  onRemove: () => void;
  onProcess: () => void;
  onDuplicate: () => void;
};

type FieldProps = { label: string; title?: boolean } & (
  | { value: string; taken?: string[]; saveText: (v: string) => void }
  | {
      value: number;
      save: (v: number) => void;
      unit?: string;
      min: number;
      max: number;
      integer?: boolean;
    }
);

const display = (n: number) =>
  String(Math.round(n * 100) / 100).replace(".", ",");

// Keep one undo entry per edit. A decimal comma is valid even on devices with an English keyboard.
function Field(props: FieldProps) {
  const [draft, setDraft] = useState<string>();
  const current =
    typeof props.value === "string" ? props.value : display(props.value);
  const text = (draft ?? current).trim();
  const number = Number(text.replace(",", "."));
  const numeric = "min" in props;
  const error = !numeric
    ? !text
      ? "Bitte einen Namen eingeben."
      : props.taken?.includes(text)
        ? "Name bereits belegt."
        : ""
    : !/^\d+([.,]\d{1,2})?$/.test(text) ||
        (props.integer && !Number.isInteger(number)) ||
        number < props.min - 1e-8 ||
        number > props.max + 1e-8
      ? (props.integer ? "Ganze Zahl" : "Wert") +
        " von " +
        display(props.min) +
        " bis " +
        display(props.max)
      : "";
  return (
    <label className={props.title ? "sbi-title" : "sbi-field"}>
      {!props.title && props.label}
      <span className="sbi-control">
        <input
          aria-label={props.label}
          aria-invalid={!!error}
          value={draft ?? current}
          maxLength={numeric ? 12 : 60}
          inputMode={numeric ? (props.integer ? "numeric" : "decimal") : "text"}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={() => {
            if (draft !== undefined && !error) {
              if (numeric) {
                if (number !== props.value) props.save(number);
              } else if (text !== props.value) props.saveText(text);
            }
            setDraft(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setDraft(undefined);
            }
            if (event.key === "Enter" && !error) event.currentTarget.blur();
          }}
        />
        {props.title && <Pencil size={14} />}
        {numeric && props.unit && <span>{props.unit}</span>}
      </span>
      {error && <span role="alert">{error}</span>}
    </label>
  );
}

function Group({
  icon: Icon,
  label,
  count,
  expanded = false,
  children,
}: {
  icon: LucideIcon;
  label: string;
  count?: number;
  expanded?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="sbi-group" open={expanded}>
      <summary>
        <Icon size={16} />
        {label}
        {count !== undefined && <span>{count}</span>}
        <ChevronDown size={16} />
      </summary>
      <div>{children}</div>
    </details>
  );
}

function Maintenance({
  parts,
  save,
}: {
  parts: Part[];
  save: (next: Part[]) => void;
}) {
  return (
    <Group icon={Wrench} label="Komponenten & Wartung" count={parts.length}>
      <p>Die Intervalle gelten je Bauteil in Betriebsstunden.</p>
      {parts.map((part, index) => {
        const edit = (change: Partial<Part>) =>
          save(parts.map((p, i) => (i === index ? { ...p, ...change } : p)));
        return (
          <div key={index} className="sbi-card">
            <Field
              label="Bauteil"
              value={part.name}
              saveText={(name) => edit({ name })}
            />
            <div className="sbi-row">
              <Field
                label="Wartungsintervall"
                value={part.hours}
                min={1}
                max={1000000}
                unit="h"
                save={(hours) => edit({ hours })}
              />
              <button
                type="button"
                className="sbi-danger"
                aria-label={part.name + " entfernen"}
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
            { name: "Bauteil " + (parts.length + 1), hours: 500 },
          ])
        }
      >
        <Plus size={16} />
        Bauteil hinzufügen
      </button>
    </Group>
  );
}

const sides: Record<Port["side"], string> = {
  N: "Oben",
  E: "Rechts",
  S: "Unten",
  W: "Links",
};
const portTypes = { in: "Anlieferung", out: "Abholung" };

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
    <Group
      icon={MoveHorizontal}
      label="Anlieferung & Abholung"
      count={ports.length}
    >
      <p>Die Position auf der Kante zählt von links bzw. von oben.</p>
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
                aria-label={port.name + " entfernen"}
                onClick={() => save(ports.filter((_, i) => i !== index))}
              >
                <Trash2 size={16} />
              </button>
            </div>
            <div className="sbi-pair">
              <label className="sbi-field">
                Kante
                <select
                  aria-label="Kante"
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
          Anlieferung
        </button>
        <button type="button" className="sbi-add" onClick={() => add("out")}>
          <Plus size={15} />
          Abholung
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
    <Group icon={Workflow} label="Prozesse" count={uses.length}>
      {!uses.length && (
        <p>Diese Anlage ist noch keinem Arbeitsgang zugeordnet.</p>
      )}
      {uses.map(({ product, step }) => (
        <div key={product.id + "-" + step.id} className="sbi-card">
          <strong>
            {product.name} · {step.name}
          </strong>
          {step.machines.includes(asset.id) ? (
            step.phases.map((phase, i) => (
              <div className="sbi-phase" key={i}>
                <span>{phase.name}</span>
                <b>{display(phase.minutes)} min</b>
              </div>
            ))
          ) : (
            <p>Für Nacharbeit zugelassen</p>
          )}
        </div>
      ))}
      <button type="button" className="sbi-add" onClick={onProcess}>
        Prozessmodell öffnen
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
    <Group icon={Ruler} label="Werksgelände" expanded>
      <div className="sbi-pair">
        <Field
          label="Breite"
          min={minWidth}
          max={10000}
          value={site.width}
          unit="m"
          save={(width) => onChange({ ...site, width })}
        />
        <Field
          label="Tiefe"
          min={minHeight}
          max={10000}
          value={site.height}
          unit="m"
          save={(height) => onChange({ ...site, height })}
        />
      </div>
      <p>
        Alle Elemente müssen auf das Gelände passen. Aktuell sind mindestens{" "}
        {display(minWidth)} × {display(minHeight)} m nötig.
      </p>
    </Group>
  );
}

function AssetFields({
  site,
  asset: a,
  onChange,
  onProcess,
  onDuplicate,
  onRemove,
}: InspectorProps & { asset: Asset }) {
  function edit(patch: Partial<Asset>) {
    onChange(replaceAsset(site, a, { ...a, ...patch }));
  }
  const machine = isMachine(a);
  const unit = units[a.kind];
  return (
    <>
      <Group icon={Ruler} label="Grundriss" expanded>
        <div className="sbi-pair">
          {(
            [
              ["x", "Position X", 0, site.width - a.width],
              ["y", "Position Y", 0, site.height - a.height],
              ["width", "Breite", 0.1, site.width - a.x],
              ["height", "Tiefe", 0.1, site.height - a.y],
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
            Beim Verschieben zieht der Inhalt mit. Änderungen an Breite und
            Tiefe betreffen nur die Halle.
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
            Um 90° drehen
          </button>
        )}
      </Group>
      {(unit || machine) && (
        <Group
          icon={machine ? Users : Box}
          label={machine ? "Anlagendaten" : "Kapazität"}
          expanded
        >
          <div className={machine ? "sbi-pair" : ""}>
            {unit && (
              <Field
                label={
                  a.kind === "mixer"
                    ? "Nutzmenge je Batch"
                    : machine
                      ? "Nenntempo"
                      : "Kapazität"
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
                label="Personen"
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
      {(machine || unit) && (
        <Ports asset={a} save={(ports) => edit({ ports })} />
      )}
      {machine && (
        <Maintenance parts={a.parts} save={(parts) => edit({ parts })} />
      )}
      <div className="sbi-actions">
        <button type="button" onClick={onDuplicate}>
          <Copy size={15} />
          Duplizieren
        </button>
        <button type="button" className="sbi-danger" onClick={onRemove}>
          <Trash2 size={15} />
          Entfernen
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
          <span>{asset ? names[asset.kind] : "Werk"}</span>
          <Field
            title
            label={asset ? "Bezeichnung" : "Werksname"}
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
        <button
          type="button"
          aria-label="Eigenschaften schließen"
          onClick={onClose}
        >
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
