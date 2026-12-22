import { useState } from "react";
import { Copy, RotateCcw } from "lucide-react";
import { BomEditor } from "./bom-editor";
import { withBom } from "./bom";
import {
  attachRecipe,
  compatibleRecipes,
  asUse,
  recipeGroups,
  separateRecipe,
  recipeUseKey,
} from "./recipe-groups";
import { bindRecipe } from "./model";
import { Field } from "./fields";
import type {
  Asset,
  Material,
  Packaging,
  Product,
  Recipe,
  Site,
  Step,
} from "./model";
import { drumPacking, mouldPacking, packBatch, qty } from "./packaging";
import { Materials, Phases } from "./process";
import { mixerProjection } from "./process-helpers";
import { acceptsMaterial } from "./places";
import { copyRecipe, timedRecipe, webLength } from "./recipes";
import "./recipe.css";

// A mixer can make different resins. Use only a catalog material explicitly
// linked to this product's pickup flow, never the first recipe ingredient.
function outputMaterial(site: Site, product: Product, mixer: Asset) {
  const outputs = new Map(
    site.assets
      .filter((a) => a.kind === "outbound" && a.place?.machineId === mixer.id)
      .map((a) => [a.id, a.place]),
  );
  const ids = new Set<string>();
  for (const flow of product.flows ?? []) {
    if (
      flow.kind === "material" &&
      flow.materialId &&
      "assetId" in flow.from &&
      flow.from.assetId === mixer.id &&
      "assetId" in flow.to &&
      acceptsMaterial(outputs.get(flow.to.assetId), flow.materialId)
    )
      ids.add(flow.materialId);
  }
  if (ids.size === 1)
    return site.materials?.find(
      (m) => ids.has(m.id) && m.unit.trim().toLowerCase() === "kg",
    );
}

function PackagingEditor({
  kg,
  packaging,
  material,
  save,
}: {
  kg?: number;
  packaging?: Packaging;
  material?: Material;
  save: (packaging?: Packaging) => void;
}) {
  const packed =
    kg && (packaging || material)
      ? packBatch(kg, material?.quantity ?? kg, packaging)
      : undefined;
  return (
    <div className="sbi-card sbr-packaging">
      <strong>Abfüllung</strong>
      <label className="sbi-field">
        Gebinde nach dem Mischen
        <select
          value={packaging?.kind ?? "standard"}
          onChange={(e) => {
            const kind = e.target.value;
            save(
              kind === "drums"
                ? { ...drumPacking }
                : kind === "moulds"
                  ? { ...mouldPacking }
                  : undefined,
            );
          }}
        >
          <option value="standard">Wie im Materialstamm</option>
          <option value="drums">Fässer auf Paletten</option>
          <option value="moulds">Gussformen in Kisten</option>
        </select>
      </label>
      {packaging?.kind === "drums" && (
        <div className="sbr-pack-fields">
          <Field
            label="Max. je Fass"
            value={packaging.kgPerDrum}
            unit="kg"
            min={0.01}
            max={1_000_000}
            save={(kgPerDrum) => save({ ...packaging, kgPerDrum })}
          />
          <Field
            label="Fässer je Palette"
            value={packaging.drumsPerPallet}
            integer
            min={1}
            max={1_000_000}
            save={(drumsPerPallet) => save({ ...packaging, drumsPerPallet })}
          />
        </div>
      )}
      {packaging?.kind === "moulds" && (
        <Field
          label="Max. Harz je Kiste (netto)"
          value={packaging.kgPerBox}
          unit="kg"
          min={0.01}
          max={1_000_000}
          save={(kgPerBox) => save({ ...packaging, kgPerBox })}
        />
      )}
      {!packaging && material && (
        <p>
          {material.name} · {material.quantity.toLocaleString("de-DE")} kg je{" "}
          {material.container}
        </p>
      )}
      <div aria-live="polite">
        {packed ? (
          <div className="sbr-packed">
            <strong>{packed.summary}</strong>
            <span>{packed.detail}</span>
          </div>
        ) : (
          <p>
            {kg
              ? "Für die Vorschau im Wertstrom und am Abholplatz dasselbe Harz in kg wählen."
              : "Für die Vorschau alle Rezeptmengen in kg eintragen."}
          </p>
        )}
      </div>
    </div>
  );
}

