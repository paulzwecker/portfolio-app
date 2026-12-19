import type { Snapshot } from "./engine";

function Crate({
  x,
  y = 186,
  packed = false,
}: {
  x: number;
  y?: number;
  packed?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        x="0"
        y="0"
        width="38"
        height="29"
        rx="3"
        fill={packed ? "#e8ae63" : "#f5c984"}
        stroke="#74462c"
        strokeWidth="2"
      />
      <path d="M1 22h36v5H1z" fill="#b87944" opacity=".55" />
      <path d="M16 1h7v10l-4-2-3 2z" fill="#fff2c2" />
      {packed ? (
        <path d="M14 18l4 4 8-8" stroke="#25503f" strokeWidth="3" fill="none" />
      ) : (
        <path d="M5 17h8m-8 3h6" stroke="#92603e" strokeWidth="1.5" />
      )}
    </g>
  );
}

function Plant({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path
        d="M0 0Q-25-10-25-31Q-8-28 0 0M0 0Q-10-33 4-50Q15-23 0 0"
        fill="#358366"
      />
      <path d="M0 0Q5-27 24-32Q24-12 0 0" fill="#66af68" />
      <path d="M-15-6h30l-4 24h-22z" fill="#c56439" />
      <path d="M-17-7h34v6h-34z" fill="#f79555" />
    </g>
  );
}

