import { ChevronDown, ArrowUpRight } from "lucide-react";
import { useMemo, useState } from "react";
import { AssistantMaterialWait } from "./assistant-material-wait";
import { clock, duration } from "./batch-engine";
import { materialWaits, type MaterialWaitReason } from "./material-wait";
import { waitHighlights } from "./material-wait-highlight";
import type { Site } from "./model";
import type { WeekResult } from "./week-model";
import "./material-wait-view.css";

type EditModel = (modelId: string, blockId: string) => void;

function stamp(at: number) {
  return at < 0 ? duration(-at) + " before week start" : clock(at);
}

function Step({
  reason,
  highlighted,
  editModel,
}: {
  reason: MaterialWaitReason;
  highlighted: boolean;
  editModel?: EditModel;
}) {
  const { modelId, blockId, label, owner, stage, start, end } = reason;
  return (
    <li data-highlight={highlighted}>
      <div>
        <strong>{label}</strong>
        <small>
          {[stage, owner !== stage && owner, reason.detail]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </div>
      <div>
        <b>{duration(end - start)}</b>
        {!!reason.overrun && <b> · {duration(reason.overrun)} past target</b>}
        <small>
          {stamp(start)} – {stamp(end)}
        </small>
      </div>
      {editModel && modelId && blockId && (
        <button
          type="button"
          aria-label={"Open step · " + label}
          onClick={() => editModel(modelId, blockId)}
        >
          Open step <ArrowUpRight size={14} />
        </button>
      )}
    </li>
  );
}

export function MaterialWaitView({
  site,
  run,
  editModel,
  expanded,
  lotId,
  materialId,
  shares,
}: {
  site: Site;
  run: WeekResult;
  editModel?: EditModel;
  expanded?: boolean;
  lotId?: string;
  materialId?: string;
  shares?: { operation: string }[];
}) {
  const [index, select] = useState(0);
  const all = useMemo(
    () => (run.issues.length ? [] : materialWaits(site, run)),
    [site, run],
  );
  // Demand follows the operation across reallocations. Include the other
  // inputs of a matching call so we don't blame an earlier release.
  const waits = useMemo(() => {
    const operations = shares && new Set(shares.map((s) => s.operation));
    return all
      .filter(
        (w) =>
          (!lotId || w.lotId === lotId) &&
          (!operations || operations.has(w.operation)) &&
          (!materialId || w.supplies.some((s) => s.materialId === materialId)),
      )
      .sort((a, b) => b.end - b.start - (a.end - a.start));
  }, [all, lotId, materialId, shares]);
  if (run.issues.length) return null;
  const ask = (
    <AssistantMaterialWait
      site={site}
      run={run}
      waits={waits}
      index={index}
      editable={!!editModel}
    />
  );
  if (!waits.length) return ask;
  const page = Math.min(index, waits.length - 1);
  const wait = waits[page];
  const highlights = waitHighlights(wait);
  const stopped = wait.supplies.flatMap((supply) =>
    supply.critical && supply.stopReason ? [supply.stopReason] : [],
  );
  const machine =
    site.assets.find((a) => a.id === wait.machineId)?.name ?? wait.machineId;
  return (
    <section aria-label="Material waits" className="sb-material-waits">
      <details className="sb-receipts" open={expanded}>
        <summary>
          Material waits
          <span>
            {waits.length === 1 ? machine : waits.length + " calls · longest"} ·{" "}
            {duration(waits[0].end - waits[0].start)}
          </span>
          <ChevronDown size={16} />
        </summary>
        <div className="sb-wait-head">
          <div>
            <strong>
              {wait.lotId} · {machine} · {duration(wait.end - wait.start)}
            </strong>
            <small>
              {stamp(wait.start)} – {stamp(wait.end)} ·{" "}
              {wait.status === "released"
                ? "Released"
                : wait.status === "held"
                  ? "On hold"
                  : "Elapsed at cutoff · Still waiting"}
            </small>
          </div>
          {waits.length > 1 && (
            <>
              <button
                type="button"
                disabled={!page}
                onClick={() => select(page - 1)}
              >
                Previous
              </button>
              {page + 1} of {waits.length}
              <button
                type="button"
                disabled={page === waits.length - 1}
                onClick={() => select(page + 1)}
              >
                Next
              </button>
            </>
          )}
          {ask}
        </div>
        {stopped.length > 0 && (
          <p role="status">
            <b>Release stopped</b> · {stopped.join(" · ")}
          </p>
        )}
        {highlights.length > 0 && (
          <p>
            <b>Check first</b> ·{" "}
            {highlights
              .map(
                (step) =>
                  step.label +
                  " (" +
                  (step.overrun
                    ? duration(step.overrun) + " past target"
                    : duration(step.end - step.start)) +
                  ")",
              )
              .join(" · ")}
          </p>
        )}
        {wait.supplies.map((supply) => (
          <div key={supply.inventoryId} className="sb-wait-input">
            <div>
              <strong>
                {site.materials?.find((m) => m.id === supply.materialId)
                  ?.name ?? supply.materialId}
              </strong>{" "}
              · {supply.inventoryId}
              {supply.readyAt !== undefined &&
                " · Released " + stamp(supply.readyAt)}
              {wait.supplies.length > 1 && supply.critical && (
                <b> · Limiting input</b>
              )}
            </div>
            <ol>
              {supply.reasons.map((reason, i) => (
                <Step
                  key={i}
                  reason={reason}
                  highlighted={highlights.includes(reason)}
                  editModel={editModel}
                />
              ))}
            </ol>
          </div>
        ))}
        <p>
          Batch wait for material release. Step times include queues and can
          overlap or start earlier. Machine occupancy is tracked separately.
        </p>
      </details>
    </section>
  );
}
