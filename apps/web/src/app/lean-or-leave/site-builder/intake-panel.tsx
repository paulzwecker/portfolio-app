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
const targets = ["Plant map", "Processes", "People", "Equipment", "Materials"];

function Findings({
  findings,
  onLocate,
  onOpen,
}: { findings: Finding[] } & Pick<Props, "onLocate" | "onOpen">) {
  return (
    <section className="intake-card intake-findings">
      <h3>Model check</h3>
      <p>
        You can save an unfinished plant. Select a finding to continue in its
        editor.
      </p>
      {[
        {
          title: "Map & master data",
          rows: findings.filter((f) => f.tab !== 1 && f.tab !== 2),
          empty: "No open map or master data checks.",
        },
        {
          title: "Production readiness",
          rows: findings.filter((f) => f.tab === 1 || f.tab === 2),
          empty: "No open production checks. Compare with an actual shift.",
        },
      ].map(({ title, rows, empty }) => (
        <section key={title}>
          <h4>
            {title} · {rows.length}
          </h4>
          {!rows.length && <p>{empty}</p>}
          {rows.map(({ label, message, tab, asset }, index) => (
            <div key={index}>
              <strong>{label}</strong>
              <span>{message}</span>
              <div className="intake-row">
                {asset && tab !== 0 && (
                  <button
                    aria-label={asset.name + " · locate on map"}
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
          ? type(a.row).localeCompare(type(b.row), "en")
          : sort === "missing"
            ? b.total - b.documented - (a.total - a.documented)
            : 0) ||
        a.row.name.localeCompare(b.row.name, "en", { numeric: true }),
    );
  return (
    <section className="intake-card">
      <div className="intake-tools">
        <label className="intake-search">
          <Search size={16} />
          <input
            aria-label="Search master data"
            value={query}
            onChange={(e) => filter(e.target.value)}
            type="search"
            placeholder={
              map ? "Search by name or type" : "Search by name or container"
            }
          />
        </label>
        <select
          aria-label="Sort master data"
          value={sort}
          onChange={(e) => order(e.target.value as Sort)}
        >
          <option value="name">Name A–Z</option>
          <option value="type">{map ? "Type" : "Container"}</option>
          <option value="missing">Most gaps</option>
        </select>
        <label className="intake-filter">
          <input
            type="checkbox"
            checked={gaps}
            onChange={(e) => onlyMissing(e.target.checked)}
          />{" "}
          Missing values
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
                {map ? "Object" : "Material"} · {rows.length}
              </th>
              <th>{map ? "Capacity" : "Container contents"}</th>
              <th>{map ? "Footprint" : "Storage"}</th>
              <th>{map ? "Team" : "Outtime"}</th>
              <th>Documented</th>
              <th aria-label="Edit" />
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
                  <td data-field={map ? "Capacity" : "Contents"}>
                    {isAsset
                      ? units[row.kind]
                        ? display(row.capacity) + " " + units[row.kind]
                        : "–"
                      : display(row.quantity) + " " + row.unit}
                  </td>
                  <td data-field={map ? "Footprint" : "Storage"}>
                    {isAsset
                      ? display(row.width) + " × " + display(row.height) + " m"
                      : row.storage || "Open"}
                  </td>
                  <td data-field={map ? "Team" : "Outtime"}>
                    {isAsset
                      ? isMachine(row)
                        ? row.crew + " People"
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
                        ? "Example values"
                        : confirmed + " confirmed"}
                    </small>
                  </td>
                  <td>
                    <div className="intake-row">
                      {isAsset && (
                        <button
                          title="Locate on map"
                          aria-label={row.name + " · locate on map"}
                          onClick={() => onLocate(row)}
                        >
                          <MapPin size={15} />
                        </button>
                      )}
                      <button
                        title="Values and sources"
                        aria-label={"Master data " + row.name + " · Edit"}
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
            ? "No matches. Check your search and filters."
            : "This section is empty. Import a table or add the first entry in the editor."}
        </div>
      )}
      <div className="intake-bottom">
        <span>Select a name or the pencil to open values and sources.</span>
        <button onClick={() => onOpen(map ? 0 : 4)}>
          Open {map ? "Plant map" : "material editor"}{" "}
          <ChevronRight size={15} />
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
    <section className="intake" aria-label="Plant data">
      <div className="intake-body">
        <header>
          <small>{site.name} · Data quality</small>
          <h2>Plant data</h2>
        </header>
        <div className="intake-metrics">
          <div>
            <span>Master data captured</span>
            <strong>{percent} %</strong>
            <progress
              aria-label="Documented master data"
              value={documented}
              max={total || 1}
            />
          </div>
          <div>
            <span>Documented</span>
            <strong>
              {documented} / {total}
            </strong>
            <small>{confirmed} confirmed</small>
          </div>
          <div>
            <span>Production routes</span>
            <strong>{summary.routes}</strong>
            <small>to slitting or shipping</small>
          </div>
          <button onClick={() => go("check")}>
            <span>Review items</span>
            <strong>{summary.issues}</strong>
            <small>
              Open <ArrowRight size={13} />
            </small>
          </button>
        </div>
        <details className="intake-hint">
          <summary>What counts as documented?</summary>
          <p>
            Each row includes every editable field. Outtime counts only when
            specified. Measured, verified and estimated values count as
            documented. Only measured and verified values count as confirmed.
            Example values ({summary.examples}) and unknown values are still
            open. This percentage measures how much of the current data you have
            recorded. Check the model against real data before using the
            results.
          </p>
        </details>
        <nav aria-label="Plant data">
          <button
            aria-pressed={section === "asset"}
            onClick={() => go("asset")}
          >
            <Factory size={16} /> Objects
          </button>
          <button
            aria-pressed={section === "material"}
            onClick={() => go("material")}
          >
            <Boxes size={16} /> Material master
          </button>
          <button
            aria-pressed={section === "check"}
            onClick={() => go("check")}
          >
            <ClipboardCheck size={16} /> Model check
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
