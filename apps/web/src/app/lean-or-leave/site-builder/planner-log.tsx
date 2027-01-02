import { useState, type ReactNode } from "react";
import {
  CalendarCheck,
  PanelTopOpen,
  PanelTopClose,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { clock, duration } from "./batch-engine";
import type { Site } from "./model";
import type { WeekResult } from "./week-model";
import "./operating-log.css";

type Props = {
  site: Site;
  run: WeekResult;
  inspect: (id: string, at: number, assetId: string) => void;
};

function stamp(at: number) {
  return at < 0 ? duration(-at) + " before week start" : clock(at);
}

function Entries<T>({
  title,
  rows,
  children,
}: {
  title: string;
  rows: T[];
  children: (value: T, index: number) => ReactNode;
}) {
  const [offset, move] = useState(0);
  const size = 6;
  const first = offset < rows.length ? offset : 0;
  return (
    <div role="group" aria-label={title}>
      <div className="op-heading">
        <h4>
          {title} · {rows.length}
        </h4>
        {rows.length > size && (
          <div>
            <button
              type="button"
              aria-label={"Previous " + title}
              disabled={!first}
              onClick={() => move(first - size)}
            >
              <ChevronLeft size={16} />
            </button>{" "}
            <span aria-live="polite">
              {first + 1}–{Math.min(first + size, rows.length)} of {rows.length}
            </span>{" "}
            <button
              type="button"
              aria-label={"Next " + title}
              disabled={first + size >= rows.length}
              onClick={() => move(first + size)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      {rows.slice(first, first + size).map(children)}
    </div>
  );
}

export function PlannerLog({ site, run, inspect }: Props) {
  const [expanded, toggle] = useState(false);
  const [focus, choose] = useState("");
  const [revisions, filter] = useState(false);
  const log = run.planning;
  if (!log || (!log.slots.length && !log.decisions.length)) return null;
  const machines = [...new Set(log.slots.map((slot) => slot.assetId))].sort();
  const selected = machines.includes(focus) ? focus : "";
  const names = new Map(site.assets.map((a) => [a.id, a.name]));
  const changes = log.slots.filter(
    (slot) => slot.revision !== undefined && slot.revision !== slot.at,
  ).length;
  const released = log.slots.filter(
    (slot) => slot.releasedAt !== undefined,
  ).length;
  const revisedOnly = revisions && changes > 0;
  const decisions = expanded
    ? log.decisions.filter(
        (d) =>
          (!selected || !d.assetId || d.assetId === selected) &&
          (!revisedOnly || d.to !== undefined),
      )
    : [];
  const slots = expanded
    ? log.slots
        .filter(
          (slot) =>
            (!selected || slot.assetId === selected) &&
            (!revisedOnly || slot.revision !== undefined),
        )
        .sort((a, b) => a.at - b.at)
    : [];
  const lots = new Map((expanded ? run.lots : []).map((lot) => [lot.id, lot]));
  const pageKey = selected + (revisedOnly ? "/revised" : "/all");
  return (
    <section className="ft-oplog" aria-label="Planning log">
      <div className="op-heading">
        <div>
          <strong>
            <CalendarCheck size={15} />
            Planning log
          </strong>
          <p>
            {log.scheduled === undefined
              ? "No planner is scheduled"
              : "Sign-off planned " + stamp(log.scheduled)}{" "}
            ·{" "}
            {log.signedAt === undefined
              ? "Awaiting sign-off"
              : "Signed " + stamp(log.signedAt)}{" "}
            · {changes} of {log.slots.length} mixer slots revised
            {released > 0 && " · " + released + " freed by returned film"}
          </p>
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => toggle(!expanded)}
        >
          {expanded ? "Close planning log" : "Review planning decisions"}
          {expanded ? <PanelTopClose size={16} /> : <PanelTopOpen size={16} />}
        </button>
      </div>
      {expanded && (
        <>
          {machines.length > 1 && (
            <label>
              Mixer
              <select
                aria-label="Planning log mixer"
                value={selected}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">All mixers</option>
                {machines.map((id) => (
                  <option key={id} value={id}>
                    {names.get(id) ?? id}
                  </option>
                ))}
              </select>
            </label>
          )}
          {changes > 0 && (
            <label>
              <input
                type="checkbox"
                checked={revisedOnly}
                onChange={(e) => filter(e.target.checked)}
              />
              Only show revised starts
            </label>
          )}
          {revisedOnly && !slots.length && (
            <p>No revised starts on this mixer.</p>
          )}
          <Entries
            key={"decisions/" + pageKey}
            title="Observations and decisions"
            rows={decisions}
          >
            {(d, i) => (
              <article key={i}>
                <div>
                  <b>
                    {d.assetId ? "Observed " : "Opened "}
                    {stamp(d.at)}
                  </b>
                  <span>
                    {d.assetId
                      ? (names.get(d.assetId) ?? d.assetId)
                      : "Planning"}
                  </span>
                </div>
                <div>
                  {d.reason}
                  <span>
                    {d.action ??
                      (d.finished === undefined
                        ? "Pending review"
                        : "No change")}
                  </span>
                </div>
                <div>
                  {d.finished !== undefined && d.finished !== d.at && (
                    <b>Decision {stamp(d.finished)}</b>
                  )}
                  {d.lotId && <span>{d.lotId}</span>}
                  {d.from !== undefined && d.to !== undefined && (
                    <span>
                      {stamp(d.from)} → {stamp(d.to)}
                    </span>
                  )}
                </div>
              </article>
            )}
          </Entries>
          <Entries
            key={"starts/" + pageKey}
            title="Original slots and actual starts"
            rows={slots}
          >
            {(slot) => {
              const start =
                slot.releasedAt === undefined
                  ? lots.get(slot.lotId)?.start
                  : undefined;
              return (
                <article key={slot.lotId}>
                  <div>
                    <b>{names.get(slot.assetId) ?? slot.assetId}</b>
                    {start !== undefined ? (
                      <button
                        type="button"
                        className="op-lot"
                        aria-label={"Trace mixer start · " + slot.lotId}
                        onClick={() => inspect(slot.lotId, start, slot.assetId)}
                      >
                        {slot.lotId} ↗
                      </button>
                    ) : (
                      <span>{slot.lotId}</span>
                    )}
                  </div>
                  <div>
                    {slot.manual ? "Manual" : "Planned"} · {stamp(slot.at)}
                    {slot.revision !== undefined && (
                      <span>Revised · {stamp(slot.revision)}</span>
                    )}
                  </div>
                  <div>
                    <b>
                      {slot.releasedAt !== undefined
                        ? "Slot released " + stamp(slot.releasedAt)
                        : start === undefined
                          ? "No start"
                          : "Started " + stamp(start)}
                    </b>
                    {slot.releasedAt !== undefined && (
                      <span>Returned film</span>
                    )}
                    {slot.readyAt !== undefined && (
                      <span>Ready {stamp(slot.readyAt)}</span>
                    )}
                  </div>
                </article>
              );
            }}
          </Entries>
        </>
      )}
    </section>
  );
}
