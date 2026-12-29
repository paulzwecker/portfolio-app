import {
  Skull,
  TreePine,
  Droplets,
  Flame,
  TestTubeDiagonal,
  ArrowDownToLine,
  ArrowUpFromLine,
  SquareKanban,
  type LucideIcon,
} from "lucide-react";
import { MapPanel } from "./map-panel";
import { hazardOptions } from "./storage-layout";
import {
  roleNames,
  temperatureColor,
  type storageFlags,
  type StorageMarker,
} from "./storage-map";
import "./storage-map-key.css";

type SymbolName =
  StorageMarker["roles"][number] | StorageMarker["permissions"][number];
const glyphs: Record<SymbolName, LucideIcon> = {
  inbound: ArrowDownToLine,
  outbound: ArrowUpFromLine,
  kanban: SquareKanban,
  Toxic: Skull,
  "Environmental hazard": TreePine,
  "Water hazardous": Droplets,
  "Highly flammable": Flame,
  Corrosive: TestTubeDiagonal,
};
const tones = {
  inbound: "#08695c",
  outbound: "#a33f19",
  kanban: "#6042a5",
};
function label(id: SymbolName) {
  return id === "inbound" || id === "outbound" || id === "kanban"
    ? roleNames[id]
    : id;
}
function tone(id: SymbolName) {
  return id === "inbound" || id === "outbound" || id === "kanban"
    ? tones[id]
    : "#343b47";
}

export function StorageFlags({
  flags,
  width,
  height,
  room,
}: {
  flags: NonNullable<ReturnType<typeof storageFlags>>;
  width: number;
  height: number;
  room: boolean;
}) {
  const { row, right, more, size } = flags;
  const inset = size === 13 ? 1 : 2;
  return (
    <g
      aria-hidden="true"
      pointerEvents="none"
      transform={
        "translate(" +
        (width - right) +
        " " +
        (room ? height - size - 3 : (height - size) / 2) +
        ")"
      }
    >
      {row.map((id, i) => {
        const Icon = glyphs[id];
        const count = more > 0 && row.length > 1 && i === row.length - 1;
        return (
          <g
            key={id}
            transform={"translate(" + i * (size + 2) + " 0)"}
            data-storage-marker={count ? "more" : id}
          >
            <rect
              width={size}
              height={size}
              rx={4}
              fill={count ? "#343b47" : tone(id)}
              stroke="#fff"
              strokeWidth={0.7}
            />
            {count ? (
              <text
                x={size / 2}
                y={size / 2 + 3.5}
                fill="white"
                textAnchor="middle"
                fontSize={10}
                fontWeight={650}
              >
                +{more + 1}
              </text>
            ) : (
              <Icon
                x={inset}
                y={inset}
                width={size - 2 * inset}
                height={size - 2 * inset}
                stroke="white"
                strokeWidth={2.2}
              />
            )}
          </g>
        );
      })}
    </g>
  );
}

function item(id: SymbolName) {
  const Icon = glyphs[id];
  return (
    <div key={id}>
      <Icon size={20} color="#fff" style={{ background: tone(id) }} />
      {label(id)}
    </div>
  );
}
export function StorageMapKey({ onClose }: { onClose: () => void }) {
  return (
    <MapPanel title="Map key" onClose={onClose}>
      <strong>Room and rack outlines</strong>
      <div className="sb-storage-scale">
        {[20, 4, -18, -30].map((t) => (
          <span key={t} style={{ borderColor: temperatureColor(t) }}>
            {t} °C
          </span>
        ))}
      </div>
      <p>
        Yellow starts at 15 °C. Blue gets darker as the setpoint falls. Racks
        inherit the room settings until you change them.
      </p>
      <strong>Rack and buffer use</strong>
      <div className="sb-storage-key">
        {(["inbound", "outbound", "kanban"] as const).map(item)}
      </div>
      <strong>Allowed material properties</strong>
      <div className="sb-storage-key">{hazardOptions.map(item)}</div>
      <p>
        Icons show permitted properties. Zoom in for details or select a rack to
        check individual levels and slots.
      </p>
    </MapPanel>
  );
}
