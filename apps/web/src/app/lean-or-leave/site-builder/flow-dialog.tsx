import { useEffect, useId, useRef, useState } from "react";
import { MessageSquare, Package, Trash2 } from "lucide-react";
import { canExchange, endpointKey, validFlow } from "./flows";
import {
  flowOwners,
  names,
  type Endpoint,
  type Flow,
  type Site,
} from "./model";
import "./flow-dialog.css";

function trimEndpoint(endpoint: Endpoint): Endpoint {
  return "role" in endpoint ? { role: endpoint.role.trim() } : endpoint;
}

function optionalNumber(value: string) {
  const text = value.trim();
  if (!text) return undefined;
  return /^\d+(?:[.,]\d+)?$/.test(text) ? Number(text.replace(",", ".")) : NaN;
}

export function FlowDialog({
  site,
  initial,
  existing,
  onSave,
  onClose,
  onDelete,
}: {
  site: Site;
  initial: Flow;
  existing: boolean;
  onSave: (flow: Flow) => void;
  onClose: () => void;
  onDelete: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const scope = useId();
  const suggestions = useId();
  const [draft, setDraft] = useState(initial);
  const [minutes, setMinutes] = useState(String(initial.minutes ?? ""));
  const [people, setPeople] = useState(String(initial.people ?? ""));
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const flow = {
    ...draft,
    name: draft.name.trim(),
    from: trimEndpoint(draft.from),
    to: trimEndpoint(draft.to),
    minutes: optionalNumber(minutes),
    people: optionalNumber(people),
  };
  const roles = new Set<string>();
  for (const product of site.products) {
    for (const f of product.flows ?? []) {
      if ("role" in f.from) roles.add(f.from.role);
      if ("role" in f.to) roles.add(f.to.role);
    }
  }
  const assets = site.assets.filter(canExchange);
  const endpoint = (key: "from" | "to", label: string) => {
    const point = draft[key];
    const change = (next: Endpoint) => setDraft({ ...draft, [key]: next });
    return (
      <div>
        <label>
          {label}
          <select
            aria-label={label}
            value={"assetId" in point ? point.assetId : ""}
            onChange={(e) =>
              change(
                e.target.value ? { assetId: e.target.value } : { role: "" },
              )
            }
          >
            <option value="">Enter role</option>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {names[a.kind]}
              </option>
            ))}
          </select>
        </label>
        {"role" in point && (
          <input
            aria-label={"Role as " + label}
            placeholder="e.g. shift supervisor"
            list={suggestions}
            required
            value={point.role}
            onChange={(e) => change({ role: e.target.value })}
          />
        )}
      </div>
    );
  };
  const valid = validFlow(flow, site);
  const incomplete =
    !flow.name ||
    ("role" in flow.from && !flow.from.role) ||
    ("role" in flow.to && !flow.to.role);
  const material = draft.kind === "material";
  return (
    <dialog
      ref={dialog}
      className="sbfd"
      aria-labelledby={title}
      onCancel={(event) => {
        event.preventDefault();
        if (confirm) setConfirm(false);
        else onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !confirm) onSave(flow);
        }}
      >
        <h2 id={title}>
          {material ? <Package /> : <MessageSquare />}
          {material ? "Material flow" : "Information flow"}{" "}
          {existing ? "· Edit" : "· Create"}
        </h2>
        {confirm ? (
          <>
            <p>“{initial.name}” from the value stream?</p>
            <footer>
              <button type="button" onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button type="button" className="sbfd-danger" onClick={onDelete}>
                Delete
              </button>
            </footer>
          </>
        ) : (
          <>
            <label>
              Label
              <input
                required
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder={
                  material ? "e.g. Stage resin" : "e.g. Request testing"
                }
              />
            </label>
            <div className="sbfd-pair">
              {endpoint("from", "Source")}
              {endpoint("to", "Destination")}
            </div>
            <datalist id={suggestions}>
              {Array.from(roles, (role) => (
                <option key={role} value={role} />
              ))}
            </datalist>
            {draft.kind === "material" ? (
              <div className="sbfd-pair">
                <label>
                  Material
                  <select
                    aria-label="Material"
                    value={draft.materialId ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        materialId: e.target.value || undefined,
                      })
                    }
                  >
                    <option value="">Open</option>
                    {site.materials?.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Supply
                  <select
                    aria-label="Supply"
                    aria-describedby={scope}
                    value={draft.method}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        method: e.target.value as typeof draft.method,
                      })
                    }
                  >
                    <option value="direct">Direct</option>
                    <option value="jit">Just in Time</option>
                    <option value="kanban">Kanban</option>
                  </select>
                </label>
              </div>
            ) : (
              <label>
                Channel
                <select
                  aria-label="Channel"
                  aria-describedby={scope}
                  value={draft.channel}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      channel:
                        e.target.value === "analog" ? "analog" : "digital",
                    })
                  }
                >
                  <option value="analog">Analogue</option>
                  <option value="digital">Digital</option>
                </select>
              </label>
            )}
            <p id={scope}>
              {material
                ? "Supply labels describe the route. Switching between Direct, Just in Time and Kanban does not change delivery timing or trigger a replenishment order. Enable replenishment at the Kanban location on the plant map."
                : "This channel documents the message. To trigger work in the production week, link an executable process to an order."}
            </p>
            <label>
              Owner
              <select
                value={draft.owner ?? ""}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    owner: flowOwners.find((o) => o === e.target.value),
                  })
                }
              >
                <option value="">
                  {material
                    ? "Automatic · Warehouse"
                    : "Automatic · Production"}
                </option>
                {flowOwners.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
            <div className="sbfd-pair">
              <label>
                people
                <input
                  inputMode="numeric"
                  placeholder="Open"
                  value={people}
                  onChange={(e) => setPeople(e.target.value)}
                />
              </label>
              <label>
                Duration in minutes
                <input
                  inputMode="decimal"
                  placeholder="Open"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </label>
            </div>
            <p>Both fields are optional. Enter 0 people for automated tasks.</p>
            {!valid && !incomplete && (
              <p role="alert">
                {endpointKey(flow.from) === endpointKey(flow.to)
                  ? "Source and destination must differ."
                  : flow.people !== undefined &&
                      (!Number.isInteger(flow.people) ||
                        flow.people < 0 ||
                        flow.people > 30)
                    ? "Enter a whole number between 0 and 30 people."
                    : "Enter a duration between 0 and 1,000,000 minutes."}
              </p>
            )}
            <footer>
              {existing && (
                <button
                  className="sbfd-remove"
                  aria-label="Remove flow"
                  title="Remove flow"
                  type="button"
                  onClick={() => setConfirm(true)}
                >
                  <Trash2 />
                </button>
              )}
              <button type="button" onClick={onClose}>
                Cancel
              </button>
              <button className="sbfd-save" type="submit" disabled={!valid}>
                Save
              </button>
            </footer>
          </>
        )}
      </form>
    </dialog>
  );
}
