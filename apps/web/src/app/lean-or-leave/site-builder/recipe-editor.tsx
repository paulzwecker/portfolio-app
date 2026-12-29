import { handoffs, sourceAsset } from "./storage-uses";
import { Copy, RotateCcw } from "lucide-react";
import { FieldPreview } from "./assistant-preview";
import { targetId } from "./assistant-model";
import { mixerCycle } from "./recipe-scaling";
import { BomEditor } from "./bom-editor";
import { withBom } from "./bom";
import { useState } from "react";
import { MaterialLoad, RecipeMaterial, RecipeInputs } from "./recipe-material";
import { MaterialDialog } from "./materials-editor";
import { inputFromMaterial } from "./recipe-creation";
import {
  attachRecipe,
  compatibleRecipes,
  asUse,
  recipeGroups,
  separateRecipe,
  recipeUseKey,
} from "./recipe-groups";
import { bindRecipe, isProductionPhase } from "./model";
import { Field } from "./fields";
import { SourceDistribution } from "./source-distribution";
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
import { ProcedureEditor, RecipeTabs, type RecipeTab } from "./recipe-tabs";
import { StorageHelp } from "./storage-help";
import { mixerProjection } from "./process-helpers";
import { handoffAccepts } from "./places";
import { copyRecipe, timedRecipe, webLength } from "./recipes";
import "./recipe.css";

