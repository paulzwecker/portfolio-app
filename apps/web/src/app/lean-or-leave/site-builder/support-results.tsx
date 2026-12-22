import type { SupportSummary } from "./support-runtime";
import "./support.css";

function at(t: number) {
  const day = Math.floor((t + 360) / 1440);
  const local = t + 360 - day * 1440;
  const time =
    String(Math.floor(local / 60)).padStart(2, "0") +
    ":" +
    String(local % 60).padStart(2, "0");
  return (day < 0 ? -day + " T. vorher" : "Tag " + (day + 1)) + " · " + time;
}
const count = (n: number) => n.toLocaleString("de-DE");
export function SupportResults({ summary: s }: { summary?: SupportSummary }) {
  if (!s?.enabled) return null;
  return (
    <details className="sbu-results">
      <summary>
        Unterstützende Prozesse · {count(s.reworkCompleted)} von{" "}
        {count(s.reworkPlanned)} Rollen nachgearbeitet
      </summary>
      <div className="sbu-totals">
        <div>
          <strong>{count(s.intakeTests)} Eingangsprüfungen</strong>
          {count(s.ovenLoads)} Ofenbelegungen
        </div>
        <div>
          <strong>{count(s.ovenWait)} min</strong>Materialverspätung am Mischer
        </div>
        <div>
          <strong>{count(s.creelLoads)} Bestückungen</strong>
          {count(s.creelWait)} min Verspätung am Creel
        </div>
        <div>
          <strong>
            {count(s.reworkPlanned - s.reworkCompleted)} Rollen offen
          </strong>
          {count(s.reworkShifts)} Umspulschichten
        </div>
        <div>
          <strong>{count(s.reworkPersonHours)} Personenstunden</strong>für
          Nacharbeit gebunden
        </div>
        <div>
          <strong>{count(s.freePersonHours)} Personenstunden</strong>mit
          weiterer Qualifikation außerhalb gebuchter Umspulschichten
        </div>
      </div>
      {s.reworkMissing > 0 && (
        <p>
          In {count(s.reworkMissing)} Umspulschichten fehlte qualifiziertes
          Personal.
        </p>
      )}
      <p>
        Nacharbeit aus dem Bestand beansprucht Personal, Labor und Fahrzeuge.
        Ihre Meter zählen nicht erneut zur Gutmenge. Personen mit weiteren
        Qualifikationen können bereits anderswo eingesetzt sein.
      </p>
      <p>
        Verspätungen beziehen sich auf die angeforderten Termine und summieren
        sich je Los. Bei parallel laufenden Aufträgen kann die tatsächliche
        Stillstandszeit kürzer sein.
      </p>
      {s.events.length > 0 && (
        <>
          <h4>Erste Vorbereitungsschritte</h4>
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
