import { scrapKg } from "./web-scrap";
import { filmPaper } from "./material-balance";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { type Product, type Site, type Step } from "./model";
import { fillingMaterial, fillingPlan } from "./resin-filling";
import { mass } from "./batch-routes";
import { recipeFor } from "./recipes";
import { withStepOutput } from "./sample-plan";
import { recipeUseKey } from "./recipe-groups";
import { qty } from "./packaging";
import { procedureRows } from "./mixing-editor";

export type OpenRecipe = (assetId: string, key: string) => void;

// The effective machine definition is read-only here. Only fallback templates
// are edited on the process itself, never a second set of effective values.
export function StageRecipe({
  site,
  product,
  initialMachine,
  step,
  phases,
  update,
  onOpen,
  children,
}: {
  site: Site;
  product: Product;
  initialMachine?: string;
  step: Step;
  phases: boolean;
  update: (s: Step) => void;
  onOpen: OpenRecipe;
  children: React.ReactNode;
}) {
  const [picked, pick] = useState(initialMachine);
  if (site.recipeVersion !== 6) return children;
  const assets = site.assets.filter((a) => step.machines.includes(a.id));
  const machine = assets.find((a) => a.id === picked) ?? assets[0];
  const stored = machine && recipeFor(machine, product.id, step.id);
  const recipe = stored && filmPaper(site, step, stored);
  const material = recipe?.filling && fillingMaterial(site, machine, recipe);
  const kg = recipe?.filling && mass(recipe.inputs, machine.capacity);
  const filling =
    material && kg
      ? fillingPlan(recipe, material, kg - scrapKg(recipe))
      : undefined;
  return (
    <div className="sbp-effective">
      {!phases && (
        <label>
          Output material
          <select
            value={step.outputMaterialId ?? ""}
            onChange={(e) =>
              update(withStepOutput(site, step, e.target.value || undefined))
            }
          >
            <option value="">Unassigned</option>
            {site.materials?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!phases && step.kind === "film" && (
        <label>
          Film position
          <select
            value={step.bottom ? "bottom" : "top"}
            onChange={(e) =>
              update({ ...step, bottom: e.target.value === "bottom" })
            }
          >
            <option value="top">Top film</option>
            <option value="bottom">Bottom film</option>
          </select>
        </label>
      )}
      {machine && (
        <label>
          Equipment recipe
          <select value={machine.id} onChange={(e) => pick(e.target.value)}>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {recipe && machine ? (
        <div className="sbp-effective-card">
          <strong>{recipe.name}</strong>
          {recipe.web && (
            <p>
              Reference run · {recipe.web.rolls} × {qty(recipe.web.lengthM)} m
            </p>
          )}
          {filling && (
            <p>
              Filling · {filling.containers} × {filling.container} ·{" "}
              {filling.slots} {filling.slots === 1 ? "slot" : "slots"} · Last
              container {qty(filling.lastKg)} kg
            </p>
          )}
          {phases
            ? procedureRows(recipe, filling).map((p, i) => (
                <div key={i}>
                  <span>{p.name}</span>
                  <b>{qty(p.minutes)} min</b>
                </div>
              ))
            : recipe.inputs.map((item, i) => (
                <div key={i}>
                  <span>{item.name}</span>
                  <b>
                    {qty(item.amount)} {item.unit}
                  </b>
                </div>
              ))}
          <button
            className="sbp-add"
            onClick={() =>
              onOpen(
                machine.id,
                recipeUseKey({ productId: product.id, stepId: step.id }),
              )
            }
          >
            Edit in equipment editor <ArrowUpRight size={16} />
          </button>
        </div>
      ) : (
        <>
          <p>
            Base recipe for machines without a custom recipe. Assign an output
            material to link its test plan.
          </p>
          {children}
          {machine && (
            <button
              className="sbp-add"
              onClick={() =>
                onOpen(
                  machine.id,
                  recipeUseKey({ productId: product.id, stepId: step.id }),
                )
              }
            >
              Open equipment editor <ArrowUpRight size={16} />
            </button>
          )}
        </>
      )}
    </div>
  );
}
