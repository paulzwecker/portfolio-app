import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Snowflake,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { clock, duration } from "./batch-engine";
import { stockHistory } from "./buffer-history";
import type { Site } from "./model";
import { deliveryEvidence, statusOf } from "./week-review";
import {
  WEEK,
  type WeekLot,
  type WeekOptions,
  type WeekPlan,
  type WeekResult,
  type WeekEvent,
} from "./week-model";
import { OuttimeReview, type useOuttimeView } from "./outtime-review";
import "./result-links.css";

type Props = {
  restoredLot?: string;
  outtime: ReturnType<typeof useOuttimeView>;
  run: WeekResult;
  site: Site;
  plans: WeekPlan[];
  options: WeekOptions;
  week: number;
  stock: () => void;
  review: () => void;
  inspect: (lot: WeekLot, event: WeekEvent | undefined, at: number) => void;
};

// Match the order calendar and the existing review. A multi-lot order
// contributes one row, linked to the load that explains its status.
export function ordersToCheck(plans: WeekPlan[], run: WeekResult) {
  const groups = new Map<string, WeekLot[]>();
  for (const lot of run.lots) {
    const group = groups.get(lot.orderId) ?? [];
    group.push(lot);
    groups.set(lot.orderId, group);
  }
  return plans
    .flatMap((plan, w) =>
      plan.orders.flatMap((order) => {
        const id = plans.length > 1 ? "W" + (w + 1) + "-" + order.id : order.id;
        const due = w * WEEK + order.due;
        const lots = groups.get(id) ?? [];
        const status = statusOf({ ...order, due }, lots);
        if (status === "On time") return [];
        const lot =
          lots.find((l) => l.status === "blocked") ??
          lots.find((l) => l.status === "expired") ??
          lots.find((l) => l.status === "partial") ??
          lots.find((l) => l.status === "open") ??
          lots.toSorted((a, b) => (b.end ?? 0) - (a.end ?? 0))[0];
        return [{ id, due, status, lot }];
      }),
    )
    .sort((a, b) => a.due - b.due || a.id.localeCompare(b.id));
}

// Maxima follow the production day, starting at 06:00. A short stay
// must remain visible even if the freezer is empty at both day boundaries.
export function dailyPeaks(history: {
  spans: { start: number; end: number; segments: { level: number }[] }[];
}) {
  return Array.from({ length: 7 }, (_, i) => {
    let peak = 0;
    for (const s of history.spans)
      if (s.start < (i + 1) * 1440 && s.end > i * 1440)
        peak = Math.max(peak, s.segments.at(-1)?.level ?? 0);
    return peak;
  });
}

