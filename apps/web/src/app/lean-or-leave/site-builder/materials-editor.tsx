import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  blankMaterial,
  materialUses,
  removeMaterial,
  saveMaterial,
} from "./materials";
import type { Material, Site } from "./model";
import "./materials.css";

const presets = ["Leicht entzündbar", "Giftig", "Ätzend", "Umweltgefährlich"];
const decimal = (n: number) => String(n).replace(".", ",");
const normalize = (s: string) => s.trim().toLowerCase();

function MaterialDialog({
  site,
  initial,
  save,
  cancel,
  remove,
}: {
  site: Site;
  initial: Material;
  save: (value: Material) => void;
  cancel: () => void;
  remove?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const uses = remove ? materialUses(site, initial.id) : [];
  const [confirm, ask] = useState(false);
  const [error, fail] = useState("");
  const [hazards, setHazards] = useState(initial.hazards);
  const options = [...new Set([...presets, ...initial.hazards])];
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const number = (key: string) => {
      const raw = text(key).replace(",", ".");
      return /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(raw) ? Number(raw) : NaN;
    };
    const name = text("name");
    if (!name || !text("container") || !text("unit"))
      return fail("Bitte Name, Gebinde und Einheit eintragen.");
    if (
      site.materials?.some(
        (m) => m.id !== initial.id && normalize(m.name) === normalize(name),
      )
    )
      return fail("Dieser Materialname ist bereits vergeben.");
    const quantity = number("quantity");
    const thaw = number("thaw");
    const warm = number("warm");
    const outtime = text("outtime") ? number("outtime") : undefined;
    if (!(quantity > 0 && quantity <= 1_000_000))
      return fail(
        "Bitte eine Menge größer als 0 und höchstens 1.000.000 eingeben.",
      );
    if (![thaw, warm].every((v) => v >= 0 && v <= 1_000_000))
      return fail(
        "Auftauzeit und Aufwärmzeit müssen zwischen 0 und 1.000.000 Stunden liegen.",
      );
    if (outtime !== undefined && !(outtime > 0 && outtime <= 1_000_000))
      return fail(
        "Bitte die Outtime leer lassen oder eine positive Dauer bis 1.000.000 Stunden eingeben.",
      );
    const extra = text("extra")
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    const all = [...hazards, ...extra];
    if (new Set(all.map(normalize)).size !== all.length)
      return fail("Bitte jedes Gefahrenmerkmal nur einmal angeben.");
    save({
      ...initial,
      name,
      container: text("container"),
      quantity,
      unit: text("unit"),
      storage: text("storage"),
      hazards: all,
      thaw,
      warm,
      outtime,
    });
  }

  return (
    <dialog
      className="sbm-dialog"
      ref={ref}
      onCancel={cancel}
      aria-labelledby="sbm-label"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!confirm) submit(e.currentTarget);
        }}
      >
        <header>
          <h3 id="sbm-label">
            {remove ? "Material bearbeiten" : "Material anlegen"}
          </h3>
          <button type="button" aria-label="Schließen" onClick={cancel}>
            <X size={18} />
          </button>
        </header>
        <div className="sbm-fields">
          <label>
            Materialname
            <input
              name="name"
              defaultValue={initial.name}
              maxLength={70}
              required
              placeholder="z. B. Trägerpapier"
            />
          </label>
          <div className="sbm-sizes">
            <label>
              Gebinde
              <input
                name="container"
                defaultValue={initial.container}
                maxLength={70}
                required
                placeholder="z. B. Rolle"
              />
            </label>
            <label>
              Menge je Gebinde
              <input
                name="quantity"
                inputMode="decimal"
                defaultValue={decimal(initial.quantity)}
                required
              />
            </label>
            <label>
              Einheit
              <input
                name="unit"
                defaultValue={initial.unit}
                maxLength={20}
                required
                placeholder="m"
              />
            </label>
          </div>
          <label>
            Lagerbedingungen
            <input
              name="storage"
              defaultValue={initial.storage}
              placeholder="Temperatur, Lagerbereich, weitere Vorgaben"
              maxLength={250}
            />
          </label>
          <fieldset>
            <legend>Gefahrenmerkmale</legend>
            <div className="sbm-chips">
              {options.map((h) => (
                <button
                  type="button"
                  key={h}
                  aria-pressed={hazards.includes(h)}
                  onClick={() =>
                    setHazards(
                      hazards.includes(h)
                        ? hazards.filter((v) => v !== h)
                        : [...hazards, h],
                    )
                  }
                >
                  {hazards.includes(h) && <Check size={14} />}
                  {h}
                </button>
              ))}
            </div>
            <label>
              Weitere Merkmale
              <input
                name="extra"
                maxLength={250}
                placeholder="Mehrere mit Semikolon trennen"
              />
            </label>
          </fieldset>
          <div>
            <div className="sbm-times">
              <label>
                Auftauzeit (h)
                <input
                  name="thaw"
                  inputMode="decimal"
                  defaultValue={decimal(initial.thaw)}
                  required
                />
              </label>
              <label>
                Aufwärmzeit (h)
                <input
                  name="warm"
                  inputMode="decimal"
                  defaultValue={decimal(initial.warm)}
                  required
                />
              </label>
              <label>
                Outtime (h)
                <input
                  name="outtime"
                  inputMode="decimal"
                  defaultValue={
                    initial.outtime === undefined
                      ? ""
                      : decimal(initial.outtime)
                  }
                  placeholder="Offen"
                />
              </label>
            </div>
            <p>
              Die Outtime begrenzt die Zeit bei Raumtemperatur. Leer lassen,
              wenn kein Wert hinterlegt ist.
            </p>
          </div>
          {uses.length > 0 && (
            <details>
              <summary>Verwendungen ({uses.length})</summary>
              <p>Vor dem Entfernen bitte diese Zuordnungen lösen.</p>
              <ul>
                {uses.map((use, i) => (
                  <li key={i}>{use}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <footer>
          {confirm && remove ? (
            <>
              <p>„{initial.name}“ aus dem Materialstamm entfernen?</p>
              <button type="button" onClick={() => ask(false)}>
                Zurück
              </button>
              <button type="button" className="sbm-delete" onClick={remove}>
                Endgültig entfernen
              </button>
            </>
          ) : (
            <>
              {error && <p role="alert">{error}</p>}
              {remove && (
                <button
                  type="button"
                  className="sbm-delete"
                  disabled={!!uses.length}
                  onClick={() => ask(true)}
                >
                  <Trash2 size={15} /> Entfernen
                </button>
              )}
              <button type="submit" className="sbm-primary">
                Speichern
              </button>
            </>
          )}
        </footer>
      </form>
    </dialog>
  );
}

export function MaterialsEditor({
  site,
  onChange,
}: {
  site: Site;
  onChange: (site: Site) => void;
}) {
  const [search, filter] = useState("");
  const [selected, select] = useState<Material>();
  const materials = site.materials ?? [];
  const items = materials.filter((m) =>
    normalize(
      [m.name, m.container, m.storage, ...m.hazards].join(" "),
    ).includes(normalize(search)),
  );
  return (
    <section className="sbm" aria-label="Materialeditor">
      <header>
        <h2>
          Materialstamm <span>{materials.length}</span>
        </h2>
        <button className="sbm-primary" onClick={() => select(blankMaterial())}>
          <Plus size={17} /> Material anlegen
        </button>
      </header>
      <div className="sbm-intro">
        <label>
          <Search size={16} />
          <input
            aria-label="Material suchen"
            type="search"
            value={search}
            onChange={(e) => filter(e.target.value)}
            placeholder="Material, Gebinde oder Lagerung"
          />
        </label>
        <p>
          Die Beispieldaten dienen der Simulation. Für reale Stoffe gelten die
          Sicherheitsdatenblätter.
        </p>
      </div>
      <div className="sbm-list">
        <div className="sbm-line sbm-heading" aria-hidden="true">
          <span>Material</span>
          <span>Gebinde</span>
          <span>Lagerung und Gefahren</span>
          <span>Auftauen</span>
          <span>Aufwärmen</span>
          <span>Outtime</span>
        </div>
        {items.map((m) => (
          <button
            key={m.id}
            className="sbm-line"
            aria-label={m.name + " bearbeiten"}
            onClick={() => select(m)}
          >
            <strong>
              <Package size={18} />
              {m.name}
            </strong>
            <span>
              {m.container} · {decimal(m.quantity)} {m.unit}
            </span>
            <span className="sbm-storage">
              {m.storage || "Lagerung offen"}
              {m.hazards.length > 0 && <small>{m.hazards.join(" · ")}</small>}
            </span>
            <span>
              <small>Auftauen</small>
              {decimal(m.thaw)} h
            </span>
            <span>
              <small>Aufwärmen</small>
              {decimal(m.warm)} h
            </span>
            <span>
              <small>Outtime</small>
              {m.outtime === undefined ? "Offen" : decimal(m.outtime) + " h"}
            </span>
            <ChevronRight size={17} />
          </button>
        ))}
        {!items.length && (
          <p>
            {materials.length
              ? "Keine Treffer. Passe den Suchbegriff an."
              : "Lege dein erstes Material mit Gebinde und Lagerbedingungen an."}
          </p>
        )}
      </div>
      {selected && (
        <MaterialDialog
          initial={selected}
          site={site}
          cancel={() => select(undefined)}
          save={(m) => {
            onChange(saveMaterial(site, m));
            select(undefined);
            filter("");
          }}
          remove={
            materials.some((m) => m.id === selected.id)
              ? () => {
                  onChange(removeMaterial(site, selected.id));
                  select(undefined);
                }
              : undefined
          }
        />
      )}
    </section>
  );
}
