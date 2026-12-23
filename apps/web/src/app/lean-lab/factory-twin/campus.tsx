import type { CSSProperties } from "react";
import { MotionControl } from "./motion-control";
import s from "./campus.module.css";

// On the ground, one metre along X projects to (1, .5), one along Y
// to (-1, .5). Doors, pavement, pallet and forklift share this projection.
const floor = "matrix(1 .5 -1 .5 0 0)";
const front = "matrix(1 .5 0 1 0 0)";
const side = "matrix(1 -.5 0 1 0 0)";
const point = (x: number, y: number, z = 0) =>
  `translate(${x - y} ${(x + y) / 2 - z})`;

function Box({
  x,
  y,
  w,
  d,
  h,
  z = 0,
  paint = false,
}: {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  z?: number;
  paint?: boolean;
}) {
  return (
    <g transform={point(x, y, z)}>
      <rect
        transform={point(0, d) + " " + front}
        y={-h}
        width={w}
        height={h}
        fill={paint ? "#cc3c20" : "url(#ft-facade)"}
      />
      <rect
        transform={point(w, d) + " " + side}
        y={-h}
        width={d}
        height={h}
        fill={paint ? "#802818" : "url(#ft-side)"}
      />
      <rect
        transform={point(0, 0, h) + " " + floor}
        width={w}
        height={d}
        fill={paint ? "#ff835b" : "url(#ft-roof)"}
        stroke={paint ? "#ffa98c" : "#f2f5fa"}
        strokeWidth=".8"
      />
    </g>
  );
}

