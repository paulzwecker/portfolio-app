import type { State } from "./engine";

function Roller({
  x,
  y,
  r = 19,
  spin = true,
}: {
  x: number;
  y: number;
  r?: number;
  spin?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 20})`}>
      <circle r="21" fill="#122434" stroke="#051621" strokeWidth="3" />
      <circle r="17" fill="#668294" stroke="#b7cfd1" strokeWidth="3" />
      <g className={spin ? "ll-spin" : ""}>
        <path
          d="M0 -15A15 15 0 0 1 14 5L0 0ZM0 15A15 15 0 0 1 -14 -5L0 0Z"
          fill="#cfe2df"
        />
        <path d="M0 -14V14M-14 0H14" stroke="#264151" strokeWidth="3" />
      </g>
      <circle r="6" fill="#0b202e" stroke="#517686" strokeWidth="2" />
    </g>
  );
}
function Operator() {
  return (
    <g>
      <ellipse cx="22" cy="73" rx="26" ry="5" fill="#04111c" opacity=".6" />
      <path
        d="M11 46v22H6m24-22v22h6"
        fill="none"
        stroke="#081c2e"
        strokeWidth="11"
        strokeLinecap="round"
      />
      <path
        d="M6 48V33q11-12 25-2l5 22H6Z"
        fill="#ff6542"
        stroke="#281f25"
        strokeWidth="3"
      />
      <path d="M6 44h28" stroke="#fdf1ae" strokeWidth="5" />
      <g className="ll-nod">
        <rect x="8" y="6" width="31" height="27" rx="10" fill="#eea76f" />
        <path d="M8 16v9l6 5 3-13" fill="#593832" />
        <rect x="20" y="16" width="21" height="8" rx="4" fill="#132338" />
        <path
          d="M4 13Q5-4 22-4Q36-4 38 11h7v4H3Z"
          fill="#ffbe30"
          stroke="#57361d"
          strokeWidth="2"
        />
        <path d="M15-1v9m7-11v11" stroke="#fff096" strokeWidth="3" />
      </g>
      <g className="ll-hand">
        <path
          d="M26 36l14 7 11-11"
          stroke="#ffb24e"
          strokeWidth="8"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M45 42 57 19m-4-7 1 10 10-3"
          stroke="#b1d3d5"
          strokeWidth="5"
          strokeLinecap="round"
          fill="none"
        />
      </g>
    </g>
  );
}

export function Workshop({
  id,
  machines,
  index = 0,
  running = false,
}: {
  id: string;
  machines?: State["machines"];
  index?: number;
  running?: boolean;
}) {
  const ref = (key: string) => `url(#${id}-${key})`;
  const color = index === 0 ? "#43e4ce" : "#ff704f";
  const state = (k: number) => machines?.[k].status ?? "Running";
  const activity = (k: number) => (state(k) === "Running" ? "ll-on" : "ll-off");
  const changes =
    machines?.map(
      (m) => m.status === "Cleaning" || m.status === "Changeover",
    ) ?? [];
  const change = changes.some(Boolean);
  const mixing = machines?.[0].job;
  const value = mixing
    ? 0.25 + (0.7 * mixing.work) / mixing.total
    : machines
      ? 0.04
      : 0.72;
  const stops =
    machines?.map((m) => m.stop || m.fault || m.status === "QA hold") ?? [];
  return (
    <svg
      viewBox="0 0 860 224"
      className={`ll-workshop ${running ? "ll-running" : ""}`}
      aria-hidden="true"
      color={color}
    >
      <defs>
        <linearGradient id={id + "-sky"} x2="0" y2="1">
          <stop stopColor="#353c47" />
          <stop offset="1" stopColor="#858e9b" />
        </linearGradient>
        <linearGradient id={id + "-floor"} x2="0" y2="1">
          <stop stopColor="#555c67" />
          <stop offset="1" stopColor="#242931" />
        </linearGradient>
        <linearGradient id={id + "-steel"}>
          <stop stopColor="#626976" />
          <stop offset=".18" stopColor="#d4dae2" />
          <stop offset=".45" stopColor="#9da7b7" />
          <stop offset=".75" stopColor="#717c8a" />
          <stop offset="1" stopColor="#464e5c" />
        </linearGradient>
        <linearGradient id={id + "-shell"} x2=".2" y2="1">
          <stop stopColor="#6e7989" />
          <stop offset="1" stopColor="#303744" />
        </linearGradient>
        <linearGradient id={id + "-beam"} x2="0" y2="1">
          <stop stopColor="#faffca" stopOpacity=".36" />
          <stop offset="1" stopColor="#e1e9f2" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + "-foil"} x2=".1" y2="1">
          <stop stopColor="white" />
          <stop offset=".25" stopColor={color} />
          <stop offset=".74" stopColor={color} />
          <stop offset="1" stopColor="#353c47" />
        </linearGradient>
        <pattern
          id={id + "-hazard"}
          width="18"
          height="13"
          patternUnits="userSpaceOnUse"
          patternTransform="skewX(-35)"
        >
          <rect width="18" height="13" fill="#142833" />
          <rect width="9" height="13" fill="#ff885d" />
        </pattern>
        <pattern
          id={id + "-grain"}
          width="11"
          height="9"
          patternUnits="userSpaceOnUse"
        >
          <rect width="11" height="9" fill="#26727a" />
          <circle cx="3" cy="3" r="2.6" fill={color} />
          <circle cx="9" cy="7" r="2.3" fill="#ffecb3" />
        </pattern>
        <pattern
          id={id + "-bay"}
          width="215"
          height="150"
          patternUnits="userSpaceOnUse"
        >
          <rect
            x="6"
            y="12"
            width="202"
            height="105"
            fill={ref("sky")}
            stroke="#393f4a"
            strokeWidth="5"
          />
          <path
            d="M8 101V88h14V73l32 11V69l33 12V55h9v30h8V65h8v20h18v-17l35 13V67l36 13v29H8Z"
            fill="#353c47"
          />
          <path
            d="m18 112 67-96h29l-67 96zm50 0 67-96h10l-67 96Z"
            fill="#a3eaff"
            opacity=".09"
          />
          <path
            d="M49 10v110m58-110v110m58-110v110M7 56H208M6 109H210"
            stroke="#292e36"
            strokeWidth="5"
          />
          <path d="M0 5H215M0 132H215" stroke="#464e5c" strokeWidth="5" />
        </pattern>
      </defs>
      <rect width="860" height="224" fill="#242931" />
      <rect width="860" height="148" fill={ref("bay")} />
      <path d="M0 24h860M0 29h860" stroke="#111419" strokeWidth="4" />
      <rect y="163" width="860" height="61" fill={ref("floor")} />
      {Array.from({ length: 15 }, (_, i) => (
        <path
          key={i}
          d={`M${i * 64} 163l-50 61`}
          stroke="#7894a5"
          opacity=".2"
          strokeWidth="1.5"
        />
      ))}
      <path
        d="M0 211H860"
        stroke="#fbd25a"
        strokeDasharray="35 10"
        opacity=".66"
        strokeWidth="4"
      />
      {[108, 323, 538, 753].map((x, i) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path d="M0 0V12" stroke="#101c29" strokeWidth="5" />
          <path
            d="M-21 12h42l11 12h-64Z"
            fill="#0b1824"
            stroke="#47687b"
            strokeWidth="2"
          />
          <path d="M-28 25h56l77 135h-210Z" fill={ref("beam")} />
          <rect
            y="22"
            x="-28"
            width="56"
            height="5"
            rx="2"
            fill={stops[i] ? "#ff7669" : "#fff7c0"}
          />
        </g>
      ))}
      {/* Plinths and status towers */}
      {[0, 1, 2, 3].map((i) => (
        <g key={i} transform={`translate(${i * 215} 0)`}>
          <ellipse
            cx="107"
            cy="188"
            rx="100"
            ry="12"
            fill="#06141e"
            opacity=".55"
          />
          <path
            d="M15 188v-40h182v40Z"
            fill={ref("shell")}
            stroke="#0a1a2a"
            strokeWidth="4"
          />
          <path d="M17 154h178" stroke="#648a9c" strokeWidth="3" />
          <path
            d="M30 166h38m-38 7h38m-38 7h38m74-14h38m-38 7h38m-38 7h38"
            stroke="#0e2836"
            strokeWidth="3"
          />
          <rect x="81" y="163" width="48" height="17" rx="3" fill="#12283b" />
          <text
            x="105"
            y="176"
            fontSize="14"
            fontWeight="bold"
            fontFamily="monospace"
            textAnchor="middle"
            fill="#d0e6ea"
          >
            0{i + 1}
          </text>
          <path d="M182 86V53" stroke="#0b1c2b" strokeWidth="7" />
          <rect x="175" y="39" width="14" height="19" rx="4" fill="#061723" />
          <rect
            className={changes[i] || stops[i] ? "ll-flash" : ""}
            x="178"
            y="42"
            width="8"
            height="12"
            rx="2"
            fill={
              changes[i]
                ? "#ffc04c"
                : stops[i]
                  ? "#ff6a50"
                  : state(i) === "Running"
                    ? color
                    : "#8193a1"
            }
          />
        </g>
      ))}
      {/* Batch vessel with sight glass, agitator and granular feed */}
      <g className={activity(0)}>
        <path d="M0 50h47v28" fill="none" stroke="#0b1e2d" strokeWidth="18" />
        <path d="M0 50h47v28" fill="none" stroke="#8098a0" strokeWidth="10" />
        <path
          className="ll-flow"
          d="M0 49h47v29"
          fill="none"
          stroke={color}
          strokeDasharray="4 7"
          strokeWidth="5"
        />
        <path
          d="M32 63h133v58l-43 31H76l-44-31Z"
          fill={ref("steel")}
          stroke="#0e2332"
          strokeWidth="4"
        />
        <rect
          x="26"
          y="59"
          width="143"
          height="10"
          rx="2"
          fill="#b9c9c7"
          stroke="#132938"
          strokeWidth="3"
        />
        <rect
          x="46"
          y="74"
          width="103"
          height="49"
          rx="6"
          fill="#102c3b"
          stroke="#456579"
          strokeWidth="4"
        />
        <rect
          x="49"
          y={120 - 43 * value}
          width="97"
          height={43 * value}
          fill={ref("foil")}
        />
        <path d="M98 54v60" stroke="#e4ece2" strokeWidth="6" />
        <g
          className="ll-agitate"
          stroke="#ff9173"
          strokeWidth="5"
          strokeLinecap="round"
        >
          <path d="m63 85 70 11m-70 5 70 10" />
        </g>
        <rect
          x="76"
          y="32"
          width="44"
          height="27"
          rx="6"
          fill="#ff6542"
          stroke="#243445"
          strokeWidth="3"
        />
        <path d="M84 38v14m8-14v14m8-14v14" stroke="#b44025" strokeWidth="3" />
        <path d="M97 146H163" stroke="#0b2232" strokeWidth="22" />
        <path
          className="ll-flow"
          d="M97 146H163"
          stroke={color}
          strokeWidth="8"
          strokeDasharray="8 6"
        />
      </g>
      {/* Film, orientation rolls and distinct cut lanes */}
      <g className={activity(1)}>
        <rect
          x="227"
          y="76"
          width="181"
          height="77"
          rx="9"
          fill={ref("shell")}
          stroke="#0b2132"
          strokeWidth="5"
        />
        <rect x="235" y="81" width="166" height="64" rx="6" fill="#0a2133" />
        {/* Heated head coats release paper. Top and bottom films are distinct rolls. */}
        <path d="M226 81v-8h100v8" fill={ref("hazard")} />
        <path
          d="M283 48h58l-13 30v28h-25V78Z"
          fill={ref("steel")}
          stroke="#0c2536"
          strokeWidth="4"
        />
        <path d="M293 55h38l-8 18h-22Z" fill={color} />
        <path d="M307 88h17m-17 8h17" stroke="#ff985a" strokeWidth="4" />
        <path d="M315 105v12" stroke={color} strokeWidth="11" />
        <path d="M259 126H379" stroke="#fff4d8" strokeWidth="12" />
        <path d="M307 118H378" stroke={color} strokeWidth="9" />
        <path
          d="M259 123h120"
          stroke="#fff"
          strokeWidth="3"
          strokeDasharray="4 11"
          className="ll-flow"
        />
        <Roller x={262} y={109} r={23} />
        <Roller x={377} y={110} r={27} />
      </g>
      <g className={activity(2)}>
        <rect
          x="443"
          y="58"
          width="173"
          height="97"
          rx="7"
          stroke="#102333"
          strokeWidth="4"
          fill={ref("shell")}
        />
        <path
          d="M466 75H503L544 103H600 M466 139H503L544 110H600"
          fill="none"
          stroke="#fff1ce"
          strokeWidth="9"
        />
        <path
          d="M466 79H503L544 103H600 M466 135H503L544 110H600"
          fill="none"
          stroke={color}
          strokeWidth="6"
        />
        {[102, 107, 112].map((y) => (
          <g key={y}>
            <path d={`M433 ${y}h155`} stroke="#071018" strokeWidth="4" />
            <path
              className="ll-flow"
              d={`M433 ${y}h155`}
              stroke="#92afbd"
              strokeDasharray="14 14"
              strokeWidth="2"
            />
          </g>
        ))}
        <Roller x={469} y={80} r={19} />
        <Roller x={469} y={135} r={19} />
        <Roller x={555} y={83} r={17} />
        <Roller x={555} y={132} r={17} />
        <circle
          cx="605"
          cy="107"
          r="31"
          fill="#121e2c"
          stroke={color}
          strokeWidth="4"
        />
        <Roller x={605} y={107} r={17} />
      </g>
      <g className={activity(3)}>
        <rect
          x="656"
          y="64"
          width="64"
          height="89"
          rx="5"
          fill={ref("steel")}
          stroke="#0a1d2c"
          strokeWidth="4"
        />
        <rect x="660" y="70" width="56" height="10" fill={ref("hazard")} />
        <path d="M650 99h48" stroke={color} strokeWidth="16" />
        {[0, 1, 2].map((n) => (
          <g key={n}>
            <path
              d={`M696 ${93 + n * 7}L${763 + n * 21} ${80 + n * 29}`}
              stroke={color}
              strokeWidth="6"
            />
            <path
              className="ll-flow"
              d={`M696 ${93 + n * 7}L${763 + n * 21} ${80 + n * 29}`}
              stroke="#fff"
              strokeWidth="2.5"
              strokeDasharray="8 17"
            />
            <circle
              cx={764 + n * 21}
              cy={81 + n * 29}
              r="23"
              fill={ref("foil")}
              stroke="#123248"
              strokeWidth="3"
            />
            <Roller x={764 + n * 21} y={81 + n * 29} r={13} />
          </g>
        ))}
        <Roller x={685} y={102} r={21} />
        <path d="M662 126h49v18h-49Z" fill="#0c2536" />
        <path
          d="M669 135h9l5-6 7 11 4-6h10"
          stroke={color}
          fill="none"
          strokeWidth="2"
        />
      </g>
      {machines && (
        <g>
          <rect x="167" y="140" width="51" height="9" fill="#17344c" />
          <path
            d="M174 143h35"
            stroke="#9cdfff"
            strokeDasharray="4 4"
            strokeWidth="3"
          />
        </g>
      )}
      {change && (
        <>
          <path d="M0 152h860v50H0z" fill="#061422" opacity=".67" />
          <path d="M0 188h860v12H0Z" fill={ref("hazard")} />
          {changes.map(
            (changing, i) =>
              changing && (
                <g key={i} transform={`translate(${i * 215 + 38} 112)`}>
                  <Operator />
                </g>
              ),
          )}
          <g className="ll-truck">
            <path
              d="M0 152v-41h42l14 41h23v27H0Z"
              fill="#ffb73b"
              stroke="#0d1f2c"
              strokeWidth="4"
            />
            <path d="M8 118h28l9 28H8Z" fill="#285870" />
            <path
              d="M80 99v74h59"
              stroke="#b2cace"
              strokeWidth="7"
              fill="none"
            />
            <Roller x={14} y={180} r={12} />
            <Roller x={64} y={180} r={12} />
            <rect
              x="86"
              y="135"
              width="42"
              height="34"
              fill="#df9c50"
              stroke="#532f26"
              strokeWidth="3"
            />
            <path d="M106 136v33" stroke="#fbd398" strokeWidth="8" />
          </g>
        </>
      )}
    </svg>
  );
}

