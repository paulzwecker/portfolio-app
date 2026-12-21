import {
  ArrowDown,
  Check,
  MessageSquare,
  Plus,
  Repeat2,
  TestTube2,
  Trash2,
} from "lucide-react";
import type { SamplePlan, Site, Step } from "./model";
import { exampleSample, sampleLimits, sampleMinutes } from "./sample-plan";
import "./sample-flow.css";

export function SampleFlow({
  site,
  step,
  onChange,
}: {
  site: Site;
  step: Step;
  onChange: (plan: SamplePlan | undefined) => void;
}) {
  const labs = site.assets.filter((a) => a.kind === "lab");
  const plan = step.sample;
  if (!plan) {
    return (
      <>
        <strong>Wertstrom der Laborprobe</strong>
        <p className="sbp-note">
          Verfolge die Probe und die Meldung ans Labor von der Entnahme bis zur
          Freigabe. Du startest mit anpassbaren Beispielwerten.
        </p>
        <button
          className="sbp-add"
          onClick={() =>
            onChange(exampleSample(labs.length === 1 ? labs[0].id : undefined))
          }
        >
          <Plus /> Probenablauf anlegen
        </button>
      </>
    );
  }
  const total = sampleMinutes(plan);
  const delay = plan.notification - plan.transport;
  const update = (patch: Partial<SamplePlan>) =>
    onChange({ ...plan, ...patch });
  const number = (key: keyof typeof sampleLimits, label: string) => {
    const [min, max] = sampleLimits[key];
    return (
      <label className="sbs-value">
        <input
          key={plan[key]}
          type="number"
          inputMode="numeric"
          aria-label={label}
          defaultValue={plan[key]}
          required
          min={min}
          max={max}
          step={1}
          className="sbp-quantity"
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.value = String(plan[key]);
            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const field = e.currentTarget;
            if (!field.validity.valid) field.value = String(plan[key]);
            else if (field.valueAsNumber !== plan[key])
              update({ [key]: field.valueAsNumber });
          }}
        />
        {key === "people" ? "Pers." : "min"}
      </label>
    );
  };
  return (
    <section className="sbs-flow" aria-label="Wertstrom der Laborprobe">
      <div className="sbs-result" aria-live="polite">
        {total === undefined ? (
          labs.length ? (
            "Wähle ein Ziellabor für die Zeitvorschau."
          ) : (
            "Platziere ein Labor auf der Werkskarte für die Zeitvorschau."
          )
        ) : (
          <>
            <div className="sbs-row">
              Bis zur Rückmeldung <strong>{total} min</strong>
            </div>
            <div className="sbs-row">
              Mit einer Wiederholung <b>{2 * total} min</b>
            </div>
          </>
        )}
      </div>
      <p>Gilt für alle freigegebenen Anlagen dieses Arbeitsgangs.</p>
      <div className="sbs-row">
        <b>Entnahme</b>
        {number("people", "Personen für die Entnahme")}
        {number("sampling", "Entnahme in Minuten")}
      </div>
      <div className="sbs-fork">
        <div>
          <b>
            <TestTube2 /> Probentransport
          </b>
          <select
            aria-label="Ziellabor"
            value={plan.labId ?? ""}
            onChange={(e) => update({ labId: e.target.value || undefined })}
          >
            <option value="">Labor wählen</option>
            {labs.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          {number("transport", "Probentransport in Minuten")}
        </div>
        <div>
          <b>
            <MessageSquare /> Meldung
          </b>
          <select
            aria-label="Meldeweg"
            value={plan.channel}
            onChange={(e) =>
              update({
                channel: e.target.value === "digital" ? "digital" : "analog",
              })
            }
          >
            <option value="analog">Analog</option>
            <option value="digital">Digital</option>
          </select>
          {number("notification", "Benachrichtigung in Minuten")}
        </div>
      </div>
      <label className="sbs-row">
        Meldung an
        <input
          key={plan.recipients}
          defaultValue={plan.recipients}
          maxLength={100}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.value = plan.recipients;
            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const recipients = e.currentTarget.value.trim() || plan.recipients;
            e.currentTarget.value = recipients;
            if (recipients !== plan.recipients) update({ recipients });
          }}
        />
      </label>
      <p className="sbs-join">
        <ArrowDown />
        <span>
          Transport und Meldung laufen parallel.{" "}
          {delay > 0
            ? "Die Probe wartet " + delay + " min auf die Meldung."
            : delay < 0
              ? "Die Meldung kommt " + -delay + " min vor der Probe an."
              : "Beide kommen gleichzeitig an."}
        </span>
      </p>
      <div className="sbs-row">
        Einplanung im Labor {number("scheduling", "Einplanung in Minuten")}
      </div>
      <div className="sbs-row">
        Messung {number("measurement", "Messung in Minuten")}
      </div>
      <div className="sbs-row">
        <label>
          Rückmeldung an Anlage
          <select
            aria-label="Rückmeldeweg"
            value={plan.feedbackChannel ?? "analog"}
            onChange={(e) =>
              update({
                feedbackChannel:
                  e.target.value === "digital" ? "digital" : "analog",
              })
            }
          >
            <option value="analog">Analog</option>
            <option value="digital">Digital</option>
          </select>
        </label>
        {number("feedback", "Rückmeldung in Minuten")}
      </div>
      <div className="sbs-fork">
        <div>
          <b>
            <Check /> Gut
          </b>
          Material freigeben
        </div>
        <div>
          <b>
            <Repeat2 /> Schlecht
          </b>
          Erneut beproben
        </div>
      </div>
      <p>
        Gib die Zeiten in ganzen Minuten ein, unabhängig von Besetzung und
        Meldeweg. Die Vorschau berechnet nur die Prüfdauer. Die Produktion kann
        weiterlaufen.
      </p>
      <button className="sbp-delete" onClick={() => onChange(undefined)}>
        <Trash2 /> Probenablauf entfernen
      </button>
    </section>
  );
}
