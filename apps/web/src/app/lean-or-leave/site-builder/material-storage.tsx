import {
  ArrowUpRight,
  Layers3,
  Package,
  Thermometer,
  type LucideIcon,
} from "lucide-react";
import { type ReactNode } from "react";
import type { Material, Site } from "./model";
import { materialFit } from "./material-fit";
import { containersPerSlot, materialCarrierIssue } from "./material-policy";
import { StorageHelp } from "./storage-help";
import { hazardOptions, parentOf } from "./storage-layout";

const carrierTypes = {
  ibc: "IBC",
  "euro-pallet": "Euro pallet",
  custom: "Custom",
} as const;

export function carrierName(m: Material) {
  return m.carrier ? carrierTypes[m.carrier.kind] : "Not specified";
}

export function carrierDimensions(m: Material) {
  if (!m.carrier) return "";
  const { widthMm, depthMm, heightMm } = m.carrier;
  return [widthMm, depthMm, heightMm].join(" × ") + " mm";
}

export function temperatureRange(m: Material) {
  const { minTemperatureC: min, maxTemperatureC: max } = m;
  if (min === undefined && max === undefined) return "";
  if (min === undefined) return "≤ " + max + " °C";
  if (max === undefined) return "≥ " + min + " °C";
  if (min === max) return min + " °C";
  return min + " to " + max + " °C";
}

export function MaterialGroup({
  icon: Icon,
  label,
  detail,
  expanded,
  children,
}: {
  icon: LucideIcon;
  label: string;
  detail?: string;
  expanded?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="sbm-plan" open={expanded}>
      <summary>
        <Icon size={16} />
        {label}
        <span>{detail}</span>
      </summary>
      <div className="sbm-section">{children}</div>
    </details>
  );
}

export function storageDraft(m: Material) {
  return {
    kind: m.carrier?.kind ?? ("" as const),
    count: String(containersPerSlot(m)),
    widthMm: String(m.carrier?.widthMm ?? ""),
    depthMm: String(m.carrier?.depthMm ?? ""),
    heightMm: String(m.carrier?.heightMm ?? ""),
    grossKg: String(m.carrier?.grossKg ?? ""),
    min: String(m.minTemperatureC ?? ""),
    max: String(m.maxTemperatureC ?? ""),
    storage: m.storage,
    hazards: m.hazards,
    extra: "",
  };
}
type Draft = ReturnType<typeof storageDraft>;

function numeric(raw: string) {
  const input = raw.trim().replace(",", ".");
  return /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(input) ? Number(input) : NaN;
}

export function storageValues(draft: Draft) {
  const { kind, count, widthMm, depthMm, heightMm, grossKg, min, max } = draft;
  return {
    carrier: kind
      ? {
          kind,
          widthMm: numeric(widthMm),
          depthMm: numeric(depthMm),
          heightMm: numeric(heightMm),
          grossKg: numeric(grossKg),
        }
      : undefined,
    containersPerSlot: Number(count),
    storage: draft.storage.trim(),
    minTemperatureC: min.trim() ? numeric(min) : undefined,
    maxTemperatureC: max.trim() ? numeric(max) : undefined,
    hazards: [
      ...draft.hazards,
      ...draft.extra
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean),
    ],
  };
}

function slotCount(count: number) {
  return count.toLocaleString("en-GB") + (count === 1 ? " slot" : " slots");
}

