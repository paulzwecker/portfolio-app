import { productionTestEnabled } from "./inspection-triggers";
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
import { LabWorkEditor } from "./lab-work-editor";
import { exampleLabWork } from "./lab-protocol";
import "./sample-flow.css";
import { SourceDistribution } from "./source-distribution";
import { setDistribution } from "./distribution-keys";
import { distributionLabel, originLabels } from "./distribution";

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
  if (!productionTestEnabled(inspection))
    return (
      <p className="sbp-note">
        To use this sample flow, select After production under Test plan in
        Materials.
      </p>
    );
  const plan = resolvedSample(site, step);
  if (!plan) {
    return (
      <>
        <strong>Lab sample value stream</strong>
        <p className="sbp-note">
          Follow the sample and lab notification from collection to release.
          Start with example settings you can adjust.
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
          <Plus /> Create sample flow
        </button>
      </>
    );
  }
  const stored = step.sample!;
  const total = sampleMinutes(plan);
  const delay = plan.notification - plan.transport;
  const update = (patch: Partial<SamplePlan>) =>
    onChange({ ...stored, ...patch });
  const profile = (
    key: Exclude<keyof typeof sampleLimits, "people"> | "failure",
    label: string,
  ) => (
    <SourceDistribution
      rate={key === "failure" ? "Per dispatch" : "Per sample"}
      label={label}
      field={key}
      domain={key === "failure" ? "failure" : "time"}
      unit={key === "failure" ? "%" : "min"}
      nominal={key === "failure" ? 0 : plan[key]}
      settings={stored.uncertainty}
      save={(uncertainty) => update({ uncertainty })}
    />
  );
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
        {key === "people" ? "People" : "min"}
      </label>
    );
  };
  return (
    <section className="sbs-flow" aria-label="Lab sample value stream">
      <div className="sbs-result" aria-live="polite">
        {total === undefined ? (
          labs.length ? (
            "Choose a destination lab to preview the timing."
          ) : (
            "Place a lab on the plant map to preview the timing."
          )
        ) : (
          <>
            <div className="sbs-row">
              Time to feedback <strong>{total} min</strong>
            </div>
            <div className="sbs-row">
              With one repeat <b>{2 * total} min</b>
            </div>
          </>
        )}
      </div>
      <p>Applies to every machine approved for this operation.</p>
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
              Sampling and testing settings are local to this operation.{" "}
              {material
                ? "Create a test plan for " +
                  material.name +
                  " under Materials."
                : "Assign an output material to share a test plan."}
            </p>
          )}
          <div className="sbs-row">
            <b>Collection</b>
            {number("people", "People collecting the sample")}
            {number("sampling", "Collection time in minutes")}
            {profile("sampling", "Sample collection")}
          </div>
        </>
      )}
      <div className="sbs-fork">
        <div>
          <b>
            <TestTube2 /> Sample transport
          </b>
          <select
            aria-label="Destination lab"
            value={plan.labId ?? ""}
            onChange={(e) => update({ labId: e.target.value || undefined })}
          >
            <option value="">Choose a lab</option>
            {labs.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <div className="sbs-row">
            {number("transport", "Sample transport in minutes")}
            {profile("transport", "Sample transport")}
          </div>
          <div className="sbs-row">
            Failure risk
            {profile("failure", "Sample transport failure")}
          </div>
        </div>
        <div>
          <b>
            <MessageSquare /> Notification
          </b>
          <select
            aria-label="Channel"
            value={plan.channel}
            onChange={(e) =>
              update({
                channel: e.target.value === "digital" ? "digital" : "analog",
              })
            }
          >
            <option value="analog">Analogue</option>
            <option value="digital">Digital</option>
          </select>
          <div className="sbs-row">
            {number("notification", "Notification time in minutes")}
            {profile("notification", "Lab notification")}
          </div>
        </div>
      </div>
      <label className="sbs-row">
        Notify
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
          Transport and notification run in parallel.{" "}
          {delay > 0
            ? "The sample waits " + delay + " min for the notification."
            : delay < 0
              ? "The notification arrives " + -delay + " min before the sample."
              : "Both arrive at the same time."}
        </span>
      </p>
      <div className="sbs-row">
        Lab scheduling {number("scheduling", "Scheduling time in minutes")}
        {profile("scheduling", "Lab scheduling")}
      </div>
      <div className="sbs-row">
        Measurement{" "}
        {inspection ? (
          <b>{plan.measurement} min</b>
        ) : (
          <>
            {number("measurement", "Test time in minutes")}
            {profile("measurement", "Lab measurement")}
          </>
        )}
      </div>
      <div className="sbs-source">
        <label className="sbs-row">
          Require Lab staff
          <input
            type="checkbox"
            checked={!!plan.labWork}
            onChange={(e) =>
              update({
                labWork: e.target.checked ? { ...exampleLabWork } : undefined,
              })
            }
          />
        </label>
        {plan.labWork ? (
          <LabWorkEditor
            value={plan.labWork}
            onChange={(labWork) => update({ labWork })}
          />
        ) : (
          <p>
            Only a bench is booked. Enable to try {exampleLabWork.preparation}{" "}
            min of preparation, automatic measurement and{" "}
            {exampleLabWork.review} min of review. Edit the times to match your
            Lab. Sample collection is scheduled separately.
          </p>
        )}
      </div>
      <div className="sbs-row">
        <label>
          Feedback to the machine
          <select
            aria-label="Feedback channel"
            value={plan.feedbackChannel ?? "analog"}
            onChange={(e) =>
              update({
                feedbackChannel:
                  e.target.value === "digital" ? "digital" : "analog",
              })
            }
          >
            <option value="analog">Analogue</option>
            <option value="digital">Digital</option>
          </select>
        </label>
        {number("feedback", "Feedback time in minutes")}
        {profile("feedback", "Feedback")}
      </div>
      <div className="sbs-fork">
        <div>
          <b>
            <Check /> Pass
          </b>
          Release material
        </div>
        <div>
          <b>
            <Repeat2 /> Fail
          </b>
          Resample
        </div>
      </div>
      <p>
        Enter whole minutes regardless of staffing or channel. The preview only
        calculates inspection time. Production can continue.
      </p>
      <button className="sbp-delete" onClick={() => onChange(undefined)}>
        <Trash2 /> Remove sample flow
      </button>
    </section>
  );
}

