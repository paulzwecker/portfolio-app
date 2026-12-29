import { gateLocation, horizontalWall } from "./room-gate-geometry";
import { isRoom, layoutFor } from "./storage-layout";
import {
  storageFlags,
  temperatureColor,
  type StorageMarker,
} from "./storage-map";
import { StorageFlags, GateOpening } from "./storage-map-key";
import { useAssetMark } from "./assistant-preview";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Warehouse,
  BrickWall,
  Waypoints,
  Refrigerator,
  FlaskConical,
  Boxes,
  Layers3,
  RollerCoaster,
  Scissors,
  Spool,
  ThermometerSnowflake,
  Grid2x2,
  SquareKanban,
  PackageOpen,
  Blend,
  DoorOpen,
  type LucideIcon,
} from "lucide-react";
import {
  type Asset,
  type Kind,
  type RoomGate,
  isMachine,
  names,
} from "./model";
import { type Camera, type Size, portLocation, project } from "./geometry";

export const icons: Record<Kind, LucideIcon> = {
  hall: Warehouse,
  wall: BrickWall,
  road: Waypoints,
  mixer: Blend,
  film: RollerCoaster,
  tape: Layers3,
  slitter: Scissors,
  rewinder: Spool,
  freezer: ThermometerSnowflake,
  room: DoorOpen,
  cold: Refrigerator,
  lab: FlaskConical,
  buffer: PackageOpen,
  rack: Grid2x2,
  inbound: ArrowDownToLine,
  outbound: ArrowUpFromLine,
  kanban: SquareKanban,
};

