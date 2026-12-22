"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BringToFront,
  Clock3,
  Columns2,
  Copy,
  FlaskConical,
  GitBranch,
  Layers3,
  Link2,
  MapPin,
  Move,
  PackageOpen,
  Pencil,
  Plus,
  RotateCcw,
  Scissors,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import {
  isMachine,
  setProducts,
  type Material,
  machineKinds,
  names,
  uid,
  type Asset,
  type MachineKind,
  type Point,
  type Product,
  type Site,
  type Step,
} from "./model";
import {
  assignMachines,
  connect,
  duplicateProduct,
  layout,
  mixerProjection,
  type Connection,
} from "./process-helpers";
import { ValueStream } from "./value-stream";
import { StageRecipe, type OpenRecipe } from "./stage-recipe";
import { qty } from "./packaging";
import { recipeFor } from "./recipes";
import { SampleFlow } from "./sample-flow";
import { ProcessStudio, type WorkflowFocus } from "./process-studio";
import { SupportEditor } from "./support-editor";
import "./process.css";

const icons = {
  mixer: FlaskConical,
  film: Columns2,
  tape: Layers3,
  slitter: Scissors,
  rewinder: RotateCcw,
};
const tabs = [
  "Stückliste",
  "Phasen",
  "Anlagen",
  "Lieferwege",
  "Probe",
] as const;
type Tab = (typeof tabs)[number];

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
        e.target.value = next;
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
      title="Positive Zahl · Dezimalkomma oder Punkt"
      onInput={(e) => {
        const n = Number(e.currentTarget.value.replace(",", "."));
        e.currentTarget.setCustomValidity(
          Number.isFinite(n) && n > 0
            ? ""
            : "Bitte eine Zahl größer als null eingeben.",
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
        if (Number.isFinite(n) && n > 0) {
          if (n !== value) save(n);
        } else {
          e.target.value = String(value);
        }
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
function duration(step: Step) {
  const minutes = step.phases.reduce((sum, p) => sum + p.minutes, 0);
  return minutes === 0
    ? "offen"
    : minutes % 60 === 0
      ? minutes / 60 + " h"
      : minutes.toLocaleString("de-DE") + " min";
}

function mass(value: number) {
  return value.toLocaleString("de-DE", { maximumSignificantDigits: 7 }) + " kg";
}

function MixerPreview({ step, assets }: { step: Step; assets: Asset[] }) {
  const [id, select] = useState<string>();
  const preview = mixerProjection(step, assets);
  const selected =
    preview?.mixers.find((m) => m.id === id) ?? preview?.mixers[0];
  return (
    <section className="sbp-mass" aria-label="Mengenvorschau">
      <strong>Grundrezept je Mischer</strong>
      {!preview ? (
        <p>
          Keine Umrechnung. Alle Positionen benötigen eine positive Menge in kg.
        </p>
      ) : !selected ? (
        <p>Gib unter „Anlagen“ einen Mischer frei, um die Mengen zu sehen.</p>
      ) : (
        <>
          <p>
            Die Eingaben oben bilden eine Beispielrezeptur für{" "}
            {mass(preview.baseline)}. Die Vorschau behält die Massenanteile bei
            und nimmt 100 % Ausbeute an. Eigene Anlagenrezepte sind hier nicht
            eingerechnet.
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
          <dl aria-live="polite" aria-label={"Bedarf " + selected.name}>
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
  update,
}: {
  step: Step;
  assets?: Asset[];
  materials?: Material[];
  note?: ReactNode;
  extra?: (index: number) => ReactNode;
  update: (s: Step) => void;
}) {
  const { inputs } = step;
  return (
    <>
      {note ?? (
        <p className="sbp-note">
          {step.kind === "mixer"
            ? "Beispielrezeptur"
            : "Materialbedarf pro Los"}{" "}
          für „{step.name}“
        </p>
      )}
      {inputs.length > 0 && (
        <div className="sbp-row sbp-label">
          <span>Material</span>
          <span>Menge</span>
          <span>Einheit</span>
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
                  aria-label={"Stammmaterial " + (i + 1)}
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
                  <option value="">Freitext</option>
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : null}
              {!item.materialId && (
                <Field
                  label={"Material " + (i + 1)}
                  value={item.name}
                  save={(name) => set({ name })}
                />
              )}
            </div>
            <Quantity
              label={"Menge " + item.name}
              value={item.amount}
              save={(amount) => set({ amount })}
            />
            <Field
              label={"Einheit " + item.name}
              value={item.unit}
              save={(unit) => set({ unit })}
            />
            <IconButton
              title={item.name + " entfernen"}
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
        <Plus /> Material hinzufügen
      </button>
      {assets && step.kind === "mixer" && (
        <MixerPreview step={step} assets={assets} />
      )}
    </>
  );
}

export function Phases({
  timed,
  step,
  update,
}: {
  timed?: boolean;
  step: Step;
  update: (s: Step) => void;
}) {
  const { phases } = step;
  function move(i: number, j: number) {
    const order = phases.slice();
    order.splice(j, 0, ...order.splice(i, 1));
    update({ ...step, phases: order });
  }
  return (
    <>
      <p className="sbp-note">
        Reihenfolge je Los · Gesamtzeit {duration(step)}
      </p>
      {phases.length > 0 && (
        <div className="sbp-row sbp-phase sbp-label">
          <span>Phase</span>
          <span>Minuten</span>
        </div>
      )}
      {phases.map((p, i) => (
        <div key={i} className="sbp-row sbp-phase">
          {timed && p.name === "Produktion" ? (
            <>
              <span>Produktion</span>
              <span>
                {p.minutes.toLocaleString("de-DE", {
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
                label={"Minuten " + p.name}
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
          <IconButton
            title={p.name + " früher"}
            disabled={i === 0}
            onClick={() => move(i, i - 1)}
          >
            <ArrowUp />
          </IconButton>
          <IconButton
            title={p.name + " später"}
            disabled={i === phases.length - 1}
            onClick={() => move(i, i + 1)}
          >
            <ArrowDown />
          </IconButton>
          <IconButton
            title={p.name + " entfernen"}
            disabled={timed && p.name === "Produktion"}
            onClick={() =>
              update({ ...step, phases: phases.filter((_, idx) => idx !== i) })
            }
          >
            <X />
          </IconButton>
        </div>
      ))}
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
        <Plus /> Phase hinzufügen
      </button>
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
            title={a.name + " auf der Werkskarte"}
            onClick={() => onLocate(a.id)}
          >
            <MapPin />
          </IconButton>
        </div>
      ))
    ) : (
      <p className="sbp-note">Lege geeignete Anlagen auf der Werkskarte an.</p>
    );
  }
  return (
    <>
      <p className="sbp-note">
        Zugelassene Anlagen für {product.name}. Beim Abwählen entfallen auch die
        zugehörigen Lieferfreigaben und eigenen Rezepte.
      </p>
      {list(
        assets.filter((a) => a.kind === step.kind),
        false,
      )}
      <div className="sbp-subhead">
        <RotateCcw /> Nacharbeit <span>{step.rework.length}</span>
      </div>
      {step.kind === "mixer" ? (
        <p className="sbp-note">
          Nach dem Mischen ist keine Nacharbeit möglich.
        </p>
      ) : (
        <>
          <p className="sbp-note">
            Wähle die erlaubten Anlagen für eine Nacharbeit nach diesem Schritt.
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
        Jeder Haken erlaubt genau diese Lieferung für {product.name}. Neue Wege
        starten ohne Freigabe.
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
                title={
                  "Verbindung " + from.name + " zu " + to.name + " löschen"
                }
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
              <p className="sbp-note">
                Zuerst für beide Schritte Anlagen auswählen.
              </p>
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
        <Link2 /> Neuen Lieferweg verbinden
      </button>
    </>
  );
}

type ProcessProps = {
  study?: import("./project-model").Scenario;
  workflow?: WorkflowFocus;
  onOpenRecipe: OpenRecipe;
  site: Site;
  onChange: (site: Site) => void;
  initialAsset?: string;
  initialProduct?: string;
  onLocate: (id: string) => void;
};
type Action =
  | "Produkt kopieren"
  | "Produkt bearbeiten"
  | "Produkt entfernen"
  | "Arbeitsgang entfernen"
  | "Neues Produkt"
  | "Neuer Arbeitsgang";

export function Process(props: ProcessProps) {
  const [mode, setMode] = useState(props.workflow ? "blocks" : "main");
  return (
    <div className="sbu-shell">
      <nav className="sbu-tabs" aria-label="Prozessarten">
        <button aria-pressed={mode === "main"} onClick={() => setMode("main")}>
          Hauptprozesse
        </button>
        <button
          aria-pressed={mode === "blocks"}
          onClick={() => setMode("blocks")}
        >
          Funktionsblöcke
        </button>
        {props.site.recipeVersion === 6 && (
          <button
            aria-pressed={mode === "support"}
            onClick={() => setMode("support")}
          >
            Unterstützende Prozesse
          </button>
        )}
      </nav>
      {mode === "blocks" ? (
        <ProcessStudio {...props} />
      ) : mode === "support" && props.site.recipeVersion === 6 ? (
        <SupportEditor site={props.site} onChange={props.onChange} />
      ) : (
        <MainProcesses {...props} />
      )}
    </div>
  );
}

function MainProcesses(props: ProcessProps) {
  if (props.site.products.length) return <Editor {...props} />;
  return (
    <div className="sbp-process">
      <div className="sbp-empty">
        <GitBranch />
        <strong>Dein erstes Produkt</strong>
        <p>Lege einen Arbeitsplan mit eigener Stückliste an.</p>
        <button
          className="sbp-primary"
          onClick={() =>
            props.onChange({
              ...props.site,
              products: [
                { id: uid(), name: "Produkt 1", steps: [], links: [] },
              ],
            })
          }
        >
          <Plus /> Produkt anlegen
        </button>
      </div>
    </div>
  );
}

function Editor({
  site,
  onChange,
  initialAsset,
  initialProduct,
  onOpenRecipe,
  onLocate,
}: ProcessProps) {
  const matches = (s: Step) =>
    !!initialAsset &&
    (s.machines.includes(initialAsset) || s.rework.includes(initialAsset));
  const [productId, setProductId] = useState(
    () =>
      initialProduct ?? site.products.find((p) => p.steps.some(matches))?.id,
  );
  const product =
    site.products.find((p) => p.id === productId) ?? site.products[0];
  const [stepId, setStepId] = useState(() => {
    const machine = site.assets.find((a) => a.id === initialAsset);
    return (
      product.steps.find(matches)?.id ??
      product.steps.find((s) => s.kind === machine?.kind)?.id
    );
  });
  const step = product.steps.find((s) => s.id === stepId) ?? product.steps[0];
  const [tab, setTab] = useState<Tab>(initialAsset ? "Anlagen" : "Stückliste");
  const [show, setShow] = useState(!!initialAsset);
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 860px)");
    const refresh = () => setMobile(mq.matches);
    refresh();
    mq.addEventListener("change", refresh);
    return () => mq.removeEventListener("change", refresh);
  }, []);
  const [stationKey, setStationKey] = useState<string>();
  const [stream, setStream] = useState(false);
  const [linking, setLinking] = useState(false);
  const [notice, setNotice] = useState("");
  const [action, setAction] = useState<Action>("Neuer Arbeitsgang");
  const dialog = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const inspector = useRef<HTMLElement>(null);

  function save(next: Product) {
    onChange(
      setProducts(
        site,
        site.products.map((p) => (p.id === next.id ? next : p)),
      ),
    );
  }
  function update(s: Step) {
    save({
      ...product,
      steps: product.steps.map((old) => (old.id === s.id ? s : old)),
    });
  }
  function selectProduct(id: string) {
    setProductId(id);
    setStepId(undefined);
    setShow(false);
    setLinking(false);
    setNotice("");
    setTab("Stückliste");
    scroll.current?.scrollTo(0, 0);
  }
  function select(id: string, section: Tab = tab) {
    setTab(section);
    setStepId(id);
    setShow(true);
    setLinking(false);
    setNotice("");
    inspector.current?.scrollTo(0, 0);
    if (mobile) requestAnimationFrame(() => inspector.current?.focus());
  }
  function begin() {
    setLinking(true);
    setShow(false);
    setNotice("");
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
    if (action === "Arbeitsgang entfernen") {
      save({
        ...product,
        steps: product.steps.filter((s) => s.id !== step.id),
        links: product.links.filter(
          (l) => l.from !== step.id && l.to !== step.id,
        ),
      });
      selectProduct(product.id);
      dialog.current?.close();
      return;
    }
    if (action === "Produkt entfernen") {
      const products = site.products.filter((p) => p.id !== product.id);
      onChange(setProducts(site, products));
      selectProduct(products[0].id);
      dialog.current?.close();
      return;
    }
    const values = new FormData(form);
    const name = String(values.get("name")).trim();
    if (!name) return;
    if (action === "Produkt bearbeiten") save({ ...product, name });
    else if (action === "Neuer Arbeitsgang") {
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
      save({ ...product, steps: [...product.steps, added] });
      select(added.id, "Anlagen");
      requestAnimationFrame(() =>
        scroll.current
          ?.querySelector<HTMLElement>('[data-step="' + added.id + '"]')
          ?.scrollIntoView({ block: "nearest", inline: "nearest" }),
      );
    } else if (action === "Produkt kopieren") {
      const next = duplicateProduct(site, product, name);
      onChange(next);
      selectProduct(next.products.at(-1)!.id);
    } else {
      const next = { id: uid(), name, steps: [], links: [] };
      onChange({ ...site, products: [...site.products, next] });
      selectProduct(next.id);
    }
    dialog.current?.close();
  }
  function choose(id: string) {
    if (!linking || !step) {
      select(id);
      return;
    }
    const result = connect(product, step.id, id);
    if (typeof result === "string") {
      setNotice(result);
      return;
    }
    save(result);
    select(id, "Lieferwege");
    requestAnimationFrame(() =>
      scroll.current
        ?.querySelector("[aria-pressed=true]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" }),
    );
  }
  if (stream)
    return (
      <ValueStream
        site={site}
        product={product}
        save={save}
        selectProduct={selectProduct}
        picked={stationKey}
        choose={setStationKey}
        preferred={initialAsset}
        back={() => setStream(false)}
        onSample={(id) => {
          setStream(false);
          select(id, "Probe");
        }}
        onLocate={onLocate}
      />
    );
  const machineNames = new Map(site.assets.map((a) => [a.id, a.name]));
  return (
    <div
      className="sbp-process"
      onKeyDown={(e) => {
        if (
          e.key === "Escape" &&
          !(e.target instanceof HTMLInputElement) &&
          !dialog.current?.open
        ) {
          setShow(false);
          setLinking(false);
        }
      }}
    >
      <div className="sbp-workspace" inert={!!step && show && mobile}>
        <div className="sbp-bar">
          <select
            aria-label="Produkt"
            value={product.id}
            onChange={(e) => selectProduct(e.target.value)}
          >
            {site.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <IconButton
            title="Produkt bearbeiten"
            onClick={() => open("Produkt bearbeiten")}
          >
            <Pencil />
          </IconButton>
          <IconButton
            title="Produkt kopieren"
            onClick={() => open("Produkt kopieren")}
          >
            <Copy />
          </IconButton>
          <IconButton
            title="Neues Produkt"
            onClick={() => open("Neues Produkt")}
          >
            <Plus />
          </IconButton>
          <span className="sbp-spacer" />
          <button
            className="sbp-primary"
            onClick={() => open("Neuer Arbeitsgang")}
          >
            <Plus /> Arbeitsgang
          </button>
        </div>
        {linking && step ? (
          <div className="sbp-message" role="status">
            {notice || "Ziel für „" + step.name + "“ wählen"}
            <IconButton
              title="Verbinden abbrechen"
              onClick={() => setLinking(false)}
            >
              <X />
            </IconButton>
          </div>
        ) : (
          <div className="sbp-tools">
            <button className="sv-open" onClick={() => setStream(true)}>
              <GitBranch /> Wertstrom
            </button>
            <span className="sv-count">
              {product.steps.length} Schritte · {product.links.length} Wege
            </span>
            <span className="sbp-spacer" />
            {product.steps.some((s) => s.position) && (
              <IconButton
                title="Automatisch anordnen"
                onClick={() =>
                  save({
                    ...product,
                    steps: product.steps.map((s) => ({
                      ...s,
                      position: undefined,
                    })),
                  })
                }
              >
                <BringToFront />
              </IconButton>
            )}
            {step && (
              <button onClick={begin}>
                <Link2 /> Verbinden
              </button>
            )}
          </div>
        )}
        <div className="sbp-scroll" ref={scroll}>
          {step ? (
            <Graph
              site={site}
              product={product}
              selected={step.id}
              linking={linking}
              onSelect={choose}
              onUpdate={update}
              machineNames={machineNames}
            />
          ) : (
            <div className="sbp-empty">
              <GitBranch />
              <strong>Neuer Arbeitsplan</strong>
              <button
                className="sbp-add"
                onClick={() => open("Neuer Arbeitsgang")}
              >
                <Plus /> Ersten Arbeitsgang anlegen
              </button>
            </div>
          )}
        </div>
        {step && (
          <div className="sbp-footer">
            <span>
              <i /> Freigegeben
            </span>
            <span>
              <i /> Freigabe fehlt
            </span>
            <button
              aria-label={step.name + " bearbeiten"}
              onClick={() => select(step.id)}
            >
              {step.name}
              <ArrowUpRight />
            </button>
          </div>
        )}
      </div>
      {step && (
        <aside
          ref={inspector}
          tabIndex={-1}
          className={"sbp-sidebar" + (show ? " sbp-open" : "")}
          aria-label="Eigenschaften des Arbeitsgangs"
        >
          <div className="sbp-title">
            <span>
              {names[step.kind]} · {product.name}
            </span>
            <IconButton
              title="Zum Fließdiagramm"
              onClick={() => setShow(false)}
            >
              <X />
            </IconButton>
          </div>
          <div className="sbp-name">
            <Field
              key={step.id}
              value={step.name}
              label="Name des Arbeitsgangs"
              save={(name) => update({ ...step, name })}
            />
            <Pencil />
          </div>
          <div className="sbp-tabs">
            {tabs.map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div key={product.id + "-" + step.id} className="sbp-details">
            {(tab === "Stückliste" || tab === "Phasen") && (
              <StageRecipe
                site={site}
                product={product}
                step={step}
                update={update}
                phases={tab === "Phasen"}
                onOpen={onOpenRecipe}
              >
                {tab === "Phasen" ? (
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
            {tab === "Probe" && (
              <SampleFlow
                site={site}
                step={step}
                onChange={(sample) => update({ ...step, sample })}
              />
            )}

            {tab === "Anlagen" && (
              <Machines
                product={product}
                step={step}
                assets={site.assets}
                save={save}
                onLocate={onLocate}
              />
            )}
            {tab === "Lieferwege" && (
              <Routes
                product={product}
                step={step}
                assets={site.assets}
                save={save}
                begin={begin}
              />
            )}
          </div>
          <button
            className="sbp-delete"
            onClick={() => open("Arbeitsgang entfernen")}
          >
            <Trash2 /> Arbeitsgang entfernen
          </button>
        </aside>
      )}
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
          {action === "Produkt entfernen" ? (
            <p>
              „{product.name}“ mit allen Arbeitsgängen und eigenen
              Anlagenrezepten entfernen?
            </p>
          ) : action === "Arbeitsgang entfernen" ? (
            <p>
              „{step?.name}“ mit allen zugehörigen Lieferwegen und eigenen
              Anlagenrezepten entfernen?
            </p>
          ) : (
            <label>
              Name
              <input
                name="name"
                required
                maxLength={70}
                pattern=".*\S.*"
                defaultValue={
                  action === "Produkt bearbeiten"
                    ? product.name
                    : action === "Produkt kopieren"
                      ? product.name + " · Kopie"
                      : ""
                }
              />
            </label>
          )}
          {action === "Neuer Arbeitsgang" && (
            <label>
              Anlagenart
              <select name="kind" aria-label="Anlagenart">
                {machineKinds.map((k) => (
                  <option key={k} value={k}>
                    {names[k]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div>
            {action === "Produkt bearbeiten" && site.products.length > 1 && (
              <IconButton
                title="Produkt löschen"
                onClick={() => open("Produkt entfernen")}
              >
                <Trash2 />
              </IconButton>
            )}
            <span className="sbp-spacer" />
            <button type="button" onClick={() => dialog.current?.close()}>
              Abbrechen
            </button>
            <button className="sbp-primary" type="submit">
              {action.endsWith("entfernen") ? "Entfernen" : "Übernehmen"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}

function Graph({
  site,
  product,
  selected,
  linking,
  onSelect,
  onUpdate,
  machineNames,
}: {
  product: Product;
  selected: string;
  linking: boolean;
  onSelect: (id: string) => void;
  onUpdate: (s: Step) => void;
  machineNames: Map<string, string>;
  site: Site;
}) {
  const area = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState(0);
  const compact = viewport < 535;
  useEffect(() => {
    const parent = area.current?.parentElement;
    if (!parent) return;
    const observer = new ResizeObserver(([entry]) =>
      setViewport(entry.contentRect.width),
    );
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);
  const { width, height, points } = layout(product, compact, viewport);
  const drag = useRef<{
    id: string;
    start: Point;
    origin: Point;
    position?: Point;
  }>(null);
  const [preview, setPreview] = useState<{ id: string; position: Point }>();
  if (preview) points.set(preview.id, preview.position);
  const margin = compact ? 8 : 28;
  const w =
    Math.max(...Array.from(points.values(), (p) => p.x)) + width + margin;
  const h =
    Math.max(...Array.from(points.values(), (p) => p.y)) + height + margin;
  return (
    <div
      ref={area}
      className={"sbp-canvas" + (compact ? " sbp-small" : "")}
      style={{ width: Math.max(viewport, w), height: h }}
    >
      <svg aria-hidden="true" width={w} height={h} className="sbp-lines">
        {product.links.map((link) => {
          const start = points.get(link.from)!,
            end = points.get(link.to)!;
          const x = start.x + width / 2,
            y = start.y + height,
            u = end.x + width / 2,
            v = end.y;
          const mid = Math.max(16, (v - y) / 2);
          const color = link.pairs.length ? "var(--teal)" : "var(--orange)";
          return (
            <g key={link.from + "-" + link.to}>
              <path
                d={`M${x},${y} C${x},${y + mid} ${u},${v - mid} ${u},${v - 4}`}
                stroke={color}
                fill="none"
                strokeWidth="1.8"
                strokeDasharray={link.pairs.length ? undefined : "5 4"}
              />
              <path d={`M${u - 5},${v - 7} h10 l-5,7 Z`} fill={color} />
              <circle cx={x} cy={y} r={3.5} fill={color} />
            </g>
          );
        })}
      </svg>
      {product.steps.map((s) => {
        const pos = points.get(s.id)!;
        const Icon = icons[s.kind];
        const label =
          s.machines.map((id) => machineNames.get(id)).join(" · ") ||
          "Anlage fehlt";
        const values =
          site.recipeVersion === 6
            ? site.assets
                .filter((a) => s.machines.includes(a.id))
                .map((a) => recipeFor(a, product.id, s.id) ?? s)
            : [];
        const times = values.map((v) =>
          v.phases.reduce((n, p) => n + p.minutes, 0),
        );
        const first = values[0] ?? s;
        const span =
          new Set(times).size > 1
            ? qty(Math.min(...times)) + "–" + qty(Math.max(...times)) + " min"
            : duration({ ...s, phases: first.phases });
        const move = !compact && !linking;
        return (
          <button
            key={s.id}
            aria-label={s.name}
            onKeyDown={(event) => {
              if (!move || !event.key.startsWith("Arrow")) return;
              event.preventDefault();
              const dx =
                event.key === "ArrowLeft"
                  ? -8
                  : event.key === "ArrowRight"
                    ? 8
                    : 0;
              const dy =
                event.key === "ArrowUp"
                  ? -8
                  : event.key === "ArrowDown"
                    ? 8
                    : 0;
              onUpdate({
                ...s,
                position: {
                  x: Math.min(1_000_000, Math.max(8, pos.x + dx)),
                  y: Math.min(1_000_000, Math.max(8, pos.y + dy)),
                },
              });
            }}
            data-step={s.id}
            className="sbp-node"
            style={{
              left: pos.x,
              top: pos.y,
              width,
              height,
              touchAction: move ? "none" : "manipulation",
            }}
            aria-pressed={s.id === selected}
            title={s.name + " · " + label}
            onClick={(e) => {
              if (!e.detail || !drag.current?.position) onSelect(s.id);
              drag.current = null;
            }}
            onPointerDown={(e) => {
              drag.current = null;
              if (!move || e.button !== 0 || !e.isPrimary) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = {
                id: s.id,
                start: { x: e.clientX, y: e.clientY },
                origin: pos,
              };
            }}
            onPointerMove={(e) => {
              const active = drag.current;
              if (
                !active ||
                active.id !== s.id ||
                !e.currentTarget.hasPointerCapture(e.pointerId)
              )
                return;
              const dx = e.clientX - active.start.x,
                dy = e.clientY - active.start.y;
              if (!active.position && Math.hypot(dx, dy) < 5) return;
              const snap = (n: number) =>
                Math.min(1_000_000, Math.max(8, Math.round(n / 4) * 4));
              active.position = {
                x: snap(active.origin.x + dx),
                y: snap(active.origin.y + dy),
              };
              setPreview({ id: s.id, position: active.position });
            }}
            onPointerUp={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const active = drag.current;
              if (active && active.position)
                onUpdate({ ...s, position: active.position });
              setPreview(undefined);
            }}
            onPointerCancel={() => {
              setPreview(undefined);
              drag.current = null;
            }}
          >
            <span className="sbp-nodehead">
              <i>
                <Icon />
              </i>
              <strong>{s.name}</strong>
            </span>
            <span className="sbp-assetnames">{label}</span>
            {move && <Move />}
            <span className="sbp-tags">
              <PackageOpen />
              {first.inputs.length}
              <Clock3 />
              {span}
              {!!s.rework.length && (
                <>
                  <RotateCcw />
                  {s.rework.length}
                </>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
