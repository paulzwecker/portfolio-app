import { BaselineV7 } from "./baseline-v7-panel";
import { HorizonComparison } from "./horizon-comparison";
import { SupportResults } from "./support-results";
import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChartNoAxesCombined,
  Download,
  Factory,
  FileUp,
  FlaskConical,
  GitFork,
  Info,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import { BatchSimulation } from "./batch-simulation";
import { clock, duration } from "./batch-engine";
import { qty } from "./packaging";
import { campusSite } from "./campus";
import { withExampleSources } from "./intake-provenance";
import { weekExample } from "./week-routes";
import { planningRoutes, standardWeek, weekPlan } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WeekMap } from "./week-map";
import { WeekPlanner } from "./week-planner";
import { WeekTrace } from "./week-trace";
import { WeekSettings } from "./week-settings";
import { serializeStudy, parseStudy, type WeekStudy } from "./week-study";
import { isMachine, type Site } from "./model";
import type {
  WeekEvent,
  WeekOptions,
  WeekResult,
  WeekPlan,
} from "./week-model";
import "./week-dashboard.css";

import {
  compatible,
  type Scenario,
  type ProjectDocument,
} from "./project-model";
type Props = {
  basis: boolean;
  openBasis: (visible: boolean) => void;
  study?: Scenario;
  onStudy?: (study?: Scenario) => void;
  visitor?: boolean;
  onCopy?: (doc: ProjectDocument) => void;
  site: Site;
  onProcess: (productId?: string) => void;
  onLocate: (id: string) => void;
  single: boolean;
  onSingle: (single: boolean) => void;
};
const nav = [
  ["Werk live", Factory],
  ["Aufträge", CalendarDays],
  ["Experimente", FlaskConical],
  ["Losverfolgung", GitFork],
  ["Woche & Jahr", ChartNoAxesCombined],
] as const;
function presets(site: Site) {
  const base =
    site.weekProfile === "v7"
      ? { ...standardWeek(), vehicles: 2, sampleStaff: true }
      : standardWeek();
  return [
    { name: "A · Ist-Zustand", options: base },
    {
      name: "B · Produktion 24/7",
      options: { ...base, production24: true },
    },
    {
      name: "C · Werk 24/7",
      options: {
        ...base,
        production24: true,
        logistics24: true,
        lab24: true,
      },
    },
  ];
}
const equivalent = (a: WeekOptions, b: WeekOptions) =>
  (Object.keys({ ...a, ...b }) as (keyof WeekOptions)[]).every(
    (k) => a[k] === b[k],
  );
const isPreset = (site: Site, o: WeekOptions) =>
  presets(site).some((s) => equivalent(s.options, o));
const signed = (v: number) => (v > 0 ? "+" : "") + qty(v);
const area = (n: number) => qty(n) + " m²";
const measure = (run: WeekResult) =>
  run.lots.filter((l) => l.status === "complete").length;
const stamp = (at: number) => (at === 10080 ? "Mo · Folgewoche" : clock(at));