export function ResultLinks({
  outtime,
  restoredLot: origin,
  run,
  site,
  options,
  week,
  stock,
  review,
  plans,
  inspect,
}: Props) {
  const restoredExpiry =
    origin && origin === outtime.selected?.lot
      ? outtime.selected.item
      : undefined;
  const restoredLot = restoredExpiry ? undefined : origin;
  const freezer = site.assets.find((a) => a.kind === "freezer");
  const history = useMemo(
    () => freezer && stockHistory(run, freezer.id, week),
    [run, freezer, week],
  );
  const capacity = freezer && (options.freezerSlots ?? freezer.capacity);
  const campaign = plans.length > 1;
  const stockId = useId();
  const rows = ordersToCheck(plans, run);
  const horizon = plans.length * WEEK;
  const activity = useMemo(() => {
    const byLot = new Map<string, WeekEvent[]>();
    for (const e of run.events) {
      if (e.end <= e.start || e.start >= horizon || e.end <= 0) continue;
      const list = byLot.get(e.lotId) ?? [];
      list.push(e);
      byLot.set(e.lotId, list);
    }
    return byLot;
  }, [run, horizon]);
  const hidden = rows.length > 4 ? rows.length - 3 : 0;
  const [all, expand] = useState(
    () =>
      !!restoredLot && rows.findIndex((r) => r.lot?.id === restoredLot) >= 3,
  );
  const previous = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (restoredLot) previous.current?.focus();
  }, [restoredLot]);
  const peakDay = Math.floor((history?.peakAt ?? 0) / 1440);
  return (
    <section className="ft-follow" aria-label="Investigate results">
      <OuttimeReview
        lots={run.lots}
        activity={activity}
        view={outtime}
        restore={restoredExpiry}
        inspect={inspect}
      />
      <div className="ft-delivery">
        <header>
          <h3>
            <ClipboardList size={17} />
            {rows.length ? "Orders to check" : "Delivery status"}
            {rows.length > 0 && <span>{rows.length}</span>}
          </h3>
          <button
            onClick={review}
            aria-label={campaign ? "Inspect dispatch" : "Week review"}
          >
            {campaign ? "Dispatch" : "Week review"} <ArrowRight size={14} />
          </button>
        </header>
        {rows.length === 0 && (
          <p>
            <CheckCircle2 size={17} />{" "}
            {run.totalOrders
              ? "All orders on time and in full"
              : "No scheduled orders"}
          </p>
        )}
        <div className="ft-orders">
          {(all || !hidden ? rows : rows.slice(0, 3)).map(
            ({ id, due, status, lot }) => {
              const available =
                !!lot &&
                (!campaign ||
                  activity.has(lot.id) ||
                  (due > 0 && due <= horizon));
              const message =
                status === "Late" && lot?.end !== undefined
                  ? duration(lot.end - due) + " late"
                  : status === "Open" && due > horizon
                    ? "Due later"
                    : status;
              return (
                <button
                  ref={
                    restoredLot && lot?.id === restoredLot
                      ? previous
                      : undefined
                  }
                  key={id}
                  className="ft-order"
                  disabled={!available}
                  aria-label={
                    (available ? "Inspect order " : "Order ") +
                    id +
                    " · " +
                    message +
                    (lot ? " · Lot " + lot.id : "")
                  }
                  onClick={() => {
                    outtime.select(undefined);
                    const event = deliveryEvidence(
                      activity.get(lot.id) ?? [],
                      due,
                    );
                    // A blocked lot can have no event. Dispatch lists it in its
                    // due week, including a deadline exactly at the week end.
                    const at = event
                      ? event.start <= due && due < event.end
                        ? due
                        : event.start
                      : Math.max(0, Math.min(due - 1, horizon - 1));
                    inspect(lot, event, at);
                  }}
                >
                  <span>
                    <b>{id}</b> {lot?.product}
                  </span>
                  <small>Due {clock(due)}</small>
                  <em data-status={status}>{message}</em>
                  {available && <ChevronRight size={15} />}
                </button>
              );
            },
          )}
        </div>
        {hidden > 0 && (
          <button
            className="ft-expand"
            aria-expanded={all}
            onClick={() => expand(!all)}
          >
            {all ? "Show fewer orders" : "Show " + hidden + " more"}
          </button>
        )}
      </div>
      {history && capacity !== undefined && (
        <button
          className="ft-stock"
          onClick={stock}
          aria-label="Freezer"
          aria-describedby={stockId + " " + stockId + "-days"}
        >
          <span className="ft-stock-title">
            <Snowflake size={17} /> {freezer?.name ?? "Freezer"} · Week {week}{" "}
            <ArrowRight size={16} />
          </span>
          <span className="ft-stock-data" id={stockId}>
            <strong data-full={history.peakBooked >= capacity}>
              {capacity - history.peakBooked} of {capacity} slots free at
              tightest point
            </strong>
            <small>
              {history.opening > 0 && <>{history.opening} opening · </>}
              {history.peak > 0 ? (
                <>
                  Peak {history.peak} / {capacity} in planned stock ·{" "}
                  {clock((week - 1) * WEEK + history.peakAt)}
                </>
              ) : (
                "No new stock in the freezer"
              )}
            </small>
          </span>
          <span className="ft-stock-bars" id={stockId + "-days"}>
            {dailyPeaks(history).map((count, i) => (
              <span key={i} data-peak={peakDay === i && count > 0}>
                <b>{count}</b>
                <i
                  style={{
                    height:
                      count > 0
                        ? "max(2px, calc(var(--bar-height) * " +
                          count / Math.max(1, capacity) +
                          "))"
                        : "1px",
                  }}
                />
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]}
              </span>
            ))}
          </span>
          <span className="ft-stock-caption">
            Daily peak · Plan lots only · Scale 0–{capacity}
          </span>
        </button>
      )}
    </section>
  );
}