function Details() {
  return (
    <defs>
      <linearGradient id="ft-facade" x2="0" y2="1">
        <stop stopColor="#747d8b" />
        <stop offset="1" stopColor="#353c47" />
      </linearGradient>
      <linearGradient id="ft-side" x2="1" y2=".6">
        <stop stopColor="#343b46" />
        <stop offset="1" stopColor="#141923" />
      </linearGradient>
      <linearGradient id="ft-roof" x2="1" y2="1">
        <stop stopColor="#f4f6fa" />
        <stop offset=".45" stopColor="#b6bfca" />
        <stop offset="1" stopColor="#818a9a" />
      </linearGradient>
      <linearGradient id="ft-metal">
        <stop stopColor="#687280" />
        <stop offset=".17" stopColor="#d7dee6" />
        <stop offset=".3" stopColor="#a7afbb" />
        <stop offset=".46" stopColor="#626976" />
        <stop offset=".75" stopColor="#303741" />
        <stop offset="1" stopColor="#69717c" />
      </linearGradient>
      <linearGradient id="ft-road" x2=".8" y2="1">
        <stop stopColor="#626976" />
        <stop offset="1" stopColor="#252b36" />
      </linearGradient>
      <linearGradient id="ft-light" x2="0" y2="1">
        <stop stopColor="#fff4e3" />
        <stop offset=".36" stopColor="#ffba8d" />
        <stop offset="1" stopColor="#ff6542" />
      </linearGradient>
      <radialGradient id="ft-glow">
        <stop stopColor="#ff7448" stopOpacity=".76" />
        <stop offset="1" stopColor="#ff571f" stopOpacity="0" />
      </radialGradient>
      <pattern id="ft-ribs" width="6" height="4" patternUnits="userSpaceOnUse">
        <path d="M1 0V4" stroke="#131923" strokeOpacity=".36" />
        <path d="M2 0V4" stroke="#fafcff" strokeOpacity=".19" />
      </pattern>
      <pattern
        id="ft-lights"
        width="17"
        height="14"
        patternUnits="userSpaceOnUse"
      >
        <rect width="17" height="14" fill="#242a33" />
        <rect x="1" y="1" width="14" height="11" fill="url(#ft-light)" />
        <path d="M8 1v11" stroke="#613932" />
      </pattern>
      <pattern
        id="ft-grid"
        width="80"
        height="40"
        patternUnits="userSpaceOnUse"
      >
        <path
          d="M0 0 80 40M0 40 80 0"
          fill="none"
          stroke="#b1bbc9"
          strokeOpacity=".17"
          strokeWidth=".8"
        />
        <circle cx="40" cy="20" r="1.5" fill="#e0e6f4" opacity=".3" />
      </pattern>
      <pattern
        id="ft-cross"
        width="10"
        height="12"
        patternUnits="userSpaceOnUse"
      >
        <path
          d="M-1 0 11 12M-11 0 1 12M9 0 21 12"
          stroke="#ff805f"
          strokeWidth="4"
        />
      </pattern>
      <g id="ft-tank">
        <ellipse cx="9" cy="2" rx="33" ry="15" opacity=".36" />
        <path d="M-25 -88H25V0C25 17 -25 17 -25 0Z" fill="url(#ft-metal)" />
        {[-80, -55, -26, -6].map((y) => (
          <path
            key={y}
            transform={`translate(0 ${y})`}
            d="M-25 0C-25 17 25 17 25 0"
            stroke={y === -80 ? "#ff6542" : "#d6dbe2"}
            strokeWidth={y === -80 ? 6 : 1}
            fill="none"
          />
        ))}
        <ellipse
          cy="-88"
          rx="25"
          ry="12.5"
          fill="url(#ft-roof)"
          stroke="#fff"
        />
        <path
          d="M-20 -87 C-20 -101 20 -101 20 -87 C20 -75 -20 -75 -20 -87Z"
          fill="#929baa"
        />
        <ellipse cy="-89" rx="8" ry="4" fill="url(#ft-metal)" />
        <path d="M-21 -81V5M-15 -78V8" stroke="#4c5360" strokeWidth="2" />
        <path
          d="M-18 -79V7"
          stroke="#e5e8ec"
          strokeWidth="6"
          strokeDasharray="1 5"
        />
      </g>
      <g id="ft-fan">
        <Box x={0} y={0} w={26} d={28} h={10} />
        <ellipse
          cx="-1"
          cy="3"
          rx="13"
          ry="6.5"
          stroke="#f8fafc"
          fill="#353c47"
        />
        <ellipse cx="-1" cy="3" rx="9" ry="4.5" stroke="#8892a0" fill="none" />
        <path d="M-11 1 9 5M-11 5 9 1M-1 -3V9" stroke="#aab4c1" />
      </g>
      <g id="ft-pallet">
        <Box x={0} y={0} w={22} d={18} h={4} />
        <Box x={1} y={1} z={4} w={20} d={16} h={16} paint />
        <path
          d="M-10 8v-16L6 -16M-2 12v-16L14 -12"
          stroke="#ffd0b6"
          strokeWidth="2"
          fill="none"
        />
      </g>
      <g id="ft-wheel">
        <circle r="9" fill="#101620" stroke="#02040a" strokeWidth="2" />
        <circle r="5" fill="#9ea7b3" />
        <circle r="2.6" fill="#353c47" />
        <path d="M0 -7v2" stroke="#fff" strokeWidth="1.5" />
      </g>
      <g id="ft-lamp">
        <path
          d="M0 0V-45l8 -4"
          stroke="#aab1be"
          strokeWidth="2.6"
          fill="none"
        />
        <path
          d="M6 -50l10 5"
          stroke="#fff"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="11" cy="-47" r="17" fill="url(#ft-glow)" />
      </g>
      <pattern
        id="ft-panels"
        width="17"
        height="10"
        patternUnits="userSpaceOnUse"
      >
        <rect width="17" height="10" fill="#334553" stroke="#8995a8" />
      </pattern>
      <g id="ft-drum">
        <path d="M-5 -14H5V0Q0 5 -5 0Z" fill="url(#ft-metal)" />
        <ellipse rx="5" ry="2.5" cy="-14" fill="#ff845e" />
        <path
          d="M-5 -11Q0 -7 5 -11"
          stroke="#ff6542"
          strokeWidth="2"
          fill="none"
        />
      </g>
    </defs>
  );
}

type Hall = {
  number: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  height: number;
};

// Each outbound bay faces the next building along one axis of the floor.
// Draw a vehicle before its destination so it passes behind the receiving wall.
type Transfer = {
  axis: "x" | "y";
  lane: number;
  phase: number;
  load: "resin" | "film" | "tape";
};

const resin = {
  number: "01",
  x: 48,
  y: 24,
  width: 211,
  depth: 120,
  height: 105,
};
const film = {
  number: "02",
  x: 45,
  y: 301,
  width: 171,
  depth: 205,
  height: 93,
};
const tape = {
  number: "03",
  x: 400,
  y: 149,
  width: 170,
  depth: 233,
  height: 95,
};
const dispatch = {
  number: "04",
  x: 330,
  y: 522,
  width: 182,
  depth: 70,
  height: 74,
};