export function Holger() {
  return (
    <svg className="ll-portrait" viewBox="0 0 80 80" aria-hidden="true">
      <rect width="80" height="80" rx="20" fill="#ff6542" />
      <path fill="#102331" d="M5 80q1-21 36-19 31 0 35 19Z" />
      <path d="M21 63v17m37-17v17" stroke="#fa702a" strokeWidth="11" />
      <path
        d="M21 25h41v25q0 21-20 21T21 51Z"
        fill="#ffa76f"
        stroke="#522f2a"
        strokeWidth="3"
      />
      <path fill="#622f28" d="M18 29h10v20q14 15 30 1l4-16v27Q41 87 20 61Z" />
      <rect x="17" y="34" width="9" height="17" rx="3" fill="#313b49" />
      <path
        d="M29 36h12m7 0 10 2"
        stroke="#3b241d"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M36 42v3m17-3v3"
        stroke="#2b2220"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path fill="#552822" d="M44 51q-5-6-15 5 10 4 15-1 7 6 16 1-8-12-16-5" />
      <path
        d="M15 27Q16 6 38 6q23 0 24 20l8 3v3H12v-5Z"
        fill="#ff6542"
        stroke="#5d2f22"
        strokeWidth="3"
      />
      <path d="M32 8v14m9-14v14" stroke="#ffbf52" strokeWidth="5" />
      <path d="M16 28h51" stroke="#ffe0a0" strokeWidth="3" />
    </svg>
  );
}

