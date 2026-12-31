"use client";
import { useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import type { Material, MaterialPack, Site } from "./model";
import { cargoIssue, type CargoUnit } from "./process-cargo";
import "./cargo-editor.css";

type Props = {
  site: Site;
  value?: CargoUnit[];
  onChange: (units: CargoUnit[] | undefined) => void;
  required?: boolean;
};

function packs(material: Material) {
  return [material, ...(material.packVariants ?? [])].filter(
    (pack) => pack.container.trim() && pack.quantity > 0,
  );
}

// A local edit is one transaction. Retain the previous manifest if the user
// cancels or changes the selected step before accepting a complete unit.
function UnitFields({
  site,
  units,
  index,
  save,
  cancel,
}: {
  site: Site;
  units: CargoUnit[];
  index: number;
  save: (rows: CargoUnit[]) => void;
  cancel: () => void;
}) {
  const hints = useId();
  const current = units[index];
  const quantity = useRef<HTMLInputElement>(null);
  const materials = (site.materials ?? []).filter((m) => packs(m).length);
  const [id, setId] = useState(current?.id ?? "");
  const [lot, setLot] = useState(current?.lot ?? "");
  const [carrier, setCarrier] = useState(current?.carrierId ?? "");
  const [actual, setActual] = useState(current?.actual?.toString() ?? "");
  const [damaged, setDamaged] = useState(!!current?.damaged);
  const [selected, select] = useState<
    | Pick<CargoUnit, "materialId" | "container" | "unit" | "expected">
    | undefined
  >(current);
  const material = materials.find((m) => m.id === selected?.materialId);
  const choices = material ? packs(material) : [];
  const pack = choices.find(
    (p) =>
      p.container === selected?.container &&
      p.quantity === selected.expected &&
      material?.unit === selected.unit,
  );
  const [error, warn] = useState("");
  const distinct = (key: "carrierId" | "lot") => [
    ...new Set(
      units.filter((u) => u.materialId === material?.id).map((u) => u[key]),
    ),
  ];

  function choose(m: Material, p: MaterialPack) {
    select({
      materialId: m.id,
      unit: m.unit,
      container: p.container,
      expected: p.quantity,
    });
    setActual("");
  }
  function apply() {
    if (!id.trim() || !lot.trim() || !carrier.trim())
      return warn("Enter the unit ID, lot and carrier ID.");
    if (!material || !pack)
      return warn("Select a material and a matching container.");
    if (!quantity.current?.validity.valid)
      return warn("Enter a non-negative quantity up to 1,000,000,000,000.");
    const next = [...units];
    next[index] = {
      id: id.trim(),
      lot: lot.trim(),
      carrierId: carrier.trim(),
      materialId: material.id,
      unit: material.unit,
      container: pack.container,
      expected: pack.quantity,
      ...(actual && { actual: Number(actual) }),
      ...(damaged && { damaged: true }),
    };
    const issue = cargoIssue(site, next);
    if (issue) return warn(issue);
    save(next);
  }
  return (
    <div
      className="cargo-form"
      role="group"
      aria-label="Cargo unit"
      onChange={() => warn("")}
    >
      <strong>{current ? "Edit unit" : "New unit"}</strong>
      <label>
        Unit ID
        <input
          value={id}
          onChange={(e) => setId(e.target.value)}
          maxLength={80}
          required
        />
      </label>
      <label>
        Material
        <select
          value={material?.id ?? ""}
          onChange={(e) => {
            const m = materials.find((x) => x.id === e.target.value)!;
            choose(m, packs(m)[0]);
          }}
        >
          <option value="" disabled>
            Choose material…
          </option>
          {materials.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Container
        <select
          value={pack ? choices.indexOf(pack) : ""}
          disabled={!material}
          onChange={(e) => choose(material!, choices[Number(e.target.value)])}
        >
          <option value="" disabled>
            Choose container…
          </option>
          {choices.map((p, i) => (
            <option key={i} value={i}>
              {p.container} · {p.quantity} {material?.unit}
            </option>
          ))}
        </select>
      </label>
      <div className="cargo-ids">
        <label>
          Lot
          <input
            value={lot}
            onChange={(e) => setLot(e.target.value)}
            list={hints + "-lot"}
            maxLength={80}
            required
          />
          <datalist id={hints + "-lot"}>
            {distinct("lot").map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </label>
        <label>
          Carrier ID
          <input
            value={carrier}
            onChange={(e) => setCarrier(e.target.value)}
            list={hints + "-carrier"}
            maxLength={80}
            required
          />
          <datalist id={hints + "-carrier"}>
            {distinct("carrierId").map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </label>
      </div>
      <p>Units on one pallet share a carrier ID.</p>
      {pack && (
        <>
          <label>
            Actual quantity ({material?.unit})
            <input
              type="number"
              ref={quantity}
              value={actual}
              min={0}
              max={1e12}
              step="any"
              placeholder={String(pack.quantity)}
              onChange={(e) => setActual(e.target.value)}
            />
          </label>
          <p>
            Leave blank for the expected {pack.quantity} {material?.unit}. Enter
            0 for a missing unit.
          </p>
        </>
      )}
      <label className="cargo-damage">
        <input
          type="checkbox"
          checked={damaged}
          onChange={(e) => setDamaged(e.target.checked)}
        />
        Damaged
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="cargo-actions">
        <button type="button" className="ve-button" onClick={cancel}>
          Cancel edit
        </button>
        <button type="button" className="ve-button ve-primary" onClick={apply}>
          Save unit
        </button>
      </div>
    </div>
  );
}

export function CargoEditor({ site, value = [], onChange, required }: Props) {
  const [draft, setDraft] = useState<{ index: number; source: string }>();
  // An undo or a reset to a shared manifest must not save a stale draft
  // over a different unit at the same position.
  const source = JSON.stringify(value);
  const editing = draft?.source === source ? draft.index : undefined;
  function edit(index?: number) {
    setDraft(index === undefined ? undefined : { index, source });
  }
  const materials = new Map(site.materials?.map((m) => [m.id, m]));
  const canAdd = site.materials?.some((m) => packs(m).length);
  const issue = value.length ? cargoIssue(site, value) : undefined;
  function move(i: number, j: number) {
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }
  return (
    <details className="cargo-editor">
      <summary>
        Cargo manifest · {value.length} {value.length === 1 ? "unit" : "units"}
      </summary>
      <div className="cargo-body">
        <p>
          Units are checked in order during this activity. Its duration covers
          the entire manifest and must be at least one minute.
        </p>
        {!canAdd && (
          <p>
            Add a material with a container and quantity in Materials first.
          </p>
        )}
        {issue && <p role="alert">{issue}</p>}
        {editing !== undefined ? (
          <UnitFields
            site={site}
            units={value}
            index={editing}
            cancel={() => edit(undefined)}
            save={(next) => {
              onChange(next);
              edit(undefined);
            }}
          />
        ) : (
          <>
            <ol aria-label="Cargo manifest">
              {value.map((row, i) => (
                <li key={row.id}>
                  <strong>
                    {i + 1} · {row.id} ·{" "}
                    {materials.get(row.materialId)?.name ?? "Missing material"}
                  </strong>
                  <span>
                    Lot {row.lot} · {row.container} · {row.carrierId}
                  </span>
                  <span
                    data-issue={
                      row.damaged ||
                      (row.actual ?? row.expected) !== row.expected
                    }
                  >
                    {row.actual ?? row.expected} / {row.expected} {row.unit}
                    {row.actual === 0
                      ? " · Missing"
                      : row.actual !== undefined &&
                        row.actual !== row.expected &&
                        " · Quantity variance"}
                    {row.damaged && " · Damaged"}
                  </span>
                  <div className="cargo-actions">
                    <button
                      type="button"
                      className="ve-button"
                      aria-label={"Edit unit · " + row.id}
                      onClick={() => edit(i)}
                    >
                      <Pencil size={14} />
                      Edit
                    </button>
                    {value.length > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={!i}
                          aria-label={"Move unit up · " + row.id}
                          onClick={() => move(i, i - 1)}
                        >
                          <ArrowUp size={16} />
                        </button>
                        <button
                          type="button"
                          disabled={i === value.length - 1}
                          aria-label={"Move unit down · " + row.id}
                          onClick={() => move(i, i + 1)}
                        >
                          <ArrowDown size={16} />
                        </button>
                      </>
                    )}
                    {(!required || value.length > 1) && (
                      <button
                        type="button"
                        className="ve-danger"
                        aria-label={"Remove unit · " + row.id}
                        onClick={() =>
                          onChange(
                            value.length === 1
                              ? undefined
                              : value.filter((_, n) => n !== i),
                          )
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="ve-button"
              disabled={!canAdd || value.length >= 64}
              onClick={() => edit(value.length)}
            >
              <Plus size={16} />
              {value.length >= 64 ? "64 units · Limit reached" : "Add unit"}
            </button>
          </>
        )}
      </div>
    </details>
  );
}
