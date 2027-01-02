import { useState } from "react";
import { GitBranch, Plus } from "lucide-react";
import { filmDemand, filmLayout, routeForOrder, setOrders } from "./commitment";
import type { Site } from "./model";
import {
  MAX_PROCESS_SEED,
  isSale,
  orderProcesses,
  processStages,
  productionProcessStages,
  type ProductionRoute,
  type ProcessStage,
  type ProcessBinding,
  type WeekOrder,
  type WeekPlan,
} from "./week-model";
import { reachedHold } from "./process-ports";
import type { ProcessResult } from "./process-v7";
import { visitLabels } from "./process-visits";
import { inspectProcess, processIssues } from "./week-process";

export const stageName: Record<ProcessStage, string> = {
  delivery: "Delivery",
  receiving: "Receiving",
  preparation: "Preparation",
  tempering: "Tempering",
  mixing: "Mixer start",
  resin: "Resin test",
  film: "Film test",
  tape: "Tape test",
  slit: "Slit tape test",
  shipping: "Shipping",
};

const instructions: Partial<Record<ProcessStage, string>> = {
  preparation: "Check raw materials after receiving and before heating.",
  tempering: "Check the batch after heating and before supply to the mixer.",
  mixing: "Approve the batch at the mixer before the recipe starts.",
  resin: "Replace the resin test after mixing.",
  film: "Replace the standard test on each top and bottom film roll.",
  tape: "Replace the standard test on each master roll.",
  slit: "Replace the standard test on each slit bundle.",
  shipping:
    "Approve dispatch. A hold prevents handover. Already approved slit tape still counts as released.",
};

type Props = {
  site: Site;
  plan: WeekPlan;
  order: WeekOrder;
  routes: ProductionRoute[];
  current?: ProcessBinding;
  choices?: ProcessStage[];
  initialModel?: {
    id: string;
    seed?: number;
    receiving?: Pick<ProcessBinding, "groupId" | "releaseId">;
  };
  trial?: ProcessResult;
  apply: (binding: ProcessBinding) => void;
  cancel: () => void;
};

function asChecks([process, ...rest]: ProcessBinding[]) {
  return { process, additionalProcesses: rest.length ? rest : undefined };
}

function addBinding(checks: ProcessBinding[], binding: ProcessBinding) {
  return asChecks(
    [...checks, binding].sort(
      (a, b) => processStages.indexOf(a.stage) - processStages.indexOf(b.stage),
    ),
  );
}

export function addOrderCheck(
  plan: WeekPlan,
  order: WeekOrder,
  binding: ProcessBinding,
) {
  const checks = orderProcesses(order);
  if (
    plan.frozen ||
    !plan.orders.includes(order) ||
    checks.some((b) => b.stage === binding.stage)
  )
    return plan;
  const updated = { ...order, ...addBinding(checks, binding) };
  return setOrders(
    plan,
    plan.orders.map((o) => (o === order ? updated : o)),
  );
}

function freeStages(
  route: ProductionRoute | undefined,
  checks: ProcessBinding[],
) {
  return route
    ? productionProcessStages(route).filter(
        (stage) => !checks.some((b) => b.stage === stage),
      )
    : [];
}

// The trial only proposes a new binding. An existing check is never replaced
// here, and cancelling leaves the order book and its history unchanged.
export type OrderPlan = Pick<Props, "plan" | "routes"> & {
  apply: (plan: WeekPlan, id: string) => void;
  unlock: () => void;
};

export function ApplyToOrder({
  site,
  target,
  trial,
  initialModel,
  cancel,
}: Pick<Props, "site" | "cancel"> & {
  target: OrderPlan;
  trial: ProcessResult;
  initialModel: { id: string; seed: number };
}) {
  const [id, select] = useState("");
  const { plan, routes } = target;
  const orders = plan.orders.filter((o) => o.routeId);
  const order = orders.find((o) => o.id === id);
  const route = routes.find((r) => r.id === order?.routeId);
  const checks = order ? orderProcesses(order) : [];
  const choices = freeStages(route, checks);
  return (
    <section
      className="wplan"
      aria-label="Apply to order"
      data-process-fields={JSON.stringify([initialModel.id, order?.id])}
    >
      {plan.frozen ? (
        <div className="wplan-buttons">
          <p>Unlock the production week to change its orders.</p>
          <button type="button" className="wplan-add" onClick={target.unlock}>
            Unlock week
          </button>
        </div>
      ) : !orders.length ? (
        <p>Add a production order in Plan first.</p>
      ) : (
        <label>
          Production order
          <select
            value={order?.id ?? ""}
            onChange={(e) => select(e.target.value)}
          >
            <option value="" disabled>
              Choose an order
            </option>
            {orders.map((o) => (
              <option value={o.id} key={o.id}>
                {o.id} ·{" "}
                {routes.find((r) => r.id === o.routeId)?.upper.product.name} ·{" "}
                {o.batches} {o.batches === 1 ? "batch" : "batches"}
              </option>
            ))}
          </select>
        </label>
      )}
      {!plan.frozen &&
        order &&
        (choices.length ? (
          <WeekProcessEditor
            key={order.id + "-" + initialModel.seed}
            {...{
              site,
              plan,
              routes,
              order,
              choices,
              initialModel,
              cancel,
              trial,
            }}
            apply={(binding) =>
              target.apply(addOrderCheck(plan, order, binding), order.id)
            }
          />
        ) : (
          <p>
            All stages already have a check. You can change them in Plan →
            Orders.
          </p>
        ))}
    </section>
  );
}

