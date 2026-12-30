import type { Period } from "./planning-session";
import { poolCheckChoices } from "./pool-inspections";
import type { PlanningHorizon } from "./production-plan";
import type { WeekStudy } from "./week-study";

export type HorizonSettings = Pick<
  PlanningHorizon,
  "warmupWeeks" | "continuous" | "poolCheck"
>;

export function horizonSettings(
  weeks: number,
  demand: Period["demand"],
  settings?: HorizonSettings,
  exampleId?: string,
): PlanningHorizon {
  const warmupWeeks =
    demand === "carry" ? 0 : Math.min(settings?.warmupWeeks ?? 0, weeks - 1);
  const poolCheck = settings?.poolCheck ?? exampleId;
  return {
    weeks,
    backlog: demand === "pool",
    repeat: demand === "repeat",
    ...(warmupWeeks > 0 && { warmupWeeks }),
    ...(weeks > 1 &&
      demand === "repeat" &&
      settings?.continuous && { continuous: true }),
    ...(weeks > 1 && demand === "pool" && poolCheck && { poolCheck }),
  };
}

export function HorizonOptions({
  study,
  horizon,
  settings,
  onChange,
}: {
  study: WeekStudy;
  horizon: PlanningHorizon;
  settings?: HorizonSettings;
  onChange: (value: HorizonSettings) => void;
}) {
  const {
    weeks,
    backlog,
    repeat,
    warmupWeeks = 0,
    continuous,
    poolCheck,
  } = horizon;
  if (weeks < 2 || (!backlog && !repeat)) return null;
  const choices = backlog ? poolCheckChoices(study) : [];
  return (
    <>
      <label>
        Warm-up weeks
        <select
          value={warmupWeeks}
          onChange={(event) =>
            onChange({ ...settings, warmupWeeks: Number(event.target.value) })
          }
        >
          {Array.from({ length: weeks }, (_, i) => (
            <option key={i} value={i}>
              {i || "None"}
            </option>
          ))}
        </select>
      </label>
      {repeat && (
        <label>
          Repeat demand
          <select
            value={continuous ? "continuous" : "tail"}
            onChange={(event) =>
              onChange({
                ...settings,
                continuous: event.target.value === "continuous",
              })
            }
          >
            <option value="tail">Leave time to finish</option>
            <option value="continuous">Every week through cutoff</option>
          </select>
        </label>
      )}
      {backlog && !!(choices.length || poolCheck) && (
        <label>
          Receiving check on new pool orders
          <select
            value={poolCheck ?? ""}
            onChange={(event) =>
              onChange({ ...settings, poolCheck: event.target.value })
            }
          >
            <option value="">No extra check</option>
            {poolCheck && !choices.some((c) => c.id === poolCheck) && (
              <option value={poolCheck}>Unavailable check</option>
            )}
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {(!!warmupWeeks || continuous || poolCheck) && (
        <small style={{ gridColumn: "1 / -1" }}>
          {poolCheck &&
            "Apply the selected check per eligible batch on both sides. "}
          {warmupWeeks > 0 &&
            `Measure weeks ${warmupWeeks + 1}–${weeks}. Keep work in progress. Count output and waits in this window and orders due after warm-up. Staffing costs cover all ${weeks} weeks. `}
          {continuous &&
            "Open orders at cutoff count against all-order OTIF. Use due-order OTIF to assess promises."}
        </small>
      )}
    </>
  );
}
