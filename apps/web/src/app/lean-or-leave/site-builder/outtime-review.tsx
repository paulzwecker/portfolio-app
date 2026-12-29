import {
  PanelTopOpen,
  PanelTopClose,
  ChevronRight,
  TimerOff,
} from "lucide-react";
import { useMemo, useRef, useState, useEffect } from "react";
import { qty } from "./packaging";
import { tapeOutput } from "./week-isolation";
import { clock, duration } from "./batch-engine";
import {
  expiryRecord,
  lotBalance,
  outtimeReview,
  stages,
  type OuttimeStage,
} from "./outtime";
import type { WeekEvent, WeekLot } from "./week-model";
import "./outtime-review.css";

export function LotBalance({ lots }: { lots: WeekLot[] }) {
  const { complete, partial, expired, open, blocked } = lotBalance(lots);
  const parts = [
    partial && partial + " partial",
    open && open + " open",
    blocked && blocked + " held",
    expired && expired + " expired",
  ].filter(Boolean);
  return (
    <div>
      <span>Completed lots</span>
      <strong>
        {complete} / {lots.length}
      </strong>
      <small>
        {!lots.length
          ? "No lots"
          : parts.length
            ? parts.join(" · ")
            : "All lots complete"}
      </small>
    </div>
  );
}

// Keep the user's view above the planning worker. Its report unmounts
// while recalculating and while the selected expiry is open in Dispatch.
export function useOuttimeView() {
  const [shown, show] = useState(false);
  const [stage, choose] = useState<OuttimeStage>();
  const [selected, select] = useState<{ lot: string; item: string }>();
  return { shown, show, stage, choose, selected, select };
}

export function OuttimeReview({
  lots,
  activity,
  view: { shown, show, stage, choose, select },
  restore,
  inspect,
}: {
  lots: WeekLot[];
  activity: Map<string, WeekEvent[]>;
  view: ReturnType<typeof useOuttimeView>;
  restore?: string;
  inspect: (lot: WeekLot, event: WeekEvent, at: number) => void;
}) {
  const { rows, counts } = useMemo(
    () => outtimeReview(lots, activity),
    [lots, activity],
  );
  const previous = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (restore) previous.current?.focus();
  }, [restore]);
  if (!rows.length) return null;
  const isolated = rows.some((row) => !!row.loss);
  const affected = new Set(rows.map((row) => row.lot.id)).size;
  const active = stage && counts[stage] ? stage : undefined;
  const filtered = active ? rows.filter((r) => r.stage === active) : rows;
  return (
    <section className="ft-expiry" aria-label="Outtime review">
      <button
        className="ft-expiry-toggle"
        aria-expanded={shown}
        onClick={() => show(!shown)}
      >
        <TimerOff size={17} />
        <span>
          Outtime ·{" "}
          {isolated
            ? rows.length +
              (rows.length === 1 ? " expiry" : " expiries") +
              " · " +
              affected +
              (affected === 1 ? " lot" : " lots")
            : rows.length +
              (rows.length === 1 ? " expired lot" : " expired lots")}
        </span>
        {shown ? <PanelTopClose size={16} /> : <PanelTopOpen size={16} />}
      </button>
      {shown && (
        <>
          <p>
            {isolated
              ? "Lot totals include all stages. Isolated rolls and film pairs exclude planned area, including work yet to start. Actual scrap is unmeasured. Partial handovers count toward delivered area but miss OTIF."
              : "The first item to run out of time stops its entire lot. Each lot appears once."}{" "}
            Exposure can carry over from earlier steps. A wait at expiry may be
            one of several delays.
          </p>
          <div
            role="group"
            aria-label="Filter by expiry stage"
            className="ft-expiry-filters"
          >
            <button aria-pressed={!active} onClick={() => choose(undefined)}>
              All · {rows.length}
            </button>
            {(Object.keys(stages) as OuttimeStage[]).map(
              (k) =>
                counts[k] > 0 && (
                  <button
                    key={k}
                    aria-pressed={active === k}
                    onClick={() => choose(k)}
                  >
                    {stages[k]} · {counts[k]}
                  </button>
                ),
            )}
          </div>
          <div className="ft-expiry-rows" key={active ?? "all"}>
            {Array.from(
              Map.groupBy(filtered, (row) => row.lot),
              ([lot, matches]) => (
                <div key={lot.id} role="group" aria-label={"Lot " + lot.id}>
                  {isolated && (
                    <div className="ft-expiry-lot">
                      <b>{lot.id}</b>
                      {lot.status === "partial" && (
                        <strong>
                          Partial handover · {qty(lot.handedOverArea!)} m²
                        </strong>
                      )}
                      {lot.status === "expired" && <span>Expired lot</span>}
                      {!!lot.rollLosses?.length && (
                        <span>
                          {qty(tapeOutput([lot]).excludedArea)} m² of plan
                          excluded
                        </span>
                      )}
                    </div>
                  )}
                  {matches.map(({ event, stage, id, at, storage, wait }) => {
                    const item = id ?? lot.id;
                    return (
                      <button
                        key={item}
                        ref={restore === item ? previous : undefined}
                        disabled={!event}
                        onClick={() => {
                          if (event) {
                            select({ lot: lot.id, item });
                            inspect(lot, event, event.start);
                          }
                        }}
                      >
                        <span>
                          <b>{item}</b> · {stages[stage]}
                          <small>
                            {storage}
                            {wait && " · " + wait.label}
                          </small>
                        </span>
                        <span>
                          {at !== undefined ? clock(at) : "Time unavailable"}
                          <small>
                            {event ? "Trace expiry" : "No event in this period"}
                          </small>
                        </span>
                        {event && <ChevronRight size={15} />}
                      </button>
                    );
                  })}
                </div>
              ),
            )}
          </div>
        </>
      )}
    </section>
  );
}

export function ExpiryTrace({
  lot,
  events,
  itemId,
}: {
  lot: WeekLot;
  events: WeekEvent[];
  itemId?: string;
}) {
  const row = expiryRecord(lot, events, itemId);
  if (!row) return null;
  const { stage, id, made, release, storage, frozen, exit, warm, wait } = row;
  return (
    <div
      className="ft-expiry-trace"
      role="group"
      aria-label="Exposure at expiry"
    >
      <strong>
        {stages[stage]} · {storage}
        {id && " · " + id}
      </strong>
      {row.loss && (
        <small>
          {stage === "film" ? "Film pair excluded" : "Roll isolated"} ·{" "}
          {row.loss.bundles} {row.loss.bundles === 1 ? "bundle" : "bundles"} ·{" "}
          {qty(row.loss.area)} m² planned
          {lot.status === "partial"
            ? " · Partial handover for lot " +
              lot.id +
              " · " +
              qty(lot.handedOverArea!) +
              " m²"
            : " · Lot " + lot.status}
        </small>
      )}
      {made !== undefined && (
        <small>
          Produced {clock(made)}
          {release !== undefined
            ? " · Released " + clock(release)
            : " · No release recorded"}
        </small>
      )}
      {frozen !== undefined && (
        <small>
          Freezer entry {clock(frozen)}
          {exit !== undefined && " · Retrieved " + clock(exit)}
        </small>
      )}
      {warm !== undefined && (
        <small>Time outside the freezer on this step · {duration(warm)}</small>
      )}
      {wait && (
        <small>
          Wait at expiry · {wait.label} since {clock(wait.start)}
        </small>
      )}
    </div>
  );
}
