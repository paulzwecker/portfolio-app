// A small botanical plate for an empty collection. No stock plants in the user's data.
export function BotanicalPlate() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 360 248"
      fill="none"
      className="bw-plate"
    >
      <ellipse
        cx="187"
        cy="228"
        rx="151"
        ry="10"
        fill="#144735"
        opacity=".17"
      />
      <circle cx="185" cy="117" r="105" fill="#f3f5c2" opacity=".57" />
      <g stroke="#38684b" strokeWidth="3" strokeLinecap="round">
        <path d="M170 181Q159 92 197 44M173 179Q165 105 122 73M175 178Q188 111 244 86M165 174Q150 128 106 122" />
      </g>
      {[
        [196, 48, 29, 1.03, "#548855", "#255c45"],
        [126, 77, -58, 1.13, "#376f4d", "#164e42"],
        [235, 89, 66, 1, "#8aab50", "#517f41"],
        [113, 121, -87, 0.84, "#8aab50", "#598441"],
        [164, 105, -13, 1.09, "#377a53", "#205b49"],
        [209, 119, 106, 0.82, "#2e7155", "#155246"],
      ].map(([x, y, a, s, l, r]) => (
        <g key={x} transform={`translate(${x},${y}) rotate(${a}) scale(${s})`}>
          <path
            d="M0 20C-24 40 -42 -7 0 -43C44 -4 23 37 0 20"
            fill={String(l)}
          />
          <path d="M0 -43C44 -4 23 37 0 20Q-4 -1 0 -43" fill={String(r)} />
          <path
            d="M0 20Q-4 -1 0 -40M-2 2L-18 -9M-2 -10L-13 -21M-2 9L18 -4M-2 -6L13 -18"
            stroke="#d6e5a5"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity=".75"
          />
        </g>
      ))}
      <path
        d="M121 158H222L211 214Q209 227 197 227H146Q134 227 132 214Z"
        fill="#bc6347"
      />
      <path
        d="M121 158H191L183 215Q182 226 170 227H146Q134 227 132 214Z"
        fill="#df8864"
      />
      <rect x="114" y="151" width="115" height="19" rx="6" fill="#ea9e76" />
      <path
        d="M245 207Q198 157 236 151Q252 150 258 201Q254 125 270 129Q285 134 268 202Q296 140 308 163Q316 182 272 207"
        fill="#27674a"
      />
      <path
        d="M256 205Q227 158 246 162Q261 166 264 202Q278 148 291 165Q294 176 271 206"
        fill="#87a953"
      />
      <path
        d="M229 193H296Q295 222 277 229H248Q231 224 229 193"
        fill="#edc16e"
      />
      <path
        d="M231 203H293M234 211H289"
        stroke="#ac6b32"
        strokeWidth="2"
        opacity=".45"
      />
      <g fill="#fef8d5">
        <path d="M75 26Q76 40 87 40Q76 41 75 54Q73 41 62 40Q74 39 75 26M307 71Q308 83 318 84Q308 85 307 97Q306 85 296 84Q306 83 307 71" />
        <circle cx="282" cy="48" r="3" />
        <circle cx="53" cy="162" r="4" />
      </g>
    </svg>
  );
}
