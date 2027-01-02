import { useState } from "react";
import { Copy, Plus, BookOpen, ArrowRight } from "lucide-react";
import { replaceAsset } from "./geometry";
import { saveMaterial, validMaterials } from "./materials";
import {
  names,
  type Asset,
  type MachineKind,
  type Material,
  type Recipe,
  type Site,
  type Step,
  type RecipeUse,
} from "./model";
import { qty } from "./packaging";
import {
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
import { RecipeSheetPanel } from "./recipe-sheet-panel";
import { mixerProjection } from "./process-helpers";
import { FillingEditor } from "./filling-editor";
import { fillingIssue, fillingMaterial, fillingPlan } from "./resin-filling";
import { RecipeEditor } from "./recipe-editor";
import { saveBase } from "./recipe-library";
import { mixingIssue } from "./mixing-program";
import { procedureMinutes } from "./mixing-editor";
import { RecipeTabs, ProcedureEditor, type RecipeTab } from "./recipe-tabs";
import { recipeUseKey } from "./recipe-groups";
import { RecipeInputs, RecipeMaterial } from "./recipe-material";
import { scaledRecipe } from "./recipe-scaling";
import { scrapIssue } from "./recipe-scrap";

type Machine = Asset & { kind: MachineKind };
type Context = { site: Site; machine: Machine };
type Setup = Context & {
  drafts: RecipeDrafts;
  finish: (result: { site: Site; recipe: Recipe }) => void;
  cancel: () => void;
};

export function NewRecipe({
  site,
  machine,
  drafts,
  cancel,
  finish,
  kind,
  draftId,
}: {
  site: Site;
  machine?: Machine;
  kind: MachineKind;
  draftId: string;
  drafts: RecipeDrafts;
  cancel: () => void;
  finish: (result: { site: Site; operation: RecipeUse }) => void;
}) {
  const saved = drafts.get(draftId);
  const { name, output, inputs, phases, materials, base, siblings, filling } =
    saved ?? emptyRecipe;
  const [sheet, showSheet] = useState(false);
  const [discard, ask] = useState(false);
  const [tab, select] = useState<RecipeTab>("bom");
  const [error, warn] = useState("");
  function update(patch: Partial<RecipeDraft>) {
    const issue = mixingIssue(
      { inputs: patch.inputs ?? inputs, phases: patch.phases ?? phases },
      kind === "mixer",
    );
    if (issue) return warn(issue);
    drafts.update(draftId, patch);
    warn("");
  }
  const draft = {
    ...site,
    materials: [...(site.materials ?? []), ...materials],
  };
  function stage(m: Material) {
    return draft.materials.some((a) => a.id === m.id)
      ? materials
      : [...materials, m];
  }
  const step: Step = {
    id: "draft",
    name,
    inputs,
    kind,
    machines: [],
    rework: [],
    phases,
  };
  const recipe = {
    name,
    inputs,
    phases,
    filling,
    productId: "draft",
    stepId: step.id,
  };
  const material = draft.materials.find((m) => m.id === output);
  const kg = mixerProjection(step, [])?.baseline;
  const plan = material && kg ? fillingPlan(recipe, material, kg) : undefined;
  function submit() {
    try {
      const used = materials.filter(
        (m) => m.id === output || inputs.some((i) => i.materialId === m.id),
      );
      const invalid = fillingIssue(recipe, material, kg);
      if (invalid) {
        select("filling");
        return warn(invalid);
      }
      const data = { name, outputId: output, inputs, phases, filling };
      const next = used.reduce(saveMaterial, site);
      if (!machine) return finish(saveBase(next, kind, data, base, siblings));
      const result = createRecipe(next, machine, data);
      if (!validMaterials(result.site))
        throw new Error(
          "The catalog changed. Check for duplicate or missing materials.",
        );
      finish({ site: result.site, operation: result.recipe });
    } catch (e) {
      warn(e instanceof Error ? e.message : "Check the recipe values.");
    }
  }
  if (sheet && !saved)
    return (
      <RecipeSheetPanel
        site={site}
        cancel={() => showSheet(false)}
        apply={(draft) => {
          update(draft);
          showSheet(false);
        }}
      />
    );
  const location = machine?.name ?? names[kind] + " library";
  const canAdvance = tab === "bom" && !phases.length;
  return (
    <div className="sbr-create">
      <div className="sbma-heading">
        <h3>
          {base ? "Edit base recipe" : "New recipe"} · {location}
        </h3>
        {!saved && (
          <button
            className="sbma-map"
            type="button"
            onClick={() => showSheet(true)}
          >
            <BookOpen size={15} />
            Recipe sheet
          </button>
        )}
        <small>
          {inputs.length} inputs · {phases.length} steps ·{" "}
          {qty(procedureMinutes(step, plan))} min
        </small>
      </div>
      <div className="sbl-fields">
        <label className="sbi-field">
          Recipe name
          <span className="sbi-control">
            <input
              value={name}
              onChange={(e) => update({ name: e.target.value })}
              maxLength={100}
              placeholder="e.g. Resin H5"
            />
          </span>
        </label>
        {base ? (
          <label className="sbi-field">
            Output material
            <span className="sbi-control">
              <input
                readOnly
                value={
                  site.materials?.find((m) => m.id === output)?.name ??
                  "Missing output"
                }
              />
            </span>
          </label>
        ) : (
          <RecipeMaterial
            staged
            site={draft}
            output={output}
            choose={(m) => update({ materials: stage(m), output: m.id })}
          />
        )}
      </div>
      <RecipeTabs
        value={tab}
        onSelect={select}
        bom={
          <>
            <strong>Inputs per {kind === "mixer" ? "batch" : "run"}</strong>
            {inputs.length > 0 && (
              <div className="sbp-process sbr-fields">
                <RecipeInputs
                  step={step}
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
              choose={(m) =>
                update({
                  materials: stage(m),
                  inputs: [...inputs, inputFromMaterial(m)],
                })
              }
            />
          </>
        }
        procedure={
          <ProcedureEditor
            step={step}
            filling={plan}
            update={(s) => update({ phases: s.phases })}
          />
        }
        filling={
          machine &&
          kind === "mixer" && (
            <FillingEditor
              recipe={recipe}
              kg={kg}
              material={material}
              plan={plan}
              save={(next) => update({ filling: next.filling })}
            />
          )
        }
      />
      {error && <span role="alert">{error}</span>}
      {discard && (
        <EquipmentDialog
          title="Discard this recipe?"
          action="Discard draft"
          cancel={() => ask(false)}
          apply={cancel}
        >
          <p>
            Discard the unfinished changes for {location} and any new materials
            in this draft?
          </p>
        </EquipmentDialog>
      )}
      <div className="sbr-actions sbr-draft-actions">
        <small>
          {base
            ? "Existing machine versions stay unchanged."
            : "New materials are saved with the recipe."}
        </small>
        <button type="button" onClick={() => (saved ? ask(true) : cancel())}>
          {saved ? "Discard" : "Cancel"}
        </button>
        {canAdvance ? (
          <button
            type="button"
            className="sbma-primary"
            onClick={() => select("procedure")}
          >
            Next · Procedure <ArrowRight size={15} />
          </button>
        ) : (
          <button type="button" className="sbma-primary" onClick={submit}>
            {base ? "Save base" : "Create recipe"}
          </button>
        )}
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
  const invalidPack =
    scrapIssue(copy, machine.kind) ??
    (copy.filling && fillingIssue(copy, fillingMaterial(site, machine, copy)));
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
      {invalidPack && <span role="alert">{invalidPack}</span>}
      <div className="sbr-actions">
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button
          type="button"
          className="sbma-primary"
          disabled={!!invalidPack}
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
  initialProcedure,
  openLibrary,
}: Context & {
  drafts: RecipeDrafts;
  onChange: (s: Site) => void;
  initialRecipe?: string;
  initialProcedure?: boolean;
  openLibrary: () => void;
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
    return (
      <>
        <div
          className="sbr-actions sbr-methods"
          role="group"
          aria-label="Recipe source"
        >
          <button
            type="button"
            className="sbma-map"
            aria-pressed={mode === "new"}
            onClick={() => setMode("new")}
          >
            <Plus size={15} />
            From scratch
          </button>
          <button type="button" className="sbma-map" onClick={openLibrary}>
            <BookOpen size={15} />
            Use {names[machine.kind].toLowerCase()} recipe
          </button>
          <button
            type="button"
            className="sbma-map"
            aria-pressed={mode === "qualify"}
            onClick={() => setMode("qualify")}
          >
            <Copy size={15} />
            Qualify recipe
          </button>
        </div>
        {mode === "new" ? (
          <NewRecipe
            kind={machine.kind}
            site={site}
            machine={machine}
            draftId={machine.id}
            drafts={drafts}
            cancel={close}
            finish={({ site, operation }) => {
              select(recipeUseKey(operation));
              close();
              onChange(site);
            }}
          />
        ) : (
          <Qualify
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
        )}
      </>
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
      </div>
      <RecipeEditor
        site={site}
        asset={machine}
        initialTab={
          initialRecipe && selected === initialRecipe && initialProcedure
            ? "procedure"
            : undefined
        }
        editMaterial={(m) => onChange(saveMaterial(site, m))}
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
