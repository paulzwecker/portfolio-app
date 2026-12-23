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
        <path d="M0 -7v2" stroke="#fff" strokeWidth="1.5" className={s.spoke} />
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
      <clipPath id="ft-exit">
        {/* The near jamb hides the truck until it crosses the open door. */}
        <path d="M-78 124 -31 101 -31 40H440V460H-78Z" />
      </clipPath>
    </defs>
  );
}

function Warehouse() {
  return (
    <>
      <Box x={18} y={68} w={126} d={206} h={84} />
      <g transform={point(18, 274) + " " + front}>
        <rect y="-84" width="126" height="84" fill="url(#ft-ribs)" />
        <rect y="-69" width="126" height="6" fill="#ff6542" />
        <rect y="-49" width="126" height="14" fill="url(#ft-lights)" />
        {[12, 51, 90].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path
              d="M0 0V-26H24V0"
              fill="#131820"
              stroke="#a2aab8"
              strokeWidth="2"
            />
            <path
              d="M2 -17H22M2 -13H22M2 -9H22M2 -5H22"
              stroke="#626976"
              strokeWidth="3"
            />
          </g>
        ))}
      </g>
      <g transform={point(144, 274) + " " + side}>
        <rect y="-84" width="206" height="84" fill="url(#ft-ribs)" />
        <rect y="-69" width="206" height="6" fill="#cf4328" />
        <rect x="7" y="-50" width="29" height="28" fill="url(#ft-lights)" />
        <rect x="108" y="-50" width="91" height="28" fill="url(#ft-lights)" />
        <path
          d="M44 0V-59H100V0"
          fill="#090b10"
          stroke="#ff744f"
          strokeWidth="3"
        />
        <g className={s.shutter}>
          <rect x="46" y="-57" width="52" height="57" fill="url(#ft-facade)" />
          <path
            d="M46 -8h52M46 -16h52M46 -24h52M46 -32h52M46 -40h52M46 -48h52"
            stroke="#262e39"
          />
          <path d="M46 -2h52" stroke="#ff6542" strokeWidth="3" />
        </g>
        <path d="M48 -57V-2M96 -57V-2" stroke="#ffe0bd" strokeWidth="2" />
        <text
          x="71"
          y="-71"
          textAnchor="middle"
          fill="white"
          fontSize="12"
          fontWeight="800"
        >
          01
        </text>
      </g>
      {[18, 60, 102].map((x) => (
        <g key={x} transform={point(x, 274, 84)}>
          <path d="M0 0 42 21 42 -6Z" fill="#59616e" stroke="#cad1da" />
          <path
            d="M0 0 42 -6 248 -109 206 -103Z"
            fill="url(#ft-roof)"
            stroke="#e6edf2"
          />
          <g transform={point(42, 0) + " " + side}>
            <rect y="-27" width="206" height="27" fill="#353c47" />
            <rect
              x="3"
              y="-23"
              width="200"
              height="19"
              fill="url(#ft-lights)"
            />
          </g>
        </g>
      ))}
    </>
  );
}

function FilmHall() {
  return (
    <>
      <Box x={356} y={85} w={90} d={149} h={72} />
      <g transform={point(356, 234) + " " + front}>
        <rect y="-72" width="90" height="72" fill="url(#ft-ribs)" />
        <rect y="-65" width="90" height="6" fill="#ff6542" />
        <rect y="-52" width="90" height="14" fill="url(#ft-lights)" />
        <path
          d="M13 0V-29H45V0"
          stroke="#c6ced8"
          strokeWidth="2"
          fill="#242a33"
        />
        <rect x="16" y="-27" width="26" height="24" fill="url(#ft-ribs)" />
        <text x="54" y="-14" fontSize="19" fontWeight="750" fill="white">
          02
        </text>
      </g>
      <g transform={point(446, 234) + " " + side}>
        <rect y="-72" width="149" height="72" fill="url(#ft-ribs)" />
        <rect y="-65" width="149" height="6" fill="#be3f26" />
        <rect x="6" y="-52" width="137" height="14" fill="url(#ft-lights)" />
        <rect x="6" y="-29" width="137" height="14" fill="url(#ft-lights)" />
      </g>
      <g transform={point(356, 85, 72)}>
        <rect
          transform={floor}
          x="5"
          y="6"
          width="80"
          height="136"
          fill="url(#ft-ribs)"
          stroke="#fff"
        />
        {[14, 54, 94].map((y) => (
          <use key={y} href="#ft-fan" transform={point(12, y)} />
        ))}
        <rect
          transform={floor}
          x="52"
          y="16"
          width="24"
          height="110"
          fill="#303946"
          stroke="#fafbfe"
        />
        {[34, 52, 70, 88, 106].map((y) => (
          <path key={y} d={`M52 ${y}h24`} transform={floor} stroke="#b8c5d6" />
        ))}
      </g>
    </>
  );
}

