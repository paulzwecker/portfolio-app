import { useContext, useId, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ClipboardCheck,
  BookOpen,
  MapPin,
  Plus,
  Repeat2,
  Search,
} from "lucide-react";
import {
  FieldPreview,
  ObjectPreviews,
  PreviewContext,
  useAssetMark,
  useAssistantLocation,
} from "./assistant-preview";
import { targetId } from "./assistant-model";
import { ChangeoverEditor } from "./changeover-editor";
import { createAsset } from "./example";
import { contained, replaceAsset } from "./geometry";
import { Field } from "./fields";
import { assignQualification, positionMachine, requiredKg } from "./machines";
import {
  mixerOutputIssue,
  previewApproval,
  previewMixerOutput,
} from "./machines-approval";
import { evidence, statusLabels } from "./intake-provenance";
import { EquipmentDialog } from "./machines-dialog";
import { qty } from "./packaging";
import type { RecipeDrafts } from "./recipe-drafts";
import type { WeekPlan } from "./week-model";
import { Maintenance } from "./maintenance";
import {
  isMachine,
  machineKinds,
  names,
  units,
  type Asset,
  type MachineKind,
  type Site,
} from "./model";
import {
  asUse,
  outputLabel,
  qualificationGroups,
  recipeUseKey,
} from "./recipe-groups";
import { RecipeWorkspace } from "./recipe-workspace";
import type { Variable } from "./distribution-catalog";
import { icons } from "./symbols";
import "./inspector.css";
import "./machines.css";

type Props = {
  site: Site;
  previous?: Site;
  plan?: WeekPlan;
  drafts: RecipeDrafts;
  onChange: (site: Site) => void;
  onLocate: (id: string) => void;
  machineId?: string;
  initialRecipe?: string;
  initialCleaning?: boolean;
  initialCell?: Variable["cell"];
  onBackToProcess?: () => void;
  onSelect: (id: string) => void;
};
type Machine = Asset & { kind: MachineKind };

function NewMachine({
  site,
  add,
  cancel,
}: {
  site: Site;
  add: (a: Asset) => void;
  cancel: () => void;
}) {
  const [kind, choose] = useState<MachineKind>("mixer");
  const [name, rename] = useState(() => createAsset("mixer", site.assets).name);
  const [error, warn] = useState("");
  const taken = site.assets.some((a) => a.name === name.trim());
  return (
    <form
      className="sbma-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || taken) return;
        const asset = positionMachine(site, {
          ...createAsset(kind, site.assets),
          name: name.trim(),
        });
        if (asset) add(asset);
        else
          warn(
            "There is no room for this footprint. Enlarge the site or add the equipment on the plant map.",
          );
      }}
    >
      <h2>New equipment</h2>
      <label className="sbi-field">
        Equipment type
        <select
          value={kind}
          onChange={(e) => {
            const next = e.currentTarget.value as MachineKind;
            if (name === createAsset(kind, site.assets).name)
              rename(createAsset(next, site.assets).name);
            choose(next);
            warn("");
          }}
        >
          {machineKinds.map((k) => (
            <option key={k} value={k}>
              {names[k]}
            </option>
          ))}
        </select>
      </label>
      <label className="sbi-field">
        Equipment name
        <span className="sbi-control">
          <input
            value={name}
            onChange={(e) => rename(e.target.value)}
            maxLength={60}
            required
            aria-invalid={taken}
          />
        </span>
      </label>
      {taken && <span role="alert">This name is taken.</span>}
      {error && <span role="alert">{error}</span>}
      <p>
        The plant map will use the first available space. You can move the
        equipment later.
      </p>
      <div className="sbi-row">
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button
          className="sbma-primary"
          type="submit"
          disabled={!name.trim() || taken}
        >
          Add
        </button>
      </div>
    </form>
  );
}

