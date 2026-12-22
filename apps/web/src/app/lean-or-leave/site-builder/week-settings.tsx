import { useMemo } from "react";
import {
  FlaskConical,
  SlidersHorizontal,
  Snowflake,
  Truck,
} from "lucide-react";
import { Field, Group } from "./fields";
import { isMachine, type Site } from "./model";
import type { WeekOptions } from "./week-model";
import { weekRoutes } from "./week-routes";
import "./week-settings.css";

type Props = {
  options: WeekOptions;
  onChange: (options: WeekOptions) => void;
  site: Site;
};

export function WeekSettings({ options: o, onChange, site }: Props) {
  const { routes, sales } = useMemo(() => weekRoutes(site), [site]);
  const first = routes[0]?.upper;
  const freezer = first?.freezer ?? sales[0]?.upper.freezer;
  const capacityOverride =
    o.freezerSlots !== undefined || o.thawSlots !== undefined;
  const set = (change: Partial<WeekOptions>) => onChange({ ...o, ...change });
  function toggle(
    label: string,
    key: "production24" | "lab24" | "logistics24" | "bypass" | "sampleStaff",
  ) {
    return (
      <label className="wsetting-toggle">
        {label}
        <input
          type="checkbox"
          checked={!!o[key]}
          onChange={(e) => set({ [key]: e.target.checked })}
        />
      </label>
    );
  }
  return (
    <aside className="wsetting" aria-label="Versuchsparameter">
      <h3>
        <SlidersHorizontal size={17} />
        Versuchsparameter
      </h3>
      <div className="wsetting-weekend">
        {toggle("Produktion 24/7", "production24")}
        {toggle("Labor 24/7", "lab24")}
        {toggle("Logistik 24/7", "logistics24")}
        <p>
          Bei ausgeschaltetem 24/7-Betrieb pausiert der Bereich von Samstag 22
          Uhr bis Sonntag 22 Uhr. Mischer bleiben eingeplant.
        </p>
      </div>
      <Group label="Anlagenzeiten" icon={SlidersHorizontal}>
        <label className="sbi-field">
          10 % kürzere Rezeptzeit
          <select
            aria-label="10 % kürzere Rezeptzeit"
            value={o.fasterAsset ?? ""}
            onChange={(e) => set({ fasterAsset: e.target.value || undefined })}
          >
            <option value="">Keine Änderung</option>
            {site.assets.filter(isMachine).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <p>
          Nur an der gewählten Anlage. Die Wechselmatrix und die übrigen Anlagen
          bleiben unverändert.
        </p>
      </Group>
      <Group label="Logistik und Gebinde" icon={Truck}>
        <div className="sbi-pair">
          <Field
            label="Fahrzeuge"
            integer
            min={1}
            max={200}
            value={o.vehicles}
            save={(vehicles) => set({ vehicles })}
          />
          <Field
            label="Plätze je Fahrzeug"
            integer
            min={1}
            max={200}
            value={o.vehicleSlots}
            save={(vehicleSlots) => set({ vehicleSlots })}
          />
        </div>
        <Field
          label="Rückfahrt"
          integer
          unit="min"
          min={0}
          max={1_000_000}
          value={o.returnMinutes}
          save={(returnMinutes) => set({ returnMinutes })}
        />
        <label className="sbi-field">
          Abfüllung
          <select
            aria-label="Abfüllung"
            value={o.packaging}
            onChange={(e) =>
              set({ packaging: e.target.value as WeekOptions["packaging"] })
            }
          >
            <option value="recipe">Nach Mischrezept</option>
            <option value="drums">Fässer auf Paletten</option>
            <option value="moulds">Gussformen in Kisten</option>
          </select>
        </label>
        <p>
          {o.packaging === "recipe"
            ? "Fehlt die Abfüllung im Rezept, gilt die Gebindegröße des Materials."
            : o.packaging === "drums"
              ? "Für alle Lose gelten höchstens 80 kg je Fass und zwei Fässer je Palette."
              : "Für alle Lose gelten höchstens 250 kg Harz je Kiste."}
        </p>
      </Group>
      <Group label="Lagerflächen" icon={Snowflake}>
        {freezer && (
          <>
            <div className="sbi-pair">
              <Field
                label="Freezerplätze"
                integer
                min={1}
                max={1_000_000}
                value={o.freezerSlots ?? freezer.capacity}
                save={(freezerSlots) => set({ freezerSlots })}
              />
              {first && (
                <Field
                  label="Auftauplätze"
                  integer
                  min={1}
                  max={1_000_000}
                  value={o.thawSlots ?? first.thaw.capacity}
                  save={(thawSlots) => set({ thawSlots })}
                />
              )}
            </div>
            <p>
              Werkwerte der ersten Route · {freezer.name} {freezer.capacity}
              {first && ` und ${first.thaw.name} ${first.thaw.capacity}`}{" "}
              Plätze.
              {sales.length > 0
                ? " Beim Direktverkauf gelten die Versandplätze der Werkskarte. Auftauplätze werden dafür nicht benötigt."
                : " Geänderte Kapazitäten gelten jeweils für alle Routen."}
            </p>
            {capacityOverride && (
              <button
                type="button"
                className="wsetting-clear"
                onClick={() =>
                  set({ freezerSlots: undefined, thawSlots: undefined })
                }
              >
                Plätze aus Werkskarte übernehmen
              </button>
            )}
          </>
        )}
        <Field
          label="Verweildauer im Freezer"
          integer
          unit="min"
          min={0}
          max={1_000_000}
          value={o.coldMinutes}
          save={(coldMinutes) => set({ coldMinutes })}
        />
        {toggle("Passende Lose vorziehen", "bypass")}
        <p>
          Passt das erste Los noch nicht auf die freie Fläche, dürfen kleinere
          Lose die Warteschlange bei aktivierter Option überholen.
        </p>
      </Group>
      <Group label="Labor und Personal" icon={FlaskConical}>
        {toggle("Proben mit Schichtteam besetzen", "sampleStaff")}
        <p>
          Die Entnahme reserviert qualifizierte Kräfte. Steht die Linie
          gleichzeitig zum Wechsel an, hat die Probe Vorrang. Die Probe darf an
          der Schichtgrenze übergeben werden.
        </p>
        <Field
          label="Prüfplätze je Labor"
          integer
          min={1}
          max={200}
          value={o.labSlots}
          save={(labSlots) => set({ labSlots })}
        />
        <p>
          Die hinterlegte Laborkapazität begrenzt die Zahl gleichzeitiger
          Messungen.
        </p>
        <Field
          label="Prüfdauer ohne Prüfplan"
          integer
          unit="min"
          min={0}
          max={1_000_000}
          value={o.labMinutes}
          save={(labMinutes) => set({ labMinutes })}
        />
        <Field
          label="Springer je Schicht"
          integer
          min={0}
          max={30}
          value={o.crewBonus}
          save={(crewBonus) => set({ crewBonus })}
        />
        <p>
          Zusätzliche Springer können in diesem Versuch an allen
          Produktionsanlagen arbeiten.
        </p>
      </Group>
    </aside>
  );
}
