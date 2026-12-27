import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarCheck, ChevronDown, RefreshCw, Users, X } from "lucide-react";
import { clock, duration } from "./batch-engine";
import { departmentStaff } from "./department-staff";
import { validPlanner, type ProductionPlanner, type Site } from "./model";
import { plantSchedule, type currentScenario } from "./plant-process";
import "./planner-setup.css";

type SetupProps = {
  site: Site;
  scenario: ReturnType<typeof currentScenario>;
  close: () => void;
  apply: (policy: Site["planner"]) => void;
};

const defaults: ProductionPlanner = {
  sequence: "due",
  minutes: 30,
  recovery: "review",
  reviewMinutes: 10,
};

export function PlannerSetup({ site, scenario, close, apply }: SetupProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const initial = site.planner ?? defaults;
  const [sequence, sort] = useState(initial.sequence);
  const [recovery, react] = useState(initial.recovery);
  const [minutes, setMinutes] = useState(String(initial.minutes));
  const [review, setReview] = useState(String(initial.reviewMinutes));
  const policy = useMemo(
    () => ({
      sequence,
      recovery,
      minutes: Number(minutes),
      reviewMinutes:
        recovery === "fixed" ? initial.reviewMinutes : Number(review),
    }),
    [sequence, recovery, minutes, review, initial.reviewMinutes],
  );
  const forecast = useMemo(() => {
    if (!validPlanner(policy)) return;
    // Use the canonical pre-run forecast even when a product filter is active.
    const { orders, purchases, issues, signoff } = plantSchedule(
      { ...site, planner: policy },
      scenario,
    );
    const slots = orders
      .flatMap((order) =>
        order.mixerSlots.map((slot) => ({ ...slot, due: order.due })),
      )
      .sort((a, b) => a.at - b.at);
    const risks = orders.filter(
      (order) => order.plannedEnd !== undefined && order.plannedEnd > order.due,
    );
    return {
      slots,
      risks,
      orders: orders.length,
      lots: purchases.lots.length,
      signoff,
      issues,
    };
  }, [policy, site, scenario]);
  const people = departmentStaff(site).Planning;
  const unstaffed = !Object.values(people).some(Boolean);
  return (
    <dialog
      ref={dialog}
      className="product-starter po-setup"
      aria-label="Production planning"
      onCancel={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (validPlanner(policy)) apply(policy);
        }}
      >
        <header>
          <div>
            <small>Processes · All products</small>
            <h2>Production planning</h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close planning settings"
          >
            <X size={18} />
          </button>
        </header>
        <div className="po-settings">
          <section>
            <h3>
              <CalendarCheck />
              Schedule the order book
            </h3>
            <p>
              Use promised receipts, stock, recipes and machine capacity. Keep
              manual starts.
            </p>
            <label>
              Sequence ready batches by
              <select
                value={sequence}
                onChange={(e) =>
                  sort(e.target.value === "priority" ? "priority" : "due")
                }
              >
                <option value="due">Earliest customer due date</option>
                <option value="priority">Order priority</option>
              </select>
            </label>
          </section>
          <section>
            <h3>
              <Users />
              Sign off once per plan
            </h3>
            <p>
              One planner releases the schedule before production can begin.
              Confirmed deliveries can still arrive.
            </p>
            <label>
              Sign-off time (min)
              <input
                type="number"
                value={minutes}
                min="1"
                max="1440"
                step="1"
                required
                onChange={(e) => setMinutes(e.target.value)}
              />
            </label>
            <small>
              People · Planning · Early {people.Früh} · Late {people.Spät} ·
              Night {people.Nacht}
            </small>
            {forecast?.signoff !== undefined && (
              <small>Planned sign-off · {clock(forecast.signoff)}</small>
            )}
            {unstaffed && (
              <p role="alert">
                No planner is scheduled. Orders will wait for sign-off.
              </p>
            )}
          </section>
          <section>
            <h3>
              <RefreshCw />
              Respond to disruption
            </h3>
            <p>
              Only observed delays, holds, missed starts and mixer stops can
              prompt a review.
            </p>
            <div className="po-inputs">
              <label>
                Mixer schedule
                <select
                  value={recovery}
                  onChange={(e) =>
                    react(e.target.value === "fixed" ? "fixed" : "review")
                  }
                >
                  <option value="review">Review on disruption</option>
                  <option value="fixed">Keep original slots</option>
                </select>
              </label>
              {recovery === "review" && (
                <label>
                  Review time (min)
                  <input
                    type="number"
                    value={review}
                    min="1"
                    max="1440"
                    step="1"
                    required
                    onChange={(e) => setReview(e.target.value)}
                  />
                </label>
              )}
            </div>
            {recovery === "review" && (
              <small>
                One planner can bring a ready batch forward or shift bookings
                after a restart. Manual starts stay fixed. Filling a gap can
                delay a more urgent order. Compare on-time delivery in Results.
              </small>
            )}
          </section>
        </div>
        {forecast ? (
          <details className="po-forecast">
            <summary>
              <span>
                Preview · {forecast.slots.length} mixer slots
                {forecast.risks.length > 0 && (
                  <b className="po-risk">
                    {" "}
                    · {forecast.risks.length} orders at risk
                  </b>
                )}
              </span>
              <ChevronDown size={16} />
            </summary>
            <p>
              Original schedule from {forecast.orders} orders and{" "}
              {forecast.lots} material lots. No simulated outcomes.
            </p>
            {forecast.issues.length > 0 && (
              <p className="po-risk">
                {forecast.issues[0]}
                {forecast.issues.length > 1 &&
                  " +" + (forecast.issues.length - 1) + " more"}
              </p>
            )}
            {forecast.slots.length > 0 && (
              <ul>
                {forecast.slots.slice(0, 8).map((slot) => (
                  <li key={slot.lotId}>
                    <b>
                      {slot.lotId} · {slot.assetId}
                      {slot.manual ? " · Manual" : ""}
                    </b>
                    <span>
                      {clock(slot.at)}
                      {slot.duration !== undefined &&
                        " · " + duration(slot.duration)}
                    </span>
                    <small>Due {clock(slot.due)}</small>
                  </li>
                ))}
              </ul>
            )}
            {forecast.slots.length > 8 && (
              <p>
                First 8 slots shown. Open the schedule to review all starts.
              </p>
            )}
            {forecast.risks.length > 0 && (
              <p className="po-risk">
                Planned work extends past the due date for{" "}
                {forecast.risks
                  .slice(0, 5)
                  .map((o) => o.id)
                  .join(", ")}
                {forecast.risks.length > 5
                  ? " and " + (forecast.risks.length - 5) + " more"
                  : ""}
                .
              </p>
            )}
          </details>
        ) : (
          <p role="alert">Enter whole minutes between 1 and 1,440.</p>
        )}
        <footer>
          {site.planner && (
            <button
              type="button"
              className="po-off"
              onClick={() => apply(undefined)}
            >
              Disable planning
            </button>
          )}
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!forecast}>
            {site.planner ? "Save planning" : "Enable planning"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
