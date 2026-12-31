import {
  cargoDestinations,
  cargoSources,
  inspectionOutcomes,
  isCargoAction,
} from "./cargo-stock";
import { endpointNames } from "./group-actions";
import type { Site } from "./model";
import { Choice } from "./process-choice";
import { acceptsCargo } from "./process-cargo";
import type { ProcessBlock, ProcessGraph } from "./process-v7";

const actions = [
  { id: "store", name: "Put away cargo" },
  { id: "inspect", name: "Check quality" },
  { id: "issue", name: "Issue released stock" },
  { id: "remove", name: "Remove blocked stock" },
];

export function CargoStockFields({
  site,
  model,
  block,
  change,
}: {
  site: Site;
  model: ProcessGraph;
  block: ProcessBlock;
  change: (patch: Partial<ProcessBlock>) => void;
}) {
  const action = block.cargoAction;
  if (!action && (block.cargo || !acceptsCargo(block))) return null;
  const sources = cargoSources(model, block);
  if (!action && !sources.length) return null;
  const names = endpointNames(model);
  const source = sources.find((b) => b.id === block.cargoSource);
  const units = source?.cargo ?? [];
  const release = block.outcomes?.find((o) => o.id === "released")?.probability;
  const linked =
    action === "inspect" &&
    model.edges.some(
      (edge) =>
        edge.from === block.id &&
        model.edges.some(
          (out) =>
            out.from === edge.to &&
            (out.when === "released" || out.when === "rejected"),
        ),
    );
  function choose(value: string) {
    const next = isCargoAction(value) ? value : undefined;
    change({
      cargoAction: next,
      carriersPerTrip:
        !next || next === "inspect" ? undefined : block.carriersPerTrip,
      cargoSource: next ? (source ?? sources[0])?.id : undefined,
      to: undefined,
      materialId: undefined,
      outcomes: next === "inspect" ? inspectionOutcomes() : undefined,
      outcomeSource: undefined,
      ...(next && !block.minutes && { minutes: 1 }),
      ...(next && block.maxMinutes === 0 && { maxMinutes: 1 }),
    });
  }
  return (
    <div className="vp-results">
      {linked ? (
        <p>Disconnect the decision paths before changing this quality check.</p>
      ) : (
        <Choice
          label="Stock action"
          value={action}
          empty="None"
          options={actions}
          save={choose}
        />
      )}
      {action && (
        <Choice
          label="Source manifest"
          value={block.cargoSource}
          options={sources.map((b) => ({
            id: b.id,
            name: names.get(b.id) ?? b.name,
          }))}
          empty={block.cargoSource ? undefined : "Choose an earlier manifest"}
          save={(cargoSource) =>
            change({ cargoSource, to: undefined, materialId: undefined })
          }
        />
      )}
      {action && !source && <p>Connect an earlier manifest to this step.</p>}
      {action === "store" && (
        <>
          <Choice
            label="Storage destination"
            value={block.to}
            empty="Choose storage"
            options={cargoDestinations(site, model, units)
              .filter(
                (d) =>
                  d.id !== block.assetId && !block.alternatives?.includes(d.id),
              )
              .map((d) => ({
                id: d.id,
                name:
                  d.name +
                  " · " +
                  d.capacity +
                  (d.capacity === 1 ? " slot" : " slots"),
              }))}
            save={(to) => change({ to: to || undefined })}
          />
          <p>
            Each carrier takes one slot. Use a storage area on the map or add a
            destination under Local resources. Quality checks can run in
            parallel.
          </p>
        </>
      )}
      {action === "inspect" && (
        <>
          <label>
            Release chance (%)
            <input
              type="number"
              key={release}
              defaultValue={release}
              min={0}
              max={100}
              step="any"
              required
              onKeyDown={(e) => {
                if (e.key === "Escape")
                  e.currentTarget.value = String(release ?? "");
                if (e.key === "Enter" || e.key === "Escape")
                  e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const input = e.currentTarget;
                if (!input.validity.valid) input.value = String(release ?? "");
                else if (input.valueAsNumber !== release)
                  change({
                    outcomes: inspectionOutcomes(input.valueAsNumber),
                    outcomeSource: undefined,
                  });
              }}
            />
          </label>
          <p>
            {release !== undefined &&
              "Rejection chance · " +
                Number((100 - release).toPrecision(12)) +
                "%. "}
            Carriers with damage or quantity discrepancies stay blocked even if
            the check passes.
          </p>
        </>
      )}
      {(action === "issue" || action === "remove") && (
        <>
          <Choice
            label="Cargo material"
            options={(site.materials ?? []).filter((m) =>
              units.some((u) => u.materialId === m.id),
            )}
            value={block.materialId}
            empty="All materials in this manifest"
            save={(materialId) =>
              change({ materialId: materialId || undefined })
            }
          />
          <p>
            {action === "issue"
              ? "Only stored, released cargo can leave for production."
              : "Only stored, blocked cargo can be removed."}{" "}
            Slots become free when this step finishes.
          </p>
        </>
      )}
    </div>
  );
}
