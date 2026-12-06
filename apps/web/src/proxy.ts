import { NextResponse, type NextRequest } from "next/server";

import { webAccessRejection } from "@/lib/server-access";

// Only these static files accompany the public landing page. Workspace and
// API requests continue through the existing access gate.
const landingAssets = new Set([
  "/landing/index.html",
  "/landing/landing.css",
  "/landing/landing.js",
  "/landing/booking-proposal.webp",
  "/landing/booking-review-note.pdf",
  "/landing/filing-lookup.json",
  "/landing/microsoft-model-preview.webp",
  "/landing/microsoft-model-replay.json",
  "/landing/portfolio-overview.webp",
  "/landing/portfolio-overview-wait.webp",
  "/landing/portfolio-overview-mobile-wait.webp",
  "/landing/portfolio-overview-mobile.webp",
  "/landing/research-universe.webp",
  "/landing/tour-execution-detail.webp",
  "/landing/tour-execution.webp",
  "/landing/tour-model-detail.webp",
  "/landing/tour-model.webp",
  "/landing/tour-scoring-detail.webp",
  "/landing/tour-scoring.webp",
]);

export function proxy(request: NextRequest) {
  if (request.method === "GET" || request.method === "HEAD") {
    const { pathname, searchParams } = request.nextUrl;
    if (pathname === "/" && !searchParams.has("portfolio")) {
      return NextResponse.rewrite(new URL("/landing/index.html", request.url));
    }
    if (landingAssets.has(pathname)) return NextResponse.next();
  }
  return webAccessRejection(request) ?? NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
