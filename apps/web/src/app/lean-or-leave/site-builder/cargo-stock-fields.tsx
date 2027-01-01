import {
  cargoDestinations,
  deliveryPoints,
  cargoSources,
  inspectionOutcomes,
  isCargoAction,
  isPreparation,
  preparationSupply,
} from "./cargo-stock";
import { returnDestinations, usesManifest } from "./cargo-options";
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

const preparation = [
  { id: "preheat", name: "Preheat supplied material" },
  { id: "weigh", name: "Weigh recipe quantity" },
  { id: "return", name: "Return remaining material" },
];

const supply = { id: "supply", name: "Supply production demand" };

export function DemandInput({
  value,
  unit,
  inherit,
  save,
  label,
}: {
  value?: number;
  unit?: string;
  inherit?: number;
  save: (value?: number) => void;
  label?: string;
}) {
  const linked = inherit !== undefined;
  return (
    <label>
      {label ?? "Minimum quantity" + (unit ? " (" + unit + ")" : "")}
      <input
        type="number"
        step="any"
        min={0}
        max={1_000_000_000}
        key={JSON.stringify([value, inherit, unit])}
        required={!linked}
        defaultValue={value ?? ""}
        placeholder={linked ? "Default · " + inherit : undefined}
        onKeyDown={(e) => {
          if (e.key === "Escape" || e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            if (e.key === "Escape") {
              e.currentTarget.value = String(value ?? "");
            }
            e.currentTarget.blur();
          }
        }}
        onInput={(e) => e.currentTarget.setCustomValidity("")}
        onBlur={(e) => {
          const input = e.currentTarget;
          if (input.value !== "" && input.valueAsNumber <= 0)
            input.setCustomValidity("Enter a quantity above zero.");
          if (!input.validity.valid) {
            input.reportValidity();
            input.value = String(value ?? "");
            input.setCustomValidity("");
            return;
          }
          const next = input.value === "" ? undefined : input.valueAsNumber;
          if (next !== value) save(next);
        }}
      />
    </label>
  );
}

export function demandMaterials(site: Site, model: ProcessGraph) {
  const ids = new Set(
    model.blocks.flatMap((b) => b.cargo?.map((u) => u.materialId) ?? []),
  );
  return site.materials?.filter((m) => ids.has(m.id)) ?? [];
}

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
  const available = demandMaterials(site, model);
  const canSupply = !!available.length && !block.holdUntil;
  if (!action && !sources.length && !canSupply) return null;
  const material = available.find((m) => m.id === block.materialId);
  const supplying = action === "supply";
  const preparing = isPreparation(action);
  const request = preparing ? preparationSupply(model, block) : undefined;
  const ingredient =
    request && available.find((m) => m.id === request.materialId);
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
    const target = next === "supply" ? (material ?? available[0]) : undefined;
    const input =
      next === "preheat"
        ? preparationSupply(model, { ...block, cargoAction: next })
        : undefined;
    const warm = available.find((m) => m.id === input?.materialId)?.warm;
    const minutes = warm && warm > 0 ? Math.ceil(warm * 60) : undefined;
    change({
      cargoAction: next,
      demandQuantity: target?.quantity,
      carriersPerTrip:
        !next || next === "inspect" || isPreparation(next)
          ? undefined
          : next === "supply"
            ? (block.carriersPerTrip ?? 1)
            : block.carriersPerTrip,
      cargoSource: usesManifest(next) ? (source ?? sources[0])?.id : undefined,
      to: undefined,
      materialId: target?.id,
      outcomes: next === "inspect" ? inspectionOutcomes() : undefined,
      outcomeSource: undefined,
      ...(next && (minutes || !block.minutes) && { minutes: minutes ?? 1 }),
      ...(next &&
        block.maxMinutes !== undefined &&
        block.maxMinutes < (minutes ?? 1) && { maxMinutes: minutes ?? 1 }),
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
          options={[
            ...(sources.length || usesManifest(action) ? actions : []),
            ...(canSupply || supplying ? [supply] : []),
            ...(available.length || preparing ? preparation : []),
          ]}
          save={choose}
        />
      )}
      {usesManifest(action) && (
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
      {usesManifest(action) && !source && (
        <p>Connect an earlier manifest to this step.</p>
      )}
      {supplying && (
        <>
          <Choice
            label="Demand material"
            value={block.materialId}
            options={available}
            empty={block.materialId ? undefined : "Choose a material"}
            save={(materialId) => change({ materialId })}
          />
          {material ? (
            <DemandInput
              unit={material.unit}
              value={block.demandQuantity}
              save={(demandQuantity) => change({ demandQuantity })}
            />
          ) : (
            <p>Choose a material listed on a manifest in this process.</p>
          )}
          <Choice
            label="Delivery point"
            value={block.to}
            empty="Direct delivery"
            options={deliveryPoints(site, model, block).map((r) => ({
              id: r.id,
              name:
                r.name +
                " · " +
                r.capacity +
                (r.capacity === 1 ? " slot" : " slots"),
            }))}
            save={(to) => change({ to: to || undefined })}
          />
          {block.to && (
            <p>
              Reserve released stock for this request. Each carrier needs a slot
              from dispatch until the next material step starts. Allow room for
              the entire order.
            </p>
          )}
          <p>
            Draw whole, released carriers from storage across all deliveries in
            this run. Production can start once the minimum arrives. The final
            trip can bring a surplus.
          </p>
        </>
      )}
      {preparing && (
        <>
          {request && ingredient ? (
            <p>
              <strong>
                {ingredient.name} · {request.demandQuantity} {ingredient.unit}
              </strong>
              <br />
              From {names.get(request.id) ?? request.name}
            </p>
          ) : (
            <p>
              {action === "return"
                ? "Connect a direct material input from weighing."
                : action === "weigh"
                  ? "Connect a direct material input from supply or preheating."
                  : "Connect a direct material input from supply."}
            </p>
          )}
          {block.materialId && (
            <Choice
              label="Required material"
              options={ingredient ? [ingredient] : []}
              value={block.materialId}
              empty="Use the linked demand"
              save={(id) => change({ materialId: id || undefined })}
            />
          )}
          {action === "preheat" && (
            <p>
              Reserve an oven under Reserve resource. Set the duration in
              minutes.
              {ingredient &&
                ingredient.warm > 0 &&
                " Material setting · " +
                  Math.ceil(ingredient.warm * 60) +
                  " min."}
            </p>
          )}
          {action === "weigh" && (
            <p>
              The linked demand sets the exact quantity. Connect a return step
              to put leftover material back into storage.
            </p>
          )}
        </>
      )}
      {(action === "store" || action === "return") && (
        <>
          <Choice
            label={
              action === "return" ? "Return destination" : "Storage destination"
            }
            value={block.to}
            empty="Choose storage"
            options={(action === "return"
              ? returnDestinations(site, model, block)
              : cargoDestinations(site, model, units)
            )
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
            {action === "return"
              ? "Each remaining carrier needs one free slot. The material becomes available again when the return finishes."
              : "Each carrier takes one slot. Use a storage area on the map or add a destination under Local resources. Quality checks can run in parallel."}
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
