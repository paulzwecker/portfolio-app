import { useState } from "react";
import { GitFork } from "lucide-react";
import { clock, duration } from "./batch-engine";
import type { Site } from "./model";
import type {
  ProcessBinding,
  WeekEvent,
  WeekLot,
  WeekProcessRun,
} from "./week-model";
import { reachedHold } from "./process-ports";
import { inspectProcess } from "./week-process";
import { DemandLog } from "./demand-log";
import { CycleLog } from "./cycle-log";
import { CargoLog } from "./cargo-log";
import { ReservationLog } from "./reservation-log";
import { stageName } from "./week-process-editor";

type Props = {
  site: Site;
  lot: WeekLot;
  bindings: ProcessBinding[];
  focus?: WeekEvent;
  edit?: (modelId: string, blockId?: string) => void;
  select: (id: string) => void;
};

function status(lot: WeekLot, run: WeekProcessRun) {
  if (run.stage === "delivery" && run.released) return "Delivery completed";
  if (run.released !== undefined) return run.released ? "Released" : "Held";
  return lot.status === "open" ? "In progress" : "Interrupted";
}

function startLabel(run: WeekProcessRun) {
  return run.preparedInAdvance
    ? "Prepared before week start"
    : clock(run.started);
}

// Keep the actual visits separate from planned checks. A hold may prevent later
// stages, and a single film check can have many independent roll histories.
export function WeekProcessRuns({
  site,
  lot,
  bindings,
  focus,
  edit,
  select,
}: Props) {
  const runs = lot.processRuns ?? (lot.process ? [lot.process] : []);
  const [picked, pick] = useState(() =>
    runs.find(
      (r) => r.stage === focus?.processStage && r.itemId === focus?.itemId,
    ),
  );
  const process =
    runs.find(
      (r) => r.stage === picked?.stage && r.itemId === picked?.itemId,
    ) ??
    runs.find((r) => r.released === false) ??
    runs[0];
  // The receiving run may already be finished when the last ingredient
  // becomes available and preparation collects the staged carriers.
  const stockMinute =
    process?.result.stock?.reduce(
      (last, event) => Math.max(last, event.at),
      process.result.duration,
    ) ?? process?.result.duration;
  const current =
    bindings.find((b) => b.stage === process?.stage) ?? bindings[0];
  const pending = bindings.filter(
    (b) => !runs.some((r) => r.stage === b.stage),
  );
  const check = inspectProcess(site, current);
  const hold =
    check.graph &&
    process?.released === false &&
    reachedHold(check.graph, process.result);
  const model = site.workflows?.find((m) => m.id === current.modelId);
  const group = model?.graph.groups.find((g) => g.id === current.groupId);
  const release = check.exits.find((x) => x.id === current.releaseId);
  const block =
    group &&
    (check.graph?.blocks.find((b) => b.groupId === group.id) ??
      check.graph?.blocks.find((b) => b.groupId));
  return (
    <section className="wtrace-box" aria-label="Process run">
      <div className="wtrace-head">
        <h4>
          <GitFork size={16} />
          {stageName[current.stage]}
          {current.deliveryId && " · " + current.deliveryId}
        </h4>
        {runs.length > 1 && (
          <select
            aria-label="Select process run"
            value={process ? runs.indexOf(process) : 0}
            onChange={(e) => pick(runs[Number(e.target.value)])}
          >
            {runs.map((run, i) => (
              <option key={i} value={i}>
                {stageName[run.stage]}
                {run.itemId && " · " + run.itemId} · {status(lot, run)} ·{" "}
                {startLabel(run)}
              </option>
            ))}
          </select>
        )}
      </div>
      <p>
        <b>{model?.name}</b>
        {group && " · " + group.name}
        {hold
          ? " · Held by " + hold.name
          : release &&
            (current.stage === "delivery"
              ? " · Completion via "
              : " · Release via ") + release.name}
      </p>
      {process?.sharedWith ? (
        <button
          className="wtrace-related"
          onClick={() => select(process.sharedWith!)}
        >
          {process.releasedAt !== undefined
            ? "Handover " + clock(process.releasedAt) + " · Shared receipt"
            : "Checked once"}{" "}
          · View {process.sharedWith} →
        </button>
      ) : process ? (
        <>
          <p>
            <b>{status(lot, process)}</b>
            {process.releasedAt !== undefined &&
              " · Handover " + clock(process.releasedAt)}
            {process.itemId && " · " + process.itemId}
            {" · " +
              startLabel(process) +
              " · " +
              duration(process.result.duration) +
              " · " +
              process.result.personMinutes +
              " person-min · Seed " +
              process.seed}
          </p>
          {process.result.ownerMinutes && (
            <p>
              {Object.entries(process.result.ownerMinutes)
                .map(([owner, n]) => owner + " · " + n + " person-min")
                .join(" / ")}
            </p>
          )}
          {model && (
            <>
              <ReservationLog
                site={site}
                graph={model.graph}
                result={process.result}
                minute={process.result.duration}
                format={
                  process.preparedInAdvance
                    ? undefined
                    : (at) => clock(process.started + at)
                }
              />
              <CargoLog
                site={site}
                graph={model.graph}
                result={process.result}
                minute={stockMinute ?? process.result.duration}
                format={
                  process.preparedInAdvance
                    ? undefined
                    : (at) => clock(process.started + at)
                }
              />
              <DemandLog
                site={site}
                graph={model.graph}
                result={process.result}
                minute={stockMinute ?? process.result.duration}
                format={
                  process.preparedInAdvance
                    ? undefined
                    : (at) => clock(process.started + at)
                }
              />
              <CycleLog
                site={site}
                graph={model.graph}
                result={process.result}
                minute={process.result.duration}
                format={
                  process.preparedInAdvance
                    ? undefined
                    : (at) => clock(process.started + at)
                }
              />
            </>
          )}
          {process.result.events.map((event, i) => {
            if (!event.outcome) return null;
            const source = check.graph?.blocks.find(
              (b) => b.id === event.blockId,
            );
            return (
              <p key={i}>
                {!process.preparedInAdvance &&
                  clock(process.started + event.at) + " · "}
                {source?.name} · <b>{event.reason}</b>
              </p>
            );
          })}
        </>
      ) : bindings.length === 1 ? (
        <p>Process has not started yet.</p>
      ) : null}
      {pending.length > 0 && bindings.length > 1 && (
        <p>
          Not started · {pending.map((b) => stageName[b.stage]).join(" · ")}
        </p>
      )}
      {edit && model && (
        <button
          className="wtrace-related"
          onClick={() => edit(model.id, block?.id)}
        >
          Open process →
        </button>
      )}
    </section>
  );
}
