import { MAX_PROCESS_SEED } from "./week-model";
import { useState } from "react";
import { GitBranch } from "lucide-react";
import type { Site } from "./model";
import type { ProcessBinding, WeekOrder, WeekPlan } from "./week-model";
import { inspectProcess, processIssues } from "./week-process";

type Props = {
  site: Site;
  plan: WeekPlan;
  order: WeekOrder;
  initialModel?: { id: string; seed: number };
  apply: (binding: ProcessBinding) => void;
  cancel: () => void;
};

// Keep an unfinished selection out of the saved plan and the live run.
export function WeekProcessEditor({
  site,
  plan,
  order,
  initialModel,
  apply,
  cancel,
}: Props) {
  const [binding, set] = useState<ProcessBinding>(
    order.process ?? {
      modelId: initialModel?.id ?? "",
      stage: order.routeId ? "receiving" : "delivery",
      releaseId: "",
      seed:
        initialModel?.seed ??
        (plan.orders.reduce(
          (last, o) =>
            o.process
              ? Math.max(
                  last,
                  (o.process.seed ?? 1) +
                    (o.process.deliveryId ? 1 : o.batches) -
                    1,
                )
              : last,
          0,
        ) %
          MAX_PROCESS_SEED) +
          1,
    },
  );
  const model = site.workflows?.find((m) => m.id === binding.modelId);
  const check = model && inspectProcess(site, binding);
  const release = check?.exits.find((x) => x.id === binding.releaseId);
  const issues = check?.issues ?? [];
  const isNew = !plan.orders.some((o) => o.id === order.id);
  const delivery = binding.stage === "delivery";
  const candidate = { ...order, process: binding };
  // Check this order last to surface a shared lot or capacity conflict here.
  // Other stale orders must remain repairable one at a time.
  const conflicts =
    release && !issues.length
      ? processIssues(site, {
          ...plan,
          orders: [...plan.orders.filter((o) => o.id !== order.id), candidate],
        }).filter((error) => error.startsWith(order.id + " · "))
      : [];
  const errors = [...issues, ...conflicts];
  const change = (patch: Partial<ProcessBinding>) =>
    set({ ...binding, ...patch });
  function chooseDelivery(value: string) {
    const deliveryId = value.trim() || undefined;
    const other =
      deliveryId &&
      plan.orders.find(
        (o) => o.id !== order.id && o.process?.deliveryId === deliveryId,
      )?.process;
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
      <div className="wplan-process-fields">
        {!delivery && (
          <label>
            Replace check
            <select
              value={binding.stage}
              onChange={(e) =>
                change({
                  stage: e.target.value === "resin" ? "resin" : "receiving",
                  deliveryId: undefined,
                })
              }
            >
              <option value="receiving">Receiving · Before mixing</option>
              <option value="resin">Resin test · After mixing</option>
            </select>
          </label>
        )}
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
        {model && (
          <>
            <label>
              Process scope
              <select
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
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Release step
              <select
                value={release?.id ?? ""}
                disabled={!check?.exits.length}
                onChange={(e) => change({ releaseId: e.target.value })}
              >
                <option value="" disabled>
                  Choose a successful exit
                </option>
                {check?.exits.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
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
            {binding.stage === "receiving" && (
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
      {initialModel && (
        <p>
          Only the random seed carries over from the trial. The plant supplies
          the shift teams. Trial overrides and initial signals stay in the
          single run.
        </p>
      )}
      {binding.groupId && (
        <p>External inputs are ready when this group starts.</p>
      )}
      {model && !binding.deliveryId && (
        <p>
          Each batch uses the next seed. Use the same seed to repeat a draw.
        </p>
      )}
      {binding.stage === "receiving" && model && (
        <p>
          {check?.graph?.blocks.some((b) => b.materialId)
            ? "Only the named materials use this process. Other inputs keep their receiving checks."
            : "No material is specified. This process replaces all receiving checks for the batch."}{" "}
          Use the same delivery ID to check a shared incoming lot once across
          batches or orders.
        </p>
      )}
      {binding.stage === "resin" && (
        <p>This process replaces only the resin test after mixing.</p>
      )}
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
          disabled={plan.frozen || !release || !!errors.length}
          onClick={() => apply(binding)}
        >
          {isNew ? "Schedule delivery" : "Apply process"}
        </button>
        <button type="button" className="wplan-link" onClick={cancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
