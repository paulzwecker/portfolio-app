import { ChevronDown, FlaskConical } from "lucide-react";
import { Field } from "./fields";
import { WEEK, type ResinReview, type WeekOrder } from "./week-model";
import "./resin-review.css";

export function ResinReviewPanel({
  order,
  frozen,
  save,
}: {
  order: WeekOrder;
  frozen?: boolean;
  save: (review?: ResinReview) => void;
}) {
  const current = order.resinReview;
  const review = current ?? { delayMinutes: 0, hold: false };
  function change(patch: Partial<ResinReview>) {
    if (frozen) return;
    const next = { ...review, ...patch };
    if (!next.mixerScrapMinutes) delete next.mixerScrapMinutes;
    if (!next.coldScrapMinutes) delete next.coldScrapMinutes;
    save(
      next.hold ||
        next.delayMinutes ||
        next.mixerScrapMinutes ||
        next.coldScrapMinutes
        ? next
        : undefined,
    );
  }
  function disposition(
    label: string,
    key: "mixerScrapMinutes" | "coldScrapMinutes",
  ) {
    const time = review[key];
    return (
      <div>
        <label>
          {label}
          <select
            aria-label={label}
            value={time === undefined ? "hold" : "scrap"}
            onChange={(e) =>
              change({ [key]: e.target.value === "scrap" ? 30 : undefined })
            }
          >
            <option value="hold">Keep in quarantine</option>
            <option value="scrap">Scrap after clearance</option>
          </select>
        </label>
        {time !== undefined && (
          <Field
            label={label + " clearance"}
            min={1}
            max={WEEK}
            integer
            unit="min"
            value={time}
            save={(v) => change({ [key]: v })}
          />
        )}
      </div>
    );
  }
  return (
    <details className="resin-review">
      <summary>
        <FlaskConical size={16} />
        Resin quality trial · {order.id}
        {current && (
          <small>{review.hold ? "Simulated hold" : "Custom settings"}</small>
        )}
        <ChevronDown size={16} />
      </summary>
      <p>
        Applies to all timed batches of this order. A failed process check
        always blocks release.
      </p>
      {frozen && <p>Unlock this week to change the trial.</p>}
      <fieldset disabled={frozen} data-process-fields={order.id}>
        <div className="resin-review-fields">
          <label>
            After inspection
            <select
              aria-label="After resin inspection"
              value={review.hold ? "hold" : "follow"}
              onChange={(e) => change({ hold: e.target.value === "hold" })}
            >
              <option value="follow">Follow inspection result</option>
              <option value="hold">Simulate a quality hold</option>
            </select>
          </label>
          <Field
            label="Extra feedback time"
            unit="min"
            min={0}
            max={WEEK}
            integer
            value={review.delayMinutes}
            save={(delayMinutes) => change({ delayMinutes })}
          />
        </div>
        <p>On hold, pickups stop. Departed loads continue to the freezer.</p>
        <div className="resin-review-fields">
          {disposition("Mixer and pickup", "mixerScrapMinutes")}
          {disposition("Transport and freezer", "coldScrapMinutes")}
        </div>
        {(review.mixerScrapMinutes || review.coldScrapMinutes) && (
          <p>
            Clearance starts at the hold for local stock and after the last
            arrival for cold stock. Cleaning still takes the recipe time.
            Scrapped resin cannot be used.
          </p>
        )}
        {current && (
          <button className="ft-back" type="button" onClick={() => save()}>
            Reset quality trial
          </button>
        )}
      </fieldset>
    </details>
  );
}