function nextSeed(orders: WeekOrder[], routes: ProductionRoute[]) {
  let last = 0;
  for (const order of orders) {
    if (!order.process) continue;
    const base = routes.find((r) => r.id === order.routeId);
    const route = base && routeForOrder(base, order);
    // Reserve a full batch's worth of draws even for partially filled orders.
    const web = route && !isSale(route) && filmDemand(route);
    const split =
      route &&
      !isSale(route) &&
      order.filmCampaign?.crossBatch &&
      filmLayout(route, { ...order, target: undefined }, 0).extra;
    const pairs = web
      ? web.pairs * order.batches + (split ? Math.floor(order.batches / 2) : 0)
      : 0;
    for (const binding of orderProcesses(order)) {
      let count = binding.deliveryId ? 1 : order.batches;
      if (web && binding.stage === "film") count = 2 * pairs;
      if (web && (binding.stage === "tape" || binding.stage === "slit"))
        count = pairs * web.rolls;
      if (!Number.isSafeInteger(count) || count < 1) count = order.batches;
      last = Math.max(last, (binding.seed ?? 1) + count - 1);
    }
  }
  return (last % MAX_PROCESS_SEED) + 1;
}

export function OrderChecks({
  site,
  plan,
  order,
  routes,
  update,
}: Pick<Props, "site" | "plan" | "order" | "routes"> & {
  update: (patch: Partial<WeekOrder>) => void;
}) {
  const [editing, configure] = useState<ProcessStage | "new">();
  const route = routes.find((r) => r.id === order.routeId);
  const checks = orderProcesses(order);
  const current = checks.find((b) => b.stage === editing);
  const others = checks.filter((b) => b !== current);
  const choices = freeStages(route, others);
  if (editing)
    return (
      <WeekProcessEditor
        site={site}
        plan={plan}
        order={order}
        routes={routes}
        current={current}
        choices={choices}
        cancel={() => configure(undefined)}
        apply={(binding) => {
          update(addBinding(others, binding));
          configure(undefined);
        }}
      />
    );
  if (!checks.length && !site.workflows?.length) return null;
  return (
    <div className="wplan-checks" role="group" aria-label="Order processes">
      {checks.map((binding) => {
        const model = site.workflows?.find((m) => m.id === binding.modelId);
        const group = model?.graph.groups.find((g) => g.id === binding.groupId);
        const label =
          model && group && visitLabels(site, model.graph).get(group.id);
        const stage = stageName[binding.stage];
        return (
          <div
            className="wplan-check"
            key={binding.stage}
            role="group"
            aria-label={stage}
          >
            <div>
              <b>
                {stage}
                {binding.deliveryId && " · " + binding.deliveryId}
              </b>
              <p>
                {model?.name ?? "Missing process"}
                {group && " · " + (label ?? group.name)} · Seed{" "}
                {binding.seed ?? 1}
              </p>
            </div>
            <button
              type="button"
              className="wplan-link"
              onClick={() => configure(binding.stage)}
            >
              Change process
            </button>
            {binding.stage !== "delivery" && (
              <button
                type="button"
                className="wplan-reset"
                onClick={() =>
                  update(asChecks(checks.filter((b) => b !== binding)))
                }
              >
                {["preparation", "tempering", "mixing", "shipping"].includes(
                  binding.stage,
                )
                  ? "Remove check"
                  : "Restore standard check"}
              </button>
            )}
          </div>
        );
      })}
      {!!choices.length && !!site.workflows?.length && (
        <button
          type="button"
          className="wplan-link"
          onClick={() => configure("new")}
        >
          <Plus size={14} /> {checks.length ? "Add check" : "Use process"}
        </button>
      )}
    </div>
  );
}

