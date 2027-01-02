import { useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Boxes,
  CalendarDays,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  Factory,
  FileInput,
  FlaskConical,
  Forklift,
  GitBranch,
  ListChecks,
  PackageCheck,
  Play,
  Plus,
  ShoppingCart,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";
import { clock, duration } from "./batch-engine";
import type { Product, Site } from "./model";
import { PlannerSetup } from "./planner-setup";
import {
  plantSchedule,
  plantScope,
  type currentScenario,
} from "./plant-process";
import { plantWorkflows, type PlantWorkflow } from "./support-workflows";
import type { Workflow } from "./werk-process";
import "./plant-process.css";

export type PlanArea = "schedule" | "orders" | "capacity";

type Props = {
  site: Site;
  scenario: ReturnType<typeof currentScenario>;
  product?: Product;
  filter: string;
  onFilter: (id: string) => void;
  model: Workflow;
  onPlan: (area: PlanArea, orderId?: string) => void;
  onOpen: (model?: Workflow, group?: string, block?: string) => void;
  onService: (key: PlantWorkflow) => void;
  onNew: () => void;
  onVsm: () => void;
  onPeople: () => void;
  onMaterials: () => void;
  onRun: () => void;
  onPlanner: (policy: Site["planner"]) => void;
  snapshot: boolean;
};

const stations = {
  demand: [
    ClipboardList,
    "Customer orders",
    "Planning",
    "Check committed quantities and due dates before assigning a production route.",
  ],
  planning: [
    CalendarDays,
    "Production planning",
    "Planning",
    "Use release windows, machine bookings, nominal durations and due dates. Check material coverage across all products. Delays and inspection results belong to the run.",
  ],
  scheduled: [
    ListChecks,
    "Order scheduled",
    "Planning",
    "Reserve demand against free stock and confirmed receipts. Only the shortfall needs purchasing. A reservation is a claim on a lot, not permission to consume it.",
  ],
  release: [
    CheckCheck,
    "Order released",
    "Planning",
    "The release window authorises preparation. Warehouse staff can pick released stock, operators can prepare their station and the lab works on arriving samples.",
  ],
  purchase: [
    ShoppingCart,
    "Purchasing",
    "Purchasing",
    "The plan uses supplier lead time and the order quantity per pack. An existing purchase covers demand only once. An approval inserted before purchase runs when a new order is needed.",
  ],
  receipt: [
    Truck,
    "Goods receipt",
    "Warehouse",
    "A delivery creates a lot. Linked receipt workflows govern the checks for that material. Other mixer inputs follow the plant receiving rules.",
  ],
  inspect: [
    FlaskConical,
    "Inspection",
    "Lab · Quality",
    "The receipt workflow decides whether a lot is released or held. A forecast arrival is not proof of quality.",
  ],
  stock: [
    Warehouse,
    "Available stock",
    "Warehouse",
    "Keep opening quantities and confirmed deliveries separate. A linked lot becomes usable after its release step and must still be in date when issued.",
  ],
  operator: [
    Users,
    "Station preparation",
    "Production",
    "Only qualified production staff operate machines. A scheduled start does not create an available operator.",
  ],
  pick: [
    Forklift,
    "Material call-off",
    "Warehouse",
    "After order release, pick the reserved quantity from released stock for the consuming operation. Preheating and transport can add waiting time.",
  ],
  ready: [
    PackageCheck,
    "Ready to start",
    "Production",
    "The operation needs its material, the machine and the required crew. If one is missing the actual start can slip past its booked time.",
  ],
  production: [
    Factory,
    "Production route",
    "Production",
    "The week follows the assigned recipes, plant rules and explicitly linked workflows. Additional diagram steps run in the process test until linked.",
  ],
} as const;
type Key = keyof typeof stations;
const rows: [string, Key[]][] = [
  ["Plan", ["demand", "planning", "scheduled", "release"]],
  ["Supply", ["purchase", "receipt", "inspect", "stock"]],
  ["Execution", ["operator", "pick", "ready", "production"]],
];

const inputs: Record<Key, string> = {
  demand: "Customer commitment",
  planning: "Order book · equipment · materials",
  scheduled: "Plan and bill of materials",
  release: "Scheduled order · release time",
  purchase: "Uncovered demand",
  receipt: "Confirmed or new delivery",
  inspect: "Incoming lot or sample",
  stock: "Opening stock or accepted lot",
  operator: "Released order",
  pick: "Released order + usable stock",
  ready: "Station + material + crew",
  production: "Start conditions met",
};
const next: Record<Key, Key[]> = {
  demand: ["planning"],
  planning: ["scheduled"],
  scheduled: ["purchase", "release"],
  release: ["operator", "pick"],
  purchase: ["receipt"],
  receipt: ["inspect"],
  inspect: ["stock"],
  stock: ["pick"],
  operator: ["ready"],
  pick: ["ready"],
  ready: ["production"],
  production: [],
};
export function PlantProcessView({
  site,
  scenario,
  product,
  filter,
  onFilter,
  model,
  onPlan,
  onOpen,
  onService,
  onNew,
  onVsm,
  onPeople,
  onMaterials,
  onRun,
  onPlanner,
  snapshot,
}: Props) {
  const [selected, choose] = useState<Key>("planning");
  const [configuring, configure] = useState(false);
  const inspector = useRef<HTMLElement>(null);
  const [limit, more] = useState(6);
  const data = useMemo(() => plantSchedule(site, scenario), [site, scenario]);
  const scope = useMemo(() => plantScope(data, filter), [data, filter]);
  const bindings = [
    ...new Map(
      scope.orders.flatMap((o) =>
        o.bindings.map(
          (b) =>
            [
              JSON.stringify([b.modelId, b.groupId, b.stage, b.releaseId]),
              b,
            ] as const,
        ),
      ),
    ).values(),
  ];
  const machineNames = new Map(site.assets.map((a) => [a.id, a.name]));
  const linked = (site.inventory ?? []).filter(
    (p) => !filter || scope.materials.has(p.materialId),
  );
  const names = new Map(site.materials?.map((m) => [m.id, m.name]));
  const details: Record<Key, string> = {
    demand: scope.orders.length + " orders · " + scope.batches + " batches",
    planning: site.planner
      ? (site.planner.sequence === "due" ? "Earliest due" : "By priority") +
        " · " +
        site.planner.minutes +
        " min"
      : scope.machines.size +
        " machines · " +
        data.weeks +
        (data.weeks === 1 ? " week" : " weeks"),
    scheduled: scope.slots ? scope.slots + " booked steps" : "Release windows",
    release: scope.orders.length
      ? "From " + clock(Math.min(...scope.orders.map((o) => o.release)))
      : "No orders",
    purchase:
      scope.buy.length + " planned · " + scope.confirmed.length + " confirmed",
    receipt: linked.length
      ? linked.length + " linked materials"
      : "Plant receiving rules",
    inspect: linked.length ? "Linked release steps" : "Plant checks",
    stock: scope.allocations + " reservations",
    operator: "Qualifications and shifts",
    pick: scope.materials.size + " input materials",
    ready: "Material + station + crew",
    production: bindings.length + " order links",
  };
  const [, title, owner, hint] = stations[selected];
  const services: PlantWorkflow[] =
    selected === "pick" ? ["supply", "oven"] : ["intake"];
  const supply = ["purchase", "receipt", "inspect", "stock", "pick"].includes(
    selected,
  );
  const detail = ["production", "ready", "operator"].includes(selected);
  const planning = !supply && !detail;
  function show(key: Key) {
    choose(key);
    const pane = inspector.current;
    if (pane) {
      pane.scrollTop = 0;
      if (
        pane.parentElement?.clientWidth &&
        pane.parentElement.clientWidth <= 1030
      )
        pane.scrollIntoView({ block: "start" });
    }
    more(6);
  }
  return (
    <section className="pb-shell po-shell" aria-label="Plant overview">
      <div className="pb-tools po-tools">
        <strong>
          <Factory size={16} />
          Plant overview
        </strong>
        <select
          aria-label="Filter by product"
          value={filter}
          onChange={(e) => {
            onFilter(e.target.value);
            more(6);
          }}
        >
          <option value="">All products</option>
          {site.products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button onClick={() => onOpen()}>
          <GitBranch />
          Product flow
        </button>
        <button
          aria-label="New product"
          data-intake-field="newProduct"
          onClick={onNew}
        >
          <Plus />
          New product
        </button>
        <button
          type="button"
          onClick={onVsm}
          title="Review a value stream map draft"
        >
          <FileInput />
          Review VSM
        </button>
        <button className="pb-run" onClick={onRun}>
          <Play />
          Simulate week
        </button>
      </div>
      <div className="po-viewport">
        {snapshot && (
          <p className="pb-notice" role="status">
            This overview uses the editable plant. Simulation has a separate
            scenario open.
          </p>
        )}
        {data.issues.length > 0 && (
          <div className="pb-notice" role="alert">
            <span>
              {data.issues[0]}{" "}
              {data.issues.length > 1 &&
                "+" + (data.issues.length - 1) + " more"}
            </span>
            <button onClick={() => onPlan("schedule")}>Review plan</button>
          </div>
        )}
        <div className="po-main">
          <div className="po-canvas">
            <div className="po-caption">
              <span>{filter ? product?.name : site.name}</span>
              <small>
                Planned · {scenario.plan.frozen ? "Locked" : "Live draft"}
              </small>
            </div>
            {rows.map(([lane, keys]) => (
              <div key={lane} className="po-lane">
                <h3>{lane}</h3>
                <div className="po-row">
                  {keys.map((k) => {
                    const [Icon, label, role] = stations[k];
                    const feeds = next[k].includes(selected);
                    const target = next[selected].includes(k);
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-label={"Inspect " + label}
                        aria-pressed={selected === k}
                        onClick={() => show(k)}
                        className={
                          "po-node" + (feeds || target ? " po-related" : "")
                        }
                        title={inputs[k]}
                      >
                        <span>
                          <Icon size={15} />
                          {role}
                        </span>
                        <strong>{label}</strong>
                        <small>{details[k]}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="po-handover">
              <span>{inputs[selected]}</span>
              <ArrowRight />
              <strong>{title}</strong>
              {next[selected].map((k) => (
                <button key={k} onClick={() => show(k)}>
                  <ArrowRight />
                  {stations[k][1]}
                </button>
              ))}
            </div>
            <div className="po-routes">
              <div>
                <Boxes size={16} />
                <strong>
                  {model.routeId ? model.name : (product?.name ?? model.name)}
                </strong>
                <button onClick={() => onOpen()}>
                  Open in editor <ChevronRight />
                </button>
              </div>
              <div>
                {model.graph.groups
                  .filter((g) => !g.parentId)
                  .map((g) => (
                    <button key={g.id} onClick={() => onOpen(model, g.id)}>
                      {g.name}
                      <ChevronRight />
                    </button>
                  ))}
              </div>
            </div>
          </div>
          <aside
            ref={inspector}
            className="po-detail"
            aria-label="Process details"
          >
            <small>
              {owner} ·{" "}
              {supply && linked.length
                ? "Linked workflows"
                : detail
                  ? "Production route"
                  : "Plant rule"}
            </small>
            <h2>{title}</h2>
            <p>{hint}</p>
            {selected === "planning" && (
              <div className="po-planner">
                <button
                  type="button"
                  disabled={snapshot}
                  onClick={() => configure(true)}
                >
                  <CalendarDays size={15} /> Configure planning{" "}
                  <ChevronRight size={14} />
                </button>
                {snapshot ? (
                  <p>Close the separate scenario to edit planning.</p>
                ) : site.planner ? (
                  <>
                    <p>
                      One planner · {site.planner.minutes} min for sign-off ·{" "}
                      {site.planner.recovery === "review"
                        ? site.planner.reviewMinutes + " min per review"
                        : "Fixed mixer slots"}
                    </p>
                    {data.signoff === undefined ? (
                      <p role="alert">
                        No planner is scheduled. Orders will wait for sign-off.
                      </p>
                    ) : (
                      <p>Planned sign-off · {clock(data.signoff)}</p>
                    )}
                    <button
                      type="button"
                      className="po-reference"
                      onClick={onRun}
                    >
                      Simulate &amp; view planning log <ChevronRight />
                    </button>
                  </>
                ) : (
                  <p>Enable sign-off and mixer scheduling for all products.</p>
                )}
              </div>
            )}
            <div className="po-actions">
              {planning && (
                <>
                  <button onClick={() => onPlan("schedule")}>
                    Open schedule
                    <ChevronRight />
                  </button>
                  <button onClick={() => onPlan("capacity")}>
                    Capacity
                    <ChevronRight />
                  </button>
                </>
              )}
              {(planning || supply) && (
                <button onClick={() => onPlan("orders")}>
                  Orders &amp; purchases
                  <ChevronRight />
                </button>
              )}
              {supply && (
                <>
                  <button onClick={onMaterials}>
                    Materials
                    <ChevronRight />
                  </button>
                  {services.map((k) => (
                    <button key={k} onClick={() => onService(k)}>
                      {plantWorkflows[k].name}
                      <ChevronRight />
                    </button>
                  ))}
                </>
              )}
              {(detail || supply || selected === "planning") && (
                <button onClick={onPeople}>
                  People
                  <ChevronRight />
                </button>
              )}
              {detail && (
                <button onClick={() => onOpen()}>
                  Edit product flow
                  <ChevronRight />
                </button>
              )}
            </div>
            {supply && (
              <>
                <h3>Linked material flows</h3>
                {linked.length === 0 && (
                  <p>
                    No linked material in this selection. Add a material flow in
                    the product library to define receipt and release.
                  </p>
                )}
                {linked.map((link) => {
                  const w = site.workflows?.find((m) => m.id === link.modelId);
                  return (
                    <button
                      key={link.materialId}
                      className="po-reference"
                      disabled={!w}
                      onClick={() => onOpen(w, link.groupId)}
                    >
                      {names.get(link.materialId) ?? link.materialId}
                      <ChevronRight />
                    </button>
                  );
                })}
                <button className="po-reference" onClick={() => onOpen()}>
                  Open product library
                  <ChevronRight />
                </button>
              </>
            )}
            {detail && (
              <>
                <h3>Linked order processes</h3>
                {!bindings.length && (
                  <p>No extra process is assigned to these orders.</p>
                )}
                {bindings.map((b, i) => {
                  const w = site.workflows?.find((m) => m.id === b.modelId);
                  return (
                    <button
                      className="po-reference"
                      disabled={!w}
                      key={i}
                      onClick={() =>
                        onOpen(
                          w,
                          b.groupId,
                          b.groupId ? undefined : b.releaseId,
                        )
                      }
                    >
                      {b.stage} · {w?.name ?? b.modelId}
                      <ChevronRight />
                    </button>
                  );
                })}
              </>
            )}
            {selected === "planning" && (
              <ol className="po-plan">
                <li>{scope.orders.length} orders with release and due dates</li>
                <li>
                  {scope.slots} booked steps across {scope.machines.size}{" "}
                  machines
                </li>
                <li>
                  {scope.allocations} reservations across {scope.materials.size}{" "}
                  materials
                </li>
                <li>{scope.buy.length} purchases to cover shortages</li>
              </ol>
            )}
            <h3>Order windows</h3>
            {!scope.orders.length && <p>No orders in this selection.</p>}
            {scope.orders.slice(0, limit).map((o) => (
              <div key={o.id} className="po-order">
                {o.editableOrder ? (
                  <button
                    className="po-reference"
                    aria-label={"Open order " + o.id}
                    onClick={() => onPlan("orders", o.order.id)}
                  >
                    {o.id} ·{" "}
                    {o.product?.name ??
                      (o.order.process?.stage === "delivery"
                        ? "Delivery"
                        : "Missing route")}
                    <ChevronRight />
                  </button>
                ) : (
                  <strong>
                    {o.id} · {o.product?.name ?? "Delivery"}
                  </strong>
                )}
                {o.machines.length > 0 && (
                  <small>
                    {o.machines
                      .map((id) => machineNames.get(id) ?? id)
                      .join(" → ")}
                  </small>
                )}
                <span>
                  Release {clock(o.release)} · Due {clock(o.due)}
                </span>
                {site.planner && selected === "planning" && (
                  <>
                    {o.mixerSlots.map((slot) => (
                      <span key={slot.lotId}>
                        {slot.lotId} · {slot.assetId} · {clock(slot.at)}
                        {slot.duration !== undefined &&
                          " · " + duration(slot.duration)}
                        {slot.manual ? " · Manual" : ""}
                      </span>
                    ))}
                    {o.plannedEnd !== undefined && o.plannedEnd > o.due && (
                      <strong className="po-risk">
                        Due date at risk · Work ends {clock(o.plannedEnd)}
                      </strong>
                    )}
                  </>
                )}
                <small>
                  {o.order.batches} batches · {o.reservations.length}{" "}
                  reservations
                </small>
              </div>
            ))}
            {scope.orders.length > limit && (
              <button className="po-reference" onClick={() => more(limit + 12)}>
                Show more orders
              </button>
            )}
          </aside>
        </div>
      </div>
      {configuring && !snapshot && (
        <PlannerSetup
          site={site}
          scenario={scenario}
          close={() => configure(false)}
          apply={(policy) => {
            onPlanner(policy);
            configure(false);
          }}
        />
      )}
    </section>
  );
}