function Qualifications({
  site,
  machine,
  onChange,
  rework = false,
  plan,
  previous,
}: Pick<Props, "site" | "onChange" | "plan" | "previous"> & {
  machine: Machine;
  rework?: boolean;
}) {
  const [review, ask] = useState<
    ReturnType<typeof previewApproval> & { newOperation?: string }
  >();
  const [outputId, selectOutput] = useState("");
  const field = rework ? "rework" : "machines";
  if (!rework && site.recipeVersion === 6 && machine.kind !== "rewinder") {
    const groups = qualificationGroups(site, machine);
    const count = groups.filter((g) =>
      g.some((u) => u.step.machines.includes(machine.id)),
    ).length;
    const mixer = machine.kind === "mixer";
    const existing = new Set(groups.map((g) => g[0].step.outputMaterialId));
    const available = mixer
      ? (site.materials?.filter((m) => !existing.has(m.id)) ?? [])
      : [];
    const output = available.find((m) => m.id === outputId);
    const issue = output && mixerOutputIssue(machine, output);
    return (
      <details className="sbma-qualifications" open={mixer && !count}>
        <summary data-intake-field="approval">
          <ClipboardCheck size={18} /> Approved materials · {count}
        </summary>
        {!groups.length && !available.length && (
          <p>
            {mixer
              ? "Add the resin you make in Materials with a container quantity in kg. Then return here to approve it for this mixer."
              : "Start by adding an operation with an output material under “Processes”."}
          </p>
        )}
        <div className="sbma-options">
          {groups.map((g) => {
            const active = g.filter((u) =>
              u.step.machines.includes(machine.id),
            ).length;
            const material =
              mixer &&
              site.materials?.find((m) => m.id === g[0].step.outputMaterialId);
            const problem =
              material &&
              active !== g.length &&
              mixerOutputIssue(machine, material);
            return (
              <label key={recipeUseKey(asUse(g[0]))}>
                <input
                  type="checkbox"
                  checked={active === g.length}
                  disabled={!!problem}
                  ref={(el) => {
                    if (el) el.indeterminate = active > 0 && active < g.length;
                  }}
                  onChange={(e) => {
                    ask(
                      previewApproval(
                        site,
                        machine,
                        g,
                        e.currentTarget.checked,
                        plan,
                        previous,
                      ),
                    );
                  }}
                />
                <span>
                  {outputLabel(site, g[0].step)}
                  {problem && <small>{problem}</small>}
                  {g.length > 1 && (
                    <small>
                      {active}/{g.length} Operations
                    </small>
                  )}
                </span>
              </label>
            );
          })}
        </div>
        {!!groups.length && (
          <p>
            Review recipes and delivery permissions before applying a change.
            Adjust individual routes in Processes.
          </p>
        )}
        {available.length > 0 && (
          <>
            <div className="sbma-output">
              <label className="sbi-field">
                Mixer output material
                <select
                  aria-label="Mixer output material"
                  value={output?.id ?? ""}
                  onChange={(e) => selectOutput(e.target.value)}
                >
                  <option value="">Select a new output</option>
                  {available.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.quantity} {m.unit} per {m.container}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="sbma-primary"
                disabled={!output || !!issue}
                onClick={() =>
                  output &&
                  ask(previewMixerOutput(site, machine, output.id, plan))
                }
              >
                Review approval
              </button>
            </div>
            {issue ? (
              <p role="alert">{issue}</p>
            ) : (
              <p>
                Choose the material this mixer makes. You can add the recipe
                later in Recipes &amp; BOM.
              </p>
            )}
          </>
        )}
        {review && (
          <EquipmentDialog
            title={review.action + " for " + review.material + "?"}
            action={review.action}
            cancel={() => ask(undefined)}
            apply={() => {
              onChange(review.next);
              selectOutput("");
              ask(undefined);
            }}
          >
            <p>
              <b>
                {machine.name} · {review.operations}{" "}
                {review.operations === 1 ? "operation" : "operations"}
              </b>
            </p>
            <p>
              {review.newOperation ? (
                <>
                  This creates the product “{review.material}” and its operation
                  “{review.newOperation}” in Processes. The recipe and delivery
                  permissions stay empty. No orders are created.
                </>
              ) : review.action === "Remove approval" ? (
                "This removes the listed recipes from these operations and revokes their delivery permissions."
              ) : review.action === "Restore approval" ? (
                "Reinstate the original recipes and delivery permissions from the last change."
              ) : (
                "This is a new approval. Available recipes are copied and scaled. Add delivery permissions separately in Processes."
              )}
            </p>
            {mixer && review.action !== "Remove approval" && (
              <p>
                Maximum batch size · <b>{machine.capacity} kg</b> ·{" "}
                {statusLabels[evidence(machine, "capacity").status]} source
              </p>
            )}
            {review.recipes.length > 0 && (
              <ul>
                {review.recipes.map((recipe) => (
                  <li key={recipeUseKey(recipe)}>
                    {recipe.name}
                    {machine.kind === "mixer" &&
                      recipe.inputs.length > 0 &&
                      recipe.inputs.every(
                        (i) => i.unit.trim().toLowerCase() === "kg",
                      ) && (
                        <b>
                          {" "}
                          ·{" "}
                          {qty(
                            recipe.inputs.reduce((n, i) => n + i.amount, 0),
                          )}{" "}
                          kg
                        </b>
                      )}
                  </li>
                ))}
              </ul>
            )}
            <p>
              Delivery permissions affected · {review.permissions}
              <br />
              Planning routes ·{" "}
              <b>
                {review.before} → {review.after}
              </b>
            </p>
            {!!review.orders?.length && (
              <p className="sbma-impact">
                <b>
                  {review.action === "Remove approval"
                    ? "Orders losing their route"
                    : "Orders regaining their route"}
                </b>
                <br />
                {review.orders.join(", ")}
              </p>
            )}
          </EquipmentDialog>
        )}
      </details>
    );
  }
  const choices = site.products
    .map((product) => ({
      product,
      steps: product.steps.filter((s) =>
        rework ? s.kind !== "mixer" : s.kind === machine.kind,
      ),
    }))
    .filter(({ steps }) => steps.length);
  if (!choices.length)
    return (
      <p>
        Under “Processes”, add a suitable operation for {names[machine.kind]} .
      </p>
    );
  return (
    <>
      {choices.map(({ product, steps }) => (
        <div className="sbma-product" key={product.id}>
          <strong>{product.name}</strong>
          <div>
            {steps.map((step) => (
              <label key={step.id}>
                <input
                  type="checkbox"
                  checked={step[field].includes(machine.id)}
                  aria-label={
                    (rework ? "Rework · " : "") +
                    product.name +
                    " · " +
                    step.name
                  }
                  onChange={(e) =>
                    onChange(
                      assignQualification(
                        site,
                        machine.id,
                        product.id,
                        step.id,
                        field,
                        e.currentTarget.checked,
                      ),
                    )
                  }
                />
                {step.name}
              </label>
            ))}
          </div>
        </div>
      ))}
      {!rework && (
        <p>
          Clearing the selection removes the custom recipe and supply approvals
          for this operation. Approve new supply routes under “Processes”.
        </p>
      )}
    </>
  );
}

