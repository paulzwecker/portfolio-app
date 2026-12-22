import { useState } from "react";
import { ArrowRight, MapPin, Plus, Trash2, X } from "lucide-react";
import { isMachine, uid, type Site } from "./model";
import type {
  ProcessGraph,
  ProcessBlock,
  ProcessCondition,
  ProcessState,
  ProcessResource,
} from "./process-v7";

export const conditions: Record<ProcessCondition, string> = {
  product: "Produkt ist",
  warm: "Vorwärmen nötig",
  crew: "Fachkräfte verfügbar",
  signal: "Signal eingegangen",
  suspect: "Qualitätsverdacht",
};

export function Field({
  label,
  value,
  save,
  limit = 160,
  required = false,
  list,
  placeholder,
}: {
  label: string;
  value?: string;
  save: (v: string) => void;
  limit?: number;
  required?: boolean;
  list?: string;
  placeholder?: string;
}) {
  return (
    <label>
      {label}
      <input
        key={value}
        defaultValue={value ?? ""}
        maxLength={limit}
        placeholder={placeholder}
        list={list}
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.value = value ?? "";
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const v = e.currentTarget.value.trim();
          e.currentTarget.value = required && !v ? (value ?? "") : v;
          if (v !== (value ?? "") && (!required || v)) save(v);
        }}
      />
    </label>
  );
}
function NumberField({
  label,
  value,
  min = 0,
  max = 1_000_000,
  save,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  save: (v: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        key={value}
        defaultValue={value}
        min={min}
        max={max}
        step={1}
        required
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.value = String(value);
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const v = e.currentTarget.valueAsNumber;
          if (!e.currentTarget.validity.valid)
            e.currentTarget.value = String(value);
          else if (v !== value) save(v);
        }}
      />
    </label>
  );
}

