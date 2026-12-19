import { Sprout } from "lucide-react";

export function PlantCover() {
  return (
    <div
      aria-hidden="true"
      className="relative isolate grid h-36 place-items-center overflow-hidden sm:h-56"
    >
      <div className="absolute inset-0 -z-10 bg-linear-to-br from-[#d6eb9c] via-[#95c789] to-[#276752]" />
      <svg
        className="absolute inset-0 -z-10 size-full text-[#214d39]"
        viewBox="0 0 460 220"
        preserveAspectRatio="xMidYMid slice"
      >
        <g fill="currentColor" opacity=".22">
          <path d="M-50 237Q-15 58 147 21Q155 140 27 195L114 66Q6 169-2 225Z" />
          <path d="M25 242Q70 128 204 133Q175 223 73 233L162 159Q100 186 25 242Z" />
          <path d="M493 -42Q342 -4 327 152Q436 135 467 24L361 113Q416 26 493 -42Z" />
          <path d="M490 93Q341 139 328 243Q432 237 464 148L370 213Q426 144 490 93Z" />
        </g>
      </svg>
      <span className="grid size-20 place-items-center rounded-[26%] bg-white text-[#28634d] shadow-xl sm:size-24">
        <Sprout className="size-3/5" />
      </span>
    </div>
  );
}
