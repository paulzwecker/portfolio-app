import { useState } from "react";
import { RecipeInputs, RecipeMaterial } from "./recipe-material";
import { StorageHelp } from "./storage-help";
import { basisSize, projectBom } from "./bom";
import { Field } from "./fields";
import { scrapBasis, scrapMinutes } from "./recipe-scrap";
import { productionRecipe, grossWebMetres, scrapMetres } from "./web-scrap";
import { rescaleChecks } from "./mixing-program";
import type {
  Asset,
  BomBasis,
  Material,
  Recipe,
  Site,
  Step,
  WebReference,
} from "./model";
import { qty } from "./packaging";
import { mixerProjection } from "./process-helpers";
import "./bom.css";

type Props = {
  site: Site;
  recipe: Recipe;
  asset: Asset;
  onChange: (recipe: Recipe) => void;
  editMaterial?: (material: Material) => void;
  addInput: (material: Material) => void;
};

function BatchSize({ asset, recipe, onChange, step }: Props & { step: Step }) {
  const size = mixerProjection(step, [asset])?.baseline;
  if (!size)
    return (
      <p>
        {recipe.inputs.length
          ? "Enter all input quantities in kg to calculate the batch size."
          : "Choose a material to start this batch."}
      </p>
    );
  const exceeds = size > asset.capacity + 1e-8;
  return (
    <div className="sbi-card sbb-batch">
      <div className="sbi-pair">
        <Field
          label="Fixed batch size"
          value={size}
          min={0.01}
          max={asset.capacity}
          unit="kg"
          save={(kg) => {
            const inputs = recipe.inputs.map((i) => ({
              ...i,
              amount: (i.amount * kg) / size,
            }));
            onChange({
              ...recipe,
              inputs,
              phases: rescaleChecks(recipe.inputs, inputs, recipe.phases),
            });
          }}
        />
        <div>
          <StorageHelp label="Technical capacity">
            The mixer sets the upper limit. Changing the batch size scales all
            ingredients proportionally, including any simulated shortfall.
          </StorageHelp>
          <strong>{qty(asset.capacity)} kg</strong>
        </div>
      </div>
      {exceeds && (
        <span role="alert">
          Recipe exceeds capacity by {qty(size - asset.capacity)} kg.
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
        Limits and reference run · {qty(web.minM)}–{qty(web.maxM)} m
      </summary>
      <div className="sbi-pair">
        <Field
          label="Minimum length"
          value={web.minM}
          unit="m"
          min={0.01}
          max={web.lengthM}
          save={(minM) => save({ ...web, minM })}
        />
        <Field
          label="Maximum length"
          value={web.maxM}
          unit="m"
          min={web.lengthM}
          max={1_000_000}
          save={(maxM) => save({ ...web, maxM })}
        />
        <Field
          label="Reference length per roll"
          value={web.lengthM}
          unit="m"
          min={web.minM}
          max={web.maxM}
          save={(lengthM) => save({ ...web, lengthM })}
        />
        <Field
          label="Web width"
          value={web.widthM}
          unit="m"
          min={0.01}
          max={1_000_000}
          save={(widthM) => save({ ...web, widthM })}
        />
        <Field
          label="Rolls per reference run"
          value={web.rolls}
          integer
          min={1}
          max={1_000}
          save={(rolls) => save({ ...web, rolls })}
        />
      </div>
      <p>
        The reference run sets recipe consumption and run time. Change roll
        lengths per order under “Orders”. Align the film, tape and slitter
        settings for the reference run.
      </p>
    </details>
  );
}

function RunScrap({ asset, recipe, onChange }: Props) {
  const basis = scrapBasis(recipe, asset.kind);
  if (!basis) return null;
  const { fields, net, gross, unit, scope } = basis;
  const extra = scrapMinutes(recipe);
  return (
    <section className="sbi-card sbb-scrap" aria-label="Production scrap">
      <StorageHelp
        label={"Scrap per " + (recipe.web ? "reference run" : scope)}
      >
        Startup scrap occurs before the first usable output. Changeover scrap is
        the discarded tail after the last usable output, even without a product
        change.{" "}
        {recipe.web
          ? "Both apply once across all rolls. The extra length takes time and material. A fixed film pair may yield fewer complete tape rolls."
          : "Both reduce the usable quantity of this " + scope + "."}{" "}
        If several recipes share a name on this machine, use the “Recipe for”
        label in chat.
      </StorageHelp>
      <div className="sbi-pair">
        {fields.map((key, i) => (
          <Field
            key={key}
            label={i ? "Changeover scrap" : "Startup scrap"}
            value={recipe[key] ?? 0}
            unit={unit}
            min={0}
            max={1_000_000}
            save={(v) => onChange({ ...recipe, [key]: v })}
          />
        ))}
      </div>
      <span className="sbb-note" aria-live="polite">
        {qty(gross)} {unit} gross · {qty(net)} {unit} usable
        {!!extra && " · +" + qty(extra) + " min production"}
      </span>
    </section>
  );
}

export function BomEditor(props: Props) {
  const { site, asset, recipe, onChange, editMaterial } = props;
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
  const projected = trial
    ? productionRecipe(projectBom(recipe, trial))
    : recipe;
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
      {asset.kind === "mixer" && (
        <div className="sbb-controls">
          <BatchSize {...props} step={step} />
          <RecipeMaterial site={site} choose={props.addInput} />
        </div>
      )}
      {web && trial && (
        <div className="sbi-card sbb-preview">
          <div className="sbi-pair">
            <Field
              label="Preview per roll"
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
                  {qty(grossWebMetres(projected) / recipe.speedMPerMinute)} min
                  run time
                </span>
              )}
            </strong>
          </div>
          <StorageHelp
            label={`Reference run · ${web.rolls} × ${qty(web.lengthM)} m at ${qty(web.widthM)} m width`}
          >
            The preview leaves the saved recipe and weekly plan unchanged.
          </StorageHelp>
          <RollSettings
            web={web}
            save={(next) => {
              preview(undefined);
              onChange(projectBom(recipe, next));
            }}
          />
        </div>
      )}
      <RunScrap {...props} />
      <div className="sbp-process sbr-fields">
        <RecipeInputs
          add={false}
          projected={projected.inputs}
          editMaterial={editMaterial}
          step={{ ...step, inputs: rows }}
          materials={site.materials}
          note={
            web ? (
              <p>
                Consumption per unit · Requirement for a roll of{" "}
                {qty(trial!.lengthM)} m
                {!!scrapMetres(recipe) &&
                  " · Includes both losses for a single-roll run"}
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
                      aria-label={"Basis " + item.name}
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
                      <option value="m">per metre</option>
                      <option value="m2">per m²</option>
                      <option value="roll">per roll</option>
                    </select>
                    <b>
                      {qty(item.amount)} {item.unit}
                    </b>
                  </div>
                )}
                {m && m.warm > 0 && (
                  <span className="sbb-note">
                    {qty(m.warm)} h preheating · material master
                  </span>
                )}
                {m?.spoolLengthM && (
                  <span className="sbb-note">
                    {qty(m.spoolLengthM)} m per {m.container} · Material master
                  </span>
                )}
              </>
            );
          }}
        />
      </div>
      {asset.kind !== "mixer" && (
        <RecipeMaterial site={site} choose={props.addInput} />
      )}
    </div>
  );
}
