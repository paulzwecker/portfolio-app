import { useState } from "react";
import {
  ArrowRight,
  Flame,
  FlaskConical,
  RefreshCw,
  Spool,
  Truck,
} from "lucide-react";
import { Field } from "./fields";
import type { Site } from "./model";
import { reworkPaths } from "./support-rework";
import {
  mixerInputIds,
  supportSettings,
  type SupportSettings,
} from "./support";
import "./support.css";

const processes = [
  ["intake", "Wareneingang", FlaskConical],
  ["oven", "Vorwärmen", Flame],
  ["creel", "Creelen", Spool],
  ["supply", "Bereitstellung", Truck],
  ["rework", "Nacharbeit", RefreshCw],
] as const;
type Process = (typeof processes)[number][0];

function Switch({
  label,
  value,
  set,
}: {
  label: string;
  value: boolean;
  set: (v: boolean) => void;
}) {
  return (
    <label className="sbu-switch">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => set(e.target.checked)}
      />
      {label}
    </label>
  );
}

export function SupportEditor({
  site,
  onChange,
}: {
  site: Site;
  onChange: (site: Site) => void;
}) {
  const [tab, select] = useState<Process>("oven");
  const s = supportSettings(site);
  const section = s[tab];
  const set = (next: SupportSettings) => onChange({ ...site, support: next });
  function change<K extends Process>(
    kind: K,
    patch: Partial<SupportSettings[K]>,
  ) {
    set({ ...s, [kind]: { ...s[kind], ...patch } });
  }
  function number<K extends Process>(
    kind: K,
    key: keyof SupportSettings[K] & string,
    label: string,
    min = 0,
    max = 10080,
    unit = "min",
  ) {
    return (
      <Field
        key={kind + key}
        label={label}
        value={Number(s[kind][key])}
        integer
        min={min}
        max={max}
        unit={unit}
        save={(v) => change(kind, { [key]: v } as Partial<SupportSettings[K]>)}
      />
    );
  }
  const inputIds = mixerInputIds(site);
  const materials = site.materials ?? [];
  const incoming = materials.filter((m) => inputIds.has(m.id) && m.inspection);
  const hot = materials.filter((m) => inputIds.has(m.id) && m.warm > 0);
  const spools = materials.filter((m) => m.spoolLengthM);
  const rewind = [
    ...new Set(reworkPaths(site, s.rework.source).map((p) => p.machine)),
  ];
  const chain: Record<Process, string[]> = {
    intake: [
      "Lieferlos",
      "Probe",
      "Transport und Meldung",
      "Messung",
      "Freigabe",
    ],
    oven: [
      "Freigegebenes Material",
      "Beladen",
      "Vorwärmen",
      "Entladen",
      "Mischer",
    ],
    creel: ["Faserlager", "Creel bestücken", "Bereitstellen", "Tape Line"],
    supply: ["Anfordern", "Beladen", "Anliefern", "Zurückfahren"],
    rework: [
      "Auftrag",
      "Bereitstellen",
      "Ggf. auftauen",
      "Umspulen",
      "Labor",
      "Einlagern",
    ],
  };
  return (
    <section className="sbu" aria-label="Unterstützende Prozesse">
      <div className="sbu-inner">
        <header>
          <div>
            <h2>Unterstützende Prozesse</h2>
            <p>Diese Abläufe gelten für alle passenden Aufträge des Werks.</p>
          </div>
          <Switch
            label="In Simulation berücksichtigen"
            value={s.enabled}
            set={(enabled) => set({ ...s, enabled })}
          />
        </header>
        <div className="sbu-grid">
          <nav aria-label="Ablauf auswählen">
            {processes.map(([key, label, Icon]) => (
              <button
                key={key}
                aria-pressed={tab === key}
                onClick={() => select(key)}
              >
                <Icon size={17} />
                {label}
              </button>
            ))}
          </nav>
          <article key={tab}>
            <div className="sbu-title">
              <h3>{processes.find(([k]) => k === tab)![1]}</h3>
              {tab !== "supply" && "enabled" in section && (
                <Switch
                  label="Ablauf aktiv"
                  value={section.enabled}
                  set={(enabled) => change(tab, { enabled })}
                />
              )}
            </div>
            {(!s.enabled || ("enabled" in section && !section.enabled)) && (
              <p className="sbu-off">
                Dieser Ablauf ist aktuell von der Simulation ausgenommen.
              </p>
            )}
            <ol className="sbu-chain">
              {chain[tab].map((item, i) => (
                <li key={item}>
                  {i > 0 && <ArrowRight size={14} aria-hidden />}
                  <span>{item}</span>
                </li>
              ))}
            </ol>
            {tab === "intake" && (
              <>
                <p>
                  Für jedes Rohmaterial des Mischers gilt sein Prüfplan aus
                  „Materialien“. Ein Lieferlos versorgt mehrere Batches. Die
                  Freigabe wartet auf Probe und Meldung. Die Eingangsprüfung hat
                  eigene Prüfplätze und eigenes Personal.
                </p>
                <div className="sbu-fields">
                  {number(
                    "intake",
                    "batchesPerLot",
                    "Batches je Lieferlos",
                    1,
                    100,
                    "",
                  )}
                  {number(
                    "intake",
                    "samplers",
                    "Personen für Eingangsproben",
                    1,
                    100,
                    "",
                  )}
                  {number(
                    "intake",
                    "labSlots",
                    "Prüfplätze Wareneingang",
                    1,
                    100,
                    "",
                  )}
                  {number("intake", "transport", "Transport der Eingangsprobe")}
                  {number("intake", "notice", "Meldung ans Eingangslabor")}
                  {number(
                    "intake",
                    "scheduling",
                    "Einplanung der Eingangsprobe",
                  )}
                  {number("intake", "feedback", "Rückmeldung ans Lager")}
                </div>
                <h4>Prüfpläne der Rohstoffe</h4>
                {incoming.length ? (
                  incoming.map((m) => (
                    <p key={m.id}>
                      {m.name} · {m.inspection!.people} Pers. ·{" "}
                      {m.inspection!.sampling} min Entnahme ·{" "}
                      {m.inspection!.measurement} min Messung
                    </p>
                  ))
                ) : (
                  <p>Kein Rohstoff mit Prüfplan im Mischrezept.</p>
                )}
              </>
            )}
            {tab === "oven" && (
              <>
                <p>
                  Das Lager beginnt vor der geplanten Freigabe des
                  Mischauftrags. Jede vorzuwärmende Zutat belegt je Batch einen
                  Ofenplatz. Das Ofenteam wird nur zum Be- und Entladen
                  gebraucht.
                </p>
                <div className="sbu-fields">
                  {number("oven", "lead", "Vorlauf vor Mischauftrag")}
                  {number("oven", "slots", "Ofenplätze", 1, 100, "")}
                  {number(
                    "oven",
                    "operators",
                    "Personen im Ofenteam",
                    1,
                    100,
                    "",
                  )}
                  {number("oven", "load", "Beladen je Platz")}
                  {number("oven", "unload", "Entladen je Platz")}
                </div>
                <h4>Aufwärmzeit aus dem Materialstamm</h4>
                {hot.length ? (
                  hot.map((m) => (
                    <p key={m.id}>
                      {m.name} · {m.warm} h
                    </p>
                  ))
                ) : (
                  <p>
                    Für die Rohstoffe im Mischrezept ist keine Aufwärmzeit
                    hinterlegt.
                  </p>
                )}
                <p>
                  Der Vorlauf umfasst auch Eingangsprüfung und Bereitstellung.
                  Beginnt die Planung am Montagmorgen, kann die Vorbereitung
                  schon am Vortag liegen.
                </p>
              </>
            )}
            {tab === "creel" && (
              <>
                <p>
                  Ein eigenes Team bestückt die Creels parallel zur Produktion.
                  Je Faser und Tape Line reicht eine Bestückung für die
                  Lauflänge im Materialstamm. Ein Faserwechsel erfordert ein neu
                  vorbereitetes Creel.
                </p>
                <div className="sbu-fields">
                  {number("creel", "lead", "Vorlauf vor Tape-Auftrag")}
                  {number("creel", "slots", "Bestückungsplätze", 1, 100, "")}
                  {number(
                    "creel",
                    "operators",
                    "Personen im Creelteam",
                    1,
                    100,
                    "",
                  )}
                  {number("creel", "minutes", "Bestücken je Creel", 1)}
                </div>
                <h4>Lauflängen aus dem Materialstamm</h4>
                {spools.map((m) => (
                  <p key={m.id}>
                    {m.name} · {m.spoolLengthM?.toLocaleString("de-DE")} m je{" "}
                    {m.container}
                  </p>
                ))}
                <p>
                  Fehlt die Lauflänge, gilt eine Bestückung pro Referenzlauf.
                  Pro Platz arbeitet eine Person.
                </p>
              </>
            )}
            {tab === "supply" && (
              <>
                <p>
                  Der Zubringerdienst liefert je Mischauftrag eine
                  Materialladung und die vorbereiteten Creels an die Tape Lines.
                  Die Rückfahrt bindet das Fahrzeug bis zum nächsten Einsatz.
                </p>
                <div className="sbu-fields">
                  {number(
                    "supply",
                    "vehicles",
                    "Fahrzeuge für die Bereitstellung",
                    1,
                    100,
                    "",
                  )}
                  {number("supply", "travel", "Anlieferung an die Anlage")}
                  {number("supply", "returnMinutes", "Rückfahrt zum Lager")}
                </div>
                <p>
                  Wareneingang, Ofen, Creelen und Zubringer sind als eigene
                  Teams rund um die Uhr verfügbar. Die Fahrzeuge für Harz und
                  Nacharbeit stellst du unter „Simulation“ ein.
                </p>
              </>
            )}
            {tab === "rework" && (
              <>
                <p>
                  Zusätzliche Aufträge aus dem Rollenbestand konkurrieren mit
                  der Fertigung um Personal, Labor und Fahrzeuge. Ihre Meter
                  zählen nicht erneut zur Gutmenge.
                </p>
                <div className="sbu-fields">
                  {number(
                    "rework",
                    "daily",
                    "Nacharbeitsrollen pro Tag",
                    0,
                    24,
                    "",
                  )}
                  <label className="sbi-field">
                    Rollenart
                    <select
                      value={s.rework.source}
                      onChange={(e) =>
                        change("rework", {
                          source: e.target
                            .value as SupportSettings["rework"]["source"],
                        })
                      }
                    >
                      <option value="both">Mutterrollen und Slit Tapes</option>
                      <option value="tape">Mutterrollen</option>
                      <option value="slitter">Slit Tapes</option>
                    </select>
                  </label>
                  <label className="sbi-field">
                    Bevorzugte Schicht
                    <select
                      value={s.rework.firstShift}
                      onChange={(e) =>
                        change("rework", { firstShift: Number(e.target.value) })
                      }
                    >
                      {["Früh", "Spät", "Nacht"].map((label, i) => (
                        <option key={label} value={i}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {number("rework", "frozen", "Gefrorener Anteil", 0, 100, "%")}
                  {number("rework", "order", "Auftragserstellung")}
                  {number("rework", "inbound", "Transport zum Umspuler")}
                  {number(
                    "rework",
                    "processing",
                    "Umspulen und Fehlerentfernung",
                    1,
                    480,
                  )}
                  {number("rework", "outbound", "Wiedereinlagerung")}
                </div>
                <h4>Freigaben aus den Hauptprozessen</h4>
                {rewind.length ? (
                  rewind.map((a) => (
                    <p key={a.id}>
                      {a.name} · {a.crew} Pers. je gebuchter Schicht
                    </p>
                  ))
                ) : (
                  <p>
                    Unter „Hauptprozesse“ für Tape Line oder Slitter einen
                    Umspuler freigeben.
                  </p>
                )}
                <p>
                  Pro Tag wird ein fester Bedarf eingeplant. Eine Rolle muss
                  samt Probenentnahme in die gebuchte Schicht passen. Auftauzeit
                  und Prüfung folgen dem Rollenmaterial. Meldung und Transport
                  der Probe folgen dem zugehörigen Hauptprozess.
                </p>
                <p>
                  Nur in ungeplanten Umspulschichten können mehrfach
                  qualifizierte Personen andere Anlagen unterstützen. Bei
                  fehlender Schicht oder Freigabe bleibt der Auftrag offen.
                </p>
              </>
            )}
          </article>
        </div>
      </div>
    </section>
  );
}
