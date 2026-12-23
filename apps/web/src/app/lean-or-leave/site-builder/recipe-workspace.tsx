import { useState } from "react";
import { Copy, Plus } from "lucide-react";
import { replaceAsset } from "./geometry";
import { saveMaterial } from "./materials";
import type { Asset, MachineKind, Material, Recipe, Site, Step } from "./model";
import { qty } from "./packaging";
import { Materials } from "./process";
import {
  availableOperations,
  createRecipe,
  inputFromMaterial,
  qualifyRecipe,
  transferableRecipes,
} from "./recipe-creation";
import { RecipeEditor } from "./recipe-editor";
import { asUse, recipeUseKey } from "./recipe-groups";
import { RecipeMaterial } from "./recipe-material";
import { scaledRecipe } from "./recipe-scaling";

type Machine = Asset & { kind: MachineKind };
type Context = { site: Site; machine: Machine };
type Setup = Context & {
  finish: (result: { site: Site; recipe: Recipe }) => void;
  cancel: () => void;
};

function NewRecipe({ site, machine, finish, cancel }: Setup) {
  const [name, rename] = useState("");
  const [operation, choose] = useState("");
  const [output, pick] = useState("");
  const [minutes, setMinutes] = useState("");
  const [inputs, setInputs] = useState<Step["inputs"]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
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
    if (!draft.materials.some((a) => a.id === m.id))
      setMaterials([...materials, m]);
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
        finish(
          createRecipe(used.reduce(saveMaterial, site), machine, {
            name,
            outputId: output,
            inputs,
            minutes: Number(minutes.trim().replace(",", ".")),
          }),
        );
      }
    } catch (e) {
      warn(e instanceof Error ? e.message : "Check the recipe values.");
    }
  }
  return (
    <div className="sbr-create">
      <h3>New recipe · {machine.name}</h3>
      <label className="sbi-field">
        Recipe name
        <span className="sbi-control">
          <input
            value={name}
            onChange={(e) => rename(e.currentTarget.value)}
            maxLength={100}
            placeholder="e.g. Resin H5"
          />
        </span>
      </label>
      {!!operations.length && (
        <label className="sbi-field">
          Production route
          <select
            value={operation}
            onChange={(e) => {
              choose(e.currentTarget.value);
              warn("");
            }}
          >
            <option value="">New product and operation</option>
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
            site={draft}
            output={output}
            choose={(m) => {
              stage(m);
              pick(m.id);
            }}
          />
          <label className="sbi-field">
            Production time
            <span className="sbi-control">
              <input
                aria-label="Production time"
                value={minutes}
                onChange={(e) => setMinutes(e.currentTarget.value)}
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
                update={(s) => setInputs(s.inputs)}
              />
            </div>
          )}
          <RecipeMaterial
            site={draft}
            choose={(m) => {
              stage(m);
              setInputs([...inputs, inputFromMaterial(m)]);
            }}
          />
        </>
      )}
      {error && <span role="alert">{error}</span>}
      <div className="sbr-actions">
        <button type="button" onClick={cancel}>
          Cancel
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
  site,
  machine,
  onChange,
  initialRecipe,
}: Context & {
  onChange: (s: Site) => void;
  initialRecipe?: string;
}) {
  const [mode, setMode] = useState<"new" | "qualify">();
  const [selected, select] = useState(initialRecipe);
  if (mode) {
    const Editor = mode === "new" ? NewRecipe : Qualify;
    return (
      <Editor
        site={site}
        machine={machine}
        cancel={() => setMode(undefined)}
        finish={({ site, recipe }) => {
          select(recipeUseKey(recipe));
          setMode(undefined);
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
          New recipe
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
