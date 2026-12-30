import { Plus, Trash2 } from "lucide-react";
import {
  carrierChoices,
  copyPack,
  selectCarrier,
  type PackDraft,
} from "./material-pack-draft";
import { carrierPresets, maxPackVariants } from "./material-policy";
import type { Material, Site } from "./model";
import { StorageHelp } from "./storage-help";

const format = (n: number) =>
  n.toLocaleString("en-GB", { maximumSignificantDigits: 12 });

export function PackChooser({
  packs,
  active,
  select,
  update,
  unit,
}: {
  packs: PackDraft[];
  active: number;
  select: (index: number) => void;
  update: (next: PackDraft[]) => void;
  unit: string;
}) {
  return (
    <div className="sbm-pack">
      {packs.length > 1 ? (
        <label>
          Allowed packs
          <select
            value={active}
            onChange={(e) => {
              // Selecting a pack only moves the preview.
              e.stopPropagation();
              select(Number(e.target.value));
            }}
          >
            {packs.map((pack, i) => (
              <option key={i} value={i}>
                {i ? "Pack " + (i + 1) : "Default"} · {pack.container} ·{" "}
                {pack.quantity || "…"} {unit}
                {pack.spoolLengthM && " · " + pack.spoolLengthM + " m"}
                {pack.twoSigmaPct && " · ±" + pack.twoSigmaPct + "%"}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <strong>Pack size</strong>
      )}
      <div className="sbm-pack-actions">
        <button
          type="button"
          disabled={packs.length > maxPackVariants}
          onClick={() => {
            update([...packs, copyPack(packs[active])]);
            select(packs.length);
          }}
        >
          <Plus size={16} /> Add pack
        </button>
        {active > 0 && (
          <>
            <button
              type="button"
              onClick={() => {
                update([
                  packs[active],
                  ...packs.filter((_, i) => i !== active),
                ]);
                select(0);
              }}
            >
              Make default
            </button>
            <button
              type="button"
              className="sbm-delete"
              onClick={() => {
                update(packs.filter((_, i) => i !== active));
                select(0);
              }}
            >
              <Trash2 size={14} /> Remove pack
            </button>
          </>
        )}
      </div>
      {packs.length > 1 && (
        <p>
          Packs share the material unit. Plans and simulations use the default
          pack at its nominal size.
        </p>
      )}
    </div>
  );
}

type PackProps = {
  material: Material;
  pack: PackDraft;
  patchPack: (next: Partial<PackDraft>) => void;
};

export function PackVariation({ material, pack, patchPack }: PackProps) {
  const { unit, quantity, spoolLengthM, massKg, twoSigmaPct } = material;
  const spread = (twoSigmaPct ?? 0) / 100;
  const range = (n: number, u: string) =>
    `${format(n * (1 - spread))}–${format(n * (1 + spread))} ${u}`;
  return (
    <>
      {unit.trim().toLowerCase() !== "m" && (
        <label>
          Length per container (m)
          <input
            name="spoolLengthM"
            inputMode="decimal"
            placeholder="Optional for rolls or spools"
            value={pack.spoolLengthM}
            onChange={(e) => patchPack({ spoolLengthM: e.target.value })}
          />
        </label>
      )}
      <div className="sbm-slot">
        <label>
          Pack variation
          <select
            value={pack.twoSigmaPct === undefined ? "fixed" : "normal"}
            onChange={(e) =>
              patchPack({
                twoSigmaPct: e.target.value === "fixed" ? undefined : "10",
              })
            }
          >
            <option value="fixed">Fixed</option>
            <option value="normal">Normal</option>
          </select>
        </label>
        {pack.twoSigmaPct !== undefined && (
          <label>
            Spread at ±2σ (%)
            <input
              inputMode="decimal"
              required
              value={pack.twoSigmaPct}
              onChange={(e) => patchPack({ twoSigmaPct: e.target.value })}
            />
          </label>
        )}
      </div>
      {spread > 0 && spread < 1 && quantity > 0 && (
        <p className="sbm-note sbm-pack-note">
          About 95% of packs · {range(quantity, unit)}
          {!!spoolLengthM && " · " + range(spoolLengthM, "m")}
          {!!massKg && " · " + range(massKg, "kg")}
        </p>
      )}
      <StorageHelp label="Supplier variation">
        A normal distribution uses the nominal pack size as the mean. A 10%
        spread at two standard deviations gives a standard deviation of 5%. Mass
        and length vary together. The carrier weight stays fixed. The variation
        is saved for future simulations.
      </StorageHelp>
    </>
  );
}

const dimensions = [
  ["widthMm", "Width (mm)"],
  ["depthMm", "Depth (mm)"],
  ["heightMm", "Height (mm)"],
] as const;

export function CarrierFields({
  site,
  material,
  pack,
  patchPack,
}: PackProps & { site: Site }) {
  const { kind, count } = pack;
  const choices = carrierChoices(site);
  const saved = [...choices].find(
    ([, c]) =>
      c.kind === kind &&
      String(c.tareKg) === pack.tareKg &&
      String(c.widthMm) === pack.widthMm &&
      String(c.depthMm) === pack.depthMm,
  );
  const gross = material.carrier?.grossKg;
  const measured = !!material.carrier && material.carrier.tareKg === undefined;
  return (
    <>
      <div className="sbm-slot">
        <label>
          Load carrier
          <select
            value={saved?.[0] ?? kind}
            onChange={(e) => {
              const saved = choices.get(e.target.value);
              const next = saved?.kind ?? (e.target.value as PackDraft["kind"]);
              patchPack(selectCarrier(next, count, saved));
            }}
          >
            <option value="">Not specified</option>
            {Object.entries(carrierPresets).map(([id, value]) => (
              <option key={id} value={id}>
                {value.name}
              </option>
            ))}
            {choices.size > 0 && (
              <optgroup label="Saved loads">
                {[...choices.keys()].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <label>
          {kind === "euro-pallet"
            ? "Containers per pallet"
            : "Containers per slot"}
          {kind === "euro-pallet" ? (
            <select
              value={count}
              onChange={(e) => patchPack({ count: e.target.value })}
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
              onChange={(e) => patchPack({ count: e.target.value })}
            />
          )}
        </label>
      </div>
      {kind && (
        <>
          <StorageHelp label="Loaded dimensions">
            One loaded carrier occupies one slot. Include any overhang and enter
            the height of the full stack. Preset footprints and empty weights
            are editable estimates. Check them against the actual carrier.
          </StorageHelp>
          <div className="sbm-times">
            {dimensions.map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  inputMode="decimal"
                  required
                  value={pack[key]}
                  onChange={(e) => patchPack({ [key]: e.target.value })}
                />
              </label>
            ))}
          </div>
        </>
      )}
      {(kind || material.unit.trim().toLowerCase() !== "kg") && (
        <div className="sbm-slot">
          {kind && (
            <label>
              Carrier weight (kg)
              <input
                inputMode="decimal"
                required={!measured}
                value={pack.tareKg}
                onChange={(e) =>
                  patchPack({ tareKg: e.target.value, inferred: undefined })
                }
              />
            </label>
          )}
          {material.unit.trim().toLowerCase() !== "kg" && (
            <label>
              Mass per container (kg)
              <input
                inputMode="decimal"
                required={!!kind && !measured}
                placeholder={kind ? "Net mass" : "Optional"}
                value={pack.massKg}
                onChange={(e) => patchPack({ massKg: e.target.value })}
              />
            </label>
          )}
        </div>
      )}
      {pack.inferred !== undefined && (
        <p>
          Carrier weight estimated from the saved gross weight less the
          contents. Check the empty weight before saving.
        </p>
      )}
      {measured && (
        <p>
          The existing gross weight is kept until you enter both the net mass
          and carrier weight or change the load.
        </p>
      )}
      {kind && (
        <output
          aria-label="Gross weight (kg)"
          className="sbm-note sbm-pack-note"
        >
          {gross !== undefined && Number.isFinite(gross) && gross > 0
            ? `${format(gross)} kg gross${measured ? " · measured" : ""}`
            : "Enter the carrier weight and contents to calculate gross weight."}
        </output>
      )}
    </>
  );
}
