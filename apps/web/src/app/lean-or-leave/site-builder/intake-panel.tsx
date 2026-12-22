import { useMemo, useState } from "react";
import {
  ArrowRight,
  Boxes,
  ChevronRight,
  ClipboardCheck,
  Factory,
  FileUp,
  MapPin,
  Package,
  Pencil,
  Search,
} from "lucide-react";
import { isMachine, names, units, type Asset, type Site } from "./model";
import { icons } from "./symbols";
import { display } from "./fields";
import { checkIntake, type Finding } from "./intake-summary";
import { quality, type Item } from "./intake-provenance";
import { EditItem, ImportItems } from "./intake-dialogs";
import "./intake-panel.css";

type Props = {
  site: Site;
  onChange: (next: Site) => void;
  onLocate: (asset: Asset) => void;
  onOpen: (tab: number) => void;
};
const targets = [
  "Werkskarte",
  "Prozesse",
  "Personal",
  "Anlagen",
  "Materialien",
];

function Findings({
  findings,
  onLocate,
  onOpen,
}: { findings: Finding[] } & Pick<Props, "onLocate" | "onOpen">) {
  return (
    <section className="intake-card intake-findings">
      <h3>Modellprüfung</h3>
      <p>
        Die Prüfung berücksichtigt die Wege der Werkswoche und den
        Personalbedarf bei gleichzeitigem Betrieb aller Anlagen. Eine fehlende
        Verbindung kann beabsichtigt sein.
      </p>
      {!findings.length && (
        <p>
          Keine offenen Hinweise. Als Nächstes eine reale Schicht mit dem Modell
          vergleichen.
        </p>
      )}
      {findings.map(({ label, message, tab, asset }, index) => (
        <div key={index}>
          <strong>{label}</strong>
          <span>{message}</span>
          <div className="intake-row">
            {asset && tab !== 0 && (
              <button
                aria-label={asset.name + " auf Karte suchen"}
                onClick={() => onLocate(asset)}
              >
                <MapPin size={15} />
              </button>
            )}
            <button
              onClick={() =>
                tab === 0 && asset ? onLocate(asset) : onOpen(tab)
              }
            >
              {targets[tab]} <ArrowRight size={14} />
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}

type Sort = "name" | "type" | "missing";
const type = (item: Item) =>
  "kind" in item ? names[item.kind] : item.container;
function CatalogList({
  site,
  map,
  onLocate,
  onOpen,
  onEdit,
  onImport,
}: Pick<Props, "onLocate" | "onOpen" | "site"> & {
  map: boolean;
  onEdit: (row: Item) => void;
  onImport: () => void;
}) {
  const [query, filter] = useState("");
  const [sort, order] = useState<Sort>("name");
  const [gaps, onlyMissing] = useState(false);
  const items = map ? site.assets : (site.materials ?? []);
  const rows = items
    .filter((item) =>
      (item.name + " " + type(item))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .map((row) => ({ row, ...quality(row) }))
    .filter((item) => !gaps || item.documented < item.total)
    .sort(
      (a, b) =>
        (sort === "type"
          ? type(a.row).localeCompare(type(b.row), "de")
          : sort === "missing"
            ? b.total - b.documented - (a.total - a.documented)
            : 0) ||
        a.row.name.localeCompare(b.row.name, "de", { numeric: true }),
    );
  return (
    <section className="intake-card">
      <div className="intake-tools">
        <label className="intake-search">
          <Search size={16} />
          <input
            aria-label="Stammdaten suchen"
            value={query}
            onChange={(e) => filter(e.target.value)}
            type="search"
            placeholder={
              map ? "Name oder Typ suchen" : "Name oder Gebinde suchen"
            }
          />
        </label>
        <select
          aria-label="Stammdaten sortieren"
          value={sort}
          onChange={(e) => order(e.target.value as Sort)}
        >
          <option value="name">Name A–Z</option>
          <option value="type">{map ? "Typ" : "Gebinde"}</option>
          <option value="missing">Meiste Lücken</option>
        </select>
        <label className="intake-filter">
          <input
            type="checkbox"
            checked={gaps}
            onChange={(e) => onlyMissing(e.target.checked)}
          />{" "}
          Offene Werte
        </label>
        <button className="intake-primary" onClick={onImport}>
          <FileUp size={15} />
          CSV / Excel
        </button>
      </div>
      {rows.length ? (
        <table>
          <thead>
            <tr>
              <th>
                {map ? "Objekt" : "Material"} · {rows.length}
              </th>
              <th>{map ? "Kapazität" : "Gebindeinhalt"}</th>
              <th>{map ? "Grundfläche" : "Lagerung"}</th>
              <th>{map ? "Team" : "Outtime"}</th>
              <th>Dokumentiert</th>
              <th aria-label="Bearbeiten" />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ row, total, documented, confirmed, examples }) => {
              const isAsset = "kind" in row;
              const Icon = isAsset ? icons[row.kind] : Package;
              return (
                <tr key={row.id}>
                  <td>
                    <button className="intake-name" onClick={() => onEdit(row)}>
                      <Icon size={19} />
                      <span>
                        {row.name}
                        <small>{type(row)}</small>
                      </span>
                    </button>
                  </td>
                  <td data-field={map ? "Kapazität" : "Inhalt"}>
                    {isAsset
                      ? units[row.kind]
                        ? display(row.capacity) + " " + units[row.kind]
                        : "–"
                      : display(row.quantity) + " " + row.unit}
                  </td>
                  <td data-field={map ? "Grundfläche" : "Lagerung"}>
                    {isAsset
                      ? display(row.width) + " × " + display(row.height) + " m"
                      : row.storage || "Offen"}
                  </td>
                  <td data-field={map ? "Team" : "Outtime"}>
                    {isAsset
                      ? isMachine(row)
                        ? row.crew + " Pers."
                        : "–"
                      : row.outtime === undefined
                        ? "–"
                        : display(row.outtime) + " h"}
                  </td>
                  <td>
                    <span
                      className="intake-count"
                      data-all={documented === total}
                    >
                      {documented} / {total}
                    </span>
                    <small>
                      {examples === total
                        ? "Beispielwerte"
                        : confirmed + " bestätigt"}
                    </small>
                  </td>
                  <td>
                    <div className="intake-row">
                      {isAsset && (
                        <button
                          title="Auf Karte suchen"
                          aria-label={row.name + " auf Karte suchen"}
                          onClick={() => onLocate(row)}
                        >
                          <MapPin size={15} />
                        </button>
                      )}
                      <button
                        title="Werte und Quellen"
                        aria-label={"Stammdaten " + row.name + " bearbeiten"}
                        onClick={() => onEdit(row)}
                      >
                        <Pencil size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div className="intake-empty">
          {items.length
            ? "Keine Treffer. Prüfe Suche und Filter."
            : "Dieser Bereich ist leer. Importiere eine Tabelle oder lege den ersten Eintrag im Editor an."}
        </div>
      )}
      <div className="intake-bottom">
        <span>Name oder Stift öffnet die Werte und Quellen.</span>
        <button onClick={() => onOpen(map ? 0 : 4)}>
          Zur {map ? "Werkskarte" : "Materialpflege"} <ChevronRight size={15} />
        </button>
      </div>
    </section>
  );
}

export function Intake({ site, onChange, onLocate, onOpen }: Props) {
  const [section, go] = useState<"asset" | "material" | "check">("asset");
  const [row, edit] = useState<Item>();
  const [upload, importing] = useState(false);
  const { findings, summary } = useMemo(() => checkIntake(site), [site]);
  const { total, documented, confirmed, percent } = summary;
  function close() {
    edit(undefined);
    importing(false);
  }
  function save(site: Site) {
    onChange(site);
    close();
  }
  return (
    <section className="intake" aria-label="Werksaufnahme">
      <div className="intake-body">
        <header>
          <small>{site.name} · Datenqualität</small>
          <h2>Werksaufnahme</h2>
        </header>
        <div className="intake-metrics">
          <div>
            <span>Stammdaten erfasst</span>
            <strong>{percent} %</strong>
            <progress
              aria-label="Dokumentierte Stammdaten"
              value={documented}
              max={total || 1}
            />
          </div>
          <div>
            <span>Dokumentiert</span>
            <strong>
              {documented} / {total}
            </strong>
            <small>{confirmed} bestätigt</small>
          </div>
          <div>
            <span>Fertigungswege</span>
            <strong>{summary.routes}</strong>
            <small>bis Slitter oder Versand</small>
          </div>
          <button onClick={() => go("check")}>
            <span>Prüfhinweise</span>
            <strong>{summary.issues}</strong>
            <small>
              Öffnen <ArrowRight size={13} />
            </small>
          </button>
        </div>
        <details className="intake-hint">
          <summary>Wie zählt die Aufnahme?</summary>
          <p>
            Je Tabellenzeile zählen alle bearbeitbaren Felder, eine Outtime nur
            bei Angabe. Dokumentiert sind gemessene, verifizierte und geschätzte
            Werte. Nur die ersten beiden gelten als bestätigt. Beispielwerte (
            {summary.examples}) und unbekannte Werte zählen als offen. Die Quote
            beschreibt die Erfassung des aktuellen Bestands. Für belastbare
            Aussagen muss das Modell gegen reale Daten geprüft werden.
          </p>
        </details>
        <nav aria-label="Werksaufnahme">
          <button
            aria-pressed={section === "asset"}
            onClick={() => go("asset")}
          >
            <Factory size={16} /> Objekte
          </button>
          <button
            aria-pressed={section === "material"}
            onClick={() => go("material")}
          >
            <Boxes size={16} /> Materialstamm
          </button>
          <button
            aria-pressed={section === "check"}
            onClick={() => go("check")}
          >
            <ClipboardCheck size={16} /> Modellprüfung
          </button>
        </nav>
        {section === "check" ? (
          <Findings {...{ findings, onLocate, onOpen }} />
        ) : (
          <CatalogList
            key={section}
            map={section === "asset"}
            {...{ site, onOpen, onLocate }}
            onEdit={edit}
            onImport={() => importing(true)}
          />
        )}
        {row && <EditItem {...{ site, row, close, save }} />}
        {upload && section !== "check" && (
          <ImportItems catalog={section} {...{ site, close, save }} />
        )}
      </div>
    </section>
  );
}
