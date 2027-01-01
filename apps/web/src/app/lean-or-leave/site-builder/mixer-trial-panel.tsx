import { useMemo, useState } from "react";
import type { Site } from "./model";
import type { ProcessGraph, ProcessResult } from "./process-v7";
import type { WeekEvent } from "./week-model";
import {
  demoMix,
  mixerTrial,
  trialRecipes,
  trialClearance,
} from "./mixer-trial";
import { stagedCharges } from "./staged-charges";
import { mixDescription } from "./mixing-sequence";
import "./mixer-trial.css";

type Props = {
  site: Site;
  graph: ProcessGraph;
  result: ProcessResult;
  minute: number;
};

const duration = (rows: WeekEvent[]) =>
  rows.reduce((t, e) => t + e.end - e.start, 0);
const amount = (n: number) => Number(n.toPrecision(14));

export function MixerTrialPanel({ site, graph, result, minute }: Props) {
  const ports = useMemo(() => stagedCharges(graph), [graph]);
  const [selected, choose] = useState("");
  const [short, dose] = useState(false);
  const [staffed, staff] = useState(false);
  const [open, expand] = useState(false);
  const choices = useMemo(
    () => (ports ? trialRecipes(site, ports) : []),
    [site, ports],
  );
  const stored = choices.find((r) => r.id === selected);
  const inputs =
    ports &&
    [...ports.keys()].map((id) => site.materials?.find((m) => m.id === id));
  const demo = ports?.size === 2 && inputs?.every((i) => i?.unit === "kg");
  const trim =
    demo && ports ? Math.min(2, [...ports.values()][1].quantity / 4) : 0;
  const recipe = useMemo(
    () =>
      stored?.recipe ??
      (ports && demo
        ? demoMix(site, ports, short ? trim : 0, staffed)
        : undefined),
    [stored, ports, demo, site, short, trim, staffed],
  );
  const atEnd = minute >= result.duration;
  const run = useMemo(
    () =>
      open && atEnd && recipe && ports
        ? mixerTrial(graph, result, ports, recipe, stored?.crew)
        : undefined,
    [graph, open, atEnd, recipe, ports, result, stored],
  );
  if (!ports || (!demo && !choices.length)) return null;
  const [main, other] = run?.lots ?? [];
  const work =
    run?.events.filter(
      (e) => e.kind === "work" || e.kind === "staff" || e.waitingForCharge,
    ) ?? [];
  const waits = work.filter((e) => e.waitingForCharge);
  const first = main?.start ?? 0;
  const last = Math.max(first + 1, ...work.map((e) => e.end));
  const net = work
    .filter((e) => e.mix?.kind === "charge" || e.mix?.kind === "topUp")
    .reduce((t, e) => t + e.mix!.amount, 0);
  return (
    <details
      className="demand-log mixer-trial"
      data-process-fields={selected}
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>Mixer trial · Two mixers, one operator</summary>
      {!atEnd ? (
        <p>Move the replay to the end to test the recorded releases.</p>
      ) : trialClearance(graph, result) === undefined ? (
        <p>
          Batch on hold · Clear all hold conditions before starting a mixer.
        </p>
      ) : (
        <>
          <p>
            Separate one-week trial with the recorded weighings. One operator
            per shift can run both mixers. M2 requests 20 minutes of work ten
            minutes after M1 is released.
          </p>
          {!!choices.length && (
            <label>
              Trial recipe
              <select
                value={stored?.id ?? ""}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">
                  {demo ? "Example · Two additions" : "Select a mixer recipe"}
                </option>
                {choices.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!stored && demo && (
            <div className="mix-switches">
              <label>
                <input
                  type="checkbox"
                  checked={short}
                  onChange={(e) => dose(e.target.checked)}
                />
                Second charge short by {amount(trim)} kg
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={staffed}
                  onChange={(e) => staff(e.target.checked)}
                />
                Attend the entire blend
              </label>
            </div>
          )}
          {stored && (
            <p>
              Uses this recipe’s phase times and staffing. Other inputs are
              ready at the start. Use the production week for actual shifts and
              equipment.{" "}
              {stored.mixingOnly &&
                "M1 finish marks the end of mixing here. See Lot tracking in the production week for filling, pickup and cleaning."}
            </p>
          )}
          {recipe && !main && (
            <p>
              Waiting for the first weighed portion. No batch started in this
              week.
            </p>
          )}
          {recipe && main && (
            <div role="region" aria-label="Mixer trial result">
              <div className="demand-totals" aria-live="polite">
                <span>
                  M1 start
                  <strong>
                    {main.start === undefined
                      ? "Pending"
                      : "+" + main.start + " min"}
                  </strong>
                </span>
                <span>
                  M1 finish
                  <strong>
                    {main.batchEnd === undefined
                      ? "Held"
                      : "+" + main.batchEnd + " min"}
                  </strong>
                </span>
                <span>
                  Material wait<strong>{duration(waits)} min</strong>
                </span>
                <span>
                  Charged<strong>{amount(net)} kg</strong>
                </span>
              </div>
              <div className="mix-lanes" aria-hidden="true">
                {["M1", "M2"].map((id) => (
                  <div key={id}>
                    <b>{id}</b>
                    <div>
                      {work
                        .filter((e) => e.assetId === id)
                        .map((e, i) => (
                          <i
                            key={i}
                            data-mode={
                              e.kind !== "work"
                                ? "wait"
                                : e.crew?.length
                                  ? "operator"
                                  : "auto"
                            }
                            style={{
                              left:
                                (100 * (e.start - first)) / (last - first) +
                                "%",
                              width:
                                (100 * (e.end - e.start)) / (last - first) +
                                "%",
                            }}
                          />
                        ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mix-key">
                <span>Operator</span>
                <span>Automatic</span>
                <span>Waiting</span>
              </p>
              <ol className="mix-rows">
                {work.map((e, i) => (
                  <li key={i}>
                    <b>
                      {e.assetId} · {e.start}–{e.end}
                    </b>
                    <span>
                      {e.mix
                        ? mixDescription(recipe, e.mix)
                        : e.label.replace(/^M[12] · /, "")}
                    </span>
                    <small>
                      {e.kind !== "work"
                        ? "Waiting"
                        : e.crew?.length
                          ? "Operator"
                          : "Automatic"}
                    </small>
                  </li>
                ))}
              </ol>
              {other && (
                <p>
                  M2 finish ·{" "}
                  {other.batchEnd === undefined
                    ? "Pending"
                    : "+" + other.batchEnd + " min"}
                </p>
              )}
              {!stored && (
                <p>
                  Trial settings stay here. Save a matching sequence under
                  Equipment → Recipes &amp; BOM → Procedure for the production
                  week.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </details>
  );
}