function Forklift() {
  return (
    <g transform={point(0, 202)}>
      <g className={s.drive}>
        <g transform="scale(1.1)">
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
            <use href="#ft-wheel" x="7" y="-6" />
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
              <path
                d="M-19 -22h7M-19 -19h7"
                stroke="#4a2d24"
                strokeWidth="1.8"
              />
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
              <use href="#ft-wheel" x="-14" y="-5" />
              <use href="#ft-wheel" x="13" y="-5" />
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
              <use href="#ft-pallet" transform={point(24, -19, 7)} />
            </g>
          </g>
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
        viewBox="0 0 840 566"
        role="img"
        aria-label="A forklift carries a pallet from the warehouse to the film hall and returns empty."
      >
        <Details />
        <g transform="translate(355 122)">
          <rect
            x="-510"
            y="-170"
            width="1120"
            height="800"
            fill="url(#ft-grid)"
            className={s.grid}
          />
          <g transform={floor}>
            <rect
              y="17"
              x="17"
              width="460"
              height="330"
              fill="#0b0e13"
              stroke="#353c47"
              strokeWidth="3"
            />
            <rect
              y="10"
              x="10"
              width="460"
              height="330"
              fill="#151a20"
              stroke="#ff6542"
              strokeWidth="2.5"
            />
            <rect
              width="460"
              height="330"
              fill="url(#ft-road)"
              stroke="#a5adbb"
              strokeWidth="2"
            />
            <rect width="460" height="330" fill="url(#ft-ribs)" opacity=".15" />
            <path
              d="M4 297H452M179 11V294M315 11V294"
              fill="none"
              stroke="#171e28"
              strokeWidth="32"
            />
            <path
              d="M4 297H452M179 11V294M315 11V294"
              fill="none"
              stroke="#b8bfc7"
              strokeDasharray="11 9"
              strokeWidth="1.4"
            />
            <path d="M144 202H356" stroke="#151b23" strokeWidth="66" />
            <path
              d="M144 170H356M144 234H356"
              stroke="#909aa9"
              strokeWidth="1.6"
            />
            <rect
              x="144"
              y="176"
              width="23"
              height="52"
              fill="url(#ft-cross)"
              opacity=".55"
            />
            <rect
              x="328"
              y="176"
              width="26"
              height="52"
              fill="url(#ft-cross)"
              opacity=".55"
            />
            <path
              d="M146 202H358"
              stroke="#ff6542"
              strokeOpacity=".4"
              strokeWidth="6"
            />
            <path
              d="M146 202H358"
              stroke="#ffb38d"
              strokeDasharray="6 6"
              strokeWidth="2"
              className={s.flow}
            />
            <rect
              x="195"
              y="28"
              width="101"
              height="115"
              rx="4"
              fill="#252c36"
              stroke="#aaaeb4"
            />
          </g>
          <Box x={20} y={15} w={129} d={41} h={32} />
          {[32, 58].map((x) => (
            <g key={x} transform={point(x, 36, 32)}>
              <rect
                x="-8"
                y="-82"
                width="16"
                height="85"
                fill="url(#ft-metal)"
              />
              <path d="M-8 -72H8M-8 -52H8" stroke="#ff6542" strokeWidth="8" />
              <ellipse cy="-82" rx="8" ry="4" fill="#191f27" stroke="#adb4bc" />
            </g>
          ))}
          <Warehouse />
          <path
            d="M118 36 208 81V133L277 99V146L287 151V184"
            fill="none"
            stroke="#212733"
            strokeWidth="8"
          />
          <path
            d="M118 34 208 79V131L277 97V144L287 149V184"
            fill="none"
            stroke="#abb4c1"
            strokeWidth="4"
          />
          {[
            [222, 54],
            [263, 54],
            [222, 98],
            [263, 98],
          ].map(([x, y]) => (
            <use key={x + "-" + y} href="#ft-tank" transform={point(x, y)} />
          ))}
          <use href="#ft-lamp" transform={point(160, 150)} />
          <use href="#ft-lamp" transform={point(330, 151)} />
          <g clipPath="url(#ft-exit)">
            <Forklift />
          </g>
          <FilmHall />
          {[195, 222, 249].map((x) => (
            <use key={x} href="#ft-pallet" transform={point(x, 265)} />
          ))}
          <use href="#ft-lamp" transform={point(139, 318)} />
          <use href="#ft-lamp" transform={point(375, 318)} />
          <Box x={390} y={259} w={43} d={21} h={15} paint />
          <g className={s.signals}>
            {[
              [163, 85],
              [271, 130],
              [405, 116],
            ].map(([x, y]) => (
              <g key={x} transform={point(x, y, 120)}>
                <path d="M0 0v-31" stroke="#ff9977" strokeDasharray="2 2" />
                <circle
                  cy="-34"
                  r="12"
                  fill="none"
                  stroke="#ff9271"
                  className={s.ping}
                />
                <circle
                  cy="-34"
                  r="5"
                  fill="#ff6542"
                  stroke="white"
                  strokeWidth="2"
                />
              </g>
            ))}
          </g>
        </g>
      </svg>
    </figure>
  );
}