export function RecipeEditor({
  asset,
  site,
  onChange,
  initialRecipe,
}: {
  initialRecipe?: string;
  asset: Asset;
  site: Site;
  onChange: (recipes: Recipe[]) => void;
}) {
  const [selected, select] = useState(initialRecipe);
  const choices = recipeGroups(site, asset);
  const modern = site.recipeVersion === 6;
  const current =
    choices.find(
      (c) =>
        c.key === selected ||
        c.uses.some((u) => recipeUseKey(asUse(u)) === selected),
    ) ??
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
        : [
            ...recipes,
            modern
              ? withBom(bindRecipe(next, current.uses.map(asUse)), asset)
              : next,
          ],
    );
  const template = recipe
    ? timedRecipe(recipe)
    : copyRecipe(asset, product.id, step);
  const localStep = {
    ...step,
    inputs: template.inputs,
    phases: template.phases,
  };
  const batch = mixerProjection(localStep, [asset]);
  const length = webLength(template);
  const update = ({ inputs, phases }: Step) => {
    const next = { ...template, inputs, phases };
    if (
      !webLength(next) ||
      phases.filter((p) => p.name === "Produktion").length !== 1
    )
      delete next.speedMPerMinute;
    save(timedRecipe(next));
  };

  return (
    <>
      <label className="sbi-field">
        Rezept für
        <select
          aria-label="Rezept für"
          value={current.key}
          onChange={(e) => select(e.target.value)}
        >
          {choices.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
              {!modern && c.recipe
                ? " (eigen)"
                : !c.recipe
                  ? " (Grundrezept)"
                  : ""}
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
          {modern && current.uses.length > 1 ? (
            <details className="sbr-uses">
              <summary>
                {current.uses.length} Arbeitsgänge nutzen dieses Rezept
              </summary>
              <p>
                Änderungen gelten für alle aufgeführten Arbeitsgänge auf{" "}
                {asset.name}. Für eine Abweichung kannst du einen davon lösen.
              </p>
              {current.uses.map((u) => (
                <div key={recipeUseKey(asUse(u))}>
                  <span>
                    {u.product.name} · {u.step.name}
                  </span>
                  <button
                    type="button"
                    aria-label={
                      "Arbeitsgang lösen · " +
                      u.product.name +
                      " · " +
                      u.step.name
                    }
                    onClick={() => {
                      select(recipeUseKey(asUse(u)));
                      onChange(
                        separateRecipe(
                          recipes,
                          recipe,
                          asUse(u),
                          u.step.name + " · " + asset.name,
                        ),
                      );
                    }}
                  >
                    Lösen
                  </button>
                </div>
              ))}
            </details>
          ) : (
            !modern && (
              <p>
                Dieses Rezept gilt nur für {asset.name}. Änderungen am
                Grundrezept werden hier nicht übernommen.
              </p>
            )
          )}
          {modern && asset.kind === "film" && (
            <label className="sbi-field">
              Trägerpapier für den Unterfilm
              <select
                value={recipe.bottomPaperId ?? ""}
                onChange={(e) =>
                  save({
                    ...recipe,
                    bottomPaperId: e.target.value || undefined,
                  })
                }
              >
                <option value="">Wie Oberfilm in der Stückliste</option>
                {site.materials
                  ?.filter((m) => m.unit.trim().toLowerCase() === "m")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <strong>
            {modern && asset.kind === "film"
              ? "Stückliste · Oberfilm"
              : "Stückliste"}
          </strong>
          {modern ? (
            <BomEditor
              key={"bom-" + asset.id + current.key}
              site={site}
              recipe={template}
              asset={asset}
              onChange={(next) => save(timedRecipe(next))}
            />
          ) : (
            <div className="sbp-process sbr-fields">
              <Materials
                step={localStep}
                materials={site.materials}
                update={update}
              />
            </div>
          )}
          {!modern && batch && (
            <p aria-live="polite">
              Rezeptmenge {batch.baseline.toLocaleString("de-DE")} kg ·
              Nutzmenge {asset.capacity.toLocaleString("de-DE")} kg je Batch
            </p>
          )}
          {asset.kind === "mixer" && (
            <PackagingEditor
              key={"packing-" + asset.id + current.key}
              kg={batch?.baseline}
              material={outputMaterial(site, product, asset)}
              packaging={recipe.packaging}
              save={(packaging) => save({ ...recipe, packaging })}
            />
          )}
          {asset.kind !== "mixer" &&
            length &&
            template.phases.filter((p) => p.name === "Produktion").length ===
              1 && (
              <div className="sbi-card">
                {recipe.speedMPerMinute ? (
                  <>
                    <Field
                      label="Bahngeschwindigkeit"
                      unit="m/min"
                      min={0.01}
                      max={10000}
                      value={recipe.speedMPerMinute}
                      save={(speedMPerMinute) =>
                        save(timedRecipe({ ...template, speedMPerMinute }))
                      }
                    />
                    <p>
                      {qty(length)} m je {recipe.web ? "Referenzlauf" : "Rolle"}{" "}
                      · {qty(length / recipe.speedMPerMinute)} min Produktion.
                      {!recipe.web &&
                        " Die Länge folgt der ersten Meterposition in der Stückliste."}
                    </p>
                    <button
                      type="button"
                      className="sbi-add"
                      onClick={() =>
                        save({ ...template, speedMPerMinute: undefined })
                      }
                    >
                      Minuten manuell festlegen
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="sbi-add"
                    onClick={() =>
                      save(
                        timedRecipe({
                          ...template,
                          speedMPerMinute: asset.capacity,
                        }),
                      )
                    }
                  >
                    Mit Bahngeschwindigkeit rechnen
                  </button>
                )}
              </div>
            )}
          <strong>Phasen</strong>
          <div className="sbp-process sbr-fields">
            <Phases
              step={localStep}
              update={update}
              timed={!!recipe.speedMPerMinute}
            />
          </div>
          <button
            type="button"
            className="sbi-danger"
            onClick={() => {
              select(current.key);
              onChange(recipes.filter((r) => r !== recipe));
            }}
          >
            <RotateCcw size={15} />{" "}
            {modern && current.uses.length > 1
              ? "Für alle " +
                current.uses.length +
                " Arbeitsgänge auf Grundrezept zurücksetzen"
              : "Grundrezept verwenden"}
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
          {modern &&
            compatibleRecipes(site, asset, current).map((existing) => (
              <button
                type="button"
                className="sbi-add"
                key={recipeUseKey(existing)}
                onClick={() => {
                  select(recipeUseKey(existing));
                  onChange(attachRecipe(recipes, existing, current));
                }}
              >
                „{existing.name}“ mitverwenden
              </button>
            ))}
          {modern && current.uses.length > 1 && (
            <p>
              Das Rezept gilt für {current.uses.length} Arbeitsgänge auf dieser
              Anlage.
            </p>
          )}
          <p>
            Lege für {asset.name} eine eigene Kopie von Stückliste und Phasen
            an.
            {asset.kind === "mixer" &&
              " Hier kannst du dann die Abfüllung in Fässer oder Gussformen festlegen."}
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