const deviations = {
  people: ["people", "People"],
  sampling: ["Collection", "min"],
  measurement: ["Measurement", "min"],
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
      <b>Test plan · {material}</b>
      <p>
        {inspection.method} · {inspection.quantity.toLocaleString("en-GB")}{" "}
        {inspection.unit} · {inspectionFrequency(inspection)}
      </p>
      {inspectionKeys.map((key) => (
        <div key={key} className="sbs-row">
          {deviations[key][0]}
          <span>
            {workflow[key] !== undefined && (
              <span className="sbs-deviation">
                Override · Default {inspection[key]} →{" "}
              </span>
            )}
            <b>
              {workflow[key] ?? inspection[key]} {deviations[key][1]}
            </b>
            {workflow[key] === undefined && inspection.uncertainty?.[key] && (
              <small title={inspection.uncertainty[key].note}>
                {" "}
                · Materials · {distributionLabel(
                  inspection.uncertainty[key],
                )} · {originLabels[inspection.uncertainty[key].origin]}
              </small>
            )}
          </span>
          {key !== "people" && workflow[key] !== undefined && (
            <SourceDistribution
              rate="Per sample"
              label={deviations[key][0] + " · Operation"}
              nominal={workflow[key]}
              field={key}
              settings={workflow.uncertainty}
              save={(uncertainty) => onChange({ ...workflow, uncertainty })}
            />
          )}
        </div>
      ))}
      <details>
        <summary>
          {count ? "Edit overrides (" + count + ")" : "Set override"}
        </summary>
        <p>
          Only applies to this operation for the selected product. Leave a field
          blank to use the value from Materials.
        </p>
        {inspectionKeys.map((key) => (
          <label className="sbs-row" key={key}>
            {deviations[key][0]}
            <span className="sbs-value">
              <input
                key={workflow[key] ?? "default"}
                type="number"
                inputMode="numeric"
                aria-label={deviations[key][0] + " override"}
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
                  if (value === undefined) {
                    delete next[key];
                    next.uncertainty = setDistribution(next.uncertainty, key);
                  } else next[key] = value;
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
            Revert to test plan
          </button>
        )}
      </details>
    </div>
  );
}