function Facade({
  width,
  height,
  number,
  door,
}: {
  width: number;
  height: number;
  number?: string;
  door?: number;
}) {
  const start = number ? 70 : 6;
  const end = door ? door - 43 : width - 5;
  return (
    <g transform={`translate(0 ${-height})`}>
      <rect width={width} height={height} fill="url(#ft-ribs)" />
      <rect y="4" width={width} height="6" fill="#ff6542" />
      <rect
        y={height - 9}
        width={width}
        height="9"
        fill="#1e2431"
        opacity=".8"
      />
      {number && (
        <>
          <rect x="5" y="14" width="60" height={height - 24} fill="#242b35" />
          <text
            x="35"
            y={height / 2 + 15}
            textAnchor="middle"
            fill="#fff"
            fontSize="39"
            fontWeight="750"
          >
            {number}
          </text>
        </>
      )}
      <rect
        x={start}
        y="14"
        width={width - start - 5}
        height="14"
        fill="url(#ft-lights)"
      />
      {number ? (
        Array.from({ length: Math.floor((width - start) / 38) }, (_, i) => (
          <g key={i} transform={`translate(${start + i * 38} ${height})`}>
            <rect
              y="-36"
              width="32"
              height="36"
              fill="#131820"
              stroke="#8c96a3"
            />
            <path
              d="M2 -30H30M2 -24H30M2 -18H30M2 -12H30M2 -6H30"
              stroke="#626976"
              strokeWidth="5"
            />
          </g>
        ))
      ) : (
        <rect
          x={start}
          y="42"
          width={end - start}
          height={height > 80 ? 28 : 14}
          fill="url(#ft-lights)"
        />
      )}
      {door && (
        <g transform={`translate(${door - 35} ${height - 57})`}>
          <rect
            width="70"
            height="57"
            fill="#090d13"
            stroke="#ff6542"
            strokeWidth="3"
          />
          <path d="M-5 2V24M75 2V24" stroke="#fff1d2" strokeWidth="3" />
          <g className={s.shutter}>
            <rect width="70" height="57" fill="url(#ft-facade)" />
            <path
              d="M0 8H70M0 16H70M0 24H70M0 32H70M0 40H70M0 48H70"
              stroke="#252c38"
            />
            <rect y="49" width="70" height="8" fill="url(#ft-cross)" />
          </g>
        </g>
      )}
    </g>
  );
}

function Roof({ hall: { number, width, depth } }: { hall: Hall }) {
  if (number === "01") {
    return (
      <>
        {[32, 63].map((x) => (
          <g key={x} transform={point(x, 25)}>
            <rect x="-9" y="-75" width="18" height="75" fill="url(#ft-metal)" />
            <path
              d="M-9 -69H9M-9 -49H9M-9 -29H9"
              stroke="#ff6542"
              strokeWidth="8"
            />
            <ellipse cy="-75" rx="9" ry="4.5" fill="#191f27" stroke="#adb4bc" />
          </g>
        ))}
        <path
          d="M13 69V55L119 108L79 128V142"
          stroke="#687485"
          strokeWidth="7"
          fill="none"
        />
        <path
          d="M13 68V54L119 107L79 127V141"
          stroke="#e0e7f2"
          strokeWidth="3"
          fill="none"
        />
        {[90, 120, 150, 180].map((x) => (
          <use key={x} href="#ft-fan" transform={point(x, 12)} />
        ))}
        {[15, 45, 75].map((x) => (
          <use key={x} href="#ft-fan" transform={point(x, 76)} />
        ))}
      </>
    );
  }
  if (number === "02") {
    return [9, 57, 105, 153].map((y) => (
      <g key={y} transform={point(8, y)}>
        <path
          d="M0 0 156 78 122 74 -34 -4Z"
          fill="url(#ft-roof)"
          stroke="#f1f5fa"
        />
        <path d="M156 78 122 74 122 95Z" fill="#454f60" />
        <g transform={point(0, 34, 21) + " " + front}>
          <rect width="156" height="21" fill="#2b3441" />
          <rect x="2" y="3" width="152" height="14" fill="url(#ft-lights)" />
        </g>
      </g>
    ));
  }
  return (
    <>
      <rect
        transform={floor}
        x="8"
        y="8"
        width={width - 85}
        height={depth - 16}
        fill="url(#ft-panels)"
        stroke="#fff"
        strokeWidth="2"
      />
      {Array.from({ length: Math.floor(depth / 35) }, (_, i) => (
        <g key={i} transform={point(width - 69, 5 + i * 35)}>
          <use href="#ft-fan" />
          <use href="#ft-fan" transform={point(32, 0)} />
        </g>
      ))}
    </>
  );
}

