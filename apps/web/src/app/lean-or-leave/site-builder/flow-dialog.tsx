import { useEffect, useId, useRef, useState } from "react";
import { MessageSquare, Package, Trash2 } from "lucide-react";
import { canExchange, endpointKey, validFlow } from "./flows";
import { names, type Endpoint, type Flow, type Site } from "./model";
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
  const suggestions = useId();
  const [draft, setDraft] = useState(initial);
  const [minutes, setMinutes] = useState(
    String(initial.minutes ?? "").replace(".", ","),
  );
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
            <option value="">Rolle eingeben</option>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {names[a.kind]}
              </option>
            ))}
          </select>
        </label>
        {"role" in point && (
          <input
            aria-label={"Rolle als " + label}
            placeholder="z. B. Schichtleitung"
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
          {material ? "Materialfluss" : "Informationsfluss"}{" "}
          {existing ? "bearbeiten" : "anlegen"}
        </h2>
        {confirm ? (
          <>
            <p>„{initial.name}“ aus dem Wertstrom entfernen?</p>
            <footer>
              <button type="button" onClick={() => setConfirm(false)}>
                Abbrechen
              </button>
              <button type="button" className="sbfd-danger" onClick={onDelete}>
                Löschen
              </button>
            </footer>
          </>
        ) : (
          <>
            <label>
              Bezeichnung
              <input
                required
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder={
                  material
                    ? "z. B. Harz bereitstellen"
                    : "z. B. Prüfung anmelden"
                }
              />
            </label>
            <div className="sbfd-pair">
              {endpoint("from", "Quelle")}
              {endpoint("to", "Ziel")}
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
                    <option value="">Offen</option>
                    {site.materials?.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Bereitstellung
                  <select
                    aria-label="Bereitstellung"
                    value={draft.method}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        method: e.target.value as typeof draft.method,
                      })
                    }
                  >
                    <option value="direct">Direkt</option>
                    <option value="jit">Just in Time</option>
                    <option value="kanban">Kanban</option>
                  </select>
                </label>
              </div>
            ) : (
              <label>
                Meldeweg
                <select
                  aria-label="Meldeweg"
                  value={draft.channel}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      channel:
                        e.target.value === "analog" ? "analog" : "digital",
                    })
                  }
                >
                  <option value="analog">Analog</option>
                  <option value="digital">Digital</option>
                </select>
              </label>
            )}
            <div className="sbfd-pair">
              <label>
                Personen
                <input
                  inputMode="numeric"
                  placeholder="Offen"
                  value={people}
                  onChange={(e) => setPeople(e.target.value)}
                />
              </label>
              <label>
                Dauer in Minuten
                <input
                  inputMode="decimal"
                  placeholder="Offen"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </label>
            </div>
            <p>
              Beide Angaben sind optional. Bei einem automatisierten Ablauf gib
              0 Personen an.
            </p>
            {!valid && !incomplete && (
              <p role="alert">
                {endpointKey(flow.from) === endpointKey(flow.to)
                  ? "Quelle und Ziel müssen verschieden sein."
                  : flow.people !== undefined &&
                      (!Number.isInteger(flow.people) ||
                        flow.people < 0 ||
                        flow.people > 30)
                    ? "Gib die Personenzahl als ganze Zahl zwischen 0 und 30 an."
                    : "Gib eine Dauer zwischen 0 und 1.000.000 Minuten an."}
              </p>
            )}
            <footer>
              {existing && (
                <button
                  className="sbfd-remove"
                  aria-label="Fluss entfernen"
                  title="Fluss entfernen"
                  type="button"
                  onClick={() => setConfirm(true)}
                >
                  <Trash2 />
                </button>
              )}
              <button type="button" onClick={onClose}>
                Abbrechen
              </button>
              <button className="sbfd-save" type="submit" disabled={!valid}>
                Speichern
              </button>
            </footer>
          </>
        )}
      </form>
    </dialog>
  );
}
