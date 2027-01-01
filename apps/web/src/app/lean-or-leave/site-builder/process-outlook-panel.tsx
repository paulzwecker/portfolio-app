"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { Site } from "./model";
import type { ProcessGraph, ProcessOptions, ProcessResult } from "./process-v7";
import { DemandLog } from "./demand-log";
import { CycleLog } from "./cycle-log";
import { CargoLog } from "./cargo-log";
import { ReservationLog } from "./reservation-log";
import { processOutlook } from "./process-outlook";
import "./process-outlook.css";

function windowLabel(row: { start?: number; end?: number; skipped?: boolean }) {
  if (row.skipped) return "Skipped";
  if (row.start === undefined) return "—";
  if (row.end === undefined) return row.start + "–…";
  return row.start === row.end ? String(row.end) : row.start + "–" + row.end;
}

function difference(delta: number) {
  return (delta > 0 ? "+" : "") + delta + " min";
}

export function ProcessOutlook({
  site,
  graph,
  options,
  actual,
  children,
}: {
  site: Site;
  graph: ProcessGraph;
  options?: ProcessOptions;
  actual: ProcessResult;
  children?: (minute: number) => ReactNode;
}) {
  const [cursor, setCursor] = useState<number>();
  const initial = children ? Math.floor(actual.duration / 2) : actual.duration;
  const minute = Math.min(cursor ?? initial, actual.duration);
  const { rows, planEnd, forecastEnd, notice } = useMemo(
    () => processOutlook(site, graph, options ?? {}, actual, minute),
    [site, graph, options, actual, minute],
  );
  if (
    !actual.steps.length ||
    (!rows.length &&
      !children &&
      !graph.blocks.some(
        (b) =>
          b.cargo?.length ||
          b.repeatCount ||
          b.carriersPerTrip ||
          b.holdUntil ||
          b.alternatives?.length,
      ))
  )
    return null;
  const delta =
    forecastEnd !== undefined && planEnd !== undefined
      ? forecastEnd - planEnd
      : undefined;
  return (
    <section className="ps-panel po-panel" aria-label="Schedule outlook">
      <div className="po-top">
        <h3>Schedule outlook</h3>
        <span>
          Planned finish <b>{planEnd === undefined ? "—" : planEnd + " min"}</b>
        </span>
        <span>
          Forecast finish{" "}
          <b>{forecastEnd === undefined ? "—" : forecastEnd + " min"}</b>
        </span>
        {delta !== undefined && (
          <strong data-delay={delta > 0}>
            {delta === 0 ? "On plan" : difference(delta)}
          </strong>
        )}
      </div>
      <label className="po-slider">
        <span>Minute {minute}</span>
        <input
          type="range"
          aria-label="Replay minute"
          min={0}
          max={actual.duration}
          disabled={!actual.duration}
          step={1}
          value={minute}
          onChange={(e) => setCursor(e.target.valueAsNumber)}
        />
      </label>
      {children?.(minute)}
      <ReservationLog
        site={site}
        graph={graph}
        result={actual}
        minute={minute}
      />
      <CargoLog site={site} graph={graph} result={actual} minute={minute} />
      <DemandLog
        trial
        outlook={rows}
        site={site}
        graph={graph}
        result={actual}
        minute={minute}
      />
      <CycleLog site={site} graph={graph} result={actual} minute={minute} />
      {notice && <p>{notice}</p>}
      {!!rows.length && (
        <details>
          <summary>Step times · start and end in minutes</summary>
          <p>
            Times start at zero. The plan uses the midpoint of each duration
            range and the most likely result. The forecast updates as work runs
            and results arrive. It leaves the plan unchanged.
          </p>
          <div className="po-scroll">
            <table aria-label="Step times">
              <thead>
                <tr>
                  <th scope="col">Step</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Forecast</th>
                  <th scope="col">Actual so far</th>
                  <th scope="col">Finish vs plan</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">
                      {row.group && <small>{row.group}</small>}
                      {row.name}
                    </th>
                    <td data-field="Plan">{windowLabel(row.plan)}</td>
                    <td data-field="Forecast">{windowLabel(row.forecast)}</td>
                    <td data-field="Actual so far">
                      {windowLabel(row.actual)}
                    </td>
                    <td
                      data-field="Finish vs plan"
                      data-delay={row.delta !== undefined && row.delta > 0}
                    >
                      {row.delta === undefined ? "—" : difference(row.delta)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
