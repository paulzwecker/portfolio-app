import type { SupportSummary } from "./support-runtime";
import "./support.css";

function at(t: number) {
  const day = Math.floor((t + 360) / 1440);
  const local = t + 360 - day * 1440;
  const time =
    String(Math.floor(local / 60)).padStart(2, "0") +
    ":" +
    String(local % 60).padStart(2, "0");
  return (day < 0 ? -day + " days earlier" : "Day " + (day + 1)) + " · " + time;
}
const count = (n: number) => n.toLocaleString("en-GB");
export function SupportResults({ summary: s }: { summary?: SupportSummary }) {
  if (!s?.enabled) return null;
  return (
    <details className="sbu-results">
      <summary>
        Support processes · {count(s.reworkCompleted)} of{" "}
        {count(s.reworkPlanned)} rolls reworked
      </summary>
      <div className="sbu-totals">
        <div>
          <strong>{count(s.intakeTests)} incoming inspections</strong>
          {count(s.ovenLoads)} oven loads
        </div>
        <div>
          <strong>{count(s.ovenWait)} min</strong>material delay at mixer
        </div>
        <div>
          <strong>{count(s.creelLoads)} creel loads</strong>
          {count(s.creelWait)} min delay at creel
        </div>
        <div>
          <strong>
            {count(s.reworkPlanned - s.reworkCompleted)} rolls pending
          </strong>
          {count(s.reworkShifts)} rewinding shifts
        </div>
        <div>
          <strong>{count(s.reworkPersonHours)} person-hours</strong>allocated to
          rework
        </div>
        <div>
          <strong>{count(s.freePersonHours)} person-hours</strong>with other
          qualifications outside booked rewinding shifts
        </div>
      </div>
      {s.reworkMissing > 0 && (
        <p>
          Qualified staff were missing on {count(s.reworkMissing)} rewinding
          shifts.
        </p>
      )}
      <p>
        Reworking stock uses staff, lab capacity and vehicles. Its length does
        not count towards released output a second time. Multi-skilled staff may
        already be working elsewhere.
      </p>
      <p>
        Delays are relative to requested times and added up per lot. Actual
        downtime can be shorter when orders run in parallel.
      </p>
      {s.events.length > 0 && (
        <>
          <h4>First preparation steps</h4>
          <ol className="sbu-log">
            {s.events
              .slice()
              .sort((a, b) => a.start - b.start)
              .slice(0, 8)
              .map((e, i) => (
                <li key={i}>
                  <time>{at(e.start)}</time>
                  <span>
                    {e.lotId} · {e.resource} · {count(e.end - e.start)} min
                  </span>
                </li>
              ))}
          </ol>
        </>
      )}
    </details>
  );
}