// A mixer can make different resins. Use only a catalog material explicitly
// linked to this product's pickup flow, never the first recipe ingredient.
function outputMaterial(site: Site, product: Product, mixer: Asset) {
  const outputs = handoffs(site).filter(
    (a) =>
      a.kind === "outbound" &&
      (!a.place?.machineId || a.place.machineId === mixer.id),
  );
  const ids = new Set<string>();
  for (const flow of product.flows ?? []) {
    const pickupId = "assetId" in flow.to ? flow.to.assetId : undefined;
    if (
      flow.kind === "material" &&
      flow.materialId &&
      "assetId" in flow.from &&
      flow.from.assetId === mixer.id &&
      "assetId" in flow.to &&
      outputs.some(
        (a) =>
          sourceAsset(site, a).id === pickupId &&
          handoffAccepts(site, a, flow.materialId!),
      )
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
  edit,
  save,
}: {
  kg?: number;
  packaging?: Packaging;
  material?: Material;
  edit?: (material: Material) => void;
  save: (packaging?: Packaging) => void;
}) {
  const packed =
    kg && packaging
      ? packBatch(kg, material?.quantity ?? kg, packaging)
      : undefined;
  return (
    <div className="sbi-card sbr-packaging">
      <label className="sbi-field">
        Packaging after mixing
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
          <option value="standard">Use material master</option>
          <option value="drums">Drums on pallets</option>
          <option value="moulds">Moulds in crates</option>
        </select>
      </label>
      {packaging?.kind === "drums" && (
        <div className="sbr-pack-fields">
          <Field
            label="Max. per drum"
            value={packaging.kgPerDrum}
            unit="kg"
            min={0.01}
            max={1_000_000}
            save={(kgPerDrum) => save({ ...packaging, kgPerDrum })}
          />
          <Field
            label="Drums per pallet"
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
          label="Max. resin per crate (net)"
          value={packaging.kgPerBox}
          unit="kg"
          min={0.01}
          max={1_000_000}
          save={(kgPerBox) => save({ ...packaging, kgPerBox })}
        />
      )}
      {!packaging && material && (
        <MaterialLoad
          material={material}
          unit="kg"
          amount={kg}
          edit={edit && (() => edit(material))}
        />
      )}
      <div aria-live="polite">
        {packed ? (
          <div className="sbr-packed">
            <strong>{packed.summary}</strong>
            <span>{packed.detail}</span>
          </div>
        ) : (
          (!kg || !material) && (
            <p>
              {kg
                ? "Choose an output in kg in Processes or specify the packaging here."
                : "Enter every recipe quantity in kg to preview."}
            </p>
          )
        )}
      </div>
    </div>
  );
}

export function RecipeEditor({
  asset,
  site,
  onChange,
  selected,
  select,
  initialTab,
  editMaterial,
}: {
  selected?: string;
  initialTab?: RecipeTab;
  editMaterial?: (material: Material) => void;
  select: (key: string) => void;
  asset: Asset;
  site: Site;
  onChange: (recipes: Recipe[], material?: Material) => void;
}) {
  const [editing, edit] = useState<Material>();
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
      <p>Create a recipe or approve this machine for an existing operation.</p>
    );
  }
  const { product, step, recipe } = current;
  const recipes = asset.recipes ?? [];
  const save = (next: Recipe, material?: Material) =>
    onChange(
      recipe
        ? recipes.map((r) => (r === recipe ? next : r))
        : [
            ...recipes,
            modern
              ? withBom(bindRecipe(next, current.uses.map(asUse)), asset)
              : next,
          ],
      material,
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
  const addInput = (material: Material) => {
    const row = inputFromMaterial(material);
    const input = template.web
      ? { ...row, basis: "roll" as const, amount: template.web.rolls }
      : row;
    const updated = timedRecipe({
      ...template,
      inputs: [...template.inputs, input],
    });
    save(
      updated,
      site.materials?.some((m) => m.id === material.id) ? undefined : material,
    );
  };
  const length = webLength(template);
  const cycle = asset.kind === "mixer" ? mixerCycle(template) : undefined;
  const update = ({ inputs, phases }: Step) => {
    const next = { ...template, inputs, phases };
    if (!webLength(next) || phases.filter(isProductionPhase).length !== 1) {
      delete next.speedMPerMinute;
      if (asset.kind !== "mixer" || !mixerCycle(next)) delete next.uncertainty;
    }
    save(timedRecipe(next));
  };

  return (
    <>
      <div className="sbr-heading">
        <label className="sbi-field">
          Recipe for
          <select
            aria-label="Recipe for"
            value={current.key}
            onChange={(e) => select(e.target.value)}
          >
            {choices.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
                {!modern && c.recipe
                  ? " (custom)"
                  : !c.recipe
                    ? " (base recipe)"
                    : ""}
              </option>
            ))}
          </select>
        </label>
        {recipe && (
          <label className="sbi-field">
            Recipe name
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
        )}
      </div>
      {recipe ? (
        <>
          {modern && current.uses.length > 1 ? (
            <details className="sbr-uses">
              <summary>
                {current.uses.length} operations use this recipe
              </summary>
              <p>
                Changes apply to all listed operations on {asset.name}. Detach
                an operation to customise its recipe.
              </p>
              {current.uses.map((u) => (
                <div key={recipeUseKey(asUse(u))}>
                  <span>
                    {u.product.name} · {u.step.name}
                  </span>
                  <button
                    type="button"
                    aria-label={
                      "Detach operation · " +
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
                    Detach
                  </button>
                </div>
              ))}
            </details>
          ) : (
            !modern && (
              <p>
                This recipe only applies to {asset.name}. Changes to the base
                recipe won’t carry over.
              </p>
            )
          )}
          <RecipeTabs
            key={asset.id + current.key}
            initial={initialTab}
            bom={
              <>
                {modern && asset.kind === "film" && (
                  <label className="sbi-field">
                    Release paper for the bottom film
                    <select
                      value={recipe.bottomPaperId ?? ""}
                      onChange={(e) =>
                        save({
                          ...recipe,
                          bottomPaperId: e.target.value || undefined,
                        })
                      }
                    >
                      <option value="">
                        Same as the top film in the bill of materials
                      </option>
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
                {modern && asset.kind === "film" && <strong>Top film</strong>}
                {modern ? (
                  <BomEditor
                    key={"bom-" + asset.id + current.key}
                    site={site}
                    recipe={template}
                    addInput={addInput}
                    editMaterial={editMaterial && edit}
                    asset={asset}
                    onChange={(next) => save(timedRecipe(next))}
                  />
                ) : (
                  <div className="sbp-process sbr-fields">
                    <RecipeInputs
                      editMaterial={editMaterial && edit}
                      step={localStep}
                      add={false}
                      materials={site.materials}
                      update={update}
                    />
                  </div>
                )}
                {!modern && <RecipeMaterial site={site} choose={addInput} />}
                {!modern && batch && (
                  <p aria-live="polite">
                    Recipe quantity {batch.baseline.toLocaleString("en-GB")} kg
                    · Usable quantity {asset.capacity.toLocaleString("en-GB")}{" "}
                    kg per batch
                  </p>
                )}
              </>
            }
            procedure={
              <>
                {asset.kind !== "mixer" &&
                  length &&
                  template.phases.filter(isProductionPhase).length === 1 && (
                    <div className="sbi-card">
                      {recipe.speedMPerMinute ? (
                        <>
                          <Field
                            label="Web speed"
                            unit="m/min"
                            min={0.01}
                            max={10000}
                            value={recipe.speedMPerMinute}
                            save={(speedMPerMinute) =>
                              save(
                                timedRecipe({ ...template, speedMPerMinute }),
                              )
                            }
                          />
                          <SourceDistribution
                            rate="Per operation"
                            label={"Web speed · " + recipe.name}
                            nominal={recipe.speedMPerMinute}
                            domain="speed"
                            unit="m/min"
                            field="speed"
                            compact={false}
                            settings={recipe.uncertainty}
                            save={(uncertainty) =>
                              save({ ...template, uncertainty })
                            }
                          />
                          <p>
                            {qty(length)} m per{" "}
                            {recipe.web ? "Reference run" : "Roll"} ·{" "}
                            {qty(length / recipe.speedMPerMinute)} min of
                            production.
                            {!recipe.web &&
                              " The first item measured in metres in the bill of materials determines the length."}
                          </p>
                          <button
                            type="button"
                            className="sbi-add"
                            onClick={() =>
                              save({
                                ...template,
                                speedMPerMinute: undefined,
                                uncertainty: undefined,
                              })
                            }
                          >
                            Set minutes manually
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
                          Calculate from web speed
                        </button>
                      )}
                    </div>
                  )}
                {cycle && (
                  <div className="twin-cycle">
                    <strong>Mixing cycle · {qty(cycle.minutes)} min</strong>
                    <SourceDistribution
                      label={"Mixing cycle · " + recipe.name}
                      field="cycle"
                      nominal={cycle.minutes}
                      rate="Per batch"
                      settings={recipe.uncertainty}
                      save={(uncertainty) => save({ ...template, uncertainty })}
                    />
                    <StorageHelp label="Cycle time">
                      Only Production varies. The other phases take{" "}
                      {qty(cycle.fixed)} min. Cleaning is separate.
                    </StorageHelp>
                    <FieldPreview
                      id={targetId(
                        "cycle",
                        asset.id,
                        recipe.productId,
                        recipe.stepId,
                      )}
                    />
                  </div>
                )}
                <ProcedureEditor
                  step={localStep}
                  update={update}
                  timed={!!recipe.speedMPerMinute}
                />
              </>
            }
            filling={
              asset.kind === "mixer" && (
                <PackagingEditor
                  key={"packing-" + asset.id + current.key}
                  kg={batch?.baseline}
                  material={
                    step.outputMaterialId
                      ? site.materials?.find(
                          (m) => m.id === step.outputMaterialId,
                        )
                      : outputMaterial(site, product, asset)
                  }
                  edit={editMaterial && edit}
                  packaging={recipe.packaging}
                  save={(packaging) => save({ ...recipe, packaging })}
                />
              )
            }
          />
          {editing && editMaterial && (
            <MaterialDialog
              editing
              site={site}
              initial={editing}
              save={(m) => {
                editMaterial(m);
                edit(undefined);
              }}
              cancel={() => edit(undefined)}
            />
          )}
          <details className="sbr-reset">
            <summary>
              <RotateCcw size={15} /> Reset recipe
            </summary>
            <p>
              Restore the original ingredients, phases and timing for{" "}
              {asset.name}.
            </p>
            <button
              type="button"
              className="sbi-danger"
              onClick={() => {
                select(current.key);
                onChange(recipes.filter((r) => r !== recipe));
              }}
            >
              {modern && current.uses.length > 1
                ? "Restore the base recipe for all " +
                  current.uses.length +
                  " operations"
                : "Use base recipe"}
            </button>
          </details>
        </>
      ) : (
        <>
          <div className="sbi-card">
            <strong>Base recipe · {template.phases.length} Phases</strong>
            {template.inputs.map((item, i) => (
              <div className="sbi-phase" key={i}>
                <span>{item.name}</span>
                <b>
                  {item.amount.toLocaleString("en-GB", {
                    maximumSignificantDigits: 7,
                  })}{" "}
                  {item.unit}
                </b>
              </div>
            ))}
            {!template.inputs.length && <p>No materials assigned yet.</p>}
            {batch && (
              <p>
                Scaled to {asset.capacity.toLocaleString("en-GB")} kg per batch.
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
                “{existing.name}” · Use this recipe too
              </button>
            ))}
          {modern && current.uses.length > 1 && (
            <p>
              This recipe applies to {current.uses.length} operations on this
              machine.
            </p>
          )}
          <p>
            Give {asset.name} its own copy of the bill of materials and phases.
            {asset.kind === "mixer" &&
              " Then choose whether to fill drums or moulds."}
          </p>
          <button
            type="button"
            className="sbi-add"
            onClick={() => save(template)}
          >
            <Copy size={15} /> Create recipe
          </button>
        </>
      )}
    </>
  );
}