// Keep an unfinished selection out of the saved plan and the live run.
export function WeekProcessEditor({
  site,
  plan,
  order,
  routes,
  current,
  choices = [],
  trial,
  initialModel,
  apply,
  cancel,
}: Props) {
  const [binding, set] = useState<ProcessBinding>(
    () =>
      current ?? {
        modelId: initialModel?.id ?? "",
        stage: choices[0] ?? "delivery",
        releaseId: "",
        ...initialModel?.receiving,
        seed: initialModel?.seed ?? nextSeed(plan.orders, routes),
      },
  );
  const route = routes.find((r) => r.id === order.routeId);
  const model = site.workflows?.find((m) => m.id === binding.modelId);
  const visits = model && visitLabels(site, model.graph);
  const check = model && inspectProcess(site, binding, route);
  const release = check?.exits.find(
    (x) => !x.hold && x.id === binding.releaseId,
  );
  const holds = check?.exits.filter((x) => x.hold) ?? [];
  const cargoDemand = check?.graph?.blocks.some(
    (b) => b.cargoAction === "supply",
  );
  const cargoDelivery =
    binding.stage === "delivery" &&
    check?.graph?.blocks.some((b) => b.cargoAction);
  const preview =
    trial && !binding.groupId && release && check?.graph
      ? trial.complete &&
        !reachedHold(check.graph, trial) &&
        trial.steps.some((s) => s.blockId === release.id && s.state === "done")
        ? cargoDelivery
          ? "Delivery completed"
          : "Released"
        : trial.complete
          ? "Held"
          : "Incomplete"
      : undefined;
  const issues = check?.issues ?? [];
  const isNew = !plan.orders.some((o) => o.id === order.id);
  const delivery = binding.stage === "delivery";
  const others = orderProcesses(order).filter((b) => b !== current);
  const candidate = { ...order, ...asChecks([...others, binding]) };
  // Check this binding last to surface a shared lot or capacity conflict here.
  // Other stale orders must remain repairable one at a time.
  const conflicts =
    release && !issues.length
      ? processIssues(site, {
          ...plan,
          orders: [...plan.orders.filter((o) => o.id !== order.id), candidate],
        }).filter(
          (error) =>
            error.startsWith(order.id + " · ") &&
            !others.some((b) =>
              error.startsWith(order.id + " · " + b.stage + " · "),
            ),
        )
      : [];
  const errors = [...issues, ...conflicts];
  const change = (patch: Partial<ProcessBinding>) =>
    set({ ...binding, ...patch });
  function chooseDelivery(value: string) {
    const deliveryId = value.trim() || undefined;
    const other =
      deliveryId &&
      plan.orders
        .filter((o) => o.id !== order.id)
        .flatMap(orderProcesses)
        .find((b) => b.deliveryId === deliveryId);
    change({ deliveryId, seed: other ? (other.seed ?? 1) : binding.seed });
  }
  return (
    <section className="wplan-process" aria-label="Process settings">
      <h3>
        <GitBranch size={16} />
        {delivery ? "Delivery" : "Release check"} · {order.id}
      </h3>
      <p>
        {delivery
          ? "Run a process on the plant calendar. Delivery orders use people and equipment and count towards on-time delivery. They add no production volume."
          : "Decisions use the ordered product. Each lot must reach the release step to continue."}
      </p>
      <div
        className="wplan-process-fields"
        data-process-fields={JSON.stringify([
          order.id,
          binding.stage,
          binding.modelId,
          binding.groupId,
          binding.releaseId,
          binding.seed,
          binding.deliveryId,
        ])}
      >
        {!delivery && (
          <label>
            Process stage
            <select
              aria-label="Process stage"
              disabled={!!initialModel?.receiving}
              value={binding.stage}
              onChange={(e) =>
                change({
                  stage: e.target.value as ProcessStage,
                  deliveryId: undefined,
                })
              }
            >
              {!choices.includes(binding.stage) && (
                <option disabled value={binding.stage}>
                  {stageName[binding.stage]} · Unavailable
                </option>
              )}
              {choices.map((stage) => (
                <option key={stage} value={stage}>
                  {stageName[stage]}
                </option>
              ))}
            </select>
          </label>
        )}
        {(!initialModel || delivery) && (
          <label>
            Process model
            <select
              value={model?.id ?? ""}
              onChange={(e) =>
                change({
                  modelId: e.target.value,
                  groupId: undefined,
                  releaseId: "",
                })
              }
            >
              <option value="" disabled>
                Choose a model
              </option>
              {site.workflows?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {model && (
          <>
            <label>
              Process scope
              <select
                disabled={!!initialModel?.receiving}
                value={binding.groupId ?? ""}
                onChange={(e) =>
                  change({
                    groupId: e.target.value || undefined,
                    releaseId: "",
                  })
                }
              >
                <option value="">Entire process</option>
                {binding.groupId &&
                  !model.graph.groups.some((g) => g.id === binding.groupId) && (
                    <option value={binding.groupId} disabled>
                      Missing group
                    </option>
                  )}
                {model.graph.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {visits?.get(g.id)
                      ? visits.get(g.id) + " · " + g.name
                      : g.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {cargoDelivery ? "Completion step" : "Release step"}
              <select
                value={release?.id ?? ""}
                disabled={!check?.exits.some((x) => !x.hold)}
                onChange={(e) => change({ releaseId: e.target.value })}
              >
                <option value="" disabled>
                  Choose a successful exit
                </option>
                {check?.exits
                  .filter((x) => !x.hold)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            {check?.preparation?.charges && (
              <p>
                Separate additions · This output starts the batch. Each later
                addition waits for its own weighing. The mixer stays occupied.
              </p>
            )}
            <label>
              Process seed
              <input
                type="number"
                min={1}
                max={MAX_PROCESS_SEED}
                step={1}
                value={binding.seed === 0 ? "" : (binding.seed ?? 1)}
                onChange={(e) => change({ seed: Number(e.target.value) })}
              />
            </label>
            {binding.stage === "receiving" &&
              (!cargoDemand ||
                binding.deliveryId ||
                (check?.graph?.blocks.filter((b) => b.cargoAction === "supply")
                  .length ?? 0) > 1) && (
                <label>
                  Shared delivery ID (optional)
                  <input
                    type="text"
                    maxLength={64}
                    placeholder="One check per batch"
                    value={binding.deliveryId ?? ""}
                    onChange={(e) => chooseDelivery(e.target.value)}
                  />
                </label>
              )}
          </>
        )}
      </div>
      {check && (
        <div className="wplan-outcomes" role="status">
          <span>
            <b>{cargoDelivery ? "Completion" : "Release"}</b>{" "}
            {release?.name ?? "Choose a successful exit"}
          </span>
          <span>
            <b>Hold</b>{" "}
            {holds.length ? holds.map((x) => x.name).join(" · ") + " or " : ""}
            {cargoDelivery
              ? "any run that misses completion"
              : "any run that misses release"}
          </span>
          {preview && (
            <span>
              <b>Single trial</b> {preview}
            </span>
          )}
        </div>
      )}
      {initialModel && (
        <p>
          The plan uses the process and seed with the plant’s shift teams.
          Forced results and initial signals apply only to the single trial.
        </p>
      )}
      {binding.groupId && (
        <p>External inputs are ready when this group starts.</p>
      )}
      {cargoDelivery && (
        <p>
          Delivery completion tracks the order. Check Storage &amp; quality for
          the actual quantity available to production.
        </p>
      )}
      {model && !binding.deliveryId && (
        <p>
          The seed increases by one per{" "}
          {delivery
            ? "delivery"
            : ["film", "tape", "slit"].includes(binding.stage)
              ? "item"
              : "batch"}
          . Reuse it to repeat a draw.
        </p>
      )}
      {binding.stage === "receiving" && cargoDemand && (
        <p>
          Select the receiving group ending at the material handover. The route
          runs the mixer. Match each demand to the quantity for one batch. Only
          whole released carriers count. These inputs are supplied by this
          process and are excluded from automatic purchasing. Other inputs keep
          their receiving checks.
          {!check?.preparation?.charges &&
            (check?.graph?.blocks.filter((b) => b.cargoAction === "supply")
              .length ?? 0) > 1 &&
            " For competing orders, use the same shared delivery ID and a separate release step per order. Assign every request once. Calls wait for their own order release."}
        </p>
      )}
      {binding.stage === "receiving" && model && !cargoDemand && (
        <p>
          {check?.graph?.blocks.some((b) => b.materialId)
            ? "Only the named materials use this process. Other inputs keep their receiving checks."
            : "No material is specified. This process replaces all receiving checks for the batch."}{" "}
          Use the same delivery ID to check a shared incoming lot once across
          batches or orders.
        </p>
      )}
      {instructions[binding.stage] && <p>{instructions[binding.stage]}</p>}
      {errors.length > 0 && (
        <div className="ww-alert" role="alert">
          {errors.map((error, i) => (
            <div key={i}>{error}</div>
          ))}
        </div>
      )}
      <div className="wplan-buttons">
        <button
          type="button"
          className="wplan-add"
          disabled={
            plan.frozen ||
            !release ||
            !!errors.length ||
            (!delivery && !choices.includes(binding.stage))
          }
          onClick={() => apply(binding)}
        >
          {isNew
            ? "Schedule delivery"
            : initialModel?.receiving
              ? "Apply to order"
              : "Apply process"}
        </button>
        <button type="button" className="wplan-link" onClick={cancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
