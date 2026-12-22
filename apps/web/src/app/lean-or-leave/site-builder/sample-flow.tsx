import {
  ArrowDown,
  Check,
  MessageSquare,
  Plus,
  Repeat2,
  TestTube2,
  Trash2,
} from "lucide-react";
import type {
  Inspection,
  SamplePlan,
  SampleWorkflow,
  Site,
  Step,
} from "./model";
import {
  exampleSample,
  sampleLimits,
  sampleMinutes,
  inspectionKeys,
  inspectionFrequency,
  resolvedSample,
  sampleMaterial,
  applyMaterialDefaults,
} from "./sample-plan";
import "./sample-flow.css";

export function SampleFlow({
  site,
  step,
  onChange,
}: {
  site: Site;
  step: Step;
  onChange: (plan: SampleWorkflow | undefined) => void;
}) {
  const labs = site.assets.filter((a) => a.kind === "lab");
  const material = sampleMaterial(site, step);
  const inspection = material?.inspection;
  const plan = resolvedSample(site, step);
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
          onClick={() => {
            const start = exampleSample(
              labs.length === 1 ? labs[0].id : undefined,
            );
            onChange(inspection ? applyMaterialDefaults(start) : start);
          }}
        >
          <Plus /> Probenablauf anlegen
        </button>
      </>
    );
  }
  const stored = step.sample!;
  const total = sampleMinutes(plan);
  const delay = plan.notification - plan.transport;
  const update = (patch: Partial<SamplePlan>) =>
    onChange({ ...stored, ...patch });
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
      {material && inspection ? (
        <InspectionSource
          material={material.name}
          inspection={inspection}
          workflow={stored}
          onChange={onChange}
        />
      ) : (
        <>
          {site.recipeVersion === 6 && (
            <p>
              Entnahme und Messung sind hier lokal hinterlegt.{" "}
              {material
                ? "Unter Materialien kannst du für " +
                  material.name +
                  " einen Prüfplan anlegen."
                : "Für einen gemeinsamen Prüfplan ein Ausgangsmaterial zuweisen."}
            </p>
          )}
          <div className="sbs-row">
            <b>Entnahme</b>
            {number("people", "Personen für die Entnahme")}
            {number("sampling", "Entnahme in Minuten")}
          </div>
        </>
      )}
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
        Messung{" "}
        {inspection ? (
          <b>{plan.measurement} min</b>
        ) : (
          number("measurement", "Messung in Minuten")
        )}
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

const deviations = {
  people: ["Personen", "Pers."],
  sampling: ["Entnahme", "min"],
  measurement: ["Messung", "min"],
};

function InspectionSource({
  material,
  inspection,
  workflow,
  onChange,
}: {
  material: string;
  inspection: Inspection;
  workflow: SampleWorkflow;
  onChange: (value: SampleWorkflow) => void;
}) {
  const count = inspectionKeys.filter(
    (key) => workflow[key] !== undefined,
  ).length;
  return (
    <div className="sbs-source">
      <b>Prüfplan · {material}</b>
      <p>
        {inspection.method} · {inspection.quantity.toLocaleString("de-DE")}{" "}
        {inspection.unit} · {inspectionFrequency(inspection)}
      </p>
      {inspectionKeys.map((key) => (
        <div key={key} className="sbs-row">
          {deviations[key][0]}
          <span>
            {workflow[key] !== undefined && (
              <span className="sbs-deviation">
                Abweichung · Standard {inspection[key]} →{" "}
              </span>
            )}
            <b>
              {workflow[key] ?? inspection[key]} {deviations[key][1]}
            </b>
          </span>
        </div>
      ))}
      <details>
        <summary>
          {count
            ? "Abweichungen bearbeiten (" + count + ")"
            : "Abweichung festlegen"}
        </summary>
        <p>
          Nur für diesen Arbeitsgang im gewählten Produkt. Ein leeres Feld
          übernimmt den Wert aus „Materialien“.
        </p>
        {inspectionKeys.map((key) => (
          <label className="sbs-row" key={key}>
            {deviations[key][0]}
            <span className="sbs-value">
              <input
                key={workflow[key] ?? "default"}
                type="number"
                inputMode="numeric"
                aria-label={deviations[key][0] + " abweichend"}
                min={sampleLimits[key][0]}
                max={sampleLimits[key][1]}
                step={1}
                placeholder={String(inspection[key])}
                defaultValue={workflow[key] ?? ""}
                onKeyDown={(event) => {
                  if (event.key === "Escape")
                    event.currentTarget.value = String(workflow[key] ?? "");
                  if (event.key === "Enter" || event.key === "Escape")
                    event.currentTarget.blur();
                }}
                onBlur={(event) => {
                  const input = event.currentTarget;
                  if (!input.validity.valid) {
                    input.value = String(workflow[key] ?? "");
                    return;
                  }
                  const value = input.value ? input.valueAsNumber : undefined;
                  if (value === workflow[key]) return;
                  const next = { ...workflow };
                  if (value === undefined) delete next[key];
                  else next[key] = value;
                  onChange(next);
                }}
              />
              {deviations[key][1]}
            </span>
          </label>
        ))}
        {count > 0 && (
          <button
            type="button"
            className="sbp-add"
            onClick={() => onChange(applyMaterialDefaults(workflow))}
          >
            Prüfplan wieder übernehmen
          </button>
        )}
      </details>
    </div>
  );
}