function Building({ hall, transfer }: { hall: Hall; transfer?: Transfer }) {
  const { x, y, width, depth, height, number } = hall;
  const exitsRight = transfer?.axis === "x";
  return (
    <g transform={point(x, y)}>
      <Box x={-4} y={-4} w={width + 8} d={depth + 8} h={3} />
      <Box x={0} y={0} w={width} d={depth} h={height} />
      <g transform={point(0, depth) + " " + front}>
        <Facade
          width={width}
          height={height}
          number={exitsRight || !transfer ? number : undefined}
          door={transfer?.axis === "y" ? transfer.lane - x : undefined}
        />
      </g>
      <g transform={point(width, depth) + " " + side}>
        <Facade
          width={depth}
          height={height}
          number={transfer?.axis === "y" ? number : undefined}
          door={exitsRight ? y + depth - transfer.lane : undefined}
        />
      </g>
      <g transform={point(0, 0, height)}>
        <Roof hall={hall} />
      </g>
    </g>
  );
}

function Load({ kind }: { kind: Transfer["load"] }) {
  if (kind === "film")
    return <use href="#ft-pallet" transform={point(24, -19, 7)} />;
  return (
    <>
      <Box x={24} y={-19} w={22} d={18} z={7} h={4} />
      {kind === "resin" ? (
        <>
          <use href="#ft-drum" transform={point(29, -10, 11)} />
          <use href="#ft-drum" transform={point(40, -10, 11)} />
        </>
      ) : (
        <g transform={point(35, -10, 11)}>
          <path d="M-11 -12H11V0Q0 10 -11 0Z" fill="url(#ft-metal)" />
          <ellipse cy="-12" rx="11" ry="5.5" fill="#e9eef2" />
          <ellipse cy="-12" rx="4" ry="2" fill="#353c47" />
        </g>
      )}
    </>
  );
}

function Wheel({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <use className={s.spoke} href="#ft-wheel" />
    </g>
  );
}

function Forklift({ load }: { load: Transfer["load"] }) {
  return (
    <g className={s.drive}>
      <g transform="scale(1.05)">
        <ellipse
          cx="2"
          cy="0"
          rx="41"
          ry="14"
          transform="rotate(23)"
          fill="#080b13"
          opacity=".55"
        />
        <path d="M20 5 79 15 41 41 12 13Z" fill="url(#ft-glow)" />
        <g transform={side}>
          <Wheel x={7} y={-6} />
        </g>
        <g transform="translate(-10 5)">
          <Box x={-23} y={-20} z={17} w={14} d={20} h={10} paint />
          <g transform={front}>
            <path
              d="M-23 -7V-27H-9V-15H15V-9H21V-3H-22Z"
              fill="#ff6542"
              stroke="#222934"
              strokeWidth="1.3"
            />
            <path d="M-19 -22h7M-19 -19h7" stroke="#4a2d24" strokeWidth="1.8" />
            <path
              d="M-12 -26l4 -19H11l4 32"
              stroke="#10151d"
              fill="#222734"
              strokeWidth="3"
            />
            <path
              d="M-2 -16v-11l7 3 6 -2"
              stroke="#f1f3f5"
              strokeWidth="5"
              fill="none"
            />
            <circle cy="-32" cx="0" r="4.4" fill="#ffdfc5" />
            <path d="M-5 -33q1 -9 10 -3l2 3Z" fill="#ff6542" />
            <Wheel x={-14} y={-5} />
            <Wheel x={13} y={-5} />
            <path d="M21 -4V-51" stroke="#0a111a" strokeWidth="5" />
            <path d="M21 -4V-51" stroke="#bec5cb" strokeWidth="1" />
            <path d="M21 -6h27" stroke="#20252c" strokeWidth="3" />
          </g>
          <path d="M35 -14v-37M41 -6v-45" stroke="#141922" strokeWidth="3" />
          <Box x={-12} y={-20} w={25} d={20} h={4} z={43} paint />
          <circle cx="6" cy="-56" r="3" fill="#ffb074" />
          <circle
            cx="6"
            cy="-56"
            r="13"
            className={s.flash}
            fill="url(#ft-glow)"
          />
          <path
            d="M21 -40 41 -50M21 2 41 -8"
            stroke="#202531"
            strokeWidth="3"
          />
          <g className={s.cargo}>
            <Load kind={load} />
          </g>
        </g>
      </g>
    </g>
  );
}

