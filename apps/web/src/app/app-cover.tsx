import Image from "next/image";
import coupe from "./lf-detail/images/coupe.webp";
import { ChartNoAxesCombined, AppWindow } from "lucide-react";
import { Workshop } from "./lean-or-leave/workshop";

export function AppCover({
  app,
}: {
  app: "portfolio" | "stud-finder" | "lf-detail" | "lean-or-leave";
}) {
  if (app === "lf-detail") {
    return (
      <div className="relative h-36 overflow-hidden bg-black sm:h-56">
        <Image
          src={coupe}
          alt=""
          fill
          unoptimized
          className="object-cover motion-safe:transition-transform motion-safe:duration-700 group-hover:scale-105"
        />
      </div>
    );
  }
  if (app === "lean-or-leave") {
    return (
      <div
        aria-hidden="true"
        className="flex h-36 flex-col items-center justify-center overflow-hidden bg-[#0d2634] sm:h-56 [&_svg]:w-full [&_svg]:shrink-0 sm:[&_svg]:w-[124%]"
      >
        <Workshop id="cover" />
        <Workshop id="cover-b" index={1} />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="relative isolate grid h-36 place-items-center overflow-hidden sm:h-56"
    >
      {app === "portfolio" ? (
        <>
          <div className="absolute inset-0 -z-10 bg-linear-to-br from-[#073035] to-[#00887c]" />
          <svg
            className="absolute inset-0 -z-10 size-full"
            viewBox="0 0 460 220"
            preserveAspectRatio="xMidYMid slice"
          >
            <defs>
              <pattern
                id="grid"
                width="32"
                height="32"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M32 0H0V32"
                  fill="none"
                  stroke="#adfce0"
                  opacity=".23"
                />
              </pattern>
              <linearGradient id="area" x2="0" y2="1">
                <stop stopColor="#52ffcb" stopOpacity=".5" />
                <stop offset="1" stopColor="#52ffcb" stopOpacity=".01" />
              </linearGradient>
            </defs>
            <rect width="460" height="220" fill="url(#grid)" />
            <path
              d="M-5 138 43 112 78 132 147 84 190 109 268 78 316 115 366 97 402 106 470 63"
              fill="none"
              stroke="#ffffff55"
              strokeDasharray="4 5"
            />
            <path
              d="M-5 185 50 155 79 168 115 126 145 135 205 91 265 122 313 84 345 95 402 48 423 58 470 18V230H-5Z"
              fill="url(#area)"
              stroke="#77ffda"
              strokeWidth="2.5"
            />
            <g fill="#baffea">
              <circle cx="115" cy="126" r="4" />
              <circle cx="402" cy="48" r="4" />
            </g>
          </svg>
          <span className="grid size-20 place-items-center rounded-[26%] bg-white text-[#006d68] shadow-xl sm:size-24">
            <ChartNoAxesCombined className="size-3/5" strokeWidth={2.25} />
          </span>
        </>
      ) : (
        <>
          <div className="absolute inset-0 -z-10 bg-linear-to-br from-[#ffe3be] via-[#ffafaf] to-[#fa6187]" />
          <span className="grid size-20 place-items-center rounded-[26%] bg-white text-[#ab3157] shadow-xl sm:size-24">
            <AppWindow className="size-3/5" />
          </span>
        </>
      )}
    </div>
  );
}
