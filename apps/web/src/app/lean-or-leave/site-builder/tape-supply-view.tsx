import { ChevronDown, Sparkles } from "lucide-react";
import { useContext, useLayoutEffect, useMemo, useState } from "react";
import { clock, duration } from "./batch-engine";
import { qty } from "./packaging";
import { SimulationContext } from "./simulation-context";
import {
  creelLabel,
  readySets,
  scrapTotals,
  supplyLabel,
  tapeAnswer,
  tapeSupplies,
} from "./tape-supply";
import type { WeekResult } from "./week-model";
import "./material-wait-view.css";

const stamp = (at?: number) => (at === undefined ? "Pending" : clock(at));

export function TapeSupplyView({
  run,
  lotId,
  expanded,
}: {
  run: WeekResult;
  lotId?: string;
  expanded?: boolean;
}) {
  const all = useMemo(() => tapeSupplies(run), [run]);
  const rows = lotId ? all.filter((r) => r.lot.id === lotId) : all;
  const [picked, pick] = useState("");
  const row = rows.find((r) => r.call.id === picked) ?? rows[0];
  const losses = useMemo(
    () =>
      scrapTotals(lotId ? run.lots.filter((l) => l.id === lotId) : run.lots),
    [run, lotId],
  );
  const chat = useContext(SimulationContext);
  const register = chat?.registerTape;
  const sets = row && readySets(all, row);
  const answer = row && tapeAnswer(row, sets);
  useLayoutEffect(
    () => (answer ? register?.(answer) : undefined),
    [answer, register],
  );
  if (run.issues.length || (!row && !losses.length)) return null;
  const { call, need, ready, filmAt, gap, last } = row ?? {};
  const gates = call
    ? ([
        ["Top film", call.top?.id, call.top?.at],
        ["Bottom film", call.bottom?.id, call.bottom?.at],
        ["Fibre delivery", row?.jobs.map(creelLabel).join(" / "), call.fibreAt],
      ] as const)
    : [];
  return (
    <section
      aria-label="Tape supply and scrap"
      className="sb-material-waits sb-tape-supply"
    >
      <details className="sb-receipts" open={expanded}>
        <summary>
          {row ? "Tape supply" : "Production scrap"}
          <span>{row ? supplyLabel(row) : "Actual losses"}</span>
          <ChevronDown size={16} />
        </summary>
        {row && call && (
          <>
            <div className="sb-wait-head">
              <div>
                {rows.length > 1 ? (
                  <select
                    aria-label="Tape operation"
                    value={call.id}
                    onChange={(e) => pick(e.target.value)}
                  >
                    {rows.map((r) => (
                      <option key={r.call.id} value={r.call.id}>
                        {r.call.id} · {r.call.machineId}
                      </option>
                    ))}
                  </select>
                ) : (
                  <strong>
                    {call.id} · {call.machineId}
                  </strong>
                )}
                <small>
                  {call.target !== undefined
                    ? "Booked " + stamp(call.target)
                    : "No booked start"}{" "}
                  · Line start {stamp(call.working)}
                  {call.started !== undefined &&
                    call.started !== call.working &&
                    " · Production " + stamp(call.started)}
                  {row.machineGap !== undefined &&
                    row.machineGap > Math.max(0, gap ?? 0) &&
                    " · " +
                      duration(row.machineGap - Math.max(0, gap ?? 0)) +
                      " extra wait after supply"}
                </small>
              </div>
              {chat?.explainWait && (
                <button
                  className="sb-wait-ask"
                  type="button"
                  disabled={chat.busy || !!chat.pending}
                  onClick={() =>
                    chat.explainWait?.("Why is the tape line waiting?", answer)
                  }
                >
                  <Sparkles size={14} />
                  Explain supply
                </button>
              )}
            </div>
            <div className="sb-wait-input">
              <div>
                <b>
                  {filmAt !== undefined
                    ? "Film set ready " + stamp(filmAt)
                    : "Awaiting complete film set"}
                </b>
                <small>
                  {sets !== undefined &&
                    sets +
                      (sets === 1 ? " complete set" : " complete sets") +
                      " for this order at " +
                      stamp(need ?? call.working) +
                      " · "}
                  Delivery and QA release required on both sides.
                </small>
              </div>
              <ol>
                {gates.map(([label, info, time]) => (
                  <li
                    key={label}
                    data-highlight={
                      last.some((g) => g === label) &&
                      (gap === undefined || gap > 0)
                    }
                  >
                    <div>
                      <b>{label}</b>
                      {info && <small>{info}</small>}
                    </div>
                    <div>
                      {call.hold &&
                      label ===
                        (call.hold.side === "upper"
                          ? "Top film"
                          : "Bottom film")
                        ? "Held " + stamp(call.hold.at)
                        : stamp(time)}
                    </div>
                    <div>
                      {time !== undefined &&
                        need !== undefined &&
                        (time === need
                          ? "On time"
                          : duration(Math.abs(time - need)) +
                            " " +
                            (time < need ? "early" : "late"))}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div className="sb-wait-head">
              <div>
                <strong>{supplyLabel(row)}</strong>
                <small>
                  {need !== undefined ? "Needed " + stamp(need) + " · " : ""}All
                  inputs {stamp(ready)} ·{" "}
                  {call.hold
                    ? "Quality hold · " + call.hold.id
                    : row.stop !== undefined && call.working === undefined
                      ? row.lot.reason
                      : "Overlapping waits count once. Staffing and line downtime are separate."}
                </small>
              </div>
            </div>
          </>
        )}
        {!!losses.length && (
          <div
            className="sb-wait-input"
            role="region"
            aria-label="Actual recipe scrap"
          >
            <div>
              <b>{lotId ? "Lot" : "Run"} scrap</b>
              <small>
                Startup and changeover losses, excluding unused stock and
                rejected rolls.
              </small>
            </div>
            <ol>
              {losses.map((s) => (
                <li key={s.name}>
                  <div>
                    <b>{s.name}</b>
                  </div>
                  <div>
                    {qty(s.startup)} {s.unit}
                    <small>Startup</small>
                  </div>
                  <div>
                    {qty(s.changeover)} {s.unit}
                    <small>Changeover</small>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
      </details>
    </section>
  );
}
