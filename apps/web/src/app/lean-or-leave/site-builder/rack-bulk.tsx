import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Field } from "./fields";
import type { Asset, Site, StorageRole } from "./model";
import { roles } from "./rack-picker";
import {
  applyRackEdit,
  describeScope,
  assignedMaterials,
  type RackEdit,
  type RackSelection,
} from "./rack-selection";
import { RackReservations } from "./rack-reservations";
import { StorageHelp } from "./storage-help";
import {
  carrierFits,
  conditionsFit,
  storageProfile,
  hazardOptions,
  storageConditions,
  scopeAllowed,
} from "./storage-layout";
import { usageAt, sameScope } from "./storage-uses";

export function RackBulk({
  site,
  asset: a,
  selection,
  edit,
}: {
  site: Site;
  asset: Asset;
  selection: RackSelection;
  edit: (patch: Partial<Asset>) => void;
}) {
  const [error, warn] = useState("");
  const uses = selection.map((s) => usageAt(a, s));
  const conditions = selection.map((s) => storageConditions(site, a, s));
  const { place, role } = uses[0];
  const mixed = {
    machine: uses.some((u) => u.place.machineId !== place.machineId),
    materials: uses.some(
      (u) =>
        JSON.stringify(assignedMaterials(u.place)) !==
        JSON.stringify(assignedMaterials(place)),
    ),
    role: uses.some((u) => u.role !== role),
    kanban: uses.some((u) => u.role === "kanban"),
  };
  const { box } = storageProfile(site, a);
  const conflicts = selection.filter((scope, i) =>
    assignedMaterials(uses[i].place).some((id) => {
      const m = site.materials?.find((m) => m.id === id);
      return (
        !m ||
        !scopeAllowed(site, a, scope, m) ||
        !carrierFits(box, m) ||
        !conditionsFit(conditions[i], m)
      );
    }),
  );
  const common = {
    ...place,
    ...(mixed.machine && { machineId: undefined }),
    ...(mixed.materials && {
      materialId: undefined,
      materialIds: undefined,
      material: "",
    }),
  };
  function apply(patch: RackEdit) {
    try {
      const next = applyRackEdit(site, a, selection, patch);
      warn("");
      edit(next);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Check selected slots.");
    }
  }
  return (
    <>
      <div className="sbi-field">
        <StorageHelp label="Usage">
          Each change applies only to this field. Select a single Kanban
          location to configure its replenishment.
        </StorageHelp>
        <select
          aria-label="Usage"
          data-intake-field="usage"
          value={mixed.role ? "" : role}
          onChange={(e) => apply({ role: e.target.value as StorageRole })}
        >
          {mixed.role && (
            <option value="" disabled>
              Mixed usage
            </option>
          )}
          {Object.entries(roles).map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {error && <p role="alert">{error}</p>}
      {uses.some((u, i) => sameScope(u, selection[i])) && (
        <button
          type="button"
          className="sbi-add"
          onClick={() => apply({ inheritUsage: true })}
        >
          <RotateCcw size={14} /> Inherit usage
        </button>
      )}
      <RackReservations
        site={site}
        asset={a}
        scope={selection[0]}
        place={common}
        mixed={mixed}
        set={(patch) =>
          apply(
            "machineId" in patch
              ? { machineId: patch.machineId ?? null }
              : {
                  materialIds:
                    patch.materialIds ??
                    (patch.materialId ? [patch.materialId] : []),
                },
          )
        }
      />
      {conflicts.length > 0 && (
        <div role="alert">
          <StorageHelp
            label={
              conflicts.length +
              (conflicts.length === 1
                ? " incompatible slot"
                : " incompatible slots")
            }
          >
            Check carrier dimensions, temperature, permissions and reservations
            for {conflicts.map(describeScope).join(", ")}.
          </StorageHelp>
        </div>
      )}
      <strong className="srk-divider">Storage conditions</strong>
      <Field
        label="Temperature"
        value={conditions[0].temperatureC}
        mixed={conditions.some(
          (c) => c.temperatureC !== conditions[0].temperatureC,
        )}
        min={-273.15}
        max={1000}
        unit="°C"
        save={(temperatureC) => apply({ temperatureC })}
      />
      <fieldset className="srk-permissions">
        <legend>Allowed material properties</legend>
        {hazardOptions.map((name) => {
          const allowed = conditions.filter((c) =>
            c.allowed.includes(name),
          ).length;
          return (
            <label key={name}>
              <input
                type="checkbox"
                checked={allowed === selection.length}
                ref={(node) => {
                  if (node)
                    node.indeterminate =
                      allowed > 0 && allowed < selection.length;
                }}
                onChange={(e) =>
                  apply({ property: { name, allowed: e.target.checked } })
                }
              />
              {name}
            </label>
          );
        })}
      </fieldset>
      {selection.some((x) =>
        a.storage?.overrides?.some((o) => sameScope(x, o)),
      ) && (
        <button
          type="button"
          className="sbi-add"
          onClick={() => apply({ temperatureC: null, allowed: null })}
        >
          <RotateCcw size={14} />
          Restore inheritance
        </button>
      )}
    </>
  );
}