function Shuttle({
  from,
  to,
  transfer,
}: {
  from: Hall;
  to: Hall;
  transfer: Transfer;
}) {
  const { axis, lane, phase, load } = transfer;
  const alongX = axis === "x";
  const x = alongX ? from.x + from.width : lane;
  const y = alongX ? lane : from.y + from.depth;
  const distance = alongX ? to.x - x : to.y - y;
  // The same local drawing serves both directions. Mirror the whole lane so
  // the gate, cargo, truck and its clipping edge stay on one projected axis.
  const clipId = `ft-exit-${from.number}`;
  return (
    <g
      style={
        {
          "--phase": `-${phase}s`,
          "--travel": `${distance + 4}px`,
          "--drop": `${(distance + 4) / 2}px`,
        } as CSSProperties
      }
    >
      <g transform={point(x, y) + (alongX ? "" : " scale(-1 1)")}>
        <g transform={floor}>
          <rect
            x="0"
            y="-27"
            width={distance}
            height="54"
            fill="#212732"
            stroke="#ff6542"
            strokeWidth="2"
          />
          <path
            d={`M0 0h${distance}`}
            stroke="#ffb38d"
            strokeDasharray="6 6"
            strokeWidth="2"
            className={s.flow}
          />
          {[0.2, 0.5, 0.8].map((t) => (
            <path
              key={t}
              transform={`translate(${t * distance} 0)`}
              d="M-6 -10 4 0 -6 10"
              fill="none"
              stroke="#ff6542"
              strokeWidth="3"
            />
          ))}
        </g>
      </g>
      <Building hall={from} transfer={transfer} />
      <g transform={point(x, y) + (alongX ? "" : " scale(-1 1)")}>
        <clipPath id={clipId}>
          <path d="M-35 200V-39.5L35 -74.5V-110H300V200Z" />
        </clipPath>
        <g clipPath={`url(#${clipId})`}>
          <Forklift load={load} />
        </g>
      </g>
    </g>
  );
}

export function Campus() {
  return (
    <figure className={s.campus}>
      <MotionControl />
      <svg
        viewBox="0 0 1290 802"
        role="img"
        aria-label="Three forklifts carry resin, film and tape between four production halls and return empty."
      >
        <Details />
        <g transform="translate(645 150)">
          <rect
            x="-800"
            y="-220"
            width="1600"
            height="970"
            fill="url(#ft-grid)"
            className={s.grid}
          />
          <g transform={floor}>
            <rect
              x="16"
              y="16"
              width="600"
              height="600"
              fill="#0b0e13"
              stroke="#353c47"
              strokeWidth="4"
            />
            <rect
              x="9"
              y="9"
              width="600"
              height="600"
              fill="#151a20"
              stroke="#ff6542"
              strokeWidth="3"
            />
            <rect
              width="600"
              height="600"
              fill="url(#ft-road)"
              stroke="#a5adbb"
              strokeWidth="2"
            />
            <rect width="600" height="600" fill="url(#ft-ribs)" opacity=".15" />
            <path
              d="M300 4V596M5 210H590M5 346H590M5 551H315M548 350V596M300 464H548"
              fill="none"
              stroke="#171e28"
              strokeWidth="54"
            />
            <path
              d="M300 5V180M300 240V310M300 395V440M300 490V594M5 210H270M330 210H390M5 551H265M548 500V594M330 464H451"
              stroke="#b8bfc7"
              strokeWidth="1.5"
              strokeDasharray="10 8"
            />
            {[285, 401, 505].map((y) => (
              <path
                key={y}
                d={`M275 ${y}h50`}
                stroke="#f5f7fb"
                strokeWidth="12"
                strokeDasharray="4 4"
                opacity=".6"
              />
            ))}
          </g>
          <Shuttle
            from={resin}
            to={film}
            transfer={{ axis: "y", lane: 197, phase: 1.91, load: "resin" }}
          />
          {[
            [389, 56],
            [450, 56],
            [389, 123],
            [450, 123],
          ].map(([x, y]) => (
            <use
              key={x + "-" + y}
              href="#ft-tank"
              transform={point(x, y) + " scale(1.28)"}
            />
          ))}
          <use href="#ft-lamp" transform={point(260, 179)} />
          <Shuttle
            from={film}
            to={tape}
            transfer={{ axis: "x", lane: 347, phase: 3.04, load: "film" }}
          />
          <Shuttle
            from={tape}
            to={dispatch}
            transfer={{ axis: "y", lane: 492, phase: 10.72, load: "tape" }}
          />
          {[
            [240, 415],
            [377, 408],
            [580, 424],
            [47, 523],
            [258, 513],
          ].map(([x, y]) => (
            <use key={x + "-" + y} href="#ft-lamp" transform={point(x, y)} />
          ))}
          {[
            [50, 156],
            [75, 156],
            [100, 156],
            [140, 574],
            [165, 574],
            [190, 574],
            [340, 399],
            [365, 399],
            [44, 574],
            [69, 574],
          ].map(([x, y]) => (
            <use key={x + "-" + y} href="#ft-pallet" transform={point(x, y)} />
          ))}
          <Building hall={dispatch} />
        </g>
      </svg>
    </figure>
  );
}