export function Finale({ won }: { won: boolean }) {
  return (
    <svg
      viewBox="0 0 400 124"
      className="ll-finale ll-workshop ll-running"
      aria-hidden="true"
    >
      <rect width="400" height="124" fill="#353c47" />
      <circle cx="323" cy="33" r="20" fill="#ffca53" />
      <path
        d="M0 85V42l50 18V41l49 16V17h10v45h10V32h9v29h23V50l34 11V44l48 16V43l48 19v13h76V55l43 15v20Z"
        fill="#232831"
      />
      {Array.from({ length: 13 }, (_, i) => (
        <rect
          key={i}
          x={i * 31 + 5}
          y="67"
          width="17"
          height="8"
          fill={i % 3 ? "#508897" : "#ffcb71"}
        />
      ))}
      {won ? (
        <>
          <rect y="84" width="400" height="40" fill="#0c1a28" />
          <path
            d="M0 113h400"
            stroke="#fdd168"
            strokeDasharray="22 15"
            strokeWidth="3"
            className="ll-road"
          />
          <g className="ll-delivery">
            <ellipse cx="198" cy="99" rx="118" ry="7" fill="#030f18" />
            <rect x="85" y="23" width="154" height="62" rx="6" fill="#d8dee8" />
            <path d="M241 85V39h39l23 24v24Z" fill="#ff6542" />
            <path d="M254 46h21l17 18h-38Z" fill="#26586d" />
            <path d="M86 85h218" stroke="#0a2132" strokeWidth="7" />
            <text
              x="162"
              y="60"
              fill="#0e3441"
              fontWeight="950"
              fontStyle="italic"
              fontSize="19"
              textAnchor="middle"
            >
              SLIT TAPES
            </text>
            <Roller x={115} y={88} r={13} />
            <Roller x={148} y={88} r={13} />
            <Roller x={274} y={88} r={13} />
            <path d="M302 70 385 56v32l-83-9Z" fill="#fff5aa55" />
          </g>
        </>
      ) : (
        <>
          <path d="M0 76h400v48H0Z" fill="#147875" />
          <path
            d="M0 87h400M0 111h400M99 87l-19 24M302 87l18 24"
            stroke="white"
            fill="none"
            strokeWidth="2"
          />
          <g transform="translate(200 0)">
            <path
              d="M-9 114V69H9v45"
              stroke="#0b2433"
              fill="#173745"
              strokeWidth="4"
            />
            <path d="M-10 69H10" stroke="white" strokeWidth="4" />
          </g>
          <path d="M30 83l-9-24m351 24 9-24" stroke="#f8a052" strokeWidth="6" />
          <ellipse cx="19" cy="50" rx="10" ry="16" fill="#fb8354" />
          <ellipse cx="382" cy="50" rx="10" ry="16" fill="#54e1ca" />
          <g className="ll-rally">
            <circle
              className="ll-ball"
              cx="37"
              cy="47"
              r="6"
              stroke="#efffa2"
              strokeWidth="2"
              fill="#bdd92a"
            />
          </g>
        </>
      )}
    </svg>
  );
}
