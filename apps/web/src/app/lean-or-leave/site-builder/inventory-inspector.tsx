import { useState, type FormEvent } from "react";
import { Boxes, Link2, Plus, Trash2 } from "lucide-react";
import { linkIssue } from "./inventory-runtime";
import { endpointNames } from "./group-actions";
import { validLinks } from "./shared-process";
import {
  materialConnectionProposal,
  materialChain,
  materialRoute,
} from "./material-flow";
import { openingQuantity } from "./inventory-ledger";
import {
  validInventory,
  stockLocation,
  validPolicy,
  type InventoryPolicy,
} from "./inventory-policy";
import { deliveryLeadDays } from "./material-policy";
import { inspectProcess } from "./week-process";
import {
  isProcessGraph,
  type ProcessGraph,
  type ProcessGroup,
  type ProcessBlock,
} from "./process-v7";
import type { Site } from "./model";
import "./inventory.css";

type Change = { site: Site; onChange: (site: Site) => void };
type Props = Change & {
  model: ProcessGraph;
  modelId?: string;
  block?: ProcessBlock;
  group?: ProcessGroup;
};

function disconnect(props: Change, p: InventoryPolicy) {
  if (
    p.confirmed?.length &&
    !window.confirm(
      "Remove this material link and its confirmed purchases from the plan?",
    )
  )
    return;
  const inventory = props.site.inventory?.filter((other) => other !== p);
  props.onChange({
    ...props.site,
    inventory: inventory?.length ? inventory : undefined,
  });
}

export function InventoryLinks(props: Change) {
  const { site } = props;
  if (!site.inventory?.length) return null;
  return (
    <section className="inv-links" aria-label="Automatic receiving">
      <strong>Automatic receiving</strong>
      <p>
        These materials use the linked check once per delivery. Opening stock is
        already released.
      </p>
      {site.inventory.map((p) => {
        const issue = linkIssue(site, p);
        const material =
          site.materials?.find((m) => m.id === p.materialId)?.name ??
          p.materialId;
        return (
          <div key={p.materialId}>
            <b>{material}</b> ·{" "}
            {site.assets.find((a) => a.id === p.locationId)?.name}
            <p>{site.workflows?.find((w) => w.id === p.modelId)?.name}</p>
            {issue && <p role="alert">{issue}</p>}
            <button
              className="ve-button"
              type="button"
              onClick={() => disconnect(props, p)}
            >
              Disconnect {material}
            </button>
          </div>
        );
      })}
    </section>
  );
}

// A canvas is a draft until the user explicitly assigns a material. The
// workflow ID and group survive edits and renaming, as do the purchase IDs.
export function InventoryInspector(props: Props) {
  const { site, model, modelId, block, group } = props;
  if (!modelId) return null;
  const anchor = block?.flowRole
    ? block
    : !block && group
      ? model.blocks.find((b) => b.groupId === group.id && b.flowRole)
      : undefined;
  const chain = anchor ? materialChain(model, anchor.id) : undefined;
  const inventory = chain?.inventory;
  const linked =
    group?.shared &&
    model.blocks.find((b) => b.groupId === group.id && b.kind === "transport");
  const receiving = chain?.receiving ?? (linked ? group : undefined);
  if (!inventory && !linked)
    return block?.flowRole === "receipt" || block?.name === "Goods receipt" ? (
      <div className="inv-hint">
        <p>
          Goods receipt receives one lot. Connect this step directly, or add a
          separate <b>Library → Starter processes → Material flow</b> group and
          review its connections.
        </p>
      </div>
    ) : null;
  const active = site.inventory?.find(
    (p) =>
      p.modelId === modelId &&
      (inventory
        ? p.inventoryId === inventory.id
        : p.groupId === receiving?.id),
  );
  if (linked && active && linked.materialId !== active.materialId)
    return (
      <div className="inv-hint">
        <p role="alert">
          This group is assigned to another material. Restore the original
          material or disconnect it before linking a different input.
        </p>
        <button
          className="ve-button"
          type="button"
          onClick={() => disconnect(props, active)}
        >
          Disconnect inventory
        </button>
      </div>
    );
  if (
    linked &&
    !inventory &&
    (!linked.materialId || !site.assets.some((a) => a.id === linked.to))
  ) {
    return (
      <p className="inv-hint">
        To use this group for incoming deliveries, select a purchased material
        and a plant store under <b>This use only</b>.
      </p>
    );
  }
  return (
    <BindingEditor
      key={JSON.stringify([
        modelId,
        inventory?.id,
        receiving?.id,
        linked?.materialId,
        linked?.to,
        active,
      ])}
      {...props}
      modelId={modelId}
      inventory={inventory}
      linked={linked || undefined}
      active={active}
      receiving={receiving}
    />
  );
}