function MachineDetails({
  site,
  previous,
  plan,
  drafts,
  machine,
  onChange,
  onLocate,
  onBackToProcess,
  initialRecipe,
  initialCell,
  initialCleaning,
  matrix,
  showMatrix,
}: Props & {
  machine: Machine;
  matrix: boolean;
  showMatrix: (value: boolean) => void;
}) {
  const Icon = icons[machine.kind];
  const id = useId();
  const recipePanel = useRef<HTMLElement>(null);
  const fromProcess = !!initialRecipe && !!onBackToProcess;
  useLayoutEffect(() => {
    if (fromProcess) recipePanel.current?.scrollIntoView({ block: "start" });
  }, [fromProcess]);
  const edit = (patch: Partial<Asset>) =>
    onChange(replaceAsset(site, machine, { ...machine, ...patch }));
  const mixer = machine.kind === "mixer";
  const hall = site.assets.find(
    (a) => a.kind === "hall" && contained(machine, a),
  );
  const reworkCount = site.products
    .flatMap((p) => p.steps)
    .filter((s) => s.rework.includes(machine.id)).length;
  return (
    <div className="sbma-grid">
      <section className="sbma-wide">
        <div className="sbma-heading">
          <Icon size={28} />
          <div>
            <h2>
              {names[machine.kind]} · {machine.name}
            </h2>
            <p>
              {hall?.name ?? "Open space"} · {machine.width} × {machine.height}{" "}
              m
            </p>
          </div>
          <button className="sbma-map" onClick={() => onLocate(machine.id)}>
            <MapPin size={16} /> Go to map
          </button>
        </div>
        <div className="sbma-fields">
          <Field
            label="Equipment name"
            value={machine.name}
            taken={site.assets
              .filter((a) => a.id !== machine.id)
              .map((a) => a.name)}
            saveText={(name) => edit({ name })}
          />
          <div className="twin-field">
            <Field
              label={
                mixer
                  ? site.recipeVersion === 6
                    ? "Maximum batch size"
                    : "Usable quantity per batch"
                  : "Rated speed"
              }
              value={machine.capacity}
              min={
                mixer
                  ? Math.max(
                      0.01,
                      Math.ceil((requiredKg(machine) - 1e-8) * 100) / 100,
                    )
                  : 0.01
              }
              max={1000000}
              unit={units[machine.kind]}
              save={(capacity) => edit({ capacity })}
            />
            <FieldPreview id={targetId("capacity", machine.id)} />
          </div>
          <Field
            label="Crew size"
            min={1}
            max={30}
            value={machine.crew}
            integer
            save={(crew) => edit({ crew })}
          />
        </div>
        <Maintenance
          schedulable={machine.kind !== "rewinder"}
          parts={machine.parts}
          save={(parts) => edit({ parts })}
        />
      </section>
      <section className="sbma-wide">
        {site.recipeVersion === 6 ? (
          machine.kind !== "rewinder" && (
            <Qualifications
              site={site}
              machine={machine}
              onChange={onChange}
              previous={previous}
              plan={plan}
            />
          )
        ) : site.products.length > 6 ? (
          <details className="sbma-qualifications">
            <summary>
              <ClipboardCheck size={18} /> Approved products ·{" "}
              {
                site.products.filter((p) =>
                  p.steps.some((s) => s.machines.includes(machine.id)),
                ).length
              }
            </summary>
            <Qualifications site={site} machine={machine} onChange={onChange} />
          </details>
        ) : (
          <>
            <h3>
              <ClipboardCheck size={18} /> Approved products
            </h3>
            <Qualifications site={site} machine={machine} onChange={onChange} />
          </>
        )}
        {!mixer && (
          <details open={machine.kind === "rewinder"}>
            <summary>Rework · {reworkCount}</summary>
            <Qualifications
              site={site}
              machine={machine}
              onChange={onChange}
              rework
            />
          </details>
        )}
      </section>
      <section className="sbma-wide" ref={recipePanel}>
        {onBackToProcess && (
          <button className="sbma-map" type="button" onClick={onBackToProcess}>
            <ArrowLeft size={16} /> Back to process
          </button>
        )}
        <div
          className="sbma-tabs"
          role="tablist"
          aria-label="Equipment settings"
        >
          {[false, true].map((isMatrix) => {
            const key = isMatrix ? "changeovers" : "recipes";
            return (
              <button
                key={key}
                type="button"
                role="tab"
                data-intake-field={isMatrix ? undefined : "recipe"}
                id={id + key}
                aria-controls={id + key + "-panel"}
                tabIndex={matrix === isMatrix ? 0 : -1}
                aria-selected={matrix === isMatrix}
                onClick={() => showMatrix(isMatrix)}
                onKeyDown={(e) => {
                  if (
                    !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)
                  )
                    return;
                  e.preventDefault();
                  const next =
                    e.key === "Home"
                      ? false
                      : e.key === "End"
                        ? true
                        : !isMatrix;
                  showMatrix(next);
                  document
                    .getElementById(id + (next ? "changeovers" : "recipes"))
                    ?.focus();
                }}
              >
                {isMatrix ? (
                  <>
                    <Repeat2 size={17} />
                    Changeover matrix
                  </>
                ) : (
                  <>
                    <BookOpen size={17} />
                    Recipes &amp; BOM
                  </>
                )}
              </button>
            );
          })}
        </div>
        <div
          role="tabpanel"
          className="sbma-panel"
          hidden={matrix}
          id={id + "recipes-panel"}
          aria-labelledby={id + "recipes"}
        >
          <RecipeWorkspace
            drafts={drafts}
            initialRecipe={initialRecipe}
            site={site}
            machine={machine}
            onChange={onChange}
          />
        </div>
        <div
          role="tabpanel"
          className="sbma-panel"
          hidden={!matrix}
          id={id + "changeovers-panel"}
          aria-labelledby={id + "changeovers"}
        >
          <ChangeoverEditor
            initialCell={initialCell}
            initialCleaning={initialCleaning}
            site={site}
            asset={machine}
            onChange={edit}
          />
        </div>
      </section>
    </div>
  );
}

