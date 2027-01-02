import { useMemo, useState } from "react";
import { processId } from "./assistant-process";
import { labWork } from "./simulation-readiness";
import { hierarchy } from "./v7-editor-layout";
import { materialChains } from "./material-flow";
import { planningRoutes } from "./week-defaults";
import {
  orderProcesses,
  type ProcessBinding,
  type WeekPlan,
} from "./week-model";
import { compileProcesses, inspectProcess } from "./week-process";
import { addOrderCheck, WeekProcessEditor } from "./week-process-editor";
import type { WeekStudy } from "./week-study";

// Use receipt boundaries from the saved model only. The order editor can
// also link a dedicated Lab workflow, but never extract an arbitrary test
// (e.g. the film release check) from a production route for receiving.
export function receivingChoices(
  { site, plan }: Pick<WeekStudy, "site" | "plan">,
  targetId: string,
) {
  if (plan.frozen) return;
  const model = site.workflows?.find((m) => processId(m.id) === targetId);
  if (!model) return;
  const { graph } = model;
  const { routes } = planningRoutes(site);
  const receipts = graph.blocks.filter((b) => b.flowRole === "receipt");
  const chains = materialChains(graph);
  const scopes = new Set(
    receipts.filter((b) => !chains.get(b.id)?.inventory).map((b) => b.groupId),
  );
  if (!receipts.length) {
    const { tasks, transfers } = labWork(site, graph);
    if (tasks.length || transfers.length) scopes.add(undefined);
  }
  const { path } = hierarchy(graph);
  function overlaps(a?: string, b?: string) {
    return (
      !a ||
      !b ||
      path(a).some((g) => g.id === b) ||
      path(b).some((g) => g.id === a)
    );
  }
  const candidates = [...scopes].flatMap((groupId) => {
    if (
      site.inventory?.some(
        (p) => p.modelId === model.id && overlaps(groupId, p.groupId),
      )
    )
      return [];
    const binding: ProcessBinding = {
      modelId: model.id,
      groupId,
      stage: "receiving",
      releaseId: "",
    };
    const inspection = inspectProcess(site, binding);
    const exit = inspection.exits.find((e) => !e.hold);
    if (inspection.issues.length || !exit) return [];
    binding.releaseId = exit.id;
    const orders = plan.orders.filter((order, index) => {
      const route = routes.find((r) => r.id === order.routeId);
      if (
        !route ||
        (model.routeId && route.id !== model.routeId) ||
        (model.productId && route.upper.product.id !== model.productId) ||
        orderProcesses(order).some(
          (b) =>
            b.stage === "receiving" ||
            (b.modelId === model.id && overlaps(groupId, b.groupId)),
        )
      )
        return false;
      const next = addOrderCheck(plan, order, binding);
      const { issues, models } = compileProcesses(site, next, routes);
      const check = models.get(next.orders[index])?.get("receiving");
      if (issues.length || !check) return false;
      // A receipt without material references covers every input to the
      // recipe. Skip the order even when inventory happens to be full today.
      return !site.inventory?.some((p) =>
        check.materials.size
          ? check.materials.has(p.materialId)
          : route.upper.mixRecipe.inputs.some(
              (i) => i.materialId === p.materialId,
            ),
      );
    });
    return orders.length
      ? [
          {
            binding,
            orders,
            name:
              graph.groups.find((g) => g.id === groupId)?.name ?? model.name,
          },
        ]
      : [];
  });
  if (candidates.length) return { model, routes, candidates };
}

export function SimulationBinding({
  study,
  targetId,
  apply,
}: {
  study: WeekStudy;
  targetId: string;
  apply: (next: WeekPlan, id: string) => void;
}) {
  const { site, plan } = study;
  const choices = useMemo(
    () => receivingChoices({ site, plan }, targetId),
    [site, plan, targetId],
  );
  const [selection, select] = useState<{
    targetId: string;
    groupId?: string;
    orderId?: string;
  }>();
  if (!choices) return null;
  const { model, routes, candidates } = choices;
  const chosen = selection?.targetId === targetId ? selection : undefined;
  const candidate =
    candidates.find((c) => c.binding.groupId === chosen?.groupId) ??
    candidates[0];
  const { binding, orders } = candidate;
  const { groupId, releaseId } = binding;
  const order =
    chosen &&
    chosen.groupId === groupId &&
    orders.find((o) => o.id === chosen.orderId);
  return (
    <section
      className="wplan"
      aria-label="Link receiving to an order"
      data-process-fields={JSON.stringify([
        targetId,
        groupId,
        order && order.id,
      ])}
    >
      <h3>Link a receiving check</h3>
      <p>
        {model.name} · This changes the selected order in Plan. The check runs
        before preparation. It does not create inventory or reserve stock.
      </p>
      {candidates.length > 1 && (
        <label>
          Receiving group
          <select
            value={groupId ?? ""}
            onChange={(e) =>
              select({ targetId, groupId: e.target.value || undefined })
            }
          >
            {candidates.map((c) => (
              <option
                key={c.binding.groupId ?? ""}
                value={c.binding.groupId ?? ""}
              >
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Production order
        <select
          value={order ? order.id : ""}
          onChange={(e) =>
            select({ targetId, groupId, orderId: e.target.value })
          }
        >
          <option value="" disabled>
            Choose an order
          </option>
          {orders.map((o) => (
            <option key={o.id} value={o.id}>
              {o.id} ·{" "}
              {routes.find((r) => r.id === o.routeId)?.upper.product.name} ·{" "}
              {o.batches} {o.batches === 1 ? "batch" : "batches"}
            </option>
          ))}
        </select>
      </label>
      {order && (
        <WeekProcessEditor
          key={JSON.stringify([targetId, groupId, order.id, releaseId])}
          site={site}
          plan={plan}
          routes={routes}
          order={order}
          choices={["receiving"]}
          initialModel={{ id: model.id, receiving: { groupId, releaseId } }}
          apply={(b) => {
            apply(addOrderCheck(plan, order, b), order.id);
            select(undefined);
          }}
          cancel={() => select({ targetId, groupId })}
        />
      )}
    </section>
  );
}
