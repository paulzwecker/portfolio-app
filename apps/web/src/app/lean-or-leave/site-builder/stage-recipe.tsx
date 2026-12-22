import { filmPaper } from "./material-balance";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { type Product, type Site, type Step } from "./model";
import { recipeFor } from "./recipes";
import { withStepOutput } from "./sample-plan";
import { recipeUseKey } from "./recipe-groups";
import { qty } from "./packaging";

export type OpenRecipe = (assetId: string, key: string) => void;

// The effective machine definition is read-only here. Only fallback templates
// are edited on the process itself, never a second set of effective values.
export function StageRecipe({
  site,
  product,
  step,
  phases,
  update,
  onOpen,
  children,
}: {
  site: Site;
  product: Product;
  step: Step;
  phases: boolean;
  update: (s: Step) => void;
  onOpen: OpenRecipe;
  children: React.ReactNode;
}) {
  const [picked, pick] = useState<string>();
  if (site.recipeVersion !== 6) return children;
  const assets = site.assets.filter((a) => step.machines.includes(a.id));
  const machine = assets.find((a) => a.id === picked) ?? assets[0];
  const stored = machine && recipeFor(machine, product.id, step.id);
  const recipe = stored && filmPaper(site, step, stored);
  return (
    <div className="sbp-effective">
      {!phases && (
        <label>
          Ausgangsmaterial
          <select
            value={step.outputMaterialId ?? ""}
            onChange={(e) =>
              update(withStepOutput(site, step, e.target.value || undefined))
            }
          >
            <option value="">Noch nicht zugeordnet</option>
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
          Filmposition
          <select
            value={step.bottom ? "bottom" : "top"}
            onChange={(e) =>
              update({ ...step, bottom: e.target.value === "bottom" })
            }
          >
            <option value="top">Oberfilm</option>
            <option value="bottom">Unterfilm</option>
          </select>
        </label>
      )}
      {machine && (
        <label>
          Rezept der Anlage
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
              Referenzlauf · {recipe.web.rolls} × {qty(recipe.web.lengthM)} m
            </p>
          )}
          {phases
            ? recipe.phases.map((p, i) => (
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
            Im Anlageneditor bearbeiten <ArrowUpRight size={16} />
          </button>
        </div>
      ) : (
        <>
          <p>
            Grundrezept für Anlagen ohne eigenes Rezept. Die Zuordnung zum
            Ausgangsmaterial verknüpft den Prüfplan.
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
              Zum Anlageneditor <ArrowUpRight size={16} />
            </button>
          )}
        </>
      )}
    </div>
  );
}
