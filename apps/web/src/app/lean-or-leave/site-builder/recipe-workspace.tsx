import { useLayoutEffect, useRef, useState } from "react";
import { Copy, Plus } from "lucide-react";
import { replaceAsset } from "./geometry";
import { saveMaterial, validMaterials } from "./materials";
import type { Asset, MachineKind, Material, Recipe, Site } from "./model";
import { qty } from "./packaging";
import { Materials } from "./process";
import {
  availableOperations,
  createRecipe,
  inputFromMaterial,
  qualifyRecipe,
  transferableRecipes,
} from "./recipe-creation";
import { EquipmentDialog } from "./machines-dialog";
import {
  emptyRecipe,
  type RecipeDrafts,
  type RecipeDraft,
} from "./recipe-drafts";
import { RecipeEditor } from "./recipe-editor";
import { asUse, recipeUseKey } from "./recipe-groups";
import { RecipeMaterial } from "./recipe-material";
import { scaledRecipe } from "./recipe-scaling";

type Machine = Asset & { kind: MachineKind };
type Context = { site: Site; machine: Machine };
type Setup = Context & {
  drafts: RecipeDrafts;
  finish: (result: { site: Site; recipe: Recipe }) => void;
  cancel: () => void;
};

function NewRecipe({ site, machine, finish, cancel, drafts }: Setup) {
  const form = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    form.current?.scrollIntoView({ block: "start" });
  }, []);
  const saved = drafts.get(machine.id);
  const { name, operation, output, minutes, inputs, materials } =
    saved ?? emptyRecipe;
  const [discard, ask] = useState(false);
  function update(patch: Partial<RecipeDraft>) {
    drafts.update(machine.id, patch);
    warn("");
  }
  const [error, warn] = useState("");
  const operations = availableOperations(site, machine);
  const existing = operations.find(
    (row) => recipeUseKey(asUse(row)) === operation,
  );
  const draft = {
    ...site,
    materials: [...(site.materials ?? []), ...materials],
  };
  function stage(m: Material) {
    return draft.materials.some((a) => a.id === m.id)
      ? materials
      : [...materials, m];
  }
  function submit() {
    try {
      if (operation) {
        if (!existing) return warn("Choose an available operation.");
        finish(
          createRecipe(site, machine, { name, operation: asUse(existing) }),
        );
      } else {
        const used = materials.filter(
          (m) => m.id === output || inputs.some((i) => i.materialId === m.id),
        );
        const result = createRecipe(used.reduce(saveMaterial, site), machine, {
          name,
          outputId: output,
          inputs,
          minutes: Number(minutes.trim().replace(",", ".")),
        });
        if (!validMaterials(result.site)) {
          return warn(
            "The material catalog changed. Check for duplicate names and reselect any renamed or missing materials.",
          );
        }
        finish(result);
      }
    } catch (e) {
      warn(e instanceof Error ? e.message : "Check the recipe values.");
    }
  }
  return (
    <div className="sbr-create" ref={form}>
      <h3>New recipe · {machine.name}</h3>
      <p className="sbr-uses">
        Draft in this tab only. Create the recipe to add it and its new
        materials to the plant.
      </p>
      <label className="sbi-field">
        Recipe name
        <span className="sbi-control">
          <input
            value={name}
            onChange={(e) => update({ name: e.currentTarget.value })}
            maxLength={100}
            placeholder="e.g. Resin H5"
          />
        </span>
      </label>
      {(operations.length > 0 || !!operation) && (
        <label className="sbi-field">
          Production route
          <select
            value={operation}
            onChange={(e) => update({ operation: e.currentTarget.value })}
          >
            <option value="">New product and operation</option>
            {operation && !existing && (
              <option value={operation} disabled>
                Operation unavailable
              </option>
            )}
            {operations.map((row) => {
              const key = recipeUseKey(asUse(row));
              return (
                <option value={key} key={key}>
                  {row.product.name} · {row.step.name}
                </option>
              );
            })}
          </select>
        </label>
      )}
      {operation ? (
        <p>
          {(inputs.length > 0 || output || minutes) && (
            <b>
              Only the selected operation will be used. Switch back to “New
              product and operation” to keep your custom inputs.{" "}
            </b>
          )}
          This creates an editable copy of the operation’s base recipe and
          approves {machine.name} for this operation. Existing delivery
          permissions stay unchanged.
        </p>
      ) : (
        <>
          <p>
            This also creates a product with one operation in Processes. Use the
            same name to find it there and connect the rest of the route.
          </p>
          <RecipeMaterial
            staged
            site={draft}
            output={output}
            choose={(m) => {
              update({ materials: stage(m), output: m.id });
            }}
          />
          <label className="sbi-field">
            Production time
            <span className="sbi-control">
              <input
                aria-label="Production time"
                value={minutes}
                onChange={(e) => update({ minutes: e.currentTarget.value })}
                inputMode="decimal"
                placeholder="Minutes per run"
              />
              <span>min</span>
            </span>
          </label>
          <strong>
            Bill of materials · per {machine.kind === "mixer" ? "batch" : "run"}
          </strong>
          {inputs.length > 0 && (
            <div className="sbp-process sbr-fields">
              <Materials
                step={{
                  id: "draft",
                  name,
                  inputs,
                  kind: machine.kind,
                  machines: [machine.id],
                  rework: [],
                  phases: [],
                }}
                materials={draft.materials}
                note={false}
                add={false}
                update={(s) => update({ inputs: s.inputs })}
              />
            </div>
          )}
          <RecipeMaterial
            staged
            site={draft}
            choose={(m) => {
              update({
                materials: stage(m),
                inputs: [...inputs, inputFromMaterial(m)],
              });
            }}
          />
        </>
      )}
      {error && <span role="alert">{error}</span>}
      {discard && (
        <EquipmentDialog
          title="Discard this recipe?"
          action="Discard draft"
          cancel={() => ask(false)}
          apply={cancel}
        >
          <p>
            The unfinished recipe on {machine.name} and its new materials will
            be lost.
          </p>
        </EquipmentDialog>
      )}
      <div className="sbr-actions sbr-draft-actions">
        <button type="button" onClick={() => (saved ? ask(true) : cancel())}>
          {saved ? "Discard" : "Cancel"}
        </button>
        <button type="button" className="sbma-primary" onClick={submit}>
          Create recipe
        </button>
      </div>
    </div>
  );
}

