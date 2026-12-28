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
  ["Buildings & roads", ["hall", "wall", "road", "lab"]],
  ["Production", machineKinds],
  ["Material locations", ["inbound", "outbound", "kanban"]],
  ["Storage", ["freezer", "cold", "room", "rack", "buffer"]],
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
    <aside className="sb-palette" aria-label="Map objects">
      <div className="sb-tabs">
        <button
          aria-pressed={!objects}
          onClick={() => {
            select(false);
            filter("");
          }}
        >
          Blocks
        </button>
        <button
          aria-pressed={objects}
          onClick={() => {
            select(true);
            filter("");
          }}
        >
          Objects
        </button>
        <button
          className="sb-icon sb-mobile"
          onClick={onClose}
          aria-label="Close palette"
        >
          <X size={16} />
        </button>
      </div>
      <label className="sb-search">
        <Search size={16} />
        <input
          aria-label="Search palette"
          value={search}
          onChange={(e) => filter(e.target.value)}
          placeholder={objects ? "Search plant" : "Search blocks"}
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
            <p>No object found</p>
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
            <p>No block found</p>
          )}
      </div>
      <footer>
        <MousePointer2 size={15} />
        {objects ? "Locate object on map" : "Drag or select, then tap the map"}
      </footer>
    </aside>
  );
}
