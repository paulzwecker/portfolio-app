import { useContext, useId, useState } from "react";
import {
  ArrowLeft,
  ClipboardCheck,
  BookOpen,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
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
import {
  RecipeLibrary,
  libraryDraft,
  type LibraryFocus,
} from "./recipe-library-editor";
import { RecipeWorkspace } from "./recipe-workspace";
import type { Variable } from "./distribution-catalog";
import { icons } from "./symbols";
import "./inspector.css";
import "./machines.css";

const panels = [
  { key: "details", label: "Equipment details", Icon: Settings2 },
  { key: "recipes", label: "Recipes & BOM", Icon: BookOpen },
  { key: "changeovers", label: "Changeover matrix", Icon: Repeat2 },
] as const;
type Panel = (typeof panels)[number]["key"];
type Props = {
  initialLibrary?: LibraryFocus;
  initialDetails?: boolean;
  initialApproval?: boolean;
  initialProcedure?: boolean;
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
          <ClipboardCheck size={18} /> Machine assignments · {machine.name} ·{" "}
          {count}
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
  drafts,
  machine,
  onChange,
  onLocate,
  onBackToProcess,
  initialRecipe,
  initialCell,
  initialCleaning,
  panel,
  showPanel,
  openLibrary,
  initialProcedure,
}: Props & {
  machine: Machine;
  panel: Panel;
  showPanel: (value: Panel) => void;
  openLibrary: () => void;
}) {
  const Icon = icons[machine.kind];
  const id = useId();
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
              m · {qty(machine.capacity)} {units[machine.kind]} · Crew{" "}
              {machine.crew}
            </p>
          </div>
          <button className="sbma-map" onClick={() => onLocate(machine.id)}>
            <MapPin size={16} /> Go to map
          </button>
        </div>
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
          {panels.map(({ key, label, Icon }, index) => (
            <button
              key={key}
              type="button"
              role="tab"
              data-intake-field={key === "recipes" ? "recipe" : undefined}
              id={id + key}
              aria-controls={id + key + "-panel"}
              tabIndex={panel === key ? 0 : -1}
              aria-selected={panel === key}
              onClick={() => showPanel(key)}
              onKeyDown={(e) => {
                const n = panels.length;
                const next =
                  e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? n - 1
                      : e.key === "ArrowLeft"
                        ? (index + n - 1) % n
                        : e.key === "ArrowRight"
                          ? (index + 1) % n
                          : undefined;
                if (next === undefined) return;
                e.preventDefault();
                showPanel(panels[next].key);
                document.getElementById(id + panels[next].key)?.focus();
              }}
            >
              <Icon size={17} />
              {label}
            </button>
          ))}
        </div>
        <div
          role="tabpanel"
          className="sbma-panel"
          hidden={panel !== "details"}
          id={id + "details-panel"}
          aria-labelledby={id + "details"}
        >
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

          {site.recipeVersion !== 6 &&
            (site.products.length > 6 ? (
              <details className="sbma-qualifications">
                <summary>
                  <ClipboardCheck size={18} /> Approved products ·{" "}
                  {
                    site.products.filter((p) =>
                      p.steps.some((s) => s.machines.includes(machine.id)),
                    ).length
                  }
                </summary>
                <Qualifications
                  site={site}
                  machine={machine}
                  onChange={onChange}
                />
              </details>
            ) : (
              <>
                <h3>
                  <ClipboardCheck size={18} /> Approved products
                </h3>
                <Qualifications
                  site={site}
                  machine={machine}
                  onChange={onChange}
                />
              </>
            ))}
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
        </div>
        <div
          role="tabpanel"
          className="sbma-panel"
          hidden={panel !== "recipes"}
          id={id + "recipes-panel"}
          aria-labelledby={id + "recipes"}
        >
          <RecipeWorkspace
            openLibrary={openLibrary}
            initialProcedure={initialProcedure}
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
          hidden={panel !== "changeovers"}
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
      <span>
        {pending
          ? "Recipe draft"
          : (m.recipes?.length ?? 0) +
            ((m.recipes?.length ?? 0) === 1 ? " recipe" : " recipes")}
      </span>
    </button>
  );
}
export function MachinesEditor(props: Props) {
  const { site, onChange } = props;
  const machines = site.assets.filter(isMachine);
  const id = props.machineId ?? machines.find((m) => m.changeovers?.length)?.id;
  const [query, filter] = useState("");
  const [creating, create] = useState(false);
  const [panel, showPanel] = useState<Panel>(
    props.initialCell || props.initialCleaning
      ? "changeovers"
      : props.initialDetails
        ? "details"
        : "recipes",
  );
  const [collapsed, collapse] = useState(false);
  const machine = machines.find((m) => m.id === id) ?? machines[0];
  const [library, setLibrary] = useState<LibraryFocus | undefined>(
    props.initialLibrary ??
      (props.initialApproval && machine
        ? { kind: machine.kind, target: machine.id }
        : machines.length || props.machineId
          ? undefined
          : { kind: "mixer" }),
  );
  const [localRecipe, focus] = useState(props.initialRecipe);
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
      : library
        ? (library.target ? "Choose recipe · " : "Recipe library · ") +
          names[library.kind]
        : proposal || !machine
          ? ""
          : panels.find((t) => t.key === panel)!.label,
  );
  const matches = machines.filter((m) =>
    (names[m.kind] + " " + m.name)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  function pick(id: string, key?: string) {
    focus(key);
    setLibrary(undefined);
    if (key) showPanel("recipes");
    props.onSelect(id);
    create(false);
  }
  return (
    <div className="sbma-editor sbi-pane" data-collapsed={collapsed}>
      <aside>
        <div className="sbma-heading">
          <h2>Equipment · {machines.length}</h2>
          <button
            type="button"
            className="sbma-map sbma-collapse"
            aria-label="Collapse equipment list"
            onClick={() => collapse(true)}
          >
            <PanelLeftClose size={17} />
          </button>
        </div>
        <div className="sbma-tools">
          <button
            type="button"
            className="sbma-map"
            aria-pressed={!!library && !creating}
            onClick={() => {
              create(false);
              setLibrary({
                kind:
                  machineKinds.find((k) => props.drafts.get(libraryDraft(k))) ??
                  machine?.kind ??
                  "mixer",
              });
            }}
          >
            <BookOpen size={16} />
            Recipe library
          </button>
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
                value={proposal || library ? "" : machine?.id}
                onChange={(e) => pick(e.currentTarget.value)}
                disabled={creating}
              >
                {library ? (
                  <option value="" disabled>
                    Choose equipment
                  </option>
                ) : (
                  proposal && (
                    <option value="" disabled>
                      {proposal.previewAsset?.name ?? proposal.review.label} ·
                      Proposed
                    </option>
                  )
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
          {machineKinds.map((kind) => {
            const group = matches.filter((m) => m.kind === kind);
            return group.length ? (
              <div key={kind}>
                <h4>
                  {names[kind]} <span>{group.length}</span>
                </h4>
                {group.map((m) => (
                  <EquipmentLink
                    key={m.id}
                    machine={m}
                    pressed={
                      !creating && !proposal && !library && m === machine
                    }
                    choose={() => pick(m.id)}
                    pending={!!props.drafts.get(m.id)}
                  />
                ))}
              </div>
            ) : null;
          })}
          {!matches.length && query && <p>No matching equipment.</p>}
        </div>
      </aside>
      {collapsed && (
        <button
          className="sbma-map sbma-expand"
          aria-label="Expand equipment list"
          onClick={() => collapse(false)}
        >
          <PanelLeftOpen size={17} />
        </button>
      )}
      <div
        className="sbma-content"
        key={
          creating
            ? "new"
            : library
              ? "library"
              : (proposal?.review.id ?? machine?.id)
        }
      >
        <ObjectPreviews field="equipment" />
        {creating ? (
          <NewMachine
            site={site}
            cancel={() => create(false)}
            add={(asset) => {
              onChange({ ...site, assets: [...site.assets, asset] });
              filter("");
              showPanel("details");
              pick(asset.id);
            }}
          />
        ) : library ? (
          <RecipeLibrary
            site={site}
            drafts={props.drafts}
            onChange={onChange}
            open={pick}
            focus={library}
            assignments={
              site.recipeVersion === 6 &&
              machine?.kind !== "rewinder" &&
              library.target === machine?.id &&
              machine ? (
                <Qualifications
                  site={site}
                  machine={machine}
                  onChange={onChange}
                  previous={props.previous}
                  plan={props.plan}
                />
              ) : undefined
            }
            changeFocus={setLibrary}
            back={machine ? () => setLibrary(undefined) : undefined}
          />
        ) : proposal ? null : machine ? (
          <MachineDetails
            {...props}
            machine={machine}
            initialRecipe={localRecipe}
            panel={panel}
            showPanel={showPanel}
            openLibrary={() =>
              setLibrary({ kind: machine.kind, target: machine.id })
            }
          />
        ) : (
          <p>Add the first machine to your plant or open the recipe library.</p>
        )}
      </div>
    </div>
  );
}