function Qualify({ site, machine, finish, cancel }: Setup) {
  const [key, select] = useState("");
  const transfers = transferableRecipes(site, machine);
  const id = (r: (typeof transfers)[number]) =>
    JSON.stringify([r.source.id, recipeUseKey(r.recipe)]);
  const selected = transfers.find((r) => id(r) === key) ?? transfers[0];
  if (!selected)
    return (
      <>
        <p>All available recipes already have a local version.</p>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </>
    );
  const { source, recipe, uses } = selected;
  const copy = scaledRecipe(source, machine, recipe, uses);
  const kg =
    copy.inputs.every((i) => i.unit.trim().toLowerCase() === "kg") &&
    copy.inputs.length > 0;
  return (
    <div className="sbr-create">
      <h3>Qualify recipe · {machine.name}</h3>
      <label className="sbi-field">
        Source recipe
        <select
          value={id(selected)}
          onChange={(e) => select(e.currentTarget.value)}
        >
          {transfers.map((t) => (
            <option key={id(t)} value={id(t)}>
              {t.source.name} · {t.recipe.name}
            </option>
          ))}
        </select>
      </label>
      <div className="sbi-card sbr-transfer" aria-live="polite">
        <strong>
          {source.name} → {machine.name} · {uses.length}{" "}
          {uses.length === 1 ? "operation" : "operations"}
        </strong>
        {machine.kind === "mixer" ? (
          <p>
            {kg
              ? `Scale ${qty(recipe.inputs.reduce((sum, i) => sum + i.amount, 0))} kg to ${qty(machine.capacity)} kg. Keep ingredient proportions and phase times.`
              : "Mixed or missing units. Input quantities stay unchanged. Check the batch size before use."}
          </p>
        ) : (
          <p>
            {copy.speedMPerMinute
              ? `Set speed to ${qty(copy.speedMPerMinute)} m/min using the source recipe’s share of rated speed.`
              : "Production minutes scale with rated speed."}{" "}
            Roll sizes, materials and handling times stay unchanged.
            {recipe.uncertainty?.speed && (
              <>
                {" "}
                Speed stays fixed until you set a distribution on {machine.name}
                .
              </>
            )}
          </p>
        )}
      </div>
      <p>
        Only operations without a local recipe are added. Edit the new copy here
        and approve any new delivery routes in Processes.
      </p>
      <div className="sbr-actions">
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button
          type="button"
          className="sbma-primary"
          onClick={() => finish(qualifyRecipe(site, machine, source, recipe))}
        >
          Qualify on {machine.name}
        </button>
      </div>
    </div>
  );
}

export function RecipeWorkspace({
  drafts,
  site,
  machine,
  onChange,
  initialRecipe,
}: Context & {
  drafts: RecipeDrafts;
  onChange: (s: Site) => void;
  initialRecipe?: string;
}) {
  const pending = drafts.get(machine.id);
  const [mode, setMode] = useState<"new" | "qualify" | undefined>(
    pending && !initialRecipe ? "new" : undefined,
  );
  function close() {
    if (mode === "new") drafts.update(machine.id);
    setMode(undefined);
  }
  const [selected, select] = useState(initialRecipe);
  if (mode) {
    const Editor = mode === "new" ? NewRecipe : Qualify;
    return (
      <Editor
        site={site}
        machine={machine}
        drafts={drafts}
        cancel={close}
        finish={({ site, recipe }) => {
          select(recipeUseKey(recipe));
          close();
          onChange(site);
        }}
      />
    );
  }
  return (
    <>
      <div className="sbr-actions">
        <button
          type="button"
          className="sbma-primary"
          onClick={() => setMode("new")}
        >
          <Plus size={16} />
          {pending ? "Resume draft" : "New recipe"}
        </button>
        {transferableRecipes(site, machine).length > 0 && (
          <button
            type="button"
            className="sbma-map"
            onClick={() => setMode("qualify")}
          >
            <Copy size={15} />
            Qualify recipe
          </button>
        )}
      </div>
      <RecipeEditor
        site={site}
        asset={machine}
        selected={selected}
        select={select}
        onChange={(recipes, material) => {
          const base = material ? saveMaterial(site, material) : site;
          onChange(replaceAsset(base, machine, { ...machine, recipes }));
        }}
      />
    </>
  );
}
