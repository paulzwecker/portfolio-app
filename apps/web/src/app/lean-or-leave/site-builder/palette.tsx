import { useState } from "react";
import {
  Search,
  GripVertical,
  PanelLeftClose,
  ArrowUpRight,
  MousePointer2,
} from "lucide-react";
import { type Asset, type Site, type Kind, names, machineKinds } from "./model";
import { icons } from "./symbols";
import { startBlockDrag } from "./block-placement";

const groups: [string, Kind[]][] = [
  ["Buildings & roads", ["hall", "wall", "road", "lab"]],
  ["Production", machineKinds],
  ["Material locations", ["inbound", "outbound", "kanban"]],
  ["Storage", ["room", "rack", "buffer", "freezer", "cold"]],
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
  const query = search.trim().toLowerCase();
  const match = (s: string) => s.toLowerCase().includes(query);
  const materials = new Map(site.materials?.map((m) => [m.id, m.name]));
  const labels = (asset: Asset) => {
    const place = asset.place;
    const reserved = place?.materialIds
      ?.map((id) => materials.get(id))
      .filter(Boolean)
      .join(", ");
    return [names[asset.kind], reserved || place?.material]
      .filter(Boolean)
      .join(" · ");
  };
  const assets = new Map<Kind, Asset[]>();
  if (objects) {
    for (const asset of site.assets) {
      if (!match(asset.name + " " + labels(asset))) continue;
      const rows = assets.get(asset.kind) ?? [];
      rows.push(asset);
      assets.set(asset.kind, rows);
    }
  }
  // Old plants still contain dedicated freezers and cold rooms. New rooms
  // have configurable conditions, so only one room tile is needed in Blocks.
  const sections = groups
    .map(([group, kinds]) => ({
      group,
      kinds: kinds.filter((k) =>
        objects
          ? assets.has(k)
          : k !== "cold" && k !== "freezer" && match(names[k]),
      ),
    }))
    .filter((g) => g.kinds.length);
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
          type="button"
          className="sb-icon sb-panel-toggle"
          onClick={onClose}
          aria-expanded="true"
          aria-label="Close Blocks"
          title="Close Blocks"
        >
          <PanelLeftClose size={18} aria-hidden />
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
        {sections.map(({ group, kinds }) => (
          <div key={group} role="group" aria-label={group}>
            <h3>{group}</h3>
            {kinds.map((kind) => {
              const Icon = icons[kind];
              if (objects)
                return assets.get(kind)?.map((asset) => (
                  <button
                    key={asset.id}
                    onClick={() => onFind(asset)}
                    aria-pressed={active === asset.id}
                  >
                    <Icon size={17} />
                    <span>
                      {asset.name}
                      <small>{labels(asset)}</small>
                    </span>
                    <ArrowUpRight size={14} />
                  </button>
                ));
              return (
                <button
                  key={kind}
                  aria-pressed={tool === kind}
                  draggable
                  onDragStart={(e) => startBlockDrag(e, kind)}
                  onClick={() => onTool(kind)}
                >
                  <Icon size={17} />
                  <span>{names[kind]}</span>
                  <GripVertical size={15} />
                </button>
              );
            })}
          </div>
        ))}
        {!sections.length && (
          <p>{objects ? "No object found" : "No block found"}</p>
        )}
      </div>
      <footer>
        <MousePointer2 size={15} />
        {objects ? "Locate object on map" : "Drag or select, then tap the map"}
      </footer>
    </aside>
  );
}