export function Choice({
  label,
  value,
  save,
  options,
  empty,
}: {
  label: string;
  value?: string;
  save: (v: string) => void;
  options: { id: string; name: string }[];
  empty?: string;
}) {
  return (
    <label>
      {label}
      <select value={value ?? ""} onChange={(e) => save(e.target.value)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {value && !options.some((o) => o.id === value) && (
          <option value={value}>Fehlt · {value}</option>
        )}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}

type Rule = Pick<ProcessState, "condition" | "value" | "otherwise">;
function Condition({
  site,
  rule,
  change,
  optional = false,
}: {
  site: Site;
  rule: Rule;
  change: (r: Rule) => void;
  optional?: boolean;
}) {
  return (
    <>
      <Choice
        label="Bedingung"
        value={rule.condition}
        empty={optional ? "Immer" : undefined}
        options={Object.entries(conditions).map(([id, name]) => ({ id, name }))}
        save={(type) => {
          const condition = (type as ProcessCondition) || undefined;
          change({
            condition,
            value:
              condition === "product"
                ? site.products[0]?.id
                : condition === "crew"
                  ? "1"
                  : undefined,
            otherwise: condition ? rule.otherwise : undefined,
          });
        }}
      />
      {rule.condition === "product" && (
        <Choice
          label="Produkt"
          options={site.products}
          value={rule.value}
          save={(value) => change({ value })}
          empty="Produkt wählen"
        />
      )}
      {rule.condition === "crew" && (
        <NumberField
          label="Mindestens frei"
          min={1}
          max={30}
          value={Number(rule.value ?? 1)}
          save={(n) => change({ value: String(n) })}
        />
      )}
      {rule.condition === "signal" && (
        <Field
          label="Erwartetes Signal"
          value={rule.value}
          list="v7-signals"
          save={(value) => change({ value: value || undefined })}
        />
      )}
    </>
  );
}

type Properties = {
  site: Site;
  model: ProcessGraph;
  block: ProcessBlock;
  change: (patch: Partial<ProcessBlock>) => void;
  onLocate?: (id: string) => void;
};
export function BlockFields({
  site,
  model,
  block: b,
  change,
  onLocate,
}: Properties) {
  const { kind } = b;
  const assets = site.assets.filter(
    (a) => a.kind !== "wall" && a.kind !== "road",
  );
  const machines = assets.filter(isMachine);
  const resources = [...(model.resources ?? []), ...assets];
  const control = ["decision", "split", "join"].includes(kind);
  const times = b.times ?? [],
    states = b.states ?? [];
  const machine = machines.find((a) => a.id === b.assetId);
  return (
    <>
      {kind === "decision" && (
        <>
          <Condition site={site} rule={b} change={change} />
          <p>Je ein Übergang für Ja und Nein legt die beiden Wege fest.</p>
        </>
      )}
      {kind === "split" && (
        <p>
          Alle Ausgänge werden gleichzeitig freigegeben. Jeder Folgeschritt
          reserviert seine eigenen Ressourcen.
        </p>
      )}
      {kind === "join" && (
        <p>
          Wartet auf alle aktiven Eingänge. Übersprungene Zweige zählen nicht
          mit.
        </p>
      )}
      {kind === "transport" && (
        <>
          <Choice
            label="Abholung"
            value={b.from}
            empty="Ort wählen"
            options={resources}
            save={(from) => change({ from: from || undefined })}
          />
          <Choice
            label="Ziel"
            value={b.to}
            empty="Ort wählen"
            options={resources}
            save={(to) => change({ to: to || undefined })}
          />
          <Choice
            label="Material"
            value={b.materialId}
            empty="Beliebige Ladung"
            options={site.materials ?? []}
            save={(materialId) =>
              change({ materialId: materialId || undefined })
            }
          />
        </>
      )}
      {kind === "message" && (
        <div className="ve-pair">
          <Field
            label="Absender"
            value={b.from}
            list="v7-places"
            save={(from) => change({ from: from || undefined })}
          />
          <Field
            label="Empfänger"
            value={b.to}
            list="v7-places"
            save={(to) => change({ to: to || undefined })}
          />
        </div>
      )}
      {(kind === "message" || kind === "event" || kind === "wait") && (
        <>
          <Field
            label={kind === "wait" ? "Warten auf Signal" : "Signal auslösen"}
            value={b.signal}
            list="v7-signals"
            save={(signal) => change({ signal: signal || undefined })}
            placeholder="z. B. Prüfauftrag"
          />
          <p>
            {kind === "wait"
              ? "Die Wartezeit beginnt nach Eingang des Signals. Ohne Signal zählt nur die Dauer."
              : "Ein gleichnamiges Signal kann einen wartenden Schritt freigeben."}
          </p>
        </>
      )}
      {states.length > 0 && (
        <p>Die Dauer ergibt sich aus dem Ablauf unter „Zustände“.</p>
      )}
      {!control && (
        <>
          {!times.length && (
            <div className="ve-pair">
              {!states.length && (
                <NumberField
                  label="Dauer (min)"
                  value={b.minutes ?? 0}
                  save={(minutes) => change({ minutes })}
                />
              )}
              <NumberField
                label="Personen"
                max={30}
                value={b.people ?? 0}
                save={(people) => change({ people })}
              />
            </div>
          )}
          <Choice
            label="Ressource belegen"
            options={resources}
            empty="Keine Reservierung"
            value={b.assetId}
            save={(assetId) => change({ assetId: assetId || undefined })}
          />
          {onLocate && assets.some((a) => a.id === b.assetId) && (
            <button
              type="button"
              className="ve-link"
              onClick={() => onLocate(b.assetId!)}
            >
              <MapPin /> Auf Werkskarte zeigen
            </button>
          )}
        </>
      )}
      {(!control || b.condition === "crew") && (
        <Choice
          label="Qualifikation"
          options={machines}
          empty={
            machine ? "Wie Anlage · " + machine.name : "Beliebige Fachkraft"
          }
          value={b.skillId}
          save={(skillId) => change({ skillId: skillId || undefined })}
        />
      )}
      <NumberField
        label="Priorität (0–100, höher zuerst)"
        max={100}
        value={b.priority ?? 0}
        save={(priority) => change({ priority })}
      />
      {kind === "activity" && !states.length && (
        <details className="ve-box" open={times.length > 0}>
          <summary>
            Zeiten je Besetzung {times.length ? "· " + times.length : ""}
          </summary>
          <section>
            <p>
              Eigene Einträge ersetzen die feste Besetzung und Dauer. Nur diese
              Teamgrößen sind zulässig.
            </p>
            {times.map((row, i) => {
              const save = (patch: Partial<typeof row>) =>
                change({
                  times: times.map((t, j) =>
                    i === j ? { ...row, ...patch } : t,
                  ),
                });
              return (
                <div key={i} className="ve-pair ve-three">
                  <NumberField
                    label="Personen"
                    min={1}
                    max={30}
                    value={row.people}
                    save={(people) => save({ people })}
                  />
                  <NumberField
                    label="Minuten"
                    value={row.minutes}
                    save={(minutes) => save({ minutes })}
                  />
                  <button
                    type="button"
                    aria-label={"Zeit " + (i + 1) + " entfernen"}
                    onClick={() =>
                      change({
                        times:
                          times.length === 1
                            ? undefined
                            : times.filter((_, j) => j !== i),
                      })
                    }
                  >
                    <X />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="ve-link"
              disabled={times.length >= 30}
              onClick={() => {
                let people = times.length ? 1 : b.people || 1;
                while (times.some((t) => t.people === people)) people++;
                change({
                  times: [...times, { people, minutes: b.minutes ?? 0 }],
                });
              }}
            >
              <Plus />
              Besetzung hinzufügen
            </button>
          </section>
        </details>
      )}
    </>
  );
}

export function StateMachine({ site, block, change }: Properties) {
  const states = block.states ?? [];
  if (block.times?.length)
    return (
      <p>
        Diese Tätigkeit hat Zeiten je Besetzung. Entferne die Zeilen unter
        „Block“, um stattdessen einen Zustandsautomaten zu verwenden.
      </p>
    );
  function append() {
    const next = {
      id: uid(),
      name: "Zustand " + (states.length + 1),
      minutes: states.length ? 0 : (block.minutes ?? 0),
    };
    change({
      states: [
        ...states.map((s, i) =>
          i === states.length - 1 && !s.next && !s.condition
            ? { ...s, next: next.id }
            : s,
        ),
        next,
      ],
    });
  }
  return (
    <>
      <p>
        Der erste Zustand startet die Tätigkeit. Die Zustandszeiten ersetzen die
        feste Dauer. Team und Ressource bleiben bis zum Ende reserviert.
      </p>
      {states.map((s, index) => {
        const save = (patch: Partial<ProcessState>) =>
          change({
            states: states.map((row) =>
              row === s ? { ...row, ...patch } : row,
            ),
          });
        const nextName = states.find((t) => t.id === s.next)?.name ?? "Ende";
        const otherName =
          states.find((t) => t.id === s.otherwise)?.name ?? "Ende";
        return (
          <details
            key={s.id}
            className="ve-box"
            open={index === states.length - 1}
          >
            <summary>
              {index + 1} · {s.name} · {s.minutes} min
              <span className="ve-target">
                <ArrowRight />
                {s.condition
                  ? "Ja → " + nextName + " · Nein → " + otherName
                  : nextName}
              </span>
            </summary>
            <section>
              <Field
                label="Zustandsname"
                required
                limit={240}
                value={s.name}
                save={(name) => save({ name })}
              />
              <NumberField
                label="Minuten im Zustand"
                value={s.minutes}
                save={(minutes) => save({ minutes })}
              />
              <Field
                label="Eintritt nach Signal (optional)"
                list="v7-signals"
                value={s.signal}
                save={(signal) => save({ signal: signal || undefined })}
              />
              <Condition site={site} rule={s} change={save} optional />
              <Choice
                label={s.condition ? "Bei Ja" : "Danach"}
                value={s.next}
                options={states}
                empty="Ende"
                save={(next) => save({ next: next || undefined })}
              />
              {s.condition && (
                <Choice
                  label="Bei Nein"
                  value={s.otherwise}
                  options={states}
                  empty="Ende"
                  save={(otherwise) =>
                    save({ otherwise: otherwise || undefined })
                  }
                />
              )}
              <div className="ve-actions">
                {index > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      change({ states: [s, ...states.filter((t) => t !== s)] })
                    }
                  >
                    Als Start
                  </button>
                )}
                <button
                  type="button"
                  className="ve-danger"
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Zustand „" +
                          s.name +
                          "“ entfernen? Übergänge zu ihm werden auf Ende gesetzt.",
                      )
                    )
                      return;
                    change({
                      states:
                        states.length === 1
                          ? undefined
                          : states
                              .filter((t) => t.id !== s.id)
                              .map((t) => ({
                                ...t,
                                next: t.next === s.id ? undefined : t.next,
                                otherwise:
                                  t.otherwise === s.id
                                    ? undefined
                                    : t.otherwise,
                              })),
                    });
                  }}
                >
                  <Trash2 />
                  Entfernen
                </button>
              </div>
            </section>
          </details>
        );
      })}
      <button
        type="button"
        className="ve-button"
        disabled={states.length >= 32}
        onClick={append}
      >
        <Plus />
        Zustand hinzufügen
      </button>
    </>
  );
}