function BindingEditor(
  props: Props & {
    modelId: string;
    inventory?: ProcessBlock;
    linked?: ProcessBlock;
    active?: InventoryPolicy;
    receiving?: ProcessGroup;
  },
) {
  const { site, model, modelId, inventory, linked, active, receiving, block } =
    props;
  const recipes = inventory
    ? materialRoute(model, site, undefined, modelId)
    : undefined;
  const materials = (site.materials ?? []).filter(
    (m) =>
      deliveryLeadDays(site, m) !== undefined &&
      (!recipes ||
        Object.values(recipes).some((r) =>
          r.inputs.some((i) => i.materialId === m.id),
        )),
  );
  const [id, select] = useState(
    linked?.materialId ?? inventory?.materialId ?? active?.materialId ?? "",
  );
  const [target, locate] = useState(
    linked?.to ?? inventory?.to ?? active?.locationId ?? "",
  );
  const [scope, setScope] = useState(receiving?.id ?? active?.groupId ?? "");
  const [problem, warn] = useState("");
  const [orders, edit] = useState(() =>
    (active?.confirmed ?? []).map((o, i) => ({ ...o, key: i })),
  );
  const [counter, inc] = useState(orders.length);
  const mat = materials.find((m) => m.id === id);
  const places = site.assets.filter((a) => stockLocation(a, id));
  const destination = places.find((a) => a.id === target);
  const conflict = site.inventory?.find(
    (p) => p !== active && p.materialId === id,
  );
  const checked = scope
    ? inspectProcess(site, {
        stage: "receiving",
        modelId,
        groupId: scope,
        releaseId: "",
      })
    : undefined;
  const exits = checked?.exits.filter((e) => !e.hold) ?? [];
  const defaultExit =
    exits.find((e) => e.id === active?.releaseId) ??
    (exits.length === 1 ? exits[0] : undefined);
  const error = conflict
    ? "This material already has a receiving workflow. Disconnect it under Plant workflows → Receiving first."
    : !mat
      ? recipes
        ? "Select a purchased input from this route’s recipes."
        : "Select a purchased input."
      : !destination
        ? "Choose a compatible store."
        : !scope
          ? "Choose a receiving group."
          : (checked?.issues[0] ??
            (!exits.length
              ? "Add a release exit to the receiving group."
              : ""));
  const proposal =
    inventory && mat
      ? materialConnectionProposal(model, site, inventory.id, mat.id, modelId)
      : undefined;
  const names = proposal ? endpointNames(model) : undefined;
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (error || !mat || !destination) return;
    const data = new FormData(e.currentTarget);
    const number = (field: string) =>
      data.get(field) ? Number(data.get(field)) : undefined;
    const amount = number("amount");
    const policy: InventoryPolicy = {
      materialId: mat.id,
      locationId: destination.id,
      modelId,
      groupId: scope,
      inventoryId: inventory?.id,
      releaseId: String(data.get("release") ?? ""),
      opening: number("opening"),
      shelfLifeHours: number("life"),
      delayHours: number("delay"),
      seed: active?.seed,
      confirmed: orders.length
        ? orders.map(({ key }) => ({
            id: String(data.get("ref" + key) ?? "").trim(),
            quantity: Number(data.get("qty" + key)),
            arrival: Math.round(Number(data.get("at" + key)) * 60),
          }))
        : undefined,
    };
    if (!validPolicy(policy))
      return warn(
        "Use unique purchase IDs with letters, numbers, dots, underscores or hyphens and check the quantities and dates.",
      );
    const changed = inventory
      ? {
          ...model,
          blocks: model.blocks.map((b) =>
            b === inventory
              ? { ...b, materialId: mat.id, to: destination.id, amount }
              : b,
          ),
        }
      : model;
    const graph =
      proposal && data.has("connections")
        ? { ...changed, edges: proposal.edges }
        : changed;
    if (!isProcessGraph(graph))
      return warn("Check the process size and values.");
    if (!validLinks(graph, site.processComponents ?? []))
      return warn(
        "Detach the shared process before changing its inventory settings.",
      );
    const next = {
      ...site,
      workflows: site.workflows?.map((w) =>
        w.id === modelId ? { ...w, graph } : w,
      ),
      inventory: active
        ? site.inventory!.map((p) => (p === active ? policy : p))
        : [...(site.inventory ?? []), policy],
    };
    if (!validInventory(next))
      return warn(
        "Check the input links. A plant can track up to 128 distinct materials.",
      );
    const issue = linkIssue(next, policy);
    if (issue) return warn(issue);
    props.onChange(next);
  }
  return (
    <details
      className="inv-binding"
      open={!block || block === inventory || (!!linked && !active)}
    >
      <summary>
        <Boxes size={16} /> {active ? "Linked inventory" : "Link inventory"}
      </summary>
      <form
        onSubmit={save}
        aria-label="Inventory link"
        onChange={() => warn("")}
      >
        <p>
          {active
            ? "Active for every order using this material. See Plan → Orders → Delivery plan."
            : "Check each delivery once for the whole plant. Use released stock first and buy only the shortfall."}
        </p>
        {linked ? (
          <strong>
            {mat?.name} · {destination?.name}
          </strong>
        ) : (
          <>
            <label>
              Stock material
              <select
                disabled={!!active}
                value={id}
                onChange={(e) => {
                  select(e.target.value);
                  edit([]);
                  if (
                    !places.some(
                      (a) =>
                        a.id === target && stockLocation(a, e.target.value),
                    )
                  )
                    locate("");
                }}
              >
                <option value="">Select input</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            {active && (
              <p>
                Disconnect this link before switching materials. Open purchases
                belong to this input.
              </p>
            )}
            <label>
              Stock location
              <select
                value={destination?.id ?? ""}
                onChange={(e) => locate(e.target.value)}
              >
                <option value="">Choose store</option>
                {places.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {!receiving && (
          <label>
            Receiving group
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="">Choose group</option>
              {model.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {exits.length > 1 && (
          <label>
            Release after
            <select
              name="release"
              defaultValue={defaultExit?.id ?? ""}
              required
            >
              <option value="">Choose successful exit</option>
              {exits.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {exits.length === 1 && (
          <input type="hidden" name="release" value={exits[0].id} />
        )}
        {mat && destination && (
          <section key={mat.id} className="inv-settings">
            <div className="inv-summary">
              <span>
                {openingQuantity(site, mat, destination.id).toLocaleString(
                  "en-GB",
                )}{" "}
                {mat.unit} on hand
              </span>
              <span>{deliveryLeadDays(site, mat)} d before use</span>
            </div>
            <details
              open={
                !!(
                  active?.opening !== undefined ||
                  active?.delayHours !== undefined ||
                  active?.shelfLifeHours
                )
              }
            >
              <summary>Stock and lead time</summary>
              <label>
                Opening stock ({mat.unit})
                <input
                  type="number"
                  step="any"
                  name="opening"
                  min="0"
                  max="1000000000000"
                  placeholder="Use mapped stock"
                  defaultValue={active?.opening}
                />
              </label>
              <p>
                Leave blank to count occupied single-material slots. An entered
                amount replaces that count.
              </p>
              <label>
                Inbound delay (h)
                <input
                  type="number"
                  name="delay"
                  min="0"
                  max="8760"
                  placeholder="Use plan delay"
                  defaultValue={active?.delayHours}
                />
              </label>
              <p>
                Delivery lead time comes from Materials. A sampled delay in
                Monte Carlo takes priority.
              </p>
              <label>
                Shelf life (h)
                <input
                  type="number"
                  name="life"
                  min="1"
                  max="87600"
                  placeholder="No expiry"
                  defaultValue={active?.shelfLifeHours}
                />
              </label>
              <p>
                Starts on arrival, or on day 0 for opening stock. Checked at
                issue. Planned purchases arrive at most half a shelf life before
                use.
              </p>
              {inventory && (
                <label>
                  Single trial demand ({mat.unit})
                  <input
                    type="number"
                    name="amount"
                    min="0.000001"
                    step="any"
                    max="1000000000"
                    placeholder="Recipe quantity"
                    defaultValue={inventory.amount}
                  />
                </label>
              )}
            </details>
            <details open={orders.length > 0}>
              <summary>Open purchases · {orders.length}</summary>
              <p>
                Enter promised hours from Monday 06:00. Negative hours are
                before the week. No orders are sent.
              </p>
              {orders.map((order, i) => (
                <fieldset key={order.key}>
                  <legend>Delivery {i + 1}</legend>
                  <label>
                    Purchase ID
                    <input
                      name={"ref" + order.key}
                      maxLength={64}
                      required
                      defaultValue={order.id}
                    />
                  </label>
                  <label>
                    Quantity ({mat.unit})
                    <input
                      type="number"
                      name={"qty" + order.key}
                      min="0.000001"
                      max="1000000000000"
                      step="any"
                      required
                      defaultValue={order.quantity}
                    />
                  </label>
                  <label>
                    Arrival (h)
                    <input
                      type="number"
                      name={"at" + order.key}
                      min="-8760"
                      max="8760"
                      step="any"
                      required
                      defaultValue={order.arrival / 60}
                    />
                  </label>
                  <button
                    type="button"
                    className="ve-button"
                    onClick={() => edit(orders.filter((o) => o !== order))}
                  >
                    <Trash2 size={14} /> Remove delivery {i + 1}
                  </button>
                </fieldset>
              ))}
              <button
                type="button"
                className="ve-button"
                disabled={orders.length >= 100}
                onClick={() => {
                  inc(counter + 1);
                  edit([
                    ...orders,
                    {
                      key: counter,
                      id: "",
                      quantity: mat.quantity,
                      arrival: 0,
                    },
                  ]);
                }}
              >
                <Plus size={14} /> Add open purchase
              </button>
            </details>
          </section>
        )}
        {proposal && names ? (
          <fieldset key={JSON.stringify([id, proposal.add, proposal.remove])}>
            <legend>Product connections</legend>
            <p>
              {proposal.separateRelease
                ? "Scheduling starts demand. Picking waits for order release and a reservation."
                : "This process has a single order trigger for demand and production."}{" "}
              The consuming steps wait for the material.
            </p>
            <ul className="ve-connections">
              {proposal.remove.map((e, i) => (
                <li key={"remove" + i}>
                  <b>Remove</b> · {names.get(e.from)} → {names.get(e.to)}
                </li>
              ))}
              {proposal.add.map((e, i) => (
                <li key={"add" + i}>
                  <b>Add</b> · {names.get(e.from)} → {names.get(e.to)}
                </li>
              ))}
            </ul>
            <label className="inv-consent">
              <input type="checkbox" name="connections" />
              Apply suggested connections
            </label>
            <p>
              Leave unchecked to keep current connections. The delivery policy
              still applies plant-wide. Choose other endpoints in Group
              interfaces.
            </p>
          </fieldset>
        ) : (
          inventory && (
            <p>
              Product connections stay unchanged. Choose steps under Group
              interfaces.
            </p>
          )
        )}
        {(problem || error) && <p role="alert">{problem || error}</p>}
        <button
          type="submit"
          className="ve-button ve-primary"
          disabled={!!error}
        >
          <Link2 size={15} />
          {active ? "Update inventory" : "Use for deliveries"}
        </button>
        {active && (
          <button
            className="ve-button"
            type="button"
            onClick={() => disconnect(props, active)}
          >
            Disconnect inventory
          </button>
        )}
      </form>
    </details>
  );
}
