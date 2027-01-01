"use client";
import { StorageHelp } from "./storage-help";
import { MaterialAction, procedureMinutes } from "./mixing-editor";
import {
  isFillingPhase,
  fillingIssue,
  fillingMaterial,
  type FillingPlan,
} from "./resin-filling";
import { mixingIssue } from "./mixing-program";
import { useProcessLocation } from "./assistant-preview";
import { useProposalEditor } from "./assistant-edit";
import { processId } from "./assistant-process";
import { ProcessPreview } from "./assistant-process-preview";
import { validLinks } from "./shared-process";
import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Play,
  RotateCcw,
  Workflow as WorkflowIcon,
  GitBranch,
  Link2,
  MapPin,
  PanelRightClose,
  PanelTopOpen,
  PanelTopClose,
  Pencil,
  Plus,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import {
  isProductionPhase,
  recipeUses,
  isMachine,
  setProducts,
  type Material,
  machineKinds,
  names,
  uid,
  type Asset,
  type MachineKind,
  type Product,
  type Site,
  type Step,
} from "./model";
import {
  assignMachines,
  connect,
  mixerProjection,
  type Connection,
} from "./process-helpers";
import { OperationFlows } from "./operation-flows";
import { ValueStream, StationPicker } from "./value-stream";
import { StageRecipe, type OpenRecipe } from "./stage-recipe";
import { V7Editor } from "./v7-editor";
import { ProductStarterDialog } from "./product-starter-dialog";
import { weekRoutes } from "./week-routes";
import { workflowProduct, type Workflow } from "./werk-process";
import { VsmDialog } from "./vsm-dialog";
import { addFragment } from "./process-library";
import { orderProcesses } from "./week-model";
import {
  editProduct,
  putWorkflow,
  projectedProcess,
  projectionId,
  sampleStructureChanged,
  operationIds,
} from "./process-board";
import { isProcessGraph, type ProcessGraph } from "./process-v7";
import { SampleFlow } from "./sample-flow";
import { ProcessVariants, type WorkflowFocus } from "./process-studio";
import type { FleetView } from "./support-editor";
import {
  plantWorkflows,
  workflowIds,
  type PlantWorkflow,
} from "./support-workflows";
import "./process.css";
import "./operation-sections.css";

import "./process-board.css";
import { currentScenario } from "./plant-process";
import type { Scenario } from "./project-model";
import { PlantProcessView, type PlanArea } from "./plant-process-view";

const tabs = ["Operation", "Flows", "Sample"] as const;
const operationSections = [
  "Equipment",
  "Delivery routes",
  "Bill of materials",
  "Phases",
] as const;
type Tab = (typeof tabs)[number] | (typeof operationSections)[number];