function EquipmentLink({
  machine: m,
  pressed,
  pending,
  choose,
}: {
  machine: Machine;
  pressed: boolean;
  pending: boolean;
  choose: () => void;
}) {
  const Icon = icons[m.kind];
  const mark = useAssetMark(m.id);
  return (
    <button
      aria-label={m.name}
      aria-pressed={pressed}
      onClick={choose}
      title={mark?.label}
      data-mark={mark?.tone}
    >
      <Icon size={18} />
      <strong>{m.name}</strong>
      <span>{pending ? "Recipe draft" : names[m.kind]}</span>
    </button>
  );
}
export function MachinesEditor(props: Props) {
  const { site, onChange } = props;
  const machines = site.assets.filter(isMachine);
  const id = props.machineId ?? machines.find((m) => m.changeovers?.length)?.id;
  const [query, filter] = useState("");
  const [creating, create] = useState(false);
  const [matrix, showMatrix] = useState(
    !!props.initialCell || !!props.initialCleaning,
  );
  const machine = machines.find((m) => m.id === id) ?? machines[0];
  const { marks } = useContext(PreviewContext);
  const proposal = marks.find(
    ({ target }) =>
      target.field === "equipment" &&
      target.create &&
      target.assetId === props.machineId,
  );
  useAssistantLocation(
    creating
      ? "Add equipment"
      : proposal || !machine
        ? ""
        : matrix
          ? "Changeover matrix"
          : "Recipes & BOM",
  );
  const matches = machines.filter((m) =>
    (names[m.kind] + " " + m.name)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  function pick(id: string) {
    props.onSelect(id);
    create(false);
  }
  return (
    <div className="sbma-editor sbi-pane">
      <aside>
        <div className="sbma-heading">
          <h2>Equipment · {machines.length}</h2>
          <button
            className="sbma-primary"
            data-intake-field="newEquipment"
            type="button"
            onClick={() => create(true)}
            disabled={creating}
          >
            <Plus size={16} />
            Add equipment
          </button>
        </div>
        {machines.length > 0 && (
          <>
            <label className="sbi-control">
              <Search size={16} />
              <input
                aria-label="Search equipment"
                placeholder="Search equipment"
                value={query}
                onChange={(e) => filter(e.target.value)}
              />
            </label>
            <label className="sbi-field">
              <select
                aria-label="Select equipment"
                value={proposal ? "" : machine?.id}
                onChange={(e) => pick(e.currentTarget.value)}
                disabled={creating}
              >
                {proposal && (
                  <option value="" disabled>
                    {proposal.previewAsset?.name ?? proposal.review.label} ·
                    Proposed
                  </option>
                )}
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ·{" "}
                    {props.drafts.get(m.id) ? "Recipe draft" : names[m.kind]}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <div className="sbma-list">
          {matches.map((m) => (
            <EquipmentLink
              key={m.id}
              machine={m}
              pressed={!creating && !proposal && m === machine}
              choose={() => pick(m.id)}
              pending={!!props.drafts.get(m.id)}
            />
          ))}
          {!matches.length && query && <p>No matching equipment.</p>}
        </div>
      </aside>
      <div
        className="sbma-content"
        key={creating ? "new" : (proposal?.review.id ?? machine?.id)}
      >
        <ObjectPreviews field="equipment" />
        {creating ? (
          <NewMachine
            site={site}
            cancel={() => create(false)}
            add={(asset) => {
              onChange({ ...site, assets: [...site.assets, asset] });
              filter("");
              showMatrix(false);
              pick(asset.id);
            }}
          />
        ) : proposal ? null : machine ? (
          <MachineDetails
            {...props}
            machine={machine}
            matrix={matrix}
            showMatrix={showMatrix}
          />
        ) : (
          <p>Add the first machine to your plant.</p>
        )}
      </div>
    </div>
  );
}