function Drawing({ kind }: { kind: Kind }) {
  if (kind === "mixer")
    return (
      <svg viewBox="0 0 64 48" width="100%" height="100%">
        <g stroke="currentColor" strokeWidth="2" fill="#b7c1cc">
          <rect x="7" y="12" width="50" height="24" rx="4" />
          <circle cx="32" cy="24" r="21" />
          <circle cx="32" cy="24" r="16.5" fill="#f7f8fb" />
          <path
            d="M32 24Q22 21 24 13Q34 14 32 24Q40 15 44 24Q40 32 32 24Q33 35 23 34Q22 26 32 24Z"
            fill="currentColor"
          />
          <circle cx="32" cy="24" r="4" fill="var(--orange)" />
        </g>
      </svg>
    );
  if (kind === "rewinder")
    return (
      <svg viewBox="0 0 68 38" width="100%" height="100%">
        <g stroke="currentColor" strokeWidth="2" fill="#c7cfd9">
          <path d="M17 7H51A12 12 0 0 1 51 31H17A12 12 0 0 1 17 7Z" />
          {[17, 51].map((x) => (
            <g key={x}>
              <circle cx={x} cy="19" r="11.5" fill="white" />
              <circle cx={x} cy="19" r="5.5" />
            </g>
          ))}
          <path d="M23 29L45 9" strokeWidth="3" stroke="var(--orange)" />
        </g>
      </svg>
    );
  const end = kind === "tape" ? 142 : kind === "film" ? 100 : 80;
  return (
    <svg viewBox={"0 0 " + end + " 44"} width="100%" height="100%">
      <g
        fill="#d4dbe3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      >
        <rect x="4" y="6" width={end - 8} height="32" rx="4" />
        <rect x="4" y="13" width={end - 8} height="18" fill="#fbfaf8" />
        {[
          5,
          end - 13,
          ...(kind === "film"
            ? [32, 60]
            : kind === "tape"
              ? [30, 50, 82, 102]
              : []),
        ].map((x, i) => (
          <g key={x}>
            <rect
              x={x}
              y="3"
              width="8"
              height="38"
              rx="2"
              fill={i === 2 ? "#ff876a" : "#98abc3"}
            />
            <path d={"M" + (x + 2.6) + " 6v32"} stroke="white" opacity=".8" />
          </g>
        ))}
        {kind === "slitter" && (
          <>
            {[19, 25, 31, 37, 43, 49, 55].map((x) => (
              <path
                key={x}
                d={"M" + x + " 9l4 26"}
                stroke={x === 37 ? "#f65a32" : "currentColor"}
                strokeWidth="2.8"
              />
            ))}
          </>
        )}
        {kind === "tape" && <path d="M58 14h24v16H58z" fill="#98a6ba" />}
      </g>
    </svg>
  );
}
function marker(a: Asset, selected: boolean) {
  if (selected) return ["#ffdfd4", "#923019", "var(--orange)"];
  if (a.kind === "inbound") return ["#cff3e9", "#09544d", "#479585"];
  if (a.kind === "outbound") return ["#ffdfc8", "#923805", "#d27a49"];
  if (isMachine(a)) return ["#e2e8ef", "var(--silver)", "#8392a5"];
  if (["cold", "freezer"].includes(a.kind))
    return ["#e1f1fa", "#12506d", "#83b2c5"];
  if (a.kind === "lab") return ["#eeebfe", "#514379", "#9991cb"];
  return ["#eeeae7", "#5e5045", "#bba99f"];
}
type SymbolProps = {
  a: Asset;
  c: Camera;
  view: Size;
  active: boolean;
  ports: boolean;
  storage?: StorageMarker;
  underlay?: boolean;
  compact: boolean;
  overviewKind?: Kind;
  onChoose: () => void;
};
export function AssetSymbol({
  a,
  c,
  view,
  active,
  ports,
  storage,
  underlay,
  compact,
  overviewKind,
  onChoose,
}: SymbolProps) {
  const mark = useAssetMark(a.id);
  const { x, y } = project(a, c, view),
    w = a.width * c.scale,
    h = a.height * c.scale;
  const machine = isMachine(a),
    road = a.kind === "road",
    hall = a.kind === "hall",
    wall = a.kind === "wall";
  const [bg, ink, outline] = marker(a, active);
  const Icon = icons[overviewKind ?? a.kind] ?? Boxes;
  const nestedRoom = isRoom(a) && a.storage?.floorSlots !== undefined;
  const rack = a.kind === "rack" && !!a.storage;
  const flags = storageFlags(storage, w, h, active || ports);
  const contentWidth = w - (flags?.right ?? 0);
  const show = contentWidth > 29 && h > 36;
  const slots = a.place && !storage ? a.place.occupied + "/" + a.capacity : "";
  const bayCount = rack ? layoutFor(a).bays : 0;
  const temperature = storage?.temperature;
  const roomName =
    temperature === undefined ? a.name : a.name + " · " + temperature + " °C";
  const roomLabel = roomName + " · " + a.capacity + " slots";
  const radius = nestedRoom
    ? 4
    : rack
      ? Math.min(3, h / 5)
      : Math.min(6, w / 8, h / 8);
  const edgeWidth = Math.min(w, h) < 14 ? 1.4 : 2.5;
  const label =
    slots && h >= 20 && w > (a.name.length + slots.length + 2) * 7
      ? a.name + " · " + slots
      : rack && h >= 24 && contentWidth > roomName.length * 8 + 14
        ? roomName
        : show && machine && w > 112
          ? names[a.kind] + " " + a.name
          : a.name;
  const font = Math.min(
    13,
    Math.max(9, contentWidth / Math.max(3, label.length * 0.65)),
    Math.max(8, h * 0.55),
  );
  const compactName = a.name.split(" · ").at(-1) ?? a.name;
  const wrap =
    compactName.includes(" ") && compactName.length * 6 > w - 4 && h >= 30;
  const parts = wrap
    ? [
        compactName.slice(0, compactName.indexOf(" ")),
        compactName.slice(compactName.indexOf(" ") + 1),
      ]
    : [compactName];
  const titleSpace = Math.max(3, Math.floor((w - 2) / 5.65));
  const overviewIcon = h > (wrap ? 54 : 38);
  const badgeHeight = h < 70 ? 18 : 23;
  const title = names[a.kind] + " · " + a.name;
  const sw = active ? 2 : 1.15;
  const handle = active && w > 8 && h > 8;
  const visible = w >= 13 && h >= 11;
  const showName = visible && contentWidth > font * 0.52 * label.length;
  const margin = hall ? 1 : 3;
  return (
    <g
      transform={"translate(" + x + " " + y + ")"}
      data-asset={a.id}
      data-temperature={temperature}
      data-mark={mark?.tone}
      aria-label={title}
      aria-pressed={active}
      role="button"
      aria-describedby={compact ? "sb-building-hint" : undefined}
      tabIndex={
        x + w > 0 && y + h > 0 && x < view.width && y < view.height ? 0 : -1
      }
      className="sb-asset"
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onChoose();
        }
      }}
    >
      <title>
        {title +
          " · " +
          a.width +
          " × " +
          a.height +
          " m" +
          (storage
            ? " · " + storage.description
            : a.place
              ? " · " +
                (a.place.material || "Material unspecified") +
                " · " +
                slots +
                " occupied"
              : "")}
      </title>
      {storage && <desc>{storage.description}</desc>}
      {hall ? (
        <g>
          <rect
            width={w}
            height={h}
            fill="var(--paper)"
            fillOpacity={underlay ? 0.08 : 1}
            stroke={active ? "var(--orange)" : "var(--technical)"}
            strokeWidth={active ? 3 : 1.8}
          />
          <rect width={w} height={h} fill="url(#sb-floor)" />
          {w > 86 && h > 30 && (
            <>
              <rect
                x="3"
                y="3"
                width={w - 6}
                height={h - 6}
                stroke="var(--rule)"
                fill="none"
              />
              {Array.from(
                { length: Math.min(45, Math.floor(w / 64)) },
                (_, i) => (
                  <g key={i}>
                    <rect
                      x={28 + 64 * i}
                      y={0}
                      width="6"
                      height="5"
                      fill="#909aaa"
                    />
                    <rect
                      x={28 + 64 * i}
                      y={h - 5}
                      width="6"
                      height="5"
                      fill="#909aaa"
                    />
                  </g>
                ),
              )}
            </>
          )}
          {!compact && (
            <>
              <rect
                width={Math.min(w, Math.max(65, a.name.length * 7 + 27))}
                height={badgeHeight}
                y={-badgeHeight}
                fill={active ? "#ae3c1b" : "var(--silver)"}
                rx="3"
              />
              <text
                x="8"
                y={-badgeHeight / 2 + 3.5}
                fill="white"
                fontSize={badgeHeight > 19 ? 12 : 11}
                fontWeight="650"
              >
                {(a.name.length * 7 > w - 10 ? compactName : a.name).slice(
                  0,
                  Math.floor((w - 10) / 7),
                )}
              </text>
            </>
          )}
          {compact && w >= 34 && h > 18 && (
            <>
              <rect
                width={w}
                height={h}
                rx={3}
                fill={active ? "#ae3c1b" : "var(--silver)"}
              />
              {overviewIcon && (
                <Icon
                  x={w / 2 - 7}
                  y={h / 2 - (wrap ? 21 : 15)}
                  width={14}
                  height={14}
                  stroke="white"
                />
              )}
              {parts.map((part, index) => (
                <text
                  key={index}
                  x={w / 2}
                  y={
                    h / 2 +
                    (overviewIcon ? 11 : 4) +
                    (wrap ? (index ? 6 : -6) : 0)
                  }
                  fontSize={w > 90 ? 12 : 11}
                  fontWeight="650"
                  textAnchor="middle"
                  fill="#fff"
                >
                  {part.length > titleSpace
                    ? part.slice(0, titleSpace - 1) + "…"
                    : part}
                </text>
              ))}
            </>
          )}
        </g>
      ) : nestedRoom ? (
        <g>
          <rect
            width={w}
            height={h}
            rx={radius}
            fill={bg}
            fillOpacity={active ? 0.22 : 0.12}
            stroke={outline}
            strokeWidth={sw}
          />
          {contentWidth > 32 && h > 22 && (
            <text
              x={7}
              y={h - 7}
              fill="var(--ink)"
              fontWeight="650"
              fontSize={12}
            >
              {contentWidth > roomLabel.length * 7 + 14
                ? roomLabel
                : contentWidth > roomName.length * 7 + 14
                  ? roomName
                  : a.name.slice(0, Math.floor((contentWidth - 14) / 7))}
            </text>
          )}
        </g>
      ) : rack ? (
        <g>
          <rect
            width={w}
            height={h}
            fill={active ? bg : "#e6eef7"}
            stroke={active ? outline : "#738eb2"}
            strokeWidth={sw}
            rx={radius}
          />
          {w / bayCount >= 9 &&
            h > 9 &&
            Array.from({ length: Math.min(bayCount, 120) }, (_, i) => (
              <rect
                key={i}
                x={(i * w) / bayCount + 2}
                y={3}
                width={w / bayCount - 4}
                height={h - 6}
                fill="none"
                stroke={active ? ink : "#46607a"}
                strokeOpacity=".4"
                rx={1.5}
              />
            ))}
          {showName && (
            <text
              x={contentWidth / 2}
              y={h / 2 + font / 3}
              fontSize={font}
              fontWeight="700"
              fill={active ? ink : "#20354c"}
              textAnchor="middle"
              stroke={active ? bg : "#e6eef7"}
              strokeWidth={3}
              paintOrder="stroke"
            >
              {label}
            </text>
          )}
        </g>
      ) : road || wall ? (
        <g>
          <rect
            width={Math.max(w, 2)}
            height={Math.max(2, h)}
            fill={wall ? "var(--technical)" : "var(--rule)"}
            stroke={active ? outline : wall ? "var(--silver)" : "var(--line)"}
            strokeWidth={active ? 2 : 0.7}
          />
          <rect
            width={Math.max(w, 9)}
            height={Math.max(h, 9)}
            fill="transparent"
            x={Math.min(0, (w - 9) / 2)}
            y={Math.min(0, (h - 9) / 2)}
          />
          {road && Math.min(w, h) > 5 && (
            <path
              d={w >= h ? "M0 " + h / 2 + "h" + w : "M" + w / 2 + " 0v" + h}
              stroke="#fff"
              strokeWidth={Math.min(2, Math.min(w, h) / 4)}
              strokeDasharray="9 7"
            />
          )}
        </g>
      ) : (
        <g color={ink}>
          {show && (
            <rect
              width={w}
              height={h}
              y={2}
              fill="#17191e"
              opacity=".08"
              rx="5"
            />
          )}
          <rect
            width={w}
            height={h}
            fill={bg}
            stroke={outline}
            strokeWidth={sw}
            rx={radius}
          />
          {show && machine && (
            <svg x="3" y={3} width={w - 6} height={h - 22}>
              <Drawing kind={a.kind} />
            </svg>
          )}
          {show && !machine && (
            <Icon
              x={contentWidth / 2 - Math.min(contentWidth - 8, h - 24, 24) / 2}
              y={(h - 15) / 2 - Math.min(contentWidth - 8, h - 24, 24) / 2}
              width={Math.min(contentWidth - 8, h - 24, 24)}
              height={Math.min(contentWidth - 8, h - 24, 24)}
              strokeWidth={1.75}
            />
          )}
          {showName && (
            <text
              x={contentWidth / 2}
              y={show ? h - 6 : h / 2 + font / 3}
              fontSize={font}
              fontWeight="700"
              fill={ink}
              textAnchor="middle"
            >
              {label}
            </text>
          )}
        </g>
      )}
      {temperature !== undefined && (
        <g pointerEvents="none" fill="none">
          <rect
            width={w}
            height={h}
            rx={radius}
            stroke="var(--ink)"
            strokeOpacity={0.45}
            strokeWidth={edgeWidth + 1.5}
          />
          <rect
            data-storage-outline=""
            width={w}
            height={h}
            rx={radius}
            stroke={temperatureColor(temperature)}
            strokeWidth={edgeWidth}
          />
        </g>
      )}
      {flags && (
        <StorageFlags flags={flags} width={w} height={h} room={nestedRoom} />
      )}
      {(active || (ports && w > 29 && h > 23)) &&
        visible &&
        a.ports.map((p, i) => {
          const loc = project(portLocation(a, p), c, view);
          return (
            <g
              key={i}
              transform={"translate(" + (loc.x - x) + " " + (loc.y - y) + ")"}
            >
              <title>
                {p.name + " · " + (p.type === "in" ? "Delivery" : "Pickup")}
              </title>
              {p.type === "in" ? (
                <circle
                  r={active ? 5 : 3.6}
                  fill="var(--route)"
                  stroke="white"
                  strokeWidth="1.25"
                />
              ) : (
                <rect
                  x={active ? -5 : -3.6}
                  y={active ? -5 : -3.6}
                  width={active ? 10 : 7.2}
                  height={active ? 10 : 7.2}
                  rx="1"
                  fill="var(--orange)"
                  stroke="white"
                  strokeWidth="1.25"
                />
              )}
            </g>
          );
        })}
      {mark && (
        <rect
          width={w}
          height={h}
          rx={4}
          fill="none"
          stroke="var(--mark)"
          strokeWidth={3}
          strokeDasharray="6 2"
          pointerEvents="none"
        />
      )}
      {handle && (
        <g stroke="var(--orange)" fill="white">
          <rect
            x={-margin}
            y={-margin}
            width={w + 2 * margin}
            height={h + 2 * margin}
            fill="none"
            strokeDasharray="3 3"
            opacity=".85"
          />
          <rect
            data-resize="yes"
            x={w - 4}
            y={h - 4}
            width="10"
            height="10"
            rx="1.5"
            strokeWidth="2"
            style={{ cursor: "nwse-resize" }}
          />
          <rect
            data-resize="yes"
            x={w - 7}
            y={h - 7}
            width="17"
            height="17"
            fill="transparent"
            stroke="none"
            style={{ cursor: "nwse-resize" }}
          />
        </g>
      )}
    </g>
  );
}

