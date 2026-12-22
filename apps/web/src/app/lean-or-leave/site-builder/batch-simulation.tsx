import { useMemo, useState } from "react";
import {
  ArrowRight,
  Boxes,
  ChevronDown,
  FlaskConical,
  MapPin,
  PackageOpen,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import { exampleSite } from "./example";
import type { Site } from "./model";
import { Field } from "./fields";
import { batchRoutes, type BatchRoute } from "./batch-routes";
import {
  type BatchOptions,
  type BatchResult,
  clock,
  defaultsFor,
  duration,
  simulateBatch,
} from "./batch-engine";
import { drumPacking, mouldPacking, qty } from "./packaging";
import { BatchReplay } from "./batch-replay";
import "./batch-simulation.css";

type Props = {
  site: Site;
  onProcess: (productId?: string) => void;
  onLocate: (id: string) => void;
};
export function BatchSimulation({ site, onProcess, onLocate }: Props) {
  const [demo, preview] = useState(false);
  const [example] = useState(exampleSite);
  const source = demo ? example : site;
  const [productId, chooseProduct] = useState("");
  const [routeId, chooseRoute] = useState("");
  const product =
    source.products.find((p) => p.id === productId) ?? source.products[0];
  const { routes, deliveries, issues } = useMemo(
    () =>
      product
        ? batchRoutes(source, product)
        : {
            routes: [],
            deliveries: [],
            issues: ["Lege zuerst ein Produkt mit Mischer und Film Line an."],
          },
    [source, product],
  );
  const route = routes.find((r) => r.id === routeId) ?? routes[0];
  function toggle() {
    preview(!demo);
    chooseProduct("");
    chooseRoute("");
  }
  return (
    <div className="bsim">
      <div className="bsim-body">
        {demo && (
          <div className="bsim-note">
            Beispielansicht · Dein Werk bleibt unverändert.
            <button onClick={toggle}>Zurück zum Werk</button>
          </div>
        )}
        <header className="bsim-head">
          <div>
            <small>{source.name} · Einzelbatch</small>
            <h2>Simulation</h2>
          </div>
          {product && (
            <label>
              Produkt
              <select
                aria-label="Produkt simulieren"
                value={product.id}
                onChange={(e) => {
                  chooseProduct(e.target.value);
                  chooseRoute("");
                }}
              >
                {source.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {route && (
            <label>
              Arbeitsgang und Route
              <select
                aria-label="Arbeitsgang und Route"
                value={route.id}
                onChange={(e) => chooseRoute(e.target.value)}
              >
                {routes.map((r, i) => (
                  <option value={r.id} key={r.id}>
                    {r.filmStep.name} · {r.mixer.name} → {r.film.name}
                    {routes.length > 1 ? " · " + (i + 1) : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </header>
        {route ? (
          <Experiment
            key={JSON.stringify([
              demo,
              route.id,
              route.outbound.capacity,
              route.mixRecipe.packaging,
            ])}
            route={route}
            onLocate={demo ? undefined : onLocate}
          />
        ) : deliveries.length ? (
          <div className="bsim-panel bsim-empty">
            <PackageOpen size={25} />
            <h3>Direktverkauf in der Werkswoche</h3>
            <p>
              Dieses Harz geht nach der Laborfreigabe vom Freezer in den
              Versand. Wähle in der Werkswoche unter „Aufträge“ eine Charge des
              Produkts, um den Weg bis zur Übergabe zu verfolgen.
            </p>
          </div>
        ) : (
          <div className="bsim-panel bsim-empty">
            <TriangleAlert size={25} />
            <h3>Keine ausführbare Route</h3>
            <p>
              Für den ersten Lauf braucht das Harz einen durchgehenden
              Materialfluss vom Mischer über Abholplatz und Freezer{" "}
              {product?.shippingId
                ? "in den Versand."
                : "über die Auftaufläche zur Film Line."}
            </p>
            <ul>
              {issues.slice(0, 6).map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
            {!demo && (
              <button onClick={() => onProcess(product?.id)}>
                Prozesse öffnen <ArrowRight size={16} />
              </button>
            )}
            <button onClick={toggle}>
              {demo ? "Zurück zum Werk" : "Beispiel Comet testen"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

type Visit = { route: BatchRoute; onLocate?: Props["onLocate"] };
const status = {
  complete: "Abgeschlossen",
  rejected: "Gesperrt",
  blocked: "Blockiert",
  expired: "Outtime überschritten",
};
const stamp = (t?: number) => (t === undefined ? "–" : clock(t));
const mins = (v: number) => qty(Math.round(v * 100) / 100) + " min";

function Experiment({ route, onLocate }: Visit) {
  const standard = useMemo(() => defaultsFor(route), [route]);
  const base = useMemo(() => simulateBatch(route), [route]);
  const [opt, set] = useState(standard);
  const [drums, setDrums] = useState(
    standard.packaging?.kind === "drums" ? standard.packaging : drumPacking,
  );
  const [moulds, setMoulds] = useState(
    standard.packaging?.kind === "moulds" ? standard.packaging : mouldPacking,
  );
  const run = useMemo(() => simulateBatch(route, opt), [route, opt]);
  function change(patch: Partial<BatchOptions>) {
    if (patch.packaging?.kind === "drums") setDrums(patch.packaging);
    if (patch.packaging?.kind === "moulds") setMoulds(patch.packaging);
    set((prev) => ({ ...prev, ...patch }));
  }
  function preset(params: Partial<BatchOptions>) {
    set({ ...standard, ...params });
    setDrums(
      standard.packaging?.kind === "drums" ? standard.packaging : drumPacking,
    );
    setMoulds(
      standard.packaging?.kind === "moulds" ? standard.packaging : mouldPacking,
    );
  }
  const occupied = route.outbound.place?.occupied ?? 0;
  const needed = occupied + base.packing.slots;
  const capacity =
    needed !== standard.slots
      ? needed
      : Math.min(1_000_000, standard.slots + 1);
  const presets: [string, Partial<BatchOptions>][] = [
    ["Werkstandard", {}],
    [capacity + (capacity === 1 ? " Platz" : " Plätze"), { slots: capacity }],
    ["Ganzes Los", { split: false }],
    ...(route.sample
      ? [["Labor +21 h", { labWait: 1260 }] as [string, Partial<BatchOptions>]]
      : []),
  ];
  const key = JSON.stringify(opt);
  const pack = opt.packaging;
  return (
    <>
      <div className="bsim-quick" role="group" aria-label="Versuch auswählen">
        {presets.map(([label, params]) => (
          <button
            key={label}
            aria-pressed={JSON.stringify({ ...standard, ...params }) === key}
            onClick={() => preset(params)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="bsim-layout">
        <aside className="bsim-panel bsim-options">
          <h3>
            <PackageOpen size={18} />
            Abfüllung <span>{qty(route.kg)} kg</span>
          </h3>
          <div className="bsim-kinds">
            <button
              aria-pressed={!pack}
              onClick={() => change({ packaging: undefined })}
            >
              Einzeln
            </button>
            <button
              aria-pressed={pack?.kind === "drums"}
              onClick={() => change({ packaging: drums })}
            >
              Fässer
            </button>
            <button
              aria-pressed={pack?.kind === "moulds"}
              onClick={() => change({ packaging: moulds })}
            >
              Gussformen
            </button>
          </div>
          {pack?.kind === "drums" && (
            <div className="bsim-pair">
              <Field
                label="Je Fass"
                unit="kg"
                value={pack.kgPerDrum}
                min={0.01}
                max={1_000_000}
                save={(kgPerDrum) =>
                  change({ packaging: { ...pack, kgPerDrum } })
                }
              />
              <Field
                label="Fässer je Palette"
                integer
                value={pack.drumsPerPallet}
                min={1}
                max={1_000_000}
                save={(drumsPerPallet) =>
                  change({ packaging: { ...pack, drumsPerPallet } })
                }
              />
            </div>
          )}
          {pack?.kind === "moulds" && (
            <Field
              label="Netto je Kiste"
              unit="kg"
              value={pack.kgPerBox}
              min={0.01}
              max={1_000_000}
              save={(kgPerBox) => change({ packaging: { ...pack, kgPerBox } })}
            />
          )}
          <div className="bsim-packed">
            <strong>
              {pack
                ? run.packing.summary
                : route.material.container + " · " + run.packing.summary}
            </strong>
            <p>{run.packing.detail}</p>
            <Slots
              run={run}
              free={opt.slots - occupied}
              name={route.outbound.name}
            />
          </div>
          <details
            className="bsim-settings"
            open={typeof window !== "undefined" && window.innerWidth > 820}
          >
            <summary>
              <SlidersHorizontal size={16} />
              Versuchsparameter <ChevronDown size={16} />
            </summary>
            <section>
              <div className="bsim-pair">
                <Field
                  label={route.outbound.name + " · Plätze"}
                  value={opt.slots}
                  min={Math.max(1, occupied)}
                  max={1_000_000}
                  integer
                  save={(slots) => change({ slots })}
                />
                <Field
                  label="Rückfahrt"
                  unit="min"
                  value={opt.returnMinutes}
                  min={0}
                  max={1_000_000}
                  save={(returnMinutes) => change({ returnMinutes })}
                />
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={opt.split}
                  onChange={(e) => change({ split: e.target.checked })}
                />
                Teilabholung erlauben
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={opt.vehicleSlots !== undefined}
                  onChange={(e) =>
                    change({ vehicleSlots: e.target.checked ? 2 : undefined })
                  }
                />
                Abholfahrzeug begrenzen
              </label>
              {opt.vehicleSlots !== undefined && (
                <Field
                  label="Plätze am Fahrzeug"
                  min={1}
                  max={1_000_000}
                  integer
                  value={opt.vehicleSlots}
                  save={(vehicleSlots) => change({ vehicleSlots })}
                />
              )}
              <Field
                label="Verweildauer im Freezer"
                unit="min"
                value={opt.coldMinutes}
                min={0}
                max={1_000_000}
                save={(coldMinutes) => change({ coldMinutes })}
              />
              {route.sample && (
                <>
                  <Field
                    label="Wartezeit je Messung"
                    unit="min"
                    value={opt.labWait}
                    min={0}
                    max={1_000_000}
                    save={(labWait) => change({ labWait })}
                  />
                  <label>
                    <input
                      type="checkbox"
                      checked={opt.earlyPlanning}
                      onChange={(e) =>
                        change({ earlyPlanning: e.target.checked })
                      }
                    />
                    Prüfung ab Meldung einplanen
                  </label>
                  <label className="bsim-verdict">
                    Laborbefund
                    <select
                      value={opt.verdict}
                      onChange={(e) =>
                        change({
                          verdict: e.target.value as BatchOptions["verdict"],
                        })
                      }
                    >
                      <option value="pass">Freigabe</option>
                      <option value="repeat">Nachprobe, dann frei</option>
                      <option value="reject">Los sperren</option>
                    </select>
                  </label>
                </>
              )}
            </section>
          </details>
          <p className="bsim-hint">
            Änderungen gelten nur für diesen Versuch. Die Abfüllung dauerhaft im
            Mischrezept unter „Anlagen“ festlegen.
          </p>
        </aside>
        <div className="bsim-right">
          <Outcome base={base} run={run} route={route} opt={opt} />
          <PackagingTable
            route={route}
            opt={opt}
            variants={[undefined, drums, moulds]}
          />
          <BatchReplay key={key} run={run} route={route} />
          <Details route={route} run={run} onLocate={onLocate} />
        </div>
      </div>
    </>
  );
}

function Slots({
  run,
  free,
  name,
}: {
  run: BatchResult;
  free: number;
  name: string;
}) {
  const count = run.packing.slots;
  return (
    <div className="bsim-slots">
      <div aria-hidden="true">
        {Array.from({ length: Math.min(16, Math.max(free, count)) }, (_, i) => (
          <i
            key={i}
            data-state={i >= free ? "over" : i >= count ? "open" : "full"}
          />
        ))}
        {Math.max(free, count) > 16 ? "…" : null}
      </div>
      <span>
        {name} · {qty(count)} benötigt · {qty(free)} frei
      </span>
    </div>
  );
}

function insight(route: BatchRoute, opt: BatchOptions, run: BatchResult) {
  if (run.status !== "complete") return run.reason;
  if (run.labHold > 0)
    return (
      "Die Laborfreigabe bestimmt den Start. Das Harz wartet " +
      duration(run.labHold) +
      " an " +
      route.film.name +
      "."
    );
  if (run.trips > 1) {
    const slots = run.packing.slots + (route.outbound.place?.occupied ?? 0);
    if (
      opt.vehicleSlots !== undefined &&
      opt.vehicleSlots < run.packing.slots &&
      opt.vehicleSlots <= opt.slots - (route.outbound.place?.occupied ?? 0)
    ) {
      return (
        "Das Fahrzeug begrenzt die Abholung auf " +
        opt.vehicleSlots +
        (opt.vehicleSlots === 1 ? " Platz" : " Plätze") +
        " je Fahrt. Mehr Fläche allein verkürzt den Transport hier nicht."
      );
    }
    const alt = simulateBatch(route, { ...opt, slots });
    if (alt.status === "complete") {
      const gain = run.filmStart! - alt.filmStart!;
      return (
        "Mit " +
        slots +
        " Plätzen an " +
        route.outbound.name +
        (alt.trips === 1
          ? " reicht eine Fahrt. "
          : " sind " + alt.trips + " Fahrten nötig. ") +
        (gain > 0
          ? route.film.name + " könnte " + mins(gain) + " früher starten."
          : "Der Filmstart bleibt gleich.")
      );
    }
  }
  return (
    "Das gesamte Los passt auf eine Fahrt. " +
    (run.labEnd !== undefined && run.ready! > run.labEnd
      ? "Das Labor ist " +
        duration(run.ready! - run.labEnd) +
        " vor dem Material fertig."
      : "Der Materialweg bestimmt den Filmstart.")
  );
}

function Outcome({
  base,
  run,
  route,
  opt,
}: {
  base: BatchResult;
  run: BatchResult;
  route: BatchRoute;
  opt: BatchOptions;
}) {
  const done = run.status === "complete";
  const delta =
    run.filmStart !== undefined && base.filmStart !== undefined
      ? run.filmStart - base.filmStart
      : undefined;
  const diff =
    delta === undefined
      ? ""
      : delta === 0
        ? "Wie im Werkstandard"
        : mins(Math.abs(delta)) + (delta < 0 ? " früher" : " später");
  return (
    <section className="bsim-result" aria-label="Ergebnis" aria-live="polite">
      <div className="bsim-stats">
        <div>
          <small>
            {done
              ? "Filmstart · " + route.film.name
              : "Stopp · " + clock(run.end)}
          </small>
          <b>{done ? stamp(run.filmStart) : status[run.status]}</b>
          <span>
            {done ? diff || "Standard nicht ausführbar" : "Kein fertiger Film"}
            {done && !!delta && <> · Basis {stamp(base.filmStart)}</>}
          </span>
        </div>
        <div>
          <small>Abholfahrten</small>
          <b>{run.trips}</b>
          <span>{duration(run.pickupWait)} Wartezeit</span>
        </div>
        <div>
          <small>{done ? "Rest-Outtime bei Start" : "Ende des Laufs"}</small>
          <b>{done ? duration(run.remainingAtStart!) : clock(run.end)}</b>
          <span>
            {done ? "von " + duration(run.limit) : "nach " + duration(run.end)}
          </span>
        </div>
      </div>
      <div className="bsim-reason" data-stop={!done}>
        {done ? <Boxes size={17} /> : <TriangleAlert size={17} />}
        <span>{insight(route, opt, run)}</span>
      </div>
    </section>
  );
}

function Details({ route: r, run, onLocate }: Visit & { run: BatchResult }) {
  const stations = [
    r.mixer,
    r.outbound,
    r.freezer,
    r.thaw,
    r.film,
    ...(r.lab ? [r.lab] : []),
  ];
  return (
    <details className="bsim-panel bsim-model">
      <summary>
        <FlaskConical size={17} />
        Modellannahmen und Mengenbilanz <ChevronDown size={16} />
      </summary>
      <p>
        <b>
          {r.material.name} · {qty(r.kg)} kg
        </b>{" "}
        aus „{r.mixRecipe.name}“. {qty(run.usedKg)} kg für „{r.filmRecipe.name}“
        entnommen. {qty(run.remainingKg)} kg verbleiben im Los
        {run.usedKg > 0 ? " und bleiben an " + r.film.name + " gebunden" : ""}.
      </p>
      <p>
        Start Montag um 06:00. Nach allen Mischerphasen einschließlich Reinigung
        beginnt die Outtime. Es zählt das am längsten ungekühlte Gebinde.
        Während der Lagerung im Freezer pausiert die Uhr.
      </p>
      <p>
        Eine Palette, Kiste oder ein einzelnes Standardgebinde belegt einen
        Platz. Die freien Abholplätze und das optionale Fahrzeuglimit bestimmen
        die Ladung auf dem Weg zum Freezer. Von dort fährt das gesamte Los
        gemeinsam zur Auftaufläche. Der Mischer bleibt bis zur letzten Abfahrt
        belegt. Freezer ({r.freezer.capacity} Plätze) und Auftaufläche (
        {r.thaw.capacity}) müssen das ganze Los aufnehmen können.
      </p>
      <p>
        Übergabe {duration(r.unload)} · Einlagern {duration(r.inbound)} ·
        Auslagern {duration(r.outboundMinutes)} · Auftauen{" "}
        {duration(r.material.thaw * 60)} · Aufwärmen{" "}
        {duration(r.material.warm * 60)} · Bereitstellen {duration(r.feed)}.
        Ohne Zeitangabe gelten für Ein- und Auslagern je 60 Minuten, sonst 0
        Minuten.
      </p>
      <p>
        {r.sample
          ? "Bei Übergabe bleibt eine Rückstellprobe am Mischer. Probenvorbereitung und mögliche Nachprobe laufen parallel zum Materialweg. Erst ein positiver Befund erlaubt den Filmstart."
          : "Kein Prüfplan am Mischschritt hinterlegt. Der Lauf benötigt keine Laborfreigabe."}
      </p>
      <p>
        Ein Batch bis zum Ende des ersten Filmauftrags. Weitere Materialien,
        Personal und Anlagen sind verfügbar. Abfüllzeiten stammen allein aus den
        Rezeptphasen. Keine konkurrierenden Lose, Schichtwechsel, Zufallsfehler
        oder Jahresprognosen.
      </p>
      {onLocate && (
        <div>
          {stations.map((a) => (
            <button key={a.id} onClick={() => onLocate(a.id)}>
              <MapPin size={14} />
              {a.name}
            </button>
          ))}
        </div>
      )}
    </details>
  );
}

function PackagingTable({
  route,
  opt,
  variants,
}: {
  route: BatchRoute;
  opt: BatchOptions;
  variants: BatchOptions["packaging"][];
}) {
  return (
    <details className="bsim-panel bsim-compare">
      <summary>
        <Boxes size={17} />
        Abfüllungen vergleichen <ChevronDown size={16} />
      </summary>
      <p>
        Alle drei Läufe verwenden dieselben Transportzeiten, Stellplätze und
        Laborbedingungen. Nur die Verpackung ändert sich. Die Schnellwahl oben
        setzt die Eingaben zurück.
      </p>
      <table>
        <thead>
          <tr>
            <th>Abfüllung</th>
            <th>Plätze</th>
            <th>Fahrten</th>
            <th>Filmstart</th>
          </tr>
        </thead>
        <tbody>
          {variants.map((packaging) => {
            const r = simulateBatch(route, { ...opt, packaging });
            return (
              <tr
                key={packaging?.kind ?? "single"}
                data-current={opt.packaging?.kind === packaging?.kind}
              >
                <th scope="row">
                  {packaging
                    ? r.packing.summary
                    : route.material.container + " · einzeln"}
                  <small>
                    {packaging?.kind === "drums"
                      ? qty(packaging.kgPerDrum) +
                        " kg/Fass · " +
                        packaging.drumsPerPallet +
                        " je Palette"
                      : packaging?.kind === "moulds"
                        ? qty(packaging.kgPerBox) + " kg/Kiste"
                        : qty(route.material.quantity) + " kg/Gebinde"}
                  </small>
                </th>
                <td>{qty(r.packing.slots)}</td>
                <td>{r.trips}</td>
                <td>
                  {r.status === "complete"
                    ? stamp(r.filmStart)
                    : status[r.status]}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </details>
  );
}