function IconButton({
  title,
  children,
  onClick,
  disabled = false,
}: {
  title: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      className="sbp-ic"
      type="button"
      aria-label={title}
      title={title}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

function Field({
  label,
  value,
  save,
}: {
  label: string;
  value: string;
  save: (v: string) => void;
}) {
  return (
    <input
      key={value}
      aria-label={label}
      defaultValue={value}
      maxLength={70}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.currentTarget.value = value;
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => {
        const next = e.target.value.trim() || value;
        // The parent can decline an edit that would invalidate a linked recipe.
        // On success the changed value remounts this uncontrolled input.
        e.target.value = value;
        if (next !== value) save(next);
      }}
    />
  );
}

function Quantity({
  label,
  value,
  save,
}: {
  label: string;
  value: number;
  save: (v: number) => void;
}) {
  return (
    <input
      key={value}
      aria-label={label}
      defaultValue={value}
      inputMode="decimal"
      type="text"
      className="sbp-quantity"
      title="Positive number · decimal comma or point"
      onInput={(e) => {
        const n = Number(e.currentTarget.value.replace(",", "."));
        e.currentTarget.setCustomValidity(
          Number.isFinite(n) && n > 0
            ? ""
            : "Enter a number greater than zero.",
        );
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.currentTarget.value = String(value);
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => {
        const n = Number(e.currentTarget.value.replace(",", "."));
        e.target.setCustomValidity("");
        e.target.value = String(value);
        if (Number.isFinite(n) && n > 0 && n !== value) save(n);
      }}
    />
  );
}

function change<T>(arr: T[], index: number, value: T) {
  return arr.map((item, i) => (index === i ? value : item));
}
function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
}
const minuteLabel = (n: number) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
function duration(step: Step, filling?: FillingPlan) {
  const minutes = procedureMinutes(step, filling);
  return minutes === 0
    ? "open"
    : minutes % 60 === 0
      ? minutes / 60 + " h"
      : minuteLabel(minutes) + " min";
}

function mass(value: number) {
  return value.toLocaleString("en-GB", { maximumSignificantDigits: 7 }) + " kg";
}

function MixerPreview({ step, assets }: { step: Step; assets: Asset[] }) {
  const [id, select] = useState<string>();
  const preview = mixerProjection(step, assets);
  const selected =
    preview?.mixers.find((m) => m.id === id) ?? preview?.mixers[0];
  return (
    <section className="sbp-mass" aria-label="Quantity preview">
      <strong>Base recipe by mixer</strong>
      {!preview ? (
        <p>
          Cannot scale this recipe. Enter a positive quantity in kg for each
          item.
        </p>
      ) : !selected ? (
        <p>Approve a mixer under Equipment to see the quantities.</p>
      ) : (
        <>
          <p>
            The inputs above define a sample recipe for {mass(preview.baseline)}
            . This preview keeps the mass fractions constant and assumes 100%
            yield. It excludes custom equipment recipes.
          </p>
          <div>
            {preview.mixers.map((m) => (
              <button
                key={m.id}
                aria-pressed={selected.id === m.id}
                onClick={() => select(m.id)}
              >
                <b>{m.name}</b>
                {mass(m.capacity)}
              </button>
            ))}
          </div>
          <dl aria-live="polite" aria-label={"Demand " + selected.name}>
            {step.inputs.map((item, i) => (
              <div key={i}>
                <dt>{item.name}</dt>
                <dd>{mass(selected.amounts[i])}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}

export function Materials({
  step,
  assets,
  materials,
  note,
  extra,
  inspect,
  add,
  update,
}: {
  step: Step;
  assets?: Asset[];
  materials?: Material[];
  note?: ReactNode;
  extra?: (index: number) => ReactNode;
  inspect?: (index: number) => ReactNode;
  add?: ReactNode;
  update: (s: Step) => void;
}) {
  const { inputs } = step;
  return (
    <>
      {note ?? (
        <p className="sbp-note">
          {step.kind === "mixer"
            ? "Sample recipe"
            : "Material requirements per lot"}{" "}
          for “{step.name}“
        </p>
      )}
      {inputs.length > 0 && (
        <div className="sbp-row sbp-label">
          <span>Material</span>
          <span>Quantity</span>
          <span>Unit</span>
        </div>
      )}
      {inputs.map((item, i) => {
        const set = (patch: Partial<typeof item>) =>
          update({ ...step, inputs: change(inputs, i, { ...item, ...patch }) });
        return (
          <div key={i} className="sbp-row">
            <div className="sbp-material">
              {materials?.length ? (
                <select
                  aria-label={"Material master " + (i + 1)}
                  value={item.materialId ?? ""}
                  onChange={(e) => {
                    const m = materials.find((m) => m.id === e.target.value);
                    set(
                      m
                        ? { name: m.name, materialId: m.id, unit: m.unit }
                        : { materialId: undefined },
                    );
                  }}
                >
                  <option value="">Free text</option>
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : null}
              {inspect?.(i)}
              {!item.materialId && (
                <Field
                  label={"Material " + (i + 1)}
                  value={item.name}
                  save={(name) => set({ name })}
                />
              )}
            </div>
            <Quantity
              label={"Quantity " + item.name}
              value={item.amount}
              save={(amount) => set({ amount })}
            />
            <Field
              label={"Unit " + item.name}
              value={item.unit}
              save={(unit) => set({ unit })}
            />
            <IconButton
              title={item.name + " · Remove"}
              onClick={() =>
                update({
                  ...step,
                  inputs: inputs.filter((_, idx) => idx !== i),
                })
              }
            >
              <X />
            </IconButton>
            {extra?.(i)}
          </div>
        );
      })}
      {add ?? (
        <button
          className="sbp-add"
          onClick={() =>
            update({
              ...step,
              inputs: [
                ...inputs,
                {
                  name: "Material " + (inputs.length + 1),
                  amount: 1,
                  unit: "kg",
                },
              ],
            })
          }
        >
          <Plus /> Add material
        </button>
      )}
      {assets && step.kind === "mixer" && (
        <MixerPreview step={step} assets={assets} />
      )}
    </>
  );
}

export function Phases({
  timed,
  filling,
  add,
  step,
  update,
}: {
  timed?: boolean;
  filling?: FillingPlan;
  add?: ReactNode;
  step: Step;
  update: (s: Step) => void;
}) {
  const { phases } = step;
  const [assigning, assign] = useState(false);
  const timedFill = (p: Step["phases"][number]) =>
    filling !== undefined && isFillingPhase(p);
  const links = phases.filter((p) => p.charge).length;
  const mixer =
    step.kind === "mixer" && step.inputs.some((item) => item.materialId);
  function move(i: number, j: number) {
    const order = phases.slice();
    order.splice(j, 0, ...order.splice(i, 1));
    update({ ...step, phases: order });
  }
  return (
    <>
      <p className="sbp-note">
        {add && !phases.length
          ? "Choose a phase and set its duration to start the procedure."
          : "Sequence per lot · Total time " + duration(step, filling)}
      </p>
      {filling !== undefined && (
        <p>
          Includes {minuteLabel(filling.minutes)} min from Filling. Waiting for
          pickup can extend the cycle.{" "}
          {filling.cleanMinutes
            ? "Cleaning starts after the last pickup."
            : "The last pickup frees the mixer."}
        </p>
      )}
      {mixer && (
        <div className="sbr-assign-wrap">
          {phases.length > 0 && (
            <button
              type="button"
              className="sbr-assign"
              aria-pressed={assigning}
              onClick={() => assign(!assigning)}
            >
              {assigning ? "Hide unused links" : "Link ingredients"}
            </button>
          )}
          <StorageHelp
            label={links + " of " + step.inputs.length + " inputs linked"}
          >
            Link a separate phase for each ingredient or choose a charge in the
            phase templates. Unlinked inputs must be ready at the start. A
            charge needs an operator. Automatic mixing frees the operator while
            the mixer stays occupied. To remove a checked input, remove its
            check and charge first.
          </StorageHelp>
        </div>
      )}
      {phases.length > 0 && (
        <div className="sbp-row sbp-phase sbp-label">
          <span>Phase</span>
          <span>Minutes</span>
          <span className="sbp-staff-heading">Staffing</span>
          <span className="sbp-staff-heading">People</span>
        </div>
      )}
      {phases.map((p, i) => (
        <div key={i} className="sbp-row sbp-phase">
          {timedFill(p) ? (
            <>
              <span>{p.name}</span>
              <span
                title="Calculated in Filling"
                aria-label="Calculated filling minutes"
              >
                {minuteLabel(filling!.minutes)}
              </span>
            </>
          ) : timed && isProductionPhase(p) ? (
            <>
              <span>Production</span>
              <span>
                {p.minutes.toLocaleString("en-GB", {
                  maximumFractionDigits: 2,
                })}
              </span>
            </>
          ) : (
            <>
              <Field
                label={"Phase " + (i + 1)}
                value={p.name}
                save={(name) =>
                  update({ ...step, phases: change(phases, i, { ...p, name }) })
                }
              />
              <Quantity
                label={"Minutes " + p.name}
                value={p.minutes}
                save={(minutes) =>
                  update({
                    ...step,
                    phases: change(phases, i, { ...p, minutes }),
                  })
                }
              />
            </>
          )}
          <label className="sbp-staff">
            <span>Staffing</span>
            <select
              aria-label={"Staffing for " + p.name + " · " + (i + 1)}
              value={
                p.attendance ??
                (p.people === undefined
                  ? ""
                  : p.people === 0
                    ? "automatic"
                    : "manual")
              }
              onChange={(e) => {
                const attendance = (e.target.value ||
                  undefined) as typeof p.attendance;
                const people =
                  attendance === "automatic"
                    ? 0
                    : attendance && p.people
                      ? p.people
                      : undefined;
                update({
                  ...step,
                  phases: change(phases, i, { ...p, attendance, people }),
                });
              }}
            >
              <option value="" disabled={!!(p.charge || p.check)}>
                {step.kind === "mixer" && isProductionPhase(p)
                  ? "Mixer policy"
                  : /^(cleaning|reinigen|reinigung)$/i.test(p.name.trim())
                    ? "Cleaning policy"
                    : "Default · Manual"}
              </option>
              <option value="manual">Manual</option>
              <option value="continuous">Continuous</option>
              <option
                value="automatic"
                disabled={!!(p.charge || p.check) || timedFill(p)}
              >
                Automatic
              </option>
            </select>
          </label>
          <label className="sbp-staff">
            <span>People</span>
            <select
              aria-label={"People for " + p.name + " · " + (i + 1)}
              value={p.attendance === "automatic" ? 0 : (p.people ?? "")}
              onChange={(e) => {
                const people =
                  e.target.value === "" ? undefined : Number(e.target.value);
                const attendance =
                  people === 0
                    ? "automatic"
                    : p.attendance === "continuous"
                      ? "continuous"
                      : "manual";
                update({
                  ...step,
                  phases: change(phases, i, { ...p, attendance, people }),
                });
              }}
            >
              <option value="">Crew</option>
              {Array.from({ length: 31 }, (_, n) => (
                <option
                  key={n}
                  value={n}
                  disabled={
                    n === 0 && (!!(p.charge || p.check) || timedFill(p))
                  }
                >
                  {n}
                </option>
              ))}
            </select>
          </label>
          <IconButton
            title={p.name + " earlier"}
            disabled={i === 0}
            onClick={() => move(i, i - 1)}
          >
            <ArrowUp />
          </IconButton>
          <IconButton
            title={p.name + " later"}
            disabled={i === phases.length - 1}
            onClick={() => move(i, i + 1)}
          >
            <ArrowDown />
          </IconButton>
          <IconButton
            title={p.name + " · Remove"}
            disabled={timedFill(p) || (timed && isProductionPhase(p))}
            onClick={() =>
              update({ ...step, phases: phases.filter((_, idx) => idx !== i) })
            }
          >
            <X />
          </IconButton>
          {mixer && !timedFill(p) && (assigning || p.charge || p.check) && (
            <MaterialAction
              step={step}
              index={i}
              save={(next) =>
                update({ ...step, phases: change(phases, i, next) })
              }
            />
          )}
        </div>
      ))}
      {phases.length > 0 && (
        <div className="sbp-crew-info">
          <StorageHelp label="Phase staffing">
            Crew uses the equipment setting. Zero means automatic. Manual work
            can pause. Continuous work requires the full crew throughout the
            phase when breaks are enabled.
          </StorageHelp>
        </div>
      )}
      {add ?? (
        <button
          className="sbp-add"
          onClick={() =>
            update({
              ...step,
              phases: [
                ...phases,
                { name: "Phase " + (phases.length + 1), minutes: 10 },
              ],
            })
          }
        >
          <Plus /> Add phase
        </button>
      )}
    </>
  );
}

function Machines({
  product,
  step,
  assets,
  save,
  onLocate,
}: {
  product: Product;
  step: Step;
  assets: Asset[];
  save: (p: Product) => void;
  onLocate: (id: string) => void;
}) {
  function list(choices: Asset[], rework: boolean) {
    const ids = rework ? step.rework : step.machines;
    return choices.length ? (
      choices.map((a) => (
        <div key={a.id} className="sbp-machine">
          <label>
            <input
              type="checkbox"
              checked={ids.includes(a.id)}
              onChange={() => {
                const next = toggle(ids, a.id);
                save(
                  rework
                    ? {
                        ...product,
                        steps: product.steps.map((s) =>
                          s.id === step.id ? { ...step, rework: next } : s,
                        ),
                      }
                    : assignMachines(product, step, next),
                );
              }}
            />
            {a.name}
          </label>
          <IconButton
            title={a.name + " on the plant map"}
            onClick={() => onLocate(a.id)}
          >
            <MapPin />
          </IconButton>
        </div>
      ))
    ) : (
      <p className="sbp-note">Add suitable equipment to the plant map.</p>
    );
  }
  return (
    <>
      <p className="sbp-note">
        Approved equipment for {product.name}. Deselecting equipment also
        removes its route approvals and custom recipes.
      </p>
      {list(
        assets.filter((a) => a.kind === step.kind),
        false,
      )}
      <div className="sbp-subhead">
        <RotateCcw /> Rework <span>{step.rework.length}</span>
      </div>
      {step.kind === "mixer" ? (
        <p className="sbp-note">Rework is unavailable after mixing.</p>
      ) : (
        <>
          <p className="sbp-note">
            Choose the equipment approved for rework after this step.
          </p>
          {list(
            assets
              .filter((a) => isMachine(a) && a.kind !== "mixer")
              .sort(
                (a, b) =>
                  Number(b.kind === "rewinder") - Number(a.kind === "rewinder"),
              ),
            true,
          )}
        </>
      )}
    </>
  );
}

function Routes({
  product,
  step,
  assets,
  save,
  begin,
}: {
  product: Product;
  step: Step;
  assets: Asset[];
  save: (p: Product) => void;
  begin: () => void;
}) {
  const links = product.links.filter(
    (l) => l.to === step.id || l.from === step.id,
  );
  const namesById = new Map(assets.map((a) => [a.id, a.name]));
  return (
    <>
      <p className="sbp-note">
        Each check mark approves this specific delivery for {product.name}. New
        routes need approval.
      </p>
      {links.map((l) => {
        const from = product.steps.find((s) => s.id === l.from)!;
        const to = product.steps.find((s) => s.id === l.to)!;
        function set(pairs: Connection["pairs"]) {
          save({
            ...product,
            links: product.links.map((old) =>
              old === l ? { ...l, pairs } : old,
            ),
          });
        }
        return (
          <section className="sbp-route" key={l.from + "-" + l.to}>
            <div className="sbp-routehead">
              <strong>
                {from.name} → {to.name}
              </strong>
              <IconButton
                title={"Connection " + from.name + " to " + to.name + " delete"}
                onClick={() =>
                  save({
                    ...product,
                    links: product.links.filter((old) => old !== l),
                  })
                }
              >
                <Unlink />
              </IconButton>
            </div>
            {!from.machines.length || !to.machines.length ? (
              <p className="sbp-note">Choose equipment for both steps first.</p>
            ) : (
              from.machines.flatMap((a) =>
                to.machines.map((b) => {
                  const found = l.pairs.find(([x, y]) => x === a && y === b);
                  return (
                    <label key={a + "-" + b}>
                      <input
                        type="checkbox"
                        checked={!!found}
                        onChange={() =>
                          set(
                            found
                              ? l.pairs.filter((p) => p !== found)
                              : [...l.pairs, [a, b]],
                          )
                        }
                      />
                      {namesById.get(a)} <ArrowRight /> {namesById.get(b)}
                    </label>
                  );
                }),
              )
            )}
          </section>
        );
      })}
      <button className="sbp-add" onClick={begin}>
        <Link2 /> Connect a new delivery route
      </button>
    </>
  );
}

type ProcessProps = {
  mapSource?: { notes: string; image: string };
  onMapClose?: () => void;
  allowAI?: boolean;
  study?: Scenario;
  onPlan: (area: PlanArea, orderId?: string) => void;
  onMaterials: () => void;
  onPeople: () => void;
  fleet: FleetView;
  onSimulateWeek: () => void;
  onSimulate: (id: string, block?: string, productId?: string) => void;
  rememberProduct: (id: string) => void;
  workflow?: WorkflowFocus;
  onOpenRecipe: OpenRecipe;
  site: Site;
  onChange: (site: Site) => void;
  initialAsset?: string;
  initialProduct?: string;
  initialSample?: string;
  onLocate: (id: string) => void;
};
type Action =
  "Edit product" | "Remove product" | "New operation" | "Remove operation";

export function Process({
  mapSource,
  onMapClose,
  allowAI,
  study,
  onPlan,
  onMaterials,
  onPeople,
  fleet,
  site,
  onChange,
  initialAsset,
  initialProduct,
  initialSample,
  workflow,
  onLocate: locate,
  onOpenRecipe,
  rememberProduct,
  onSimulate,
  onSimulateWeek,
}: ProcessProps) {
  const routes = useMemo(() => weekRoutes(site).routes, [site]);
  const scenario = useMemo(() => currentScenario(site, study), [site, study]);
  const hasOverview = site.recipeVersion === 6 && !!site.products.length;
  const [overview, setOverview] = useState(
    () =>
      hasOverview &&
      !initialAsset &&
      !initialProduct &&
      !initialSample &&
      !workflow?.workflow &&
      !workflow?.modelId &&
      !workflow?.blockId,
  );
  const [filter, filterBy] = useState("");
  const [initialGroupId, setGroup] = useState<string>();
  const list = site.workflows ?? [];
  const matches = (s: Step) =>
    !!initialAsset &&
    (s.machines.includes(initialAsset) || s.rework.includes(initialAsset));
  const [picked, setPicked] = useState(
    workflow?.modelId ?? (workflow ? list[0]?.id : undefined),
  );
  const [productId, pickProduct] = useState(
    () =>
      initialProduct ??
      site.products.find(
        (p) => p.steps.some(matches) || projectionId(site, p.id) === picked,
      )?.id,
  );
  const selected = list.find((w) => w.id === picked);
  const owner = workflowProduct(selected, routes);
  const product = selected
    ? site.products.find((p) => p.id === owner)
    : (site.products.find((p) => p.id === productId) ?? site.products[0]);
  const saved =
    selected ??
    (product
      ? list.find((w) => workflowProduct(w, routes) === product.id)
      : list[0]);
  const model = saved ?? (product && projectedProcess(site, product, routes));
  const route = routes.find((r) => r.id === model?.routeId);
  const operations = product ? operationIds(product, route) : undefined;
  const [panel, setPanel] = useState<"new" | "variants" | "vsm">();
  const [plantFlow, viewFlow] = useState<PlantWorkflow | undefined>(
    workflow?.workflow,
  );
  function openWorkflow(flow?: PlantWorkflow) {
    closeOperation();
    setStationKey(undefined);
    viewFlow(flow);
  }
  const [stationKey, setStationKey] = useState<string>();
  const [blockId, pickBlock] = useState(workflow?.blockId);
  const [jumpTo, setJump] = useState({ key: 0, block: workflow?.blockId });
  const [stepId, setStepId] = useState(
    () => initialSample ?? product?.steps.find(matches)?.id,
  );
  const step = product?.steps.find((s) => s.id === stepId);

  const [tab, setTab] = useState<Tab>(
    initialSample ? "Sample" : initialAsset ? "Equipment" : "Bill of materials",
  );
  const [linking, setLinking] = useState(false);
  const [notice, setNotice] = useState("");
  const [action, setAction] = useState<Action>("New operation");
  const dialog = useRef<HTMLDialogElement>(null);
  const inspector = useRef<HTMLElement>(null);
  const linkedBlock =
    step &&
    model?.graph.blocks.find((b) => operations?.get(b.id) === step.id)?.id;
  function onLocate(id: string) {
    if (product) rememberProduct(product.id);
    locate(id);
  }
  function closeOperation() {
    setStepId(undefined);
    setLinking(false);
    setNotice("");
  }
  function selectProduct(id?: string, modelId?: string) {
    setGroup(undefined);
    setPanel(undefined);
    viewFlow(undefined);
    setPicked(modelId);
    pickProduct(id);
    if (id) rememberProduct(id);
    closeOperation();
    setStationKey(undefined);
    pickBlock(undefined);
    setJump((j) => ({ key: j.key + 1, block: undefined }));
    setTab("Bill of materials");
  }
  function chooseStation(key?: string) {
    viewFlow(undefined);
    closeOperation();
    setStationKey(key || undefined);
  }
  function inspectBlock(id: string) {
    chooseStation();
    pickBlock(id);
    setJump((j) => ({ key: j.key + 1, block: id }));
  }
  function select(id?: string, section: Tab = tab) {
    if (!id) {
      closeOperation();
      return;
    }
    setTab(section);
    setStepId(id);
    setLinking(false);
    setNotice("");
    requestAnimationFrame(() => inspector.current?.scrollTo(0, 0));
  }
  function save(next: Product) {
    const changed = editProduct(site, next, routes);
    for (const machine of changed.assets) {
      for (const recipe of machine.recipes ?? []) {
        if (
          !recipe.filling ||
          !recipeUses(recipe).some((u) => u.productId === next.id)
        )
          continue;
        const issue = fillingIssue(
          recipe,
          fillingMaterial(changed, machine, recipe),
        );
        if (issue)
          return setNotice(machine.name + " · " + recipe.name + " · " + issue);
      }
    }
    if (changed.workflows?.some((w) => !isProcessGraph(w.graph))) {
      setNotice("This change exceeds the process limits.");
      return;
    }
    if (
      changed.workflows?.some(
        (w) => !validLinks(w.graph, changed.processComponents ?? []),
      )
    ) {
      setNotice(
        "This operation belongs to a shared process. Edit the shared steps or detach this use first.",
      );
      return;
    }
    onChange(changed);
  }
  function changeGraph(
    graph: ProcessGraph,
    next = site,
    destination = model,
    ownerProduct = product,
  ) {
    if (!destination) return;
    if (list.length >= 64 && !list.some((item) => item.id === destination.id)) {
      setNotice("Remove an unused process variant before saving a new canvas.");
      return;
    }
    if (!isProcessGraph(graph)) {
      setNotice("Check the block names, sizes and values.");
      return;
    }
    onChange(
      putWorkflow(next, {
        ...destination,
        graph,
        productId: ownerProduct?.id ?? destination.productId,
      }),
    );
  }
  function addReviewedGroup(
    target: Product,
    variant: Workflow | undefined,
    part: ProcessGraph,
  ) {
    if (!variant && list.length >= 64)
      return "Remove an unused process variant before saving a new canvas.";
    const destination = variant ?? projectedProcess(site, target, routes);
    if (
      scenario.plan.orders.some((o) =>
        orderProcesses(o).some(
          (b) => b.modelId === destination.id && !b.groupId,
        ),
      )
    )
      return "An order runs this entire model. Choose a separate process or assign the order to a specific group first.";
    const result = addFragment(destination.graph, part);
    const group = result?.graph.groups[destination.graph.groups.length];
    if (!result || !group)
      return "This group exceeds the limits of the selected process.";
    changeGraph(result.graph, site, destination, target);
    onMapClose?.();
    selectProduct(target.id, destination.id);
    filterBy(target.id);
    setGroup(group.id);
    setOverview(false);
  }
  function update(s: Step) {
    const issue = mixingIssue(s, s.kind === "mixer");
    if (issue) return setNotice(issue);
    setNotice("");
    if (product)
      save({
        ...product,
        steps: product.steps.map((old) => (old.id === s.id ? s : old)),
      });
  }
  function begin() {
    setLinking(true);
    setNotice("");
  }
  function delivery(id: string) {
    if (!product || !step) return;
    const result = connect(product, step.id, id);
    if (typeof result === "string") {
      setNotice(result);
      return;
    }
    save(result);
    select(id, "Delivery routes");
  }
  function open(next: Action) {
    dialog.current?.querySelector("form")?.reset();
    setAction(next);
    if (!dialog.current?.open) dialog.current?.showModal();
    requestAnimationFrame(() =>
      dialog.current?.querySelector("input")?.select(),
    );
  }
  function submit(form: HTMLFormElement) {
    if (!product || !model) return;
    if (action === "Remove product") {
      const products = site.products.filter((p) => p !== product);
      // Keep user-authored diagrams accessible via Process variants.
      onChange(setProducts(site, products));
      selectProduct(products[0]?.id);
    } else if (action === "Remove operation" && step) {
      save({
        ...product,
        steps: product.steps.filter((s) => s !== step),
        links: product.links.filter(
          (l) => l.from !== step.id && l.to !== step.id,
        ),
      });
      closeOperation();
    } else {
      const values = new FormData(form);
      const name = String(values.get("name")).trim();
      if (!name) return;
      if (action === "Edit product") save({ ...product, name });
      if (action === "New operation") {
        const kind = values.get("kind") as MachineKind;
        const added: Step = {
          name,
          id: uid(),
          kind,
          inputs: [],
          phases: [],
          machines: [],
          rework: [],
        };
        const changed = editProduct(
          site,
          { ...product, steps: [...product.steps, added] },
          routes,
        );
        const graph = {
          ...model.graph,
          blocks: [
            ...model.graph.blocks,
            { id: added.id, kind: "activity" as const, name },
          ],
        };
        if (!isProcessGraph(graph) || (!saved && list.length >= 64)) {
          setNotice("This canvas has reached its limit.");
          dialog.current?.close();
          return;
        }
        onChange(
          putWorkflow(changed, { ...model, productId: product.id, graph }),
        );
        chooseStation();
        select(added.id, "Equipment");
      }
    }
    dialog.current?.close();
  }
  const processKey = model ? processId(model.id) : "";
  const draft = useProposalEditor(processKey);
  const [original, viewOriginal] = useState(false);
  const onCanvas = !(overview || mapSource || plantFlow || stationKey);
  const showingDraft =
    onCanvas &&
    !!draft?.process &&
    draft.active?.id === processKey &&
    !original;
  useProcessLocation(
    onCanvas ? model?.id : undefined,
    showingDraft ? undefined : blockId,
  );
  if (showingDraft)
    return (
      <ProcessPreview
        id={processKey}
        onViewOriginal={() => viewOriginal(true)}
      />
    );
  const starter = panel === "new" && (
    <ProductStarterDialog
      site={site}
      onClose={() => setPanel(undefined)}
      onCreate={(next, id, modelId) => {
        onChange(next);
        setOverview(false);
        selectProduct(id, modelId);
      }}
    />
  );
  if (!model)
    return (
      <div className="sbp-process">
        <div className="sbp-empty">
          <GitBranch />
          <strong>Your first product</strong>
          <p>
            Start with a blank canvas and connect equipment, material and
            messages.
          </p>
          <button
            className="sbp-primary"
            data-intake-field="newProduct"
            onClick={() => setPanel("new")}
          >
            <Plus />
            New product
          </button>
          {starter}
        </div>
      </div>
    );
  if ((overview || mapSource) && hasOverview)
    return (
      <>
        <PlantProcessView
          site={site}
          onPlanner={(planner) => {
            const next = { ...site };
            if (planner) next.planner = planner;
            else delete next.planner;
            onChange(next);
          }}
          scenario={scenario}
          product={product}
          model={model}
          filter={
            filter && site.products.some((p) => p.id === filter) ? filter : ""
          }
          onFilter={(id) => {
            filterBy(id);
            if (id) selectProduct(id);
          }}
          onNew={() => setPanel("new")}
          onVsm={() => setPanel("vsm")}
          onOpen={(destination, group, block) => {
            selectProduct(
              destination ? workflowProduct(destination, routes) : product?.id,
              destination?.id ?? saved?.id,
            );
            setGroup(group);
            if (block) inspectBlock(block);
            setOverview(false);
          }}
          onService={(key) => {
            setGroup(undefined);
            openWorkflow(key);
            setOverview(false);
          }}
          onPlan={onPlan}
          onRun={onSimulateWeek}
          onMaterials={onMaterials}
          onPeople={onPeople}
          snapshot={!!fleet.snapshot}
        />
        {starter}
        {(panel === "vsm" || mapSource) && (
          <VsmDialog
            initialSource={mapSource}
            allowAI={allowAI}
            site={site}
            routes={routes}
            initialProduct={filter}
            initialModel={filter ? model.id : undefined}
            onAdd={addReviewedGroup}
            onClose={() => {
              setPanel(undefined);
              onMapClose?.();
            }}
          />
        )}
      </>
    );
  return (
    <div
      className="pb-shell"
      onKeyDown={(e) => {
        if (
          e.key === "Escape" &&
          !dialog.current?.open &&
          !panel &&
          !(e.target as HTMLElement).closest("dialog")
        )
          closeOperation();
      }}
    >
      <div className="pb-tools">
        {draft?.process && (
          <button
            type="button"
            className="sbp-primary"
            aria-label="View process draft"
            onClick={() => {
              draft.select();
              openWorkflow();
              viewOriginal(false);
            }}
          >
            <GitBranch />
            <span>View draft</span>
          </button>
        )}
        {hasOverview && (
          <button
            aria-label="Plant overview"
            title="Plant overview"
            onClick={() => {
              selectProduct(product?.id, saved?.id);
              filterBy(product?.id ?? "");
              setOverview(true);
            }}
          >
            <WorkflowIcon />
            <span>Plant overview</span>
          </button>
        )}
        <select
          aria-label="Product"
          value={product?.id ?? ""}
          onChange={(e) => selectProduct(e.target.value)}
        >
          {!product && <option value="">{model.name}</option>}
          {site.products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {product && (
          <button
            aria-label="Edit product"
            title="Edit product"
            onClick={() => open("Edit product")}
          >
            <Pencil />
          </button>
        )}
        <button
          aria-label="New product"
          data-intake-field="newProduct"
          title="New product"
          onClick={() => setPanel("new")}
        >
          <Plus />
          <span>New product</span>
        </button>
        {product && (
          <div className="pb-selectors">
            <select
              aria-label="Operations"
              value={plantFlow ? "workflow/" + plantFlow : (step?.id ?? "")}
              onChange={(e) => {
                const flow = workflowIds.find(
                  (id) => e.target.value === "workflow/" + id,
                );
                if (flow) openWorkflow(flow);
                else if (e.target.value === "__new") open("New operation");
                else {
                  const id = e.target.value;
                  const block = model.graph.blocks.find(
                    (b) => operations?.get(b.id) === id,
                  );
                  if (block) inspectBlock(block.id);
                  else chooseStation();
                  select(id, "Bill of materials");
                }
              }}
            >
              <option value="">Operations</option>
              {product.steps.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="__new">＋ Add operation</option>
              {site.recipeVersion === 6 && (
                <optgroup label="Plant workflows">
                  {workflowIds.map((id) => (
                    <option key={id} value={"workflow/" + id}>
                      {plantWorkflows[id].name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <StationPicker
              model={model.graph}
              site={site}
              product={product}
              picked={stationKey}
              choose={chooseStation}
            />
          </div>
        )}
        <div className="pb-end">
          <button
            aria-label="Process variants"
            title={"Process variants · " + model.name}
            onClick={() => setPanel("variants")}
          >
            <WorkflowIcon />
            <span>Variants</span>
          </button>
          {plantFlow ? (
            <button
              className="pb-run"
              aria-label="Simulate week"
              title="Simulate the active production plan"
              onClick={onSimulateWeek}
            >
              <Play /> Simulate<span> week</span>
            </button>
          ) : (
            <button
              className="pb-run"
              aria-label="Test this process"
              title="Test this process. Use Simulate for the whole plan."
              disabled={!model.graph.blocks.length}
              onClick={() => onSimulate(model.id, blockId, product?.id)}
            >
              <Play />
              Test<span> this process</span>
            </button>
          )}
        </div>
      </div>
      {notice && (
        <div className="pb-notice" role="alert">
          {notice}
          <button onClick={() => setNotice("")} aria-label="Dismiss">
            <X size={15} />
          </button>
        </div>
      )}
      {((model.routeId && !route) || (model.productId && !product)) && (
        <p className="pb-notice" role="alert">
          This process no longer has a matching approved route or product.
          Review its connections before running it.
        </p>
      )}
      {sampleStructureChanged(site, model, route) && (
        <p role="alert" className="pb-notice">
          The sample plan changed. This canvas keeps its custom lab steps.
          Review them before simulating.
        </p>
      )}
      <div className="pb-body">
        <div className="pb-graph" hidden={!!stationKey && !!product}>
          <V7Editor
            plan={scenario.plan}
            initialGroupId={initialGroupId}
            routeBased={!!model.routeId}
            caption={
              [
                model.name !== product?.name &&
                !model.name.startsWith((product?.name ?? "") + " · ")
                  ? model.name
                  : null,
                route
                  ? [
                      route.upper.mixer.name,
                      route.upper.film.name,
                      route.tape.name,
                      route.slitter.name,
                    ].join(" → ")
                  : null,
              ]
                .filter(Boolean)
                .join(" · ") ||
              (model.name !== product?.name ? model.name : undefined)
            }
            key={JSON.stringify([model.id, jumpTo.key])}
            site={site}
            productId={product?.id}
            initialBlockId={jumpTo.block}
            modelId={model.id}
            model={model.graph}
            onPick={pickBlock}
            onChange={changeGraph}
            plant={
              site.recipeVersion === 6
                ? { fleet, flow: plantFlow, open: openWorkflow }
                : undefined
            }
            library={{
              changeGraph,
              save: onChange,
              canAdd: !!saved || list.length < 64,
            }}
            onLocate={onLocate}
            operations={operations}
            editing={step?.id}
            onOperation={select}
            onFocusStation={
              product ? (id) => chooseStation("asset:" + id) : undefined
            }
          />
        </div>
        {stationKey && product && (
          <ValueStream
            model={model.graph}
            onBlock={inspectBlock}
            site={site}
            product={product}
            save={save}
            picked={stationKey}
            choose={chooseStation}
            onLocate={onLocate}
            onSample={(id) => select(id, "Sample")}
          />
        )}
        {step && product && (
          <div className="sbp-process pb-properties">
            <aside
              ref={inspector}
              tabIndex={-1}
              className="sbp-sidebar sbp-open"
              aria-label="Operation properties"
            >
              <div className="sbp-title">
                <span>
                  {names[step.kind]} · {product.name}
                </span>
                <IconButton title="Back to flowchart" onClick={closeOperation}>
                  <PanelRightClose />
                </IconButton>
              </div>
              <div className="sbp-name">
                <Field
                  key={step.id}
                  value={step.name}
                  label="Operation name"
                  save={(name) => update({ ...step, name })}
                />
                <Pencil />
              </div>
              <div
                className="sbp-tabs"
                role="group"
                aria-label="Operation views"
              >
                {tabs.map((t) => {
                  const active =
                    t === "Operation"
                      ? tab !== "Flows" && tab !== "Sample"
                      : tab === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        if (!active)
                          setTab(t === "Operation" ? "Bill of materials" : t);
                      }}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
              <div key={product.id + "-" + step.id} className="sbp-details">
                {tab === "Flows" && (
                  <OperationFlows
                    site={site}
                    product={product}
                    step={step}
                    save={save}
                    sample={() => select(step.id, "Sample")}
                    stream={(id) => {
                      chooseStation("asset:" + id);
                    }}
                  />
                )}
                {tab === "Sample" && (
                  <SampleFlow
                    site={site}
                    step={step}
                    onChange={(sample) => update({ ...step, sample })}
                  />
                )}
                {tab !== "Flows" &&
                  tab !== "Sample" &&
                  operationSections.map((section, index) => {
                    const expanded = section === tab;
                    const id = "sbp-operation-section-" + index;
                    return (
                      <section key={section} className="sbp-section">
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={id}
                          onClick={() =>
                            setTab(expanded ? "Operation" : section)
                          }
                        >
                          {section}
                          {expanded ? (
                            <PanelTopClose aria-hidden />
                          ) : (
                            <PanelTopOpen aria-hidden />
                          )}
                        </button>
                        <div id={id} hidden={!expanded}>
                          {expanded && section === "Equipment" && (
                            <Machines
                              product={product}
                              step={step}
                              assets={site.assets}
                              save={save}
                              onLocate={onLocate}
                            />
                          )}
                          {expanded && section === "Delivery routes" && (
                            <>
                              <Routes
                                product={product}
                                step={step}
                                assets={site.assets}
                                save={save}
                                begin={begin}
                              />
                              {linking && (
                                <label>
                                  Deliver to
                                  <select
                                    aria-label="Delivery destination"
                                    value=""
                                    onChange={(e) => delivery(e.target.value)}
                                  >
                                    <option value="">
                                      Choose an operation…
                                    </option>
                                    {product.steps
                                      .filter((s) => s.id !== step.id)
                                      .map((s) => (
                                        <option key={s.id} value={s.id}>
                                          {s.name}
                                        </option>
                                      ))}
                                  </select>
                                </label>
                              )}
                              <p className="sbp-note">
                                Use Flows to describe the material transfers and
                                messages for these routes.
                              </p>
                            </>
                          )}
                          {expanded &&
                            (section === "Bill of materials" ||
                              section === "Phases") && (
                              <StageRecipe
                                initialMachine={initialAsset}
                                site={site}
                                product={product}
                                step={step}
                                update={update}
                                phases={section === "Phases"}
                                onOpen={onOpenRecipe}
                              >
                                {section === "Phases" ? (
                                  <Phases step={step} update={update} />
                                ) : (
                                  <Materials
                                    step={step}
                                    update={update}
                                    assets={site.assets}
                                    materials={site.materials}
                                  />
                                )}
                              </StageRecipe>
                            )}
                        </div>
                      </section>
                    );
                  })}
              </div>
              {linkedBlock && (
                <button
                  className="sbp-add"
                  onClick={() => inspectBlock(linkedBlock)}
                >
                  Edit block and transitions <ArrowRight />
                </button>
              )}
              <button
                className="sbp-delete"
                onClick={() => open("Remove operation")}
              >
                <Trash2 /> Remove operation
              </button>
            </aside>
          </div>
        )}
      </div>
      {starter}
      {panel === "variants" && (
        <ProcessVariants
          site={site}
          item={saved}
          initialProduct={product?.id}
          onChange={onChange}
          onClose={() => setPanel(undefined)}
          onSelect={(modelId, id) => selectProduct(id, modelId)}
        />
      )}
      {product && (
        <div className="sbp-process pb-dialog">
          <dialog
            ref={dialog}
            onKeyDown={(e) => e.stopPropagation()}
            aria-label={action}
            className="sbp-dialog"
          >
            <form
              method="dialog"
              key={action + product.id}
              onSubmit={(e) => {
                e.preventDefault();
                submit(e.currentTarget);
              }}
            >
              <strong>{action}</strong>
              {action === "Remove product" ? (
                <p>
                  “{product.name}” · Remove this product, all its operations and
                  its custom equipment recipes?
                </p>
              ) : action === "Remove operation" ? (
                <p>
                  “{step?.name}” · Remove this operation, its delivery routes
                  and its custom equipment recipes?
                </p>
              ) : (
                <label>
                  Name
                  <input
                    name="name"
                    required
                    maxLength={70}
                    pattern=".*\S.*"
                    defaultValue={action === "Edit product" ? product.name : ""}
                  />
                </label>
              )}
              {action === "New operation" && (
                <label>
                  Equipment type
                  <select name="kind" aria-label="Equipment type">
                    {machineKinds.map((k) => (
                      <option key={k} value={k}>
                        {names[k]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div>
                {action === "Edit product" && site.products.length > 1 && (
                  <IconButton
                    title="Delete product"
                    onClick={() => open("Remove product")}
                  >
                    <Trash2 />
                  </IconButton>
                )}
                <span className="sbp-spacer" />
                <button type="button" onClick={() => dialog.current?.close()}>
                  Cancel
                </button>
                <button className="sbp-primary" type="submit">
                  {action.startsWith("Remove ") ? "Remove" : "Apply"}
                </button>
              </div>
            </form>
          </dialog>
        </div>
      )}
    </div>
  );
}
