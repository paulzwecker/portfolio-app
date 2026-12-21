import { useState } from "react";
import {
  Search,
  GripVertical,
  X,
  ArrowUpRight,
  MousePointer2,
} from "lucide-react";
import { type Asset, type Site, type Kind, names, machineKinds } from "./model";
import { icons } from "./symbols";

const groups: [string, Kind[]][] = [
  ["Fertigung", machineKinds],
  ["Materialplätze", ["inbound", "outbound", "kanban"]],
  ["Gebäude & Wege", ["hall", "wall", "road", "lab"]],
  ["Lagerung", ["freezer", "cold", "room", "rack", "buffer"]],
];

export function Palette({
  site,
  active,
  tool,
  onTool,
  onFind,
  onClose,
}: {
  site: Site;
  active?: string;
  tool?: Kind;
  onTool: (k: Kind) => void;
  onFind: (a: Asset) => void;
  onClose: () => void;
}) {
  const [objects, select] = useState(false);
  const [search, filter] = useState("");
  const match = (s: string) =>
    s.toLowerCase().includes(search.trim().toLowerCase());
  const list = site.assets.filter((a) =>
    match(a.name + " " + names[a.kind] + " " + (a.place?.material ?? "")),
  );
  return (
    <aside className="sb-palette">
      <div className="sb-tabs">
        <button
          aria-pressed={!objects}
          onClick={() => {
            select(false);
            filter("");
          }}
        >
          Bausteine
        </button>
        <button
          aria-pressed={objects}
          onClick={() => {
            select(true);
            filter("");
          }}
        >
          Objekte
        </button>
        <button
          className="sb-icon sb-mobile"
          onClick={onClose}
          aria-label="Palette schließen"
        >
          <X size={16} />
        </button>
      </div>
      <label className="sb-search">
        <Search size={16} />
        <input
          aria-label="Palette durchsuchen"
          value={search}
          onChange={(e) => filter(e.target.value)}
          placeholder={objects ? "Im Werk suchen" : "Baustein suchen"}
        />
      </label>
      <div className="sb-parts">
        {objects ? (
          list.length ? (
            list.map((a) => {
              const Icon = icons[a.kind];
              return (
                <button
                  key={a.id}
                  onClick={() => onFind(a)}
                  aria-pressed={active === a.id}
                >
                  <Icon size={17} />
                  <span>
                    {a.name}
                    <small>
                      {names[a.kind]}
                      {a.place?.material && " · " + a.place.material}
                    </small>
                  </span>
                  <ArrowUpRight size={14} />
                </button>
              );
            })
          ) : (
            <p>Kein Objekt gefunden</p>
          )
        ) : (
          groups.map(([group, kinds]) => {
            const found = kinds.filter((k) => match(names[k]));
            if (!found.length) return null;
            return (
              <div key={group}>
                <h3>{group}</h3>
                {found.map((k) => {
                  const Icon = icons[k];
                  return (
                    <button
                      key={k}
                      aria-pressed={tool === k}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "copy";
                        e.dataTransfer.setData("application/x-werk", k);
                      }}
                      onClick={() => onTool(k)}
                    >
                      <Icon size={17} />
                      <span>{names[k]}</span>
                      <GripVertical size={15} />
                    </button>
                  );
                })}
              </div>
            );
          })
        )}
        {!objects &&
          !groups.some(([, ks]) => ks.some((k) => match(names[k]))) && (
            <p>Kein Baustein gefunden</p>
          )}
      </div>
      <footer>
        <MousePointer2 size={15} />
        {objects
          ? "Objekt auf der Karte finden"
          : "Ziehen oder auswählen und auf die Karte tippen"}
      </footer>
    </aside>
  );
}