export function ResourceFields({
  model,
  onChange,
}: {
  model: ProcessGraph;
  onChange: (model: ProcessGraph) => void;
}) {
  const [picked, setPicked] = useState<string>();
  const items = model.resources ?? [];
  return (
    <>
      <p>
        Geteilte Plätze, Geräte und Fahrzeuge ergänzen die Anlagen der
        Werkskarte. Jeder Schritt belegt einen Platz seiner gewählten Ressource.
      </p>
      {items.map((item) => {
        const save = (patch: Partial<ProcessResource>) =>
          onChange({
            ...model,
            resources: items.map((r) =>
              r === item ? { ...item, ...patch } : r,
            ),
          });
        const uses = model.blocks.filter(
          (b) =>
            b.assetId === item.id || b.from === item.id || b.to === item.id,
        );
        return (
          <details key={item.id} className="ve-box" open={picked === item.id}>
            <summary>
              {item.name} · {item.capacity}×
            </summary>
            <section>
              <Field
                label="Ressourcenname"
                required
                limit={240}
                value={item.name}
                save={(name) => save({ name })}
              />
              <NumberField
                label="Kapazität"
                min={1}
                max={1000}
                value={item.capacity}
                save={(capacity) => save({ capacity })}
              />
              {uses.length > 0 ? (
                <p>
                  Zum Entfernen erst die Zuordnung lösen bei{" "}
                  {uses.map((b) => b.name).join(", ")}.
                </p>
              ) : (
                <button
                  type="button"
                  className="ve-danger"
                  onClick={() => {
                    if (window.confirm("„" + item.name + "“ entfernen?"))
                      onChange({
                        ...model,
                        resources: items.filter((i) => i.id !== item.id),
                      });
                  }}
                >
                  <Trash2 />
                  Ressource entfernen
                </button>
              )}
            </section>
          </details>
        );
      })}
      <button
        type="button"
        className="ve-button"
        disabled={items.length >= 128}
        onClick={() => {
          const id = uid();
          setPicked(id);
          onChange({
            ...model,
            resources: [
              ...items,
              { id, name: "Ressource " + (items.length + 1), capacity: 1 },
            ],
          });
        }}
      >
        <Plus />
        Ressource hinzufügen
      </button>
    </>
  );
}