function MatchList({
  material,
  site,
  expanded,
  dirty,
  onLocate,
  onPeer,
}: {
  material: Material;
  site: Site;
  expanded?: boolean;
  dirty: boolean;
  onLocate?: (id: string) => void;
  onPeer?: (m: Material) => void;
}) {
  const issue = materialCarrierIssue(material);
  if (issue)
    return (
      <MaterialGroup
        icon={Layers3}
        label="Storage fit"
        detail="Check details"
        expanded={expanded}
      >
        <p>{issue}</p>
      </MaterialGroup>
    );
  const { peers, slots, handoffSlots, locations, missing } = materialFit(
    site,
    material,
  );
  const related =
    peers.length +
    (peers.length === 1 ? " other material" : " other materials");
  return (
    <MaterialGroup
      icon={Layers3}
      label="Storage fit"
      expanded={expanded}
      detail={
        missing.length
          ? slotCount(slots) + " · Partial check"
          : slotCount(slots) + " · " + related
      }
    >
      <StorageHelp label="Matching storage slots">
        Each slot must allow all selected properties and meet the specified
        temperature limits. The check considers reservations and known
        dimensions. Counts exclude stock, planned demand and weight limits. The
        same slot can match several materials.
      </StorageHelp>
      <div className="sbm-stats">
        <div>
          <b>{slots.toLocaleString("en-GB")}</b> Storage slots
        </div>
        <div>
          <b>{handoffSlots.toLocaleString("en-GB")}</b> Delivery, pickup &
          Kanban
        </div>
      </div>
      {missing.length > 0 && (
        <p className="sbm-note">Unchecked · {missing.join(" · ")}</p>
      )}
      {locations.length ? (
        <div className="sbm-links" aria-label="Matching locations" role="group">
          {locations.map(({ asset, slots: count, handoffSlots: reserved }) => {
            const parent =
              asset.kind === "rack" ? parentOf(site, asset) : undefined;
            const name = parent ? parent.name + " / " + asset.name : asset.name;
            const summary = [
              count ? slotCount(count) : "",
              reserved ? reserved + " for transfer" : "",
            ]
              .filter(Boolean)
              .join(" · ");
            return onLocate ? (
              <button
                type="button"
                key={asset.id}
                disabled={dirty}
                onClick={() => onLocate(asset.id)}
                aria-label={"Show " + name + " on map"}
              >
                {name}
                <span>{summary}</span>
                <ArrowUpRight size={14} />
              </button>
            ) : (
              <div key={asset.id}>
                {name}
                <span>{summary}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <p>No matching locations on the map.</p>
      )}
      <StorageHelp label={related + " with the same requirements"}>
        Compared by properties and temperature limits. When both limits are
        blank, storage notes must match. Packaging and reservations can still
        affect which locations each material can use.
      </StorageHelp>
      {peers.length > 0 && (
        <div
          className="sbm-links"
          aria-label="Materials with the same requirements"
          role="group"
        >
          {peers.map((peer) =>
            onPeer ? (
              <button
                type="button"
                key={peer.id}
                disabled={dirty}
                onClick={() => onPeer(peer)}
              >
                {peer.name}
                <span>{carrierName(peer)}</span>
                <ArrowUpRight size={14} />
              </button>
            ) : (
              <div key={peer.id}>{peer.name}</div>
            ),
          )}
        </div>
      )}
      {dirty &&
        ((onLocate && locations.length > 0) ||
          (onPeer && peers.length > 0)) && (
          <p>Save your changes before opening another item.</p>
        )}
    </MaterialGroup>
  );
}

const dimensions = [
  ["widthMm", "Width (mm)"],
  ["depthMm", "Depth (mm)"],
  ["heightMm", "Height (mm)"],
] as const;

export function MaterialStorage({
  draft,
  update,
  initial,
  ...props
}: {
  draft: Draft;
  update: (next: Draft) => void;
  initial: Material;
} & Parameters<typeof MatchList>[0]) {
  const { material } = props;
  const { kind, count, hazards } = draft;
  const total = material.quantity * Number(count);
  const amount =
    Number.isFinite(total) && total > 0 && Number.isInteger(Number(count))
      ? Number(total.toPrecision(12)).toLocaleString("en-GB", {
          maximumSignificantDigits: 12,
        }) +
        " " +
        material.unit +
        " per slot"
      : "Check slot quantities";
  const pallet = kind === "euro-pallet";
  const patch = (change: Partial<Draft>) => update({ ...draft, ...change });
  const propertyCount = material.hazards.length;
  const options = [...new Set([...hazardOptions, ...initial.hazards])];
  const temperature = [
    material.minTemperatureC,
    material.maxTemperatureC,
  ].every((v) => v === undefined || Number.isFinite(v))
    ? temperatureRange(material)
    : "Check limits";
  return (
    <>
      <MaterialGroup
        icon={Package}
        label="Carrier & load"
        detail={
          kind ? carrierName(material) + " · " + amount : "Add dimensions"
        }
      >
        <div className="sbm-slot">
          <label>
            Load carrier
            <select
              value={kind}
              onChange={(e) => {
                const next = e.target.value as Draft["kind"];
                const euro = next === "euro-pallet";
                patch({
                  kind: next,
                  count:
                    next === "ibc" ||
                    (euro && ![1, 2, 3, 4].includes(Number(count)))
                      ? "1"
                      : count,
                  widthMm: euro ? "1200" : "",
                  depthMm: euro ? "800" : "",
                  heightMm: "",
                  grossKg: "",
                });
              }}
            >
              <option value="">Not specified</option>
              {Object.entries(carrierTypes).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {pallet ? "Drums per pallet" : "Containers per slot"}
            {pallet ? (
              <select
                value={count}
                onChange={(e) => patch({ count: e.target.value })}
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={1_000_000}
                step={1}
                required
                readOnly={kind === "ibc"}
                value={count}
                onChange={(e) => patch({ count: e.target.value })}
              />
            )}
          </label>
        </div>
        {kind && (
          <>
            <StorageHelp label="Loaded dimensions">
              One loaded carrier occupies one slot. Include the pallet,
              packaging and any overhang in its dimensions and gross weight.
            </StorageHelp>
            <div className="sbm-times">
              {dimensions.map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    inputMode="decimal"
                    required
                    value={draft[key]}
                    onChange={(e) => patch({ [key]: e.target.value })}
                  />
                </label>
              ))}
            </div>
          </>
        )}
        <div className="sbm-slot">
          {kind && (
            <label>
              Gross weight (kg)
              <input
                inputMode="decimal"
                required
                value={draft.grossKg}
                onChange={(e) => patch({ grossKg: e.target.value })}
              />
            </label>
          )}
          <output aria-live="polite">{amount}</output>
        </div>
      </MaterialGroup>
      <MaterialGroup
        icon={Thermometer}
        label="Storage requirements"
        detail={
          [
            temperature,
            propertyCount
              ? propertyCount +
                (propertyCount === 1 ? " property" : " properties")
              : "",
          ]
            .filter(Boolean)
            .join(" · ") || "Add limits"
        }
      >
        <StorageHelp label="Temperature range">
          Leave either limit blank for an open range. Storage fit uses these
          limits and the selected properties. Free-text notes do not set a
          temperature.
        </StorageHelp>
        <div className="sbm-slot">
          <label>
            Minimum (°C)
            <input
              value={draft.min}
              placeholder="No minimum"
              onChange={(e) => patch({ min: e.target.value })}
            />
          </label>
          <label>
            Maximum (°C)
            <input
              value={draft.max}
              placeholder="No maximum"
              onChange={(e) => patch({ max: e.target.value })}
            />
          </label>
        </div>
        <fieldset>
          <legend>Material properties</legend>
          <div className="sbm-chips">
            {options.map((h) => (
              <label key={h}>
                <input
                  type="checkbox"
                  checked={hazards.includes(h)}
                  onChange={(e) =>
                    patch({
                      hazards: e.target.checked
                        ? [...hazards, h]
                        : hazards.filter((v) => v !== h),
                    })
                  }
                />
                {h}
              </label>
            ))}
          </div>
          <label>
            Additional hazards
            <input
              value={draft.extra}
              onChange={(e) => patch({ extra: e.target.value })}
              maxLength={250}
              placeholder="Separate entries with semicolons"
            />
          </label>
        </fieldset>
      </MaterialGroup>
      <MatchList {...props} />
    </>
  );
}
