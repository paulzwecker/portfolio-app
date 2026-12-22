import { useState } from "react";
import { basisSize, projectBom } from "./bom";
import { Field } from "./fields";
import type {
  Asset,
  BomBasis,
  Recipe,
  Site,
  Step,
  WebReference,
} from "./model";
import { qty } from "./packaging";
import { Materials } from "./process";
import { mixerProjection } from "./process-helpers";
import "./bom.css";

type Props = {
  site: Site;
  recipe: Recipe;
  asset: Asset;
  onChange: (recipe: Recipe) => void;
};

function BatchSize({ asset, recipe, onChange, step }: Props & { step: Step }) {
  const size = mixerProjection(step, [asset])?.baseline;
  if (!size)
    return <p>Für die Batchgröße alle Einsatzmengen in kg eintragen.</p>;
  const exceeds = size > asset.capacity + 1e-8;
  return (
    <div className="sbi-card sbb-batch">
      <div className="sbi-pair">
        <Field
          label="Feste Batchgröße"
          value={size}
          min={0.01}
          max={asset.capacity}
          unit="kg"
          save={(kg) =>
            onChange({
              ...recipe,
              inputs: recipe.inputs.map((i) => ({
                ...i,
                amount: (i.amount * kg) / size,
              })),
            })
          }
        />
        <div>
          Technische Kapazität<strong>{qty(asset.capacity)} kg</strong>
        </div>
      </div>
      <p>
        Die Batchgröße entspricht der Summe der Zutaten. Eine Änderung hier
        skaliert alle Mengen im gleichen Verhältnis.
      </p>
      {exceeds && (
        <span role="alert">
          Das Rezept überschreitet die Kapazität um {qty(size - asset.capacity)}{" "}
          kg.
        </span>
      )}
    </div>
  );
}

function RollSettings({
  web,
  save,
}: {
  web: WebReference;
  save: (web: WebReference) => void;
}) {
  return (
    <details className="sbb-settings">
      <summary>
        Grenzen und Referenzlauf · {qty(web.minM)}–{qty(web.maxM)} m
      </summary>
      <div className="sbi-pair">
        <Field
          label="Mindestlänge"
          value={web.minM}
          unit="m"
          min={0.01}
          max={web.lengthM}
          save={(minM) => save({ ...web, minM })}
        />
        <Field
          label="Höchstlänge"
          value={web.maxM}
          unit="m"
          min={web.lengthM}
          max={1_000_000}
          save={(maxM) => save({ ...web, maxM })}
        />
        <Field
          label="Referenzlänge je Rolle"
          value={web.lengthM}
          unit="m"
          min={web.minM}
          max={web.maxM}
          save={(lengthM) => save({ ...web, lengthM })}
        />
        <Field
          label="Bahnbreite"
          value={web.widthM}
          unit="m"
          min={0.01}
          max={1_000_000}
          save={(widthM) => save({ ...web, widthM })}
        />
        <Field
          label="Rollen je Referenzlauf"
          value={web.rolls}
          integer
          min={1}
          max={1_000}
          save={(rolls) => save({ ...web, rolls })}
        />
      </div>
      <p>
        Der Referenzlauf legt Verbrauch und Laufzeit für das Rezept fest. In
        „Aufträge“ lassen sich die Rollenlängen je Auftrag ändern. Film, Tape
        und Slitter für den Referenzlauf aufeinander abstimmen.
      </p>
    </details>
  );
}

export function BomEditor(props: Props) {
  const { site, asset, recipe, onChange } = props;
  const [length, preview] = useState<number>();
  const source = site.products
    .find((p) => p.id === recipe.productId)
    ?.steps.find((s) => s.id === recipe.stepId);
  if (!source) return null;
  const web = recipe.web;
  const step = { ...source, inputs: recipe.inputs };
  const trial = web && {
    ...web,
    lengthM:
      length !== undefined && length >= web.minM && length <= web.maxM
        ? length
        : web.lengthM,
    rolls: 1,
  };
  const projected = trial ? projectBom(recipe, trial) : recipe;
  const rows = web
    ? recipe.inputs.map((i) => ({
        ...i,
        amount: Number((i.amount / basisSize(web, i.basis!)).toPrecision(12)),
      }))
    : recipe.inputs;
  const updateInputs = ({ inputs }: Step) => {
    if (!web) return onChange({ ...recipe, inputs });
    const next = inputs.map((i) => {
      // Preserve exact reference quantities when other rows are edited or deleted.
      const old = rows.indexOf(i);
      if (old >= 0) return recipe.inputs[old];
      const basis = i.basis ?? "roll";
      return { ...i, basis, amount: i.amount * basisSize(web, basis) };
    });
    if (next.every((i) => Number.isFinite(i.amount) && i.amount > 0))
      onChange({ ...recipe, inputs: next });
  };
  return (
    <div className="sbb-editor">
      {asset.kind === "mixer" && <BatchSize {...props} step={step} />}
      {web && trial && (
        <div className="sbi-card sbb-preview">
          <div className="sbi-pair">
            <Field
              label="Vorschau je Rolle"
              unit="m"
              value={trial.lengthM}
              min={web.minM}
              max={web.maxM}
              save={preview}
            />
            <strong aria-live="polite">
              {qty(trial.lengthM * trial.widthM)} m²
              {recipe.speedMPerMinute && (
                <span>
                  {qty(trial.lengthM / recipe.speedMPerMinute)} min Laufzeit
                </span>
              )}
            </strong>
          </div>
          <p>
            Die Vorschau verändert weder Rezept noch Wochenplan. Gespeichert
            sind {web.rolls} × {qty(web.lengthM)} m bei {qty(web.widthM)} m
            Breite.
          </p>
          <RollSettings
            web={web}
            save={(next) => {
              preview(undefined);
              onChange(projectBom(recipe, next));
            }}
          />
        </div>
      )}
      <div className="sbp-process sbr-fields">
        <Materials
          step={{ ...step, inputs: rows }}
          materials={site.materials}
          note={
            web ? (
              <p>
                Verbrauch je Bezugsgröße · Bedarf für eine Rolle mit{" "}
                {qty(trial!.lengthM)} m
              </p>
            ) : (
              false
            )
          }
          update={updateInputs}
          extra={(index) => {
            const item = projected.inputs[index];
            const m = site.materials?.find((m) => m.id === item.materialId);
            return (
              <>
                {web && (
                  <div className="sbb-rate">
                    <select
                      aria-label={"Bezug " + item.name}
                      value={item.basis}
                      onChange={(e) => {
                        const basis = e.target.value as BomBasis;
                        onChange({
                          ...recipe,
                          inputs: recipe.inputs.map((input, i) =>
                            index === i ? { ...input, basis } : input,
                          ),
                        });
                      }}
                    >
                      <option value="m">je Meter</option>
                      <option value="m2">je m²</option>
                      <option value="roll">je Rolle</option>
                    </select>
                    <b>
                      {qty(item.amount)} {item.unit}
                    </b>
                  </div>
                )}
                {m && m.warm > 0 && (
                  <span className="sbb-note">
                    {qty(m.warm)} h vorwärmen · Materialstamm
                  </span>
                )}
                {m?.spoolLengthM && (
                  <span className="sbb-note">
                    {qty(m.spoolLengthM)} m je {m.container} · Materialstamm
                  </span>
                )}
              </>
            );
          }}
        />
      </div>
    </div>
  );
}
