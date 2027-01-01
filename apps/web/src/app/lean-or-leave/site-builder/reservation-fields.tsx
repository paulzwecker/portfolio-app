import { hasStockDestination } from "./cargo-options";
import { AlternativeResources } from "./alternative-resources";
import { endpointNames } from "./group-actions";
import { downstreamSteps, reservableAsset } from "./process-reservations";
import type { ProcessGraph, ProcessBlock } from "./process-v7";
import type { Site } from "./model";

export function reservationOptions(site: Site, model: ProcessGraph) {
  return [...(model.resources ?? []), ...site.assets.filter(reservableAsset)];
}

export function ReservationFields({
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
  const available = reservationOptions(site, model);
  if (
    !available.some((r) => r.id === block.assetId) &&
    !block.holdUntil &&
    !block.alternatives?.length
  )
    return null;
  const privateSteps = new Set(
    model.groups.flatMap((g) => g.shared?.members.map((m) => m.id) ?? []),
  );
  const names = endpointNames(model);
  const resources = new Set([block.assetId, ...(block.alternatives ?? [])]);
  const targets = downstreamSteps(model, block.id).filter(
    (b) =>
      !privateSteps.has(b.id) &&
      ![b.assetId, ...(b.alternatives ?? [])].some(
        (id) => id && resources.has(id),
      ),
  );
  return (
    <>
      {((!block.repeatCount && !block.carriersPerTrip) || block.holdUntil) && (
        <>
          <label>
            Release resource after
            <select
              aria-label="Release resource after"
              value={block.holdUntil ?? ""}
              onChange={(e) =>
                change({ holdUntil: e.target.value || undefined })
              }
            >
              <option value="">This step</option>
              {block.holdUntil &&
                !targets.some((b) => b.id === block.holdUntil) && (
                  <option value={block.holdUntil} disabled>
                    Unavailable · {names.get(block.holdUntil) ?? "Missing step"}
                  </option>
                )}
              {targets.map((b) => (
                <option key={b.id} value={b.id}>
                  {names.get(b.id)}
                </option>
              ))}
            </select>
          </label>
          <p>
            {block.holdUntil
              ? "The resource stays reserved until the selected step finishes. People are released at the end of each step."
              : targets.length
                ? "Choose a later step to keep the resource across tasks and waits."
                : "Connect a later step to keep this resource after the activity."}
          </p>
        </>
      )}
      <AlternativeResources
        options={available.filter(
          (a) => !hasStockDestination(block.cargoAction) || a.id !== block.to,
        )}
        preferred={block.assetId}
        value={block.alternatives ?? []}
        save={(ids) => change({ alternatives: ids.length ? ids : undefined })}
      />
    </>
  );
}