export function Workshop({
  snapshot,
  running = false,
}: {
  snapshot?: Snapshot;
  running?: boolean;
}) {
  const active = (i: number) => running && (!snapshot || snapshot.active[i]);
  const light = (i: number) =>
    active(i) ? "#bef36e" : running ? "#ff985d" : "#a1c8b3";
  return (
    <svg viewBox="0 0 780 320" className="workshop" aria-hidden="true">
      <defs>
        <pattern
          id="brick"
          width="46"
          height="22"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 0H46M0 11H46M12 0v11M35 11v11"
            fill="none"
            stroke="#8eb6ad"
            opacity=".18"
          />
        </pattern>
        <pattern
          id="stripe"
          width="14"
          height="14"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(32)"
        >
          <rect width="14" height="14" fill="#ffb043" />
          <path d="M0 0h7v14H0z" fill="#203d39" />
        </pattern>
        <pattern
          id="roller"
          width="25"
          height="20"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="12" cy="10" r="7" fill="#99b7ac" />
          <circle cx="12" cy="10" r="3" fill="#3c635e" />
        </pattern>
        <linearGradient id="glass" x2="0" y2="1">
          <stop stopColor="#92d5ce" />
          <stop offset="1" stopColor="#e9f2d9" />
        </linearGradient>
        <linearGradient id="beam" x2="0" y2="1">
          <stop stopColor="#adffcb" stopOpacity=".85" />
          <stop offset="1" stopColor="#adffcb" stopOpacity=".15" />
        </linearGradient>
        <pattern
          id="tiles"
          width="85"
          height="28"
          patternUnits="userSpaceOnUse"
          patternTransform="skewX(-35)"
        >
          <path
            d="M0 28V0H85"
            fill="none"
            stroke="#72938b"
            strokeWidth="2"
            opacity=".26"
          />
        </pattern>
      </defs>
      <rect width="780" height="320" fill="#d2e3d6" />
      <rect width="780" height="238" fill="url(#brick)" />
      {[21, 271, 521].map((x) => (
        <g key={x} transform={`translate(${x} 39)`}>
          <rect
            width="236"
            height="102"
            rx="4"
            fill="url(#glass)"
            stroke="#759f95"
            strokeWidth="5"
          />
          <path
            d="M2 91h28V59l32 19V58l30 17V32h9v53h15V66l33 12V58l36 19V42h12v36h37v22H2Z"
            fill="#a5c9b8"
          />
          <path
            d="M2 97 71 3h29l-73 95zm107 0 72-94h12l-71 94z"
            fill="#ffffff38"
          />
          <path
            d="M59 0v102M118 0v102M177 0v102M0 51h236"
            fill="none"
            stroke="#759f95"
            strokeWidth="4"
          />
          <rect y="102" x="-4" width="244" height="7" rx="2" fill="#82a69a" />
        </g>
      ))}
      <path d="M0 13H780M0 22H780M0 235H780" stroke="#62887d" strokeWidth="5" />
      {[61, 266, 510, 724].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path d="M0 0v34" stroke="#294d47" strokeWidth="4" />
          <rect x="-7" y="31" width="14" height="12" rx="4" fill="#476e66" />
          <path d="M-7 37h14l16 16h-46z" fill="#254941" />
          <rect x="-22" y="52" width="44" height="4" rx="2" fill="#fff9bd" />
        </g>
      ))}
      <rect y="238" width="780" height="82" fill="#b4c9ba" />
      <rect y="238" width="780" height="82" fill="url(#tiles)" />
      <path
        d="M0 295H780"
        stroke="#fff1b1"
        strokeWidth="4"
        strokeDasharray="32 14"
      />
      <rect
        x="34"
        y="263"
        width="710"
        height="16"
        rx="8"
        fill="#739389"
        opacity=".55"
      />
      <Plant x={36} y={243} />
      <Plant x={752} y={247} />
      <g fill="#356a63" stroke="#214741" strokeWidth="3">
        <path d="M104 265V102h123v163h-24V131h-74v134z" />
        <path d="M556 265V118h127v147h-22V140h-83v125z" />
        <rect x="348" y="152" width="75" height="111" rx="10" />
      </g>
      <g transform="translate(0 215)">
        {[85, 254, 505, 686].map((x) => (
          <g key={x}>
            <rect x={x} y="14" width="13" height="39" fill="#395d56" />
            <rect x={x - 5} y="49" width="23" height="6" fill="#23423b" />
          </g>
        ))}
        <rect x="49" width="688" height="27" rx="13" fill="#23443f" />
        <rect x="55" y="4" width="676" height="19" rx="9" fill="#4a7268" />
        <rect x="55" y="4" width="676" height="19" rx="9" fill="url(#roller)" />
        <path
          d="M62 2H720"
          stroke="#e8f4dc"
          strokeWidth="3"
          strokeDasharray="12 9"
          className={running ? "belt" : ""}
        />
      </g>
      {[0, 1, 2].map((i) => (
        <g
          key={i}
          style={{ animationPlayState: active(i) ? "running" : "paused" }}
          className="load"
        >
          <Crate x={[61, 294, 535][i]} packed={i === 2} />
        </g>
      ))}
      <g className={active(0) ? "press" : ""}>
        <path d="M155 108h22v48h-22z" fill="#658880" />
        <rect
          x="130"
          y="145"
          width="72"
          height="19"
          rx="3"
          fill="url(#stripe)"
          stroke="#1b433c"
          strokeWidth="3"
        />
      </g>
      <rect x="89" y="81" width="151" height="50" rx="7" fill="#1c5853" />
      <rect
        x="89"
        y="76"
        width="151"
        height="47"
        rx="7"
        fill="#178d7d"
        stroke="#204840"
        strokeWidth="3"
      />
      <path d="M102 91h37m-37 8h37m-37 8h37" stroke="#0e625a" strokeWidth="4" />
      <rect x="180" y="86" width="48" height="27" rx="4" fill="#173c36" />
      <circle cx="192" cy="99" r="6" fill={light(0)} />
      <circle cx="212" cy="99" r="6" fill="#f29b55" />
      <rect
        x="99"
        y="159"
        width="33"
        height="42"
        rx="4"
        fill="#f7be59"
        stroke="#214741"
        strokeWidth="3"
      />
      <circle cx="115" cy="171" r="6" fill="#d25a36" />
      <path d="M107 187h16" stroke="#845632" strokeWidth="4" />
      <g className={active(1) ? "arm" : ""}>
        <path
          d="M383 159 330 94 412 60 459 124"
          stroke="#69432b"
          fill="none"
          strokeWidth="34"
          strokeLinejoin="round"
        />
        <path
          d="M383 159 330 94 412 60 459 124"
          stroke="#f4973d"
          fill="none"
          strokeWidth="28"
          strokeLinejoin="round"
        />
        <path
          d="M344 83 399 60M427 73l25 35"
          stroke="#ffcd75"
          strokeWidth="6"
        />
        <path
          d="M459 120v27m-12 20-6-9 10-13h16l10 13-6 9"
          stroke="#29443c"
          strokeWidth="8"
          fill="none"
          strokeLinecap="round"
        />
        {[
          [330, 94],
          [412, 60],
          [459, 124],
        ].map(([x, y]) => (
          <g key={x}>
            <circle cx={x} cy={y} r="17" fill="#344c42" />
            <circle cx={x} cy={y} r="11" fill="#ffbc5c" />
            <circle cx={x} cy={y} r="5" fill="#93623a" />
          </g>
        ))}
      </g>
      <rect
        x="342"
        y="155"
        width="87"
        height="25"
        rx="4"
        fill="#f1943d"
        stroke="#674427"
        strokeWidth="3"
      />
      <rect x="360" y="163" width="29" height="9" fill="url(#stripe)" />
      <circle cx="408" cy="168" r="6" fill={light(1)} />
      <rect
        x="546"
        y="93"
        width="148"
        height="48"
        rx="7"
        fill="#284c49"
        stroke="#223f3a"
        strokeWidth="3"
      />
      <rect x="558" y="102" width="71" height="30" rx="4" fill="#112d29" />
      <path
        d="M565 118h10l6-9 8 16 7-11 5 4h19"
        fill="none"
        stroke="#94e9bd"
        strokeWidth="3"
      />
      <circle cx="673" cy="117" r="7" fill={light(2)} />
      <circle cx="650" cy="117" r="6" fill="#6a908a" />
      <path d="M602 140h35l20 71h-74z" fill="url(#beam)" />
      <path
        d="M583 176h73"
        stroke="#fc5951"
        strokeWidth="4"
        className={active(2) ? "scan" : ""}
      />
      <g transform="translate(658 248)">
        <rect x="-5" y="28" width="86" height="8" fill="#886340" />
        <Crate x={0} y={0} packed />
        <Crate x={39} y={0} packed />
        <Crate x={19} y={-30} packed />
      </g>
      <g fill="#173b36" fontFamily="monospace" fontSize="16" fontWeight="bold">
        {[165, 387, 614].map((x, i) => (
          <g key={x}>
            <rect
              x={x - 22}
              y="249"
              width="44"
              height="24"
              rx="5"
              fill="#fff8d8"
            />
            <text x={x} y="266" textAnchor="middle">
              0{i + 1}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}
