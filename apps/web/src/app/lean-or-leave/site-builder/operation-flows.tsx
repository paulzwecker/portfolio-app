import { useState } from "react";
import { ArrowUpRight, MessageSquare, Package, Plus } from "lucide-react";
import { FlowDialog } from "./flow-dialog";
import { streamItems } from "./flows";
import {
  uid,
  type Endpoint,
  type Flow,
  type Product,
  type Site,
  type Step,
} from "./model";

export function OperationFlows({
  site,
  product,
  step,
  save,
  sample,
  stream,
}: {
  site: Site;
  product: Product;
  step: Step;
  save: (product: Product) => void;
  sample: () => void;
  stream: (station: string) => void;
}) {
  const [picked, select] = useState(step.machines[0]);
  const [dialog, open] = useState<{ flow: Flow; existing: boolean }>();
  const machine = step.machines.includes(picked) ? picked : step.machines[0];
  const name = (id: string) => site.assets.find((a) => a.id === id)?.name;
  const label = (e: Endpoint) => ("role" in e ? e.role : name(e.assetId));
  const here = (e: Endpoint) => "assetId" in e && e.assetId === machine;
  if (!machine)
    return (
      <p className="sbp-note">
        Approve a machine under Equipment first, then add its deliveries and
        messages here.
      </p>
    );
  const items = streamItems(product, site).filter(
    ({ flow, sampleStepId }) =>
      (!sampleStepId || sampleStepId === step.id) &&
      (here(flow.from) || here(flow.to)),
  );
  const flows = product.flows ?? [];
  function add(kind: Flow["kind"]) {
    const base = {
      id: uid(),
      name: "",
      from: { assetId: machine },
      to: { role: "" },
    };
    open({
      existing: false,
      flow:
        kind === "material"
          ? {
              ...base,
              kind,
              method: "direct",
              materialId: step.outputMaterialId,
            }
          : { ...base, kind, channel: "digital" },
    });
  }
  function commit(flow?: Flow) {
    if (!dialog) return;
    const updated = flow
      ? dialog.existing
        ? flows.map((f) => (f.id === flow.id ? flow : f))
        : [...flows, flow]
      : flows.filter((f) => f.id !== dialog.flow.id);
    save({ ...product, flows: updated });
    open(undefined);
  }
  return (
    <div className="sbp-handoffs">
      <label>
        Station for {product.name}
        <select value={machine} onChange={(e) => select(e.target.value)}>
          {step.machines.map((id) => (
            <option key={id} value={id}>
              {name(id)}
            </option>
          ))}
        </select>
      </label>
      <p>
        These transfers and messages also appear on the flow map. Sample
        handoffs open the Sample section.
      </p>
      <div>
        <button onClick={() => add("material")}>
          <Plus /> Material flow
        </button>
        <button onClick={() => add("information")}>
          <Plus /> Information flow
        </button>
      </div>
      {[true, false].map((incoming) => {
        const rows = items.filter(({ flow }) => here(flow.to) === incoming);
        return (
          <section key={String(incoming)}>
            <strong>
              {incoming ? "Incoming" : "Outgoing"} · {rows.length}
            </strong>
            {rows.map(({ flow, sampleStepId }) => {
              const Icon = flow.kind === "material" ? Package : MessageSquare;
              return (
                <button
                  key={flow.id}
                  data-kind={flow.kind}
                  onClick={() =>
                    sampleStepId ? sample() : open({ flow, existing: true })
                  }
                >
                  <Icon />
                  <span>
                    {flow.name}
                    <small>
                      {label(flow.from)} → {label(flow.to)}
                      {flow.minutes !== undefined &&
                        " · " + flow.minutes + " min"}
                    </small>
                  </span>
                  <ArrowUpRight />
                </button>
              );
            })}
          </section>
        );
      })}
      <button className="sbp-add" onClick={() => stream(machine)}>
        Open flow map at {name(machine)} <ArrowUpRight />
      </button>
      {dialog && (
        <FlowDialog
          site={site}
          initial={dialog.flow}
          existing={dialog.existing}
          onSave={commit}
          onClose={() => open(undefined)}
          onDelete={() => commit()}
        />
      )}
    </div>
  );
}
