import { ArrowRight, ClipboardList, Snowflake } from "lucide-react";
import { useMemo } from "react";
import { clock } from "./batch-engine";
import { stockHistory } from "./buffer-history";
import type { Site } from "./model";
import { WEEK, type WeekOptions, type WeekResult } from "./week-model";

type Props = {
  run: WeekResult;
  site: Site;
  options: WeekOptions;
  week: number;
  stock: () => void;
  review: () => void;
  campaign?: boolean;
};

// Use the same physical movements and time origin as the detailed chart.
export function ResultLinks({
  run,
  site,
  options,
  week,
  stock,
  review,
  campaign,
}: Props) {
  const freezer = site.assets.find((a) => a.kind === "freezer");
  const history = useMemo(
    () => freezer && stockHistory(run, freezer.id, week),
    [run, freezer, week],
  );
  const capacity = freezer && (options.freezerSlots ?? freezer.capacity);
  const missed = run.totalOrders - run.onTime;
  return (
    <section className="ft-follow" aria-label="Investigate results">
      <button
        onClick={review}
        aria-label={campaign ? "Inspect dispatch" : "Week review"}
      >
        <span>
          <ClipboardList size={17} />
          {campaign ? "Dispatch" : "Week review"} <ArrowRight size={16} />
        </span>
        <strong>
          {missed === 0
            ? "All orders on time"
            : missed + " of " + run.totalOrders + " orders to check"}
        </strong>
        <small>
          {campaign
            ? "Check trips and handovers in week " + week
            : "Review delivery status and delays by lot"}
        </small>
      </button>
      {history && capacity !== undefined && (
        <button onClick={stock} aria-label="Freezer">
          <span>
            <Snowflake size={17} />
            Freezer <ArrowRight size={16} />
          </span>
          <strong>
            Peak {history.peak} / {capacity} slots
          </strong>
          <small>
            {freezer?.name} · {clock((week - 1) * WEEK + history.peakAt)}
          </small>
          <svg
            viewBox={"0 0 " + WEEK + " " + Math.max(1, history.peak)}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d={
                "M 0 " +
                history.peak +
                " " +
                history.spans
                  .map(
                    (s) =>
                      "V " +
                      (history.peak - (s.segments.at(-1)?.level ?? 0)) +
                      " H " +
                      s.end,
                  )
                  .join(" ") +
                " V " +
                history.peak +
                " Z"
              }
            />
          </svg>
        </button>
      )}
    </section>
  );
}