export function WeekDashboard({
  basis,
  openBasis,
  visitor = false,
  study,
  onStudy,
  onCopy,
  site,
  onProcess,
  onLocate,
  single,
  onSingle,
}: Props) {
  const [preview, setPreview] = useState<WeekStudy>();
  const [source, choose] = useState("site");
  const [imported, setImported] = useState<WeekStudy>();
  const [revision, update] = useState(0);
  const [error, warn] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const current = useMemo(() => {
    if (source === "example") return withExampleSources(campusSite());
    if (source === "reference") return withExampleSources(weekExample());
    if (source === "v7" && preview) return preview.site;
    if (source === "import" && imported) return imported.site;
    return site;
  }, [source, imported, site, preview]);
  const { routes, issues } = useMemo(() => planningRoutes(current), [current]);
  const [tab, go] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const [saved, save] = useState<
    Record<string, { plan: WeekPlan; options: WeekOptions; own?: WeekOptions }>
  >(
    study
      ? {
          site: {
            ...study,
            own: isPreset(site, study.options) ? undefined : study.options,
          },
        }
      : {},
  );
  const preset = saved[source];
  const plan = useMemo(
    () => preset?.plan ?? weekPlan(routes),
    [preset?.plan, routes],
  );
  const options = preset?.options ?? presets(current)[0].options;
  function set(plan: WeekPlan, options: WeekOptions) {
    if (source === "site") onStudy?.({ plan, options });
    save((prev) => ({
      ...prev,
      [source]: {
        plan,
        options,
        own: isPreset(current, options) ? prev[source]?.own : options,
      },
    }));
  }
  function navigate(i: number) {
    go(i);
    scroll.current?.scrollTo(0, 0);
  }
  function exportFile() {
    try {
      const data = serializeStudy({ plan, site: current, options });
      const link = document.createElement("a");
      const url = URL.createObjectURL(
        new Blob([data], { type: "application/json" }),
      );
      link.href = url;
      link.download = "Lean-or-Leave-Werkswoche-v4.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch {
      warn("Export fehlgeschlagen. Prüfe Werk und Aufträge.");
    }
  }
  async function load(file?: File) {
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw Error("Die Datei ist größer als 2 MB.");
      const study = parseStudy(await file.text());
      setImported(study);
      save((prev) => ({
        ...prev,
        import: {
          plan: study.plan,
          options: study.options,
          own: isPreset(study.site, study.options) ? undefined : study.options,
        },
      }));
      update((n) => n + 1);
      choose("import");
      warn("");
      navigate(0);
    } catch (e) {
      warn(
        e instanceof Error
          ? e.message
          : "Diese Versuchsdatei ist nicht lesbar.",
      );
    }
  }
  const comparison = tab === 4 && current.recipeVersion === 6;
  const stale = source === "site" && study && !compatible(site, study);
  if (basis)
    return (
      <div className="ww">
        <div className="ww-shell">
          <header className="ww-head">
            <div>
              <small>Das Werk · Modellrechnung</small>
              <h2>Basisfall V7</h2>
            </div>
            <div className="ww-tools">
              <button onClick={() => openBasis(false)}>
                <ArrowLeft size={16} /> Zur Werkswoche
              </button>
            </div>
          </header>
          <BaselineV7
            site={site.weekProfile === "v7" ? site : undefined}
            onExplore={(trial) => {
              setPreview(trial);
              save((prev) => ({
                ...prev,
                v7: {
                  plan: trial.plan,
                  options: trial.options,
                  own: trial.options,
                },
              }));
              choose("v7");
              update((n) => n + 1);
              openBasis(false);
              navigate(0);
            }}
          />
        </div>
      </div>
    );
  if (single)
    return (
      <div className="ww-single">
        <button onClick={() => onSingle(false)}>
          <ArrowLeft size={15} /> Zur Werkswoche
        </button>
        <BatchSimulation
          site={site}
          onProcess={onProcess}
          onLocate={onLocate}
        />
      </div>
    );
  return (
    <div ref={scroll} className="ww">
      <div className="ww-shell">
        <header className="ww-head">
          <div>
            <small>
              {comparison
                ? "Simulation · 1 oder 52 Wochen"
                : "Simulation · 21 Schichten"}
            </small>
            <h2>
              {comparison
                ? "Szenarienvergleich"
                : source === "v7"
                  ? "V7 · Versuchskopie"
                  : "Werkswoche"}
            </h2>
          </div>
          <div className="ww-tools">
            {!visitor && (
              <button onClick={() => openBasis(true)}>Basisfall V7</button>
            )}
            {source === "v7" && (
              <button
                onClick={() => {
                  choose("site");
                  navigate(0);
                }}
              >
                Versuch verlassen
              </button>
            )}
            {!visitor && (
              <>
                <select
                  aria-label="Werksmodell"
                  value={source}
                  onChange={(e) => {
                    choose(e.target.value);
                    warn("");
                    navigate(0);
                  }}
                >
                  {preview && (
                    <option value="v7">Das Werk · V7 Versuchskopie</option>
                  )}
                  <option value="site">Mein Werk · {site.name}</option>
                  <option value="example">
                    Prepreg-Campus · Beispielwoche
                  </option>
                  <option value="reference">Werk 07 · Referenzwoche V4</option>
                  {imported && (
                    <option value="import">
                      Import · {imported.site.name}
                    </option>
                  )}
                </select>
                <button
                  title="Versuchsdatei importieren"
                  aria-label="Versuchsdatei importieren"
                  onClick={() => input.current?.click()}
                >
                  <FileUp size={17} />
                </button>
                <input
                  type="file"
                  accept=".json,application/json"
                  hidden
                  ref={input}
                  onChange={(e) => {
                    void load(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  title="Versuch exportieren"
                  aria-label="Versuch exportieren"
                  onClick={exportFile}
                  disabled={!routes.length}
                >
                  <Download size={17} />
                </button>
              </>
            )}
            <button onClick={() => onSingle(true)}>
              Einzelbatch <ArrowRight size={14} />
            </button>
          </div>
        </header>
        <details className="ww-notes">
          <summary>
            <Info size={14} />{" "}
            {source === "example" ? "Beispiel mit zwei Linien" : "Wochenmodell"}{" "}
            · Annahmen und Speicherung
          </summary>
          <p>
            {comparison
              ? "Eine Woche läuft von Montag 06:00 bis Montag 06:00. Im Jahreslauf bleiben Arbeit, Material und offene Aufträge über den Wochenwechsel erhalten."
              : "Mo 06:00 bis zum nächsten Montag um 06:00. Die Karte zeigt die simulierte Zeit. Die Kennzahlen gelten für die gesamte Woche."}{" "}
            Start ohne laufende Lose.{" "}
            {visitor
              ? "Deine Änderungen gelten nur bis zum Zurücksetzen oder Neuladen."
              : "„Mein Werk“ verwendet den Entwurf im Builder. Die Beispielwochen verwenden eigene Wege und Rezepte."}
          </p>
          <p>
            Harz für beide Filme je Paar aus einem Los. Papier, Kerne und Fasern
            sind auf Lager.{" "}
            {current.recipeVersion === 6 &&
              "Bei aktivierten Unterstützungsprozessen können Wareneingang, Ofen, Transporte und Creelen den Start verzögern."}{" "}
            Die Tapeline braucht beide freigegebenen Filme. In V6 bestimmt das
            Tape-Rezept Anzahl, Länge und Breite der Mutterrollen je
            Referenzlauf. Die Schneidstückliste muss zur Länge passen. Ältere
            Rezepte verwenden die Länge der Schneidstückliste und 1 m
            Nutzbreite. Die Fläche enthält keinen Randabzug.
          </p>
          <p>
            Schichten wechseln alle acht Stunden. Rüstzeiten aus der Matrix
            kommen beim Loswechsel zu den Rezeptphasen hinzu. Abholung und
            Auslagerung teilen Fahrzeuge. Die Logistikschicht steuert diese
            Fahrten. Rollen- und Probentransporte im Hauptprozess haben feste
            Laufzeiten. Die gesamte Ladefläche eines Loses wird vor der Fahrt
            reserviert. Nach der letzten Harzentnahme verlassen Restmengen die
            Auftaufläche.
          </p>
          <p>
            Prüfungen enden hier mit Freigabe. Zufällige Störungen und Wartung
            sind nicht modelliert.{" "}
            {current.recipeVersion === 6 &&
              "Umspulaufträge aus dem Bestand können Personal, Fahrzeuge und Labor binden. Sie erzeugen keine zusätzliche Gutfläche."}{" "}
            Bei einem abgelaufenen Los bleiben bereits freigegebene Slit Tapes
            erhalten. Die Zeiten sind Annahmen, die mit Werksdaten abgeglichen
            werden müssen.
          </p>
          {routes.some((r) => "shipping" in r) && (
            <p>
              Direktverkauf belegt Mischer, Labor, Freezer und Logistik. Das
              Harz geht ohne Auftauen aus dem Freezer in den Versand und zählt
              separat in kg. Die Slit-Tape-Fläche bleibt davon getrennt.
            </p>
          )}
          {!visitor && (
            <p>
              Im Datenbankprojekt werden Änderungen bei „Mein Werk“ automatisch
              gespeichert. Andere Versuche kannst du als eigenes Projekt
              übernehmen. Die JSON-Datei enthält das Werksmodell einschließlich
              Freitext, pseudonymisierte Schichtdaten, die Planung und gewählte
              Variante. Import und Simulation verändern das Werk im Builder
              nicht.
            </p>
          )}
        </details>
        {error && (
          <p role="alert" className="ww-alert">
            {error}
          </p>
        )}
        {stale ? (
          <section className="ww-card ww-empty">
            <h3>Gespeicherte Planung prüfen</h3>
            <p>
              Eine Route oder Anlage fehlt. Korrigiere das Modell oder erzeuge
              einen neuen Plan für die verfügbaren Routen. Dabei können Aufträge
              entfallen.{" "}
              {visitor
                ? "Zurücksetzen lädt das ursprüngliche Beispiel."
                : "Sichere bei Bedarf zuerst eine Version."}
            </p>
            <button onClick={() => onProcess()}>Prozesse öffnen</button>
            {plan.frozen ? (
              <button onClick={() => set({ ...plan, frozen: false }, options)}>
                Wochenplan entsperren
              </button>
            ) : (
              routes.length > 0 && (
                <button
                  onClick={() =>
                    set(weekPlan(routes), presets(site)[0].options)
                  }
                >
                  Standardplan übernehmen
                </button>
              )
            )}
          </section>
        ) : routes.length ? (
          <>
            {!visitor && onCopy && (
              <div className="ww-db">
                {source === "site" &&
                  onStudy &&
                  (study ? (
                    <span>Plan &amp; Versuch im Projekt</span>
                  ) : (
                    <button onClick={() => set(plan, options)}>
                      Wochenplan sichern
                    </button>
                  ))}
                <button
                  onClick={() =>
                    onCopy({ site: current, study: { plan, options } })
                  }
                >
                  Versuch als Kopie sichern
                </button>
              </div>
            )}
            <WeekRun
              key={source + "-" + revision}
              own={preset?.own}
              {...{
                site: current,
                routes,
                plan,
                options,
                tab,
                navigate,
                set,
                source,
              }}
            />
          </>
        ) : (
          <section className="ww-card ww-empty">
            <TriangleAlert size={20} />
            <h3>Keine vollständige Fertigungsroute</h3>
            <p>
              Ein Produktionsweg benötigt Harz, Ober- und Unterfilm, Tapeline,
              Slitter und einen Materialausgang für die Slit Tapes.
            </p>
            {issues.slice(0, 5).map((x) => (
              <p key={x}>{x}</p>
            ))}
            {!visitor && (
              <button onClick={() => choose("example")}>
                Beispielwoche öffnen
              </button>
            )}
            {source === "site" && (
              <button onClick={() => onProcess()}>Prozesse öffnen</button>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

type RunProps = {
  source: string;
  site: Site;
  routes: ReturnType<typeof planningRoutes>["routes"];
  plan: WeekPlan;
  options: WeekOptions;
  own?: WeekOptions;
  tab: number;
  navigate: (i: number) => void;
  set: (p: WeekPlan, o: WeekOptions) => void;
};
function WeekRun({
  source,
  site,
  routes,
  plan,
  options,
  own,
  tab,
  navigate,
  set,
}: RunProps) {
  const [minute, seek] = useState(4 * 1440 + 45);
  const [station, locate] = useState<string>();
  const [lotId, select] = useState("");
  const [proposal, suggest] = useState<{
    why: string;
    previous: WeekOptions;
  }>();
  const [focus, focusEvent] = useState<WeekEvent>();
  const fixed = useMemo(
    () =>
      presets(site).map((x) => ({
        ...x,
        run: simulateWeek(site, plan, x.options),
      })),
    [site, plan],
  );
  const selected = fixed.find((s) => equivalent(s.options, options));
  const custom = useMemo(
    () => selected?.run ?? simulateWeek(site, plan, options),
    [selected, plan, site, options],
  );
  const id = custom.lots.find((l) => l.id === lotId)?.id ?? custom.lots[0]?.id;
  const reference = useMemo(
    () => (proposal ? simulateWeek(site, plan, proposal.previous) : undefined),
    [proposal, plan, site],
  );
  const base = fixed[0].run;
  const delta = custom.area - base.area;
  const cut = custom.lots.flatMap((l) =>
    l.items.filter((i) => i.kind === "slit"),
  );
  const cutArea = cut.reduce((n, item) => n + item.area, 0);
  const pending = custom.lots
    .filter((l) => l.status === "open")
    .flatMap((l) =>
      l.items.filter((i) => i.kind === "slit" && i.release === undefined),
    )
    .reduce((n, item) => n + item.area, 0);
  const labStop =
    site.recipeVersion === 6 &&
    custom.events.some(
      (e) =>
        e.kind === "closed" &&
        site.assets.some((a) => a.kind === "lab" && a.id === e.assetId),
    );
  function change(o: WeekOptions) {
    set(plan, o);
  }
  function inspect(id: string, at: number, event?: WeekEvent) {
    focusEvent(event);
    select(id);
    seek(at);
    navigate(3);
  }
  function test(event: WeekEvent) {
    const machine = site.assets.find((a) => a.id === event.assetId);
    let next: Partial<WeekOptions> = {},
      why = "Parameter einzeln ändern und die Wirkung prüfen.";
    if (event.kind === "staff") {
      next = { crewBonus: Math.min(30, options.crewBonus + 1) };
      why = "Einen zusätzlichen Springer je Schicht einplanen.";
    } else if (event.kind === "closed") {
      if (event.label.includes("Logistik")) next = { logistics24: true };
      else if (machine?.kind === "lab" || event.label.includes("Labor"))
        next = { lab24: true };
      else next = { production24: true };
      why = "Die betroffene Schicht am Wochenende besetzen.";
    } else if (
      machine?.kind === "room" &&
      !site.products.some((p) => p.shippingId === machine.id)
    ) {
      next = { thawSlots: (options.thawSlots ?? machine.capacity) + 1 };
      why = "Einen zusätzlichen Auftauplatz testen.";
    } else if (
      machine?.kind === "freezer" &&
      !event.label.includes("Fahrzeug") &&
      !event.label.includes("Labor")
    ) {
      next = { freezerSlots: (options.freezerSlots ?? machine.capacity) + 1 };
      why = "Einen zusätzlichen Freezerplatz testen.";
    } else if (machine?.kind === "lab" || event.label.includes("Labor")) {
      next = { labSlots: Math.min(200, options.labSlots + 1) };
      why =
        "Einen weiteren Prüfplatz bis zur Kapazitätsgrenze des Labors nutzen.";
    } else if (event.kind === "blocked" || event.label.includes("Fahrzeug")) {
      next = { vehicles: Math.min(200, options.vehicles + 1) };
      why = "Ein weiteres Fahrzeug einsetzen.";
    } else if (machine && isMachine(machine) && event.kind === "wait") {
      const undo = options.fasterAsset === machine.id;
      next = { fasterAsset: undo ? undefined : machine.id };
      why = undo
        ? machine.name + " wieder mit der ursprünglichen Rezeptzeit rechnen."
        : "Die Rezeptzeit nur an " +
          machine.name +
          " um 10 % verkürzen. Die Wechselmatrix bleibt gleich.";
    }
    suggest({
      why: event.lotId + " · " + event.label + " · " + why,
      previous: options,
    });
    change({ ...options, ...next });
    navigate(2);
  }
  return (
    <>
      <nav className="ww-tabs" aria-label="Werkswoche">
        {nav
          .slice(0, site.recipeVersion === 6 ? 5 : 4)
          .map(([title, Icon], i) => (
            <button
              key={title}
              aria-pressed={tab === i}
              onClick={() => navigate(i)}
            >
              <Icon size={16} />
              {title}
            </button>
          ))}
      </nav>
      <div
        className="ww-scenarios"
        role="group"
        aria-label="Schichtmodell vergleichen"
      >
        {fixed.map((s) => (
          <button
            key={s.name}
            aria-pressed={s === selected}
            onClick={() => {
              set(plan, s.options);
              suggest(undefined);
            }}
          >
            {s.name}
          </button>
        ))}
        <button
          aria-pressed={!selected}
          onClick={() => {
            if (own) set(plan, own);
            navigate(2);
          }}
        >
          <SlidersHorizontal size={14} />
          {selected ? "Eigener Versuch" : "Eigener Versuch · aktiv"}
        </button>
      </div>
      {tab === 4 && site.recipeVersion === 6 ? (
        <HorizonComparison
          site={site}
          plan={plan}
          options={options}
          source={source}
        />
      ) : (
        <>
          <div className="ww-kpis" aria-label="Wochenergebnis" role="region">
            <div>
              <span>Slit Tapes · freigegeben</span>
              <strong>{area(custom.area)}</strong>
              <small>
                {area(custom.plannedArea)} geplant
                {custom.plannedSaleKg > 0 &&
                  selected !== fixed[0] &&
                  " · " + signed(delta) + " m² zu A"}
              </small>
            </div>
            {custom.plannedSaleKg > 0 ? (
              <div>
                <span>Harz · Direktverkauf</span>
                <strong>{qty(custom.saleKg)} kg</strong>
                <small>
                  {qty(custom.plannedSaleKg)} kg geplant
                  {selected !== fixed[0] &&
                    " · " + signed(custom.saleKg - base.saleKg) + " kg zu A"}
                </small>
              </div>
            ) : (
              <div>
                <span>Zum Ist-Zustand</span>
                <strong>{signed(delta)} m²</strong>
                <small>
                  {base.area
                    ? signed(Math.round((delta / base.area) * 1000) / 10) + " %"
                    : "Basis ohne Ausbringung"}
                </small>
              </div>
            )}
            <div>
              <span>Termintreue</span>
              <strong>
                {custom.onTime} / {custom.totalOrders}
              </strong>
              <small>Aufträge pünktlich</small>
            </div>
            <div>
              <span>Abgeschlossene Lose</span>
              <strong>
                {measure(custom)} / {custom.lots.length}
              </strong>
              <small>
                {custom.lots.filter((l) => l.status === "expired").length} mit
                Outtime-Verlust
              </small>
            </div>
          </div>
          {(pending > 0 || labStop) && (tab === 0 || tab === 2) && (
            <div className="ww-lab">
              <FlaskConical size={18} />
              <span>
                {pending > 0 ? (
                  <>
                    Von <b>{area(cutArea)}</b> geschnittener Fläche warten am
                    Montag um 06:00 noch <b>{area(pending)}</b> auf Freigabe.
                  </>
                ) : (
                  "Am Wochenende warten Proben, während das Labor geschlossen ist."
                )}
              </span>
              {!options.lab24 && (
                <button
                  onClick={() => {
                    suggest({
                      why: "Nur die Laborpause am Wochenende entfällt. Alle übrigen Einstellungen bleiben gleich.",
                      previous: options,
                    });
                    change({ ...options, lab24: true });
                    navigate(2);
                  }}
                >
                  Labor 24/7 testen <ArrowRight size={14} />
                </button>
              )}
            </div>
          )}
          {custom.issues.length > 0 && (
            <div className="ww-alert">
              {custom.issues.slice(0, 4).join(" ")}
            </div>
          )}
          {custom.lots.some((l) => l.status === "blocked") && (
            <div className="ww-alert">
              {custom.lots.filter((l) => l.status === "blocked").length}{" "}
              blockierte Lose ·{" "}
              {custom.lots.find((l) => l.status === "blocked")?.reason}{" "}
              <button
                onClick={() =>
                  inspect(
                    custom.lots.find((l) => l.status === "blocked")!.id,
                    0,
                  )
                }
              >
                Los prüfen
              </button>
            </div>
          )}
          {tab === 0 && (
            <>
              <WeekMap
                site={site}
                run={custom}
                minute={minute}
                seek={seek}
                initialStation={station}
              />
              <Activity
                run={custom}
                site={site}
                minute={minute}
                inspect={inspect}
              />
              {custom.support && <SupportResults summary={custom.support} />}
              {custom.remainders && (
                <details className="ww-balance">
                  <summary>
                    Materialreste · {custom.paperChanges ?? 0} Papierwechsel
                  </summary>
                  <p>
                    Je Rest entscheidet die Mindestmenge aus dem Materialstamm.
                    Verwertbare Reste bleiben als Bestand ausgewiesen. Sie
                    werden noch keinem Folgeauftrag zugeteilt.
                  </p>
                  <table>
                    <thead>
                      <tr>
                        <th>Material</th>
                        <th>Verwertbar</th>
                        <th>Entsorgt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {custom.remainders.map((r) => (
                        <tr key={r.materialId + r.unit}>
                          <td>
                            {site.materials?.find((m) => m.id === r.materialId)
                              ?.name ?? r.materialId}
                          </td>
                          <td>
                            {qty(r.kept)} {r.unit}
                          </td>
                          <td>
                            {qty(r.scrap)} {r.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </>
          )}
          {tab === 1 && (
            <WeekPlanner
              routes={routes}
              plan={plan}
              run={custom}
              onChange={(p) => {
                set(p, options);
                suggest(undefined);
              }}
              inspect={inspect}
            />
          )}
          {tab === 2 && (
            <div className="ww-experiment">
              <WeekSettings options={options} onChange={change} site={site} />
              <div className="ww-results">
                {site.recipeVersion === 6 && (
                  <button className="ww-year" onClick={() => navigate(4)}>
                    Ausbringung, OTIF und OEE vergleichen{" "}
                    <ArrowRight size={16} />
                  </button>
                )}
                {proposal && reference && (
                  <div className="ww-proposal">
                    <strong>{proposal.why}</strong>
                    <p>
                      Vorher {area(reference.area)} · jetzt {area(custom.area)}{" "}
                      · Differenz {signed(custom.area - reference.area)} m²
                      {custom.plannedSaleKg > 0 &&
                        " · Direktverkauf " +
                          signed(custom.saleKg - reference.saleKg) +
                          " kg"}
                    </p>
                    <button
                      onClick={() => {
                        change(proposal.previous);
                        suggest(undefined);
                      }}
                    >
                      Ausgangswerte wiederherstellen
                    </button>
                  </div>
                )}
                <Comparison
                  fixed={fixed}
                  run={custom}
                  isOwn={!selected}
                  inspect={inspect}
                />
              </div>
            </div>
          )}
          {tab === 3 && id && (
            <WeekTrace
              run={custom}
              routes={routes}
              lotId={id}
              initialEvent={focus}
              select={select}
              jump={(t, assetId) => {
                locate(assetId);
                seek(t);
                navigate(0);
              }}
              experiment={test}
            />
          )}
        </>
      )}
    </>
  );
}

function Activity({
  run,
  site,
  minute,
  inspect,
}: {
  run: WeekResult;
  site: Site;
  minute: number;
  inspect: (id: string, t: number, event?: WeekEvent) => void;
}) {
  const customerLots = new Set(run.lots.map((l) => l.id));
  const active = run.events.filter(
    (e) =>
      e.start <= minute &&
      minute < e.end &&
      e.kind !== "storage" &&
      e.kind !== "thaw",
  );
  return (
    <section className="ww-card ww-activity">
      <h3>
        Laufende Vorgänge <span>{stamp(minute)}</span>
      </h3>
      {active.length ? (
        active.slice(0, 12).map((e, i) => (
          <button
            disabled={!customerLots.has(e.lotId)}
            key={i}
            onClick={() => inspect(e.lotId, minute, e)}
          >
            <b>{customerLots.has(e.lotId) ? e.lotId : "Nacharbeit"}</b>
            <span>{site.assets.find((a) => a.id === e.assetId)?.name}</span>
            <span>{e.label}</span>
            <small>bis {stamp(e.end)}</small>
            {customerLots.has(e.lotId) && <ArrowRight size={14} />}
          </button>
        ))
      ) : (
        <p>
          Zu diesem Zeitpunkt läuft kein Arbeitsschritt. Über die Pfeile
          springst du zum nächsten Ereignis.
        </p>
      )}
    </section>
  );
}

function Comparison({
  fixed,
  run,
  isOwn,
  inspect,
}: {
  fixed: { name: string; run: WeekResult }[];
  run: WeekResult;
  isOwn: boolean;
  inspect: (id: string, at: number, event?: WeekEvent) => void;
}) {
  const base = fixed[0].run;
  const rows = isOwn ? [...fixed, { name: "Eigener Versuch", run }] : fixed;
  const deltas = run.lots
    .map((l, i) => ({
      l,
      d: l.plannedSaleKg
        ? (l.saleKg ?? 0) - (base.lots[i]?.saleKg ?? 0)
        : l.area - (base.lots[i]?.area ?? 0),
    }))
    .filter((x) => x.d)
    .sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  const bars = rows.map(({ run }) => {
    const daily = Array<number>(7).fill(0);
    for (const l of run.lots)
      for (const item of l.items)
        if (item.kind === "slit" && item.release !== undefined)
          daily[Math.min(6, Math.max(0, Math.ceil(item.release / 1440) - 1))] +=
            item.area;
    return daily;
  });
  const max = Math.max(1, ...bars.flat());
  const customerLots = new Set(run.lots.map((l) => l.id));
  const wait = run.events
    .filter((e) => customerLots.has(e.lotId))
    .filter((e) => ["blocked", "wait", "closed", "staff"].includes(e.kind))
    .sort((a, b) => b.end - b.start - (a.end - a.start));
  const distinct = wait
    .filter((e, i) => wait.findIndex((t) => t.lotId === e.lotId) === i)
    .slice(0, 4);
  return (
    <>
      <section className="ww-card">
        <h3>
          <ChartNoAxesCombined size={17} />
          Varianten im Vergleich
        </h3>
        <p>
          Identische Aufträge, Kampagnen und Startbestände. Die aktuelle Zeile
          ist hervorgehoben.
        </p>
        <div className="ww-grid">
          <table>
            <thead>
              <tr>
                <th>Variante</th>
                <th>Gutmenge</th>
                <th>Zu A</th>
                {run.plannedSaleKg > 0 && <th>Direktverkauf</th>}
                <th>Pünktlich</th>
                <th>Wechsel</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.name} data-on={s.run === run}>
                  <th>{s.name}</th>
                  <td>{area(s.run.area)}</td>
                  <td>{signed(s.run.area - base.area)}</td>
                  {run.plannedSaleKg > 0 && <td>{qty(s.run.saleKg)} kg</td>}
                  <td>
                    {s.run.onTime}/{s.run.totalOrders}
                  </td>
                  <td>{duration(s.run.setup)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ww-bars" aria-label="Freigaben pro Produktionstag">
          {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((day, d) => (
            <div key={day}>
              <div>
                {bars.map((a, i) => (
                  <i
                    key={i}
                    style={{ height: (100 * a[d]) / max + "%" }}
                    title={day + " · " + rows[i].name + " · " + area(a[d])}
                  />
                ))}
              </div>
              <b>{day}</b>
              <small>
                {qty(bars[rows.findIndex((r) => r.run === run)][d])}
              </small>
            </div>
          ))}
        </div>
        <p>
          Freigegebene m² je Produktionstag ab 06:00 Uhr. Die Zahlen zeigen die
          gewählte Variante.
        </p>
        <div className="ww-legend">
          {rows.map((r) => (
            <span key={r.name}>{r.name}</span>
          ))}
        </div>
        <details>
          <summary>Spitzenbelegung und Grenzen</summary>
          {Object.entries(run.capacity).map(([id, max]) => (
            <p key={id}>
              {id} · {run.peak[id] ?? 0} von {max} Plätzen reserviert
            </p>
          ))}
          <p>
            Eine Woche mit leerem Startbestand kann Anfahr- und Stichtagseffekte
            enthalten. Eine bessere Gutmenge garantiert keine höhere
            Termintreue.
          </p>
        </details>
      </section>
      {deltas.length > 0 && (
        <section className="ww-card ww-activity">
          <h3>Welche Lose erklären die Differenz?</h3>
          {deltas.map(({ l, d }) => (
            <button key={l.id} onClick={() => inspect(l.id, l.start ?? 0)}>
              <b>{l.id}</b>
              <span>{l.product}</span>
              <span>
                {signed(d)} {l.plannedSaleKg ? "kg" : "m²"}
              </span>
              <small>Los öffnen</small>
              <ArrowRight size={14} />
            </button>
          ))}
        </section>
      )}
      <section className="ww-card ww-activity">
        <h3>Längste Wartezeiten je Los</h3>
        <p>
          Einzelne Warteintervalle können gleichzeitig auftreten. Wähle ein Los
          für die Ursachenanalyse.
        </p>
        {distinct.map((e) => (
          <button key={e.lotId} onClick={() => inspect(e.lotId, e.start, e)}>
            <b>{e.lotId}</b>
            <span>{duration(e.end - e.start)}</span>
            <span>{e.label}</span>
            <small>{clock(e.start)}</small>
            {customerLots.has(e.lotId) && <ArrowRight size={14} />}
          </button>
        ))}
      </section>
    </>
  );
}