// Draw after the racks so the opening remains visible on a full room.
export function GateSymbol({
  room,
  gate,
  c,
  view,
  active,
  choose,
}: {
  room: Asset;
  gate: RoomGate;
  c: Camera;
  view: Size;
  active: boolean;
  choose?: () => void;
}) {
  const { x, y } = project(gateLocation(room, gate), c, view);
  const half = Math.max(3, (gate.widthM * c.scale) / 2);
  const hit = Math.max(10, half);
  const label = room.name + " · " + gate.name + " · " + gate.widthM + " m";
  return (
    <g
      className="sb-gate-marker"
      data-active={active}
      transform={
        "translate(" +
        x +
        " " +
        y +
        ") rotate(" +
        (horizontalWall(gate.side) ? 0 : 90) +
        ")"
      }
      data-gate-room={choose && room.id}
      data-gate-id={choose && gate.id}
      role={choose ? "button" : undefined}
      aria-label={choose && label}
      tabIndex={
        choose
          ? x + hit > 0 &&
            y + hit > 0 &&
            x - hit < view.width &&
            y - hit < view.height
            ? 0
            : -1
          : undefined
      }
      pointerEvents={choose ? undefined : "none"}
      onKeyDown={(e) => {
        if (choose && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          choose();
        }
      }}
    >
      <title>{label}</title>
      <rect x={-hit} y={-11} width={2 * hit} height={22} fill="transparent" />
      <GateOpening half={half} />
      {active && (
        <circle
          r={4.5}
          fill="var(--orange)"
          stroke="var(--paper)"
          strokeWidth="1.5"
        />
      )}
    </g>
  );
}
