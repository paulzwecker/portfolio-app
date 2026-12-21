import { useState } from "react";
import { Copy, RotateCcw } from "lucide-react";
import type { Asset, Recipe, Site, Step } from "./model";
import { Materials, Phases } from "./process";
import { mixerProjection } from "./process-helpers";
import { copyRecipe, recipeFor } from "./recipes";
import "./recipe.css";

export function RecipeEditor({
  asset,
  site,
  onChange,
}: {
  asset: Asset;
  site: Site;
  onChange: (recipes: Recipe[]) => void;
}) {
  const [selected, select] = useState<string>();
  const choices = site.products.flatMap((product) =>
    product.steps
      .filter((step) => step.machines.includes(asset.id))
      .map((step) => ({
        key: JSON.stringify([product.id, step.id]),
        product,
        step,
        recipe: recipeFor(asset, product.id, step.id),
      })),
  );
  const current =
    choices.find((c) => c.key === selected) ??
    choices.find((c) => c.recipe) ??
    choices[0];
  if (!current) {
    return (
      <p>
        Gib diese Anlage unter „Prozesse“ für einen Arbeitsgang frei, um ein
        Rezept anzulegen.
      </p>
    );
  }
  const { product, step, recipe } = current;
  const recipes = asset.recipes ?? [];
  const save = (next: Recipe) =>
    onChange(
      recipe
        ? recipes.map((r) => (r === recipe ? next : r))
        : [...recipes, next],
    );
  const template = recipe ?? copyRecipe(asset, product.id, step);
  const localStep = {
    ...step,
    inputs: template.inputs,
    phases: template.phases,
  };
  const batch = mixerProjection(localStep, [asset]);
  const update = ({ inputs, phases }: Step) =>
    save({ ...template, inputs, phases });

  return (
    <>
      <label className="sbi-field">
        Rezept für
        <select value={current.key} onChange={(e) => select(e.target.value)}>
          {choices.map((c) => (
            <option key={c.key} value={c.key}>
              {c.product.name} · {c.step.name}
              {c.recipe ? " (eigen)" : ""}
            </option>
          ))}
        </select>
      </label>
      {recipe ? (
        <>
          <label className="sbi-field">
            Rezeptname
            <span className="sbi-control">
              <input
                key={JSON.stringify([current.key, recipe.name])}
                defaultValue={recipe.name}
                maxLength={100}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    e.currentTarget.value = recipe.name;
                  }
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const name = e.target.value.trim() || recipe.name;
                  e.target.value = name;
                  if (name !== recipe.name) save({ ...recipe, name });
                }}
              />
            </span>
          </label>
          <p>
            Dieses Rezept gilt nur für {asset.name}. Änderungen am Grundrezept
            werden hier nicht übernommen.
          </p>
          <strong>Stückliste</strong>
          <div className="sbp-process sbr-fields">
            <Materials
              step={localStep}
              materials={site.materials}
              update={update}
            />
          </div>
          {batch && (
            <p aria-live="polite">
              Rezeptmenge {batch.baseline.toLocaleString("de-DE")} kg ·
              Nutzmenge {asset.capacity.toLocaleString("de-DE")} kg je Batch
            </p>
          )}
          <strong>Phasen</strong>
          <div className="sbp-process sbr-fields">
            <Phases step={localStep} update={update} />
          </div>
          <button
            type="button"
            className="sbi-danger"
            onClick={() => {
              select(current.key);
              onChange(recipes.filter((r) => r !== recipe));
            }}
          >
            <RotateCcw size={15} /> Grundrezept verwenden
          </button>
        </>
      ) : (
        <>
          <div className="sbi-card">
            <strong>Grundrezept · {template.phases.length} Phasen</strong>
            {template.inputs.map((item, i) => (
              <div className="sbi-phase" key={i}>
                <span>{item.name}</span>
                <b>
                  {item.amount.toLocaleString("de-DE", {
                    maximumSignificantDigits: 7,
                  })}{" "}
                  {item.unit}
                </b>
              </div>
            ))}
            {!template.inputs.length && <p>Noch kein Material hinterlegt.</p>}
            {batch && (
              <p>
                Auf {asset.capacity.toLocaleString("de-DE")} kg je Batch
                skaliert.
              </p>
            )}
          </div>
          <p>
            Lege für {asset.name} eine eigene Kopie von Stückliste und Phasen
            an.
          </p>
          <button
            type="button"
            className="sbi-add"
            onClick={() => save(template)}
          >
            <Copy size={15} /> Rezept anlegen
          </button>
        </>
      )}
    </>
  );
}
