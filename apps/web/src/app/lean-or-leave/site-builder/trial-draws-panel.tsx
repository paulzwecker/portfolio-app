import { useMemo, useState } from "react";
import type { MonteRequest } from "./monte-carlo";
import type { Replay, TrialPair } from "./monte-carlo-engine";
import { sampledRows } from "./trial-draws-report";
import "./trial-draws.css";

type Props = { request: MonteRequest; replay: Replay; pair: TrialPair };

const shared = [
  ["receiptDelayHours", "Extra inbound delay", "h"],
  ["labPercent", "Lab measurement", "%"],
  ["changeoverPercent", "Changeovers", "%"],
] as const;

function DrawBreakdown({ request, replay, pair }: Props) {
  const { inputs } = request.form;
  const [limit, setLimit] = useState(8);
  const rows = useMemo(() => sampledRows(request, replay), [request, replay]);
  const ranges = shared.filter(([key]) => inputs[key] > 0);
  return (
    <div className="td-breakdown">
      {!!ranges.length && (
        <div className="td-wide">
          <strong>Both plans · Run-wide assumptions</strong>
          {ranges.map(([key, label, unit]) => (
            <span key={key}>
              {label}{" "}
              <b>
                {pair.draw[key] > 0 && "+"}
                {pair.draw[key]} {unit}
              </b>
              <small>
                Triangular · {key === "receiptDelayHours" ? 0 : -inputs[key]} to{" "}
                {inputs[key]} {unit} · Mode 0
              </small>
            </span>
          ))}
        </div>
      )}
      <span>
        {inputs.processDraws
          ? "Process seeds resampled."
          : "Process seeds held fixed."}{" "}
        {rows.length > 0 &&
          "Draws are counted once before scheduling limits and rounding. They include options the scheduler checked but never used. Named outcomes count completed attempts."}
      </span>
      {(replay.a.draws.truncated || replay.b.draws.truncated) && (
        <b role="status">
          Partial draw log for{" "}
          {replay.a.draws.truncated && replay.b.draws.truncated
            ? "both plans"
            : replay.b.draws.truncated
              ? "the variant"
              : "the baseline"}
          . The simulation continued after recording stopped.
        </b>
      )}
      {rows.slice(0, limit).map((row) => (
        <div key={row.id} className="td-compare">
          <strong>
            {row.label}
            {row.a.source === row.b.source && <small>{row.b.source}</small>}
          </strong>
          {(["a", "b"] as const).map((side) => (
            <div key={side}>
              <small>
                {side === "a" ? "Baseline" : "Variant"}
                {row.a.source !== row.b.source &&
                  row[side].source &&
                  " · " + row[side].source}
              </small>
              <b>{row[side].actual}</b>
              {row[side].detail && <small>{row[side].detail}</small>}
            </div>
          ))}
        </div>
      ))}
      {limit < rows.length && (
        <button
          className="mc-link"
          type="button"
          onClick={() => setLimit(limit + 8)}
        >
          Show more inputs ({rows.length - limit} remaining)
        </button>
      )}
      {!ranges.length && !rows.length && (
        <span>No run-wide ranges or individual distributions were active.</span>
      )}
    </div>
  );
}

export function TrialDraws(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="td-inputs"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Sampled inputs</summary>
      {open && <DrawBreakdown {...props} />}
    </details>
  );
}
